import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { toLocalDateTimeInput, fromLocalDateTimeInput } from "../app/open-schedule.ts";
import { LatestRequest } from "../app/latest-request.ts";

// Execute the production engine, replacing only its HTTP boundary.
const adapter = `export const updateStudentDraft = (...args) => globalThis.__openDraftTestApi.update(...args);
export const fetchStudentDraft = (...args) => globalThis.__openDraftTestApi.fetch(...args);`;
const adapterUrl = `data:text/javascript;base64,${Buffer.from(adapter).toString("base64")}`;
const source = await readFile(new URL("../app/open-draft-engine.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText.replace('"./open-activities-api"', JSON.stringify(adapterUrl));
const { OpenDraftEngine } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

function fixture(update) {
  globalThis.__openDraftTestApi = { update };
  return new OpenDraftEngine({
    initialDraft: {
      draftId: "draft-a", slotId: "slot-a", activityVersionId: "version-a", revision: 1,
      savedAt: null, content: { text: "", audioAssetId: null, imageAssetIds: [] },
    },
    getToken: async () => "fixture-token",
    debounceMs: 60_000,
  });
}

test("canonical NFC save becomes clean and does not send a redundant revision", async () => {
  let requests = 0;
  const engine = fixture(async (_token, _id, request) => {
    requests++;
    return { revision: request.expectedRevision + 1, savedAt: "2026-10-07T00:00:00Z",
      content: { ...request.content, text: request.content.text.normalize("NFC") } };
  });
  try {
    engine.updateText("nu\u0308");
    await engine.flush();
    assert.equal(engine.getState().localContent.text, "nü");
    assert.equal(engine.getState().isDirty, false);
    assert.equal(engine.getState().status, "saved");
    await engine.flush();
    assert.equal(requests, 1);
    assert.equal(await engine.prepareMediaMutation(), 2);
    engine.finishMediaMutation();
  } finally { engine.destroy(); }
});

test("canonical response preserves text and asset edits made while saving", async () => {
  let respond;
  let requestStarted;
  const started = new Promise(resolve => { requestStarted = resolve; });
  const engine = fixture((_token, _id, request) => {
    requestStarted();
    return new Promise(resolve => { respond = () => resolve({ revision: 2,
      savedAt: "2026-10-07T00:00:00Z", content: { ...request.content, text: "nü" } }); });
  });
  try {
    engine.updateText("nu\u0308");
    const saving = engine.flush();
    await started;
    engine.updateText("你好");
    engine.updateAssets(null, ["image-added-during-save"]);
    respond();
    await saving;
    assert.equal(engine.getState().localContent.text, "你好");
    assert.deepEqual(engine.getState().localContent.imageAssetIds, ["image-added-during-save"]);
    assert.equal(engine.getState().isDirty, true);
    assert.equal(engine.getState().revision, 2);
  } finally { engine.destroy(); }
});

test("two media preparations cannot both acquire the lock while flush is pending", async () => {
  const engine = fixture(async () => assert.fail("clean draft should not be saved"));
  try {
    const first = engine.prepareMediaMutation();
    await assert.rejects(engine.prepareMediaMutation(), /already in progress/);
    assert.equal(await first, 1);
    await assert.rejects(engine.prepareMediaMutation(), /already in progress/);
    engine.finishMediaMutation();
    assert.equal(await engine.prepareMediaMutation(), 1);
    engine.finishMediaMutation();
  } finally { engine.destroy(); }
});

test("teacher schedule round trips local wall clock without shifting UTC on each save", () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = "Asia/Ho_Chi_Minh";
  try {
    const instant = "2026-10-07T08:30:00.000Z";
    assert.equal(toLocalDateTimeInput(instant), "2026-10-07T15:30");
    let saved = instant;
    for (let save = 0; save < 3; save++) saved = fromLocalDateTimeInput(toLocalDateTimeInput(saved));
    assert.equal(saved, instant);
    assert.equal(fromLocalDateTimeInput(""), null);
    assert.equal(toLocalDateTimeInput(null), "");
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("replacement or removal invalidates an older asynchronous playback grant", () => {
  const grants = new LatestRequest();
  const removedAssetRequest = grants.begin();
  grants.invalidate();
  const replacementRequest = grants.begin();
  assert.equal(grants.isCurrent(removedAssetRequest), false);
  assert.equal(grants.isCurrent(replacementRequest), true);
  const refreshedRequest = grants.begin();
  assert.equal(grants.isCurrent(replacementRequest), false);
  assert.equal(grants.isCurrent(refreshedRequest), true);
  grants.invalidate();
  assert.equal(grants.isCurrent(refreshedRequest), false);
});
