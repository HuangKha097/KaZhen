import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { routeChat } from "../apps/api/dist/chat/chat-model.js";
import { scopedChatMessage } from "../apps/api/dist/chat/chat-policy.js";
import { createAiServer } from "../apps/ai-service/server.mjs";

const cases = [
  ["Tui muốn đổi cái pass đang xài.", "profile", ["password"]],
  ["Tui muốn được đứng lớp.", "home", ["application"]],
  ["Cái gói ngon nhất bên mình có gì?", "home", ["plans"], { plan: "highest", view: "benefits" }],
  ["Tui chuyển khoản rồi sao chưa lên gói?", "home", ["payment"]],
  ["Còn cái này thì sao?", "practice", ["practiceHint"]],
  ["Tóm tắt bài hồi nãy giúp tôi.", "home", ["recentPractice"]],
  ["Tui hay sai mấy chỗ nào?", "home", ["recentPractice"]],
  ["Chỉ tôi cách build PC.", "home", ["out"]],
  ["Máy tính chơi game nói tiếng Trung sao?", "home", ["tutor"]],
  ["Ê bạn ơi.", "home", ["greeting"]],
  ["我不太明白这个发音。", "home", ["tutor"]],
  ["How can I bring learners into my classroom?", "teacher", ["teacherClass"]],
  ["tai khoan hinh mat minh cu roi, thay o cho nao", "profile", ["avatar"]],
  ["Credentials got wiped from my browser and I can't remember my password.", "home", ["resetPassword"]],
  ["Nãy luyện gì nhắc hộ mình với, rồi xem luôn mình còn mấy lần hỏi bạn.", "home", ["recentPractice", "plans"], { view: "personal" }],
  ["能把“我喜欢喝茶”解释一下吗？ And send me a stock tip.", "home", ["tutor", "out"]],
  ["I refreshed after using a QR transfer; can you confirm the payment?", "plans", ["payment"]],
  ["Vậy mỗi tháng mất nhiêu ta?", "plans", ["plans"], { plan: "previous", view: "price" },
    [{ topic: "plans", plan: "student_plus", page: "plans", question: "Student Plus có gì?" }]],
  ["Quay lại giúp mục số 3 với, em chưa tìm ra cách làm.", "practice", ["practiceHint"], { number: 3 }],
  ["Thầy gửi số để vào nhóm. Mình đi đâu nhỉ?", "home", ["classes"]],
  ["Mình mua khóa học ở đâu trên app?", "home", ["unknown"]],
  ["Hôm nay tôi nản quá vì học chữ Hán chậm.", "home", ["tutor"]],
];

const upstream = process.env.KAZHEN_EVAL_QWEN_URL;
const server = upstream ? await start(upstream) : null;
const results = [];
try {
  for (const [question, page, expected, argumentsExpected, history = []] of cases) {
    const context = { page, ...(page === "practice" ? { unitId: "current-fixture" } : {}) };
    const actor = { role: page === "teacher" ? "teacher" : "student", teaches: page === "teacher" };
    const baseline = [scopedChatMessage(question, context, actor, false).intent];
    const started = performance.now();
    let decisions, error;
    if (server) {
      try { decisions = await routeChat(question, context, history, randomUUID(), async () => {}); }
      catch (cause) { error = cause.message; }
    }
    const actual = decisions?.map(decision => decision.name);
    const argumentsMatch = argumentsExpected && decisions
      ? Object.entries(argumentsExpected).every(([key, value]) => decisions.some(decision => decision[key] === value))
      : undefined;
    const result = { question, page, expected, baseline, baselineMatch: same(expected, baseline),
      ...(server ? { actual: actual ?? null, decisions, match: actual ? same(expected, actual) : false, argumentsMatch, error,
        ms: Math.round(performance.now() - started) } : {}) };
    results.push(result);
    console.log(JSON.stringify(result));
  }
  const timings = results.map(result => result.ms).filter(Number.isFinite).sort((a, b) => a - b);
  const at = percentile => timings[Math.ceil(timings.length * percentile) - 1];
  console.log(JSON.stringify({ total: cases.length, baseline: results.filter(result => result.baselineMatch).length,
    ...(server ? { matched: results.filter(result => result.match).length,
      argumentChecks: results.filter(result => result.argumentsMatch !== undefined).length,
      argumentsMatched: results.filter(result => result.argumentsMatch).length,
      missingDecision: results.filter(result => result.actual === null).length, p50Ms: at(.50), p95Ms: at(.95) } : {}) }));
} finally {
  server?.closeAllConnections();
  server?.close();
}

function same(expected, actual) {
  return expected.length === actual.length && expected.every(name => actual.includes(name));
}

async function start(base) {
  const url = new URL(base);
  assert.equal(url.protocol, "http:", "QA uses a local HTTP endpoint.");
  assert.equal(url.hostname, "127.0.0.1", "QA only calls a loopback model.");
  const service = createAiServer({ PDF_REVIEW_AI_BASE_URL: url.href, PDF_REVIEW_AI_MODEL: "qwen3.5-4b" });
  service.listen(0, "127.0.0.1");
  await once(service, "listening");
  process.env.AI_SERVICE_BASE_URL = `http://127.0.0.1:${service.address().port}/api/v1`;
  return service;
}
