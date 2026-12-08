import assert from "node:assert/strict";
import test from "node:test";
import {
  bytesFmt,
  compactTrunc,
  computeSystemHealth,
  consumeAdminEntryVerified,
  durationMinSec,
  intFmt,
  makeOperationKey,
  markAdminEntryVerified,
  niceTicks,
  sharePct,
  summarizeMediaStorage,
  toClerkReverificationHint,
} from "../app/admin/admin-metrics.ts";

test("dashboard-design Known Totals: fixed problem fixture matches independent totals and rules", () => {
  const fixtureOverview = {
    generatedAt: "2026-12-08T10:00:00.000Z",
    users: { total: 1250, active: 1200, suspended: 15, active7d: 412 },
    classes: { total: 48, active: 42, archived: 6 },
    submissions: { practiceCompleted: 3100, challengeSubmitted: 620, openSubmissions: 180 },
    aiQueue: { inFlightRequests: 2 },
    ops: { mailOutboxFailed: 3, webhookFailed: 1 },
    audit: { expiringWithin30Days: 420 },
    backupStatus: "Chưa kiểm chứng",
  };
  const fixtureAi = {
    configured: true,
    status: "degraded",
    models: ["qwen3.5-4b"],
    latencyMs: 640,
  };
  const fixtureSec = {
    openCases: { total: 4, bySeverity: { low: 1, medium: 1, high: 2 } },
    topRules: [{ ruleId: "forbidden_field_probe", caseCount: 2 }],
    topRiskUsers: [],
    azpTelemetry: { requireAzpEnabled: false, missingAzpByDay: [] },
    rules: [],
    settingsRevision: 1,
  };

  // Independent hand-computed expected values:
  // totalSubmissions = 3100 + 620 + 180 = 3900
  // deletedUsers = 1250 - 1200 - 15 = 35
  // totalAlerts = mail(3) + webhook(1) + openCases(4) = 8
  // attentionItems = high_abuse_cases(2), mail_outbox_failed(3), webhook_failed(1), ai_service_health(1), audit_ttl_expiring(420)
  const summary = computeSystemHealth(fixtureOverview, fixtureAi, fixtureSec);
  assert.equal(summary.state, "degraded");
  assert.equal(summary.totalSubmissions, 3900);
  assert.equal(summary.deletedUsers, 35);
  assert.equal(summary.totalAlerts, 8);
  assert.deepEqual(
    summary.attentionItems.map(i => [i.id, i.count, i.severity]),
    [
      ["high_abuse_cases", 2, "down"],
      ["mail_outbox_failed", 3, "down"],
      ["webhook_failed", 1, "down"],
      ["ai_service_health", 1, "warn"],
      ["audit_ttl_expiring", 420, "warn"],
    ],
  );

  // Clean healthy fixture -> operational, zero attention items
  const clean = computeSystemHealth(
    {
      ...fixtureOverview,
      ops: { mailOutboxFailed: 0, webhookFailed: 0 },
      audit: { expiringWithin30Days: 0 },
    },
    { configured: true, status: "healthy", models: ["qwen"], latencyMs: 120 },
    { ...fixtureSec, openCases: { total: 0, bySeverity: { low: 0, medium: 0, high: 0 } } },
  );
  assert.equal(clean.state, "operational");
  assert.equal(clean.totalAlerts, 0);
  assert.deepEqual(clean.attentionItems, []);
});

test("dashboard-design Number Honesty: compact truncation, tiny shares, round ticks, bytes & duration", () => {
  // Never round up 999,999 to 1M
  assert.equal(compactTrunc(999_999), "999.9K");
  assert.equal(compactTrunc(1_299), "1.2K");
  assert.equal(compactTrunc(450), "450");
  assert.equal(compactTrunc(null), "—");
  assert.equal(intFmt(12345), "12,345");

  // Never show "0.0%" for real non-zero shares
  assert.equal(sharePct(0, 100), "0%");
  assert.equal(sharePct(1, 5000), "<0.1%");
  assert.equal(sharePct(5, 1000), "0.5%");
  assert.equal(sharePct(412, 1250), "33%");
  assert.equal(sharePct(5, 0), "—");

  // Round axis ticks starting at 0
  assert.deepEqual(niceTicks(0), [0]);
  assert.deepEqual(niceTicks(2103, 4), [0, 1000, 2000, 3000]);
  assert.deepEqual(niceTicks(48, 4), [0, 20, 40, 60]);

  // Bytes truncation & duration formatting (never 1m 60s)
  assert.equal(bytesFmt(0), "0 B");
  assert.equal(bytesFmt(1536), "1.5 KB");
  assert.equal(durationMinSec(119_600), "2m 0s");
  assert.equal(durationMinSec(3_660_000), "1h 1m");
});

test("Media storage totals and Clerk useReverification hint adapter", () => {
  const media = summarizeMediaStorage({
    lessonAudio: [
      { status: "ready", count: 10, totalBytes: 5_000_000 },
      { status: "archived", count: 2, totalBytes: 1_000_000 },
    ],
    submissionMedia: [{ status: "ready", count: 25, totalBytes: 14_000_000 }],
    eligibleOrphansCount: 3,
    backupHoldsCount: 1,
    reservedIntents: { count: 1, reservedBytes: 500_000 },
  });
  assert.equal(media.lessonBytes, 6_000_000);
  assert.equal(media.lessonCount, 12);
  assert.equal(media.submissionBytes, 14_000_000);
  assert.equal(media.totalBytes, 20_000_000);

  const hint = toClerkReverificationHint({ level: "multi_factor", afterMinutes: 5 });
  assert.deepEqual(hint, {
    clerk_error: {
      type: "forbidden",
      reason: "reverification-error",
      metadata: { reverification: { level: "multi_factor", afterMinutes: 5 } },
    },
  });

  const opKey = makeOperationKey("admin.suspend");
  assert.match(opKey, /^[a-zA-Z0-9_-]{8,120}$/);

  // Single-use in-memory 2FA entry handshake: fresh succeeds once, replay or expired fails
  assert.equal(consumeAdminEntryVerified(1_000), false);
  markAdminEntryVerified(1_000);
  assert.equal(consumeAdminEntryVerified(10_000), true);
  assert.equal(consumeAdminEntryVerified(10_001), false);
  markAdminEntryVerified(1_000);
  assert.equal(consumeAdminEntryVerified(40_000), false);
});
