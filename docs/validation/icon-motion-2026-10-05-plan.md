---
title: "Lottie icons and practice celebration"
description: "Creator-authored streak, lightning, star and score-gated fireworks with truthful rewards."
status: pending
priority: P2
effort: "5h after Creator connection"
branch: main
tags: [frontend, lottie, practice, accessibility]
created: 2026-10-05
---

# Scope and decisions

User request: animate streak, lightning/XP, stars and fireworks after score >=70/100; begin with simple icons. Follow-up explicitly requires Lottie Creator/MCP connection before authoring. Lottie assets must be authored through that connection; Motion is not a substitute for these requested animations. Existing unrelated Motion usage may remain.

First integration: quiz/matching completion and their existing XP/streak header handoff. No challenge score effects, V3 integration, new rewards or changed score rules. The 70 threshold changes presentation only: every valid practice completion still earns XP regardless of score (docs/prd.md:165). Same-day attempts do not increment streak (docs/prd.md:173). Preserve current V2/V3 ticket status.

This is a scoped UI change proposal, not evidence of app runtime success. Parent agent owns connection and final implementation decision. Planning artifact location follows this task's explicitly assigned ownership; no other plan files are changed. No `plans/` directory exists at inspection time; `docs/development-rules.md` was absent.

Setup status reported by the parent agent on 2026-10-05: global Codex MCP registration completed; official `@lottiefiles/creator-mcp@0.2.2` installed in npm cache; MCP server running and 108 tools discovered, with no export tool. Edge has Creator v1.115.0 canvas open and Local MCP enabled. Browser permission **“Access other apps and services on this device”** still requires the human to select **Allow**; `read_scene` currently returns **“No Creator tab connected”**. Therefore end-to-end Creator connection is blocked, no assets have been authored, and no application code has changed. MCP server discovery alone is not an editable Creator connection.

Export must use the real Creator export UI: current documentation requires saving to workspace before downloading Lottie JSON. Record the exported files and source document; do not claim MCP export functionality. Parent verified the official README for `lottie-web` as a candidate SVG renderer with lazy client loading; it is not installed or runtime-validated in this app.

# Verified behavior and data flow

1. Quiz completion mounts `PracticeCompletionGate` at apps/web/app/quiz-practice.tsx:396; matching mounts it at apps/web/app/matching-practice.tsx:465. These are the two callers. Both key by attempt ID, so switching attempts resets component-local state; a remount of the same attempt also resets refs.
2. Gate calls `completePracticeAttempt` at apps/web/app/practice-completion.tsx:51 and rejects any response without completed status at :52. Only afterward does it publish result, refresh progress and queue reward metadata (:53–79). Eligibility must originate here, not from local answered count or rounded preview.
3. Backend `completeAttempt` at apps/api/src/practice/practice.service.ts:582 checks ownership then returns zero XP and false new-completion on operation replay (:624) or already-completed attempts (:630). New completion calculates score from saved answers (:647), stores **rounded** score (:673, :708), records rewards and returns its response (:733).
4. Despite its name, completion `rawScore` is read from that rounded stored score by `formatCompletedResponse` at apps/api/src/practice/practice.service.ts:743/:751. `calculateScore` preserves an actual unrounded ratio at apps/api/src/practice/scoring.ts:40, but completion does not return that value. Exact threshold must use validated server-returned correct/total counts, not this misleading field.
5. Gate's pending payload writer at apps/web/app/practice-completion.tsx:71 is the sole caller of `setPendingReward` (apps/web/app/ui/reward-celebration.tsx:19). `getPendingReward` (:28) and `clearPendingReward` (:45) each have one caller in apps/web/app/app-shell.tsx:52/:105. Storage key at reward-celebration.tsx:17 is currently unscoped to user; header's progress request is owner-guarded but its celebration payload is not.
6. `HeaderProgress` at apps/web/app/app-shell.tsx:41 is component-lived. Pending consumption currently happens only on mount (:51). Inline callbacks (:100/:104) change on render; `RewardCelebrationOverlay` at apps/web/app/ui/reward-celebration.tsx:68 depends on both callbacks in its effect, allowing impact-induced renders to restart timers and particles.
7. Existing false presentation: zero XP becomes +10 through fallback at apps/web/app/practice-completion.tsx:132. Prior streak is fabricated as current minus one at :67, incorrectly implying an increase on another completion the same day. Fix these within UI scope; no backend contract change required.
8. Static icon renderer `AppIcon` at apps/web/app/ui/app-icon.tsx:14 uses fixed-size images and is shared beyond rewards. Keep that fallback intact; add an opt-in animated wrapper rather than globally animating every occurrence. Current dependencies have Motion but no Lottie player (apps/web/package.json:11).
9. Official result counters round to whole numbers in apps/web/app/quiz-practice.tsx:422 and apps/web/app/matching-practice.tsx:491. For example 16/23 displays 70 although its real score is about 69.565 and should not launch fireworks. Both result displays must show two decimals (69.57), as already required by BR-01 at docs/prd.md:160. Keep threshold calculation independent of display formatting.
10. `CountUp` at apps/web/app/ui/count-up.tsx:25 has no reduced-motion guard: its effect (:82) schedules a timer (:91) and interpolates (:93). All seven call sites are in scope: apps/web/app/quiz-practice.tsx:422; apps/web/app/matching-practice.tsx:491; apps/web/app/practice-completion.tsx:132/:141/:150; apps/web/app/app-shell.tsx:124/:143. A narrow shared fix can cover score, XP and streak counters without duplicating caller logic.

Dependency evidence: docs/validation/P4-04-progress.md records transaction rollback, lost-response retries and no duplicate rewards; this plan must preserve those outcomes. No new tests have run for this UI proposal.

# Proposed contract and animation behavior

Server completion receipt → validated presentation decision → immediate finite result fireworks → owner-scoped pending header reward → finite icon animation → static fallback. Animation failure never controls or blocks completion, navigation or persisted rewards.

- Fireworks predicate: confirmed completed status, fresh completion (`isNewCompletion === true`, `isReplay !== true`), matching requested attempt ID, finite safe integer counts with `0 <= correct <= total`, `total > 0`, complete answered count, and `100 * correct >= 70 * total`. Bound products to safe integers. Missing/invalid counts fail closed; never guess from displayed score. A value just below 70 that rounds to 70 must not qualify.
- Official quiz/matching result scores retain two fractional digits; remove whole-number rounding in their confirmed result counters and use finite server score with two-decimal formatting. Missing score displays unknown, never a fabricated zero. Verify 16/23 visibly reads 69.57 with no fireworks, while 7/10 reads 70.00 with one fireworks burst.
- Fireworks run once per owner/attempt in the tab, at most 2 seconds, no sound, no full-screen white flash, pointer events disabled, decorative/aria-hidden. New attempt may celebrate again. Mark consumed when starting, not on completion. Reload/revisit/replay must not restart. Lost first completion response may yield no celebration after replay; truthful quiet completion is preferred over false new reward.
- Streak: small flame sway/scale settling within about 900 ms; present current confirmed streak, never infer a +1. Without trustworthy before-state, use current value on both sides of any counter. Progress fetch failure means unknown (`—`), not zero. Re-fetch restores display without replaying the celebration.
- Lightning: one short pulse/settle, <=700 ms, only for actual positive XP delta. Show exact response XP including zero. Stars: one twinkle/settle <=1000 ms associated with actual reward; no loops.
- Header stays static at rest. Avoid one fireworks instance per particle; one composition owns the finite burst. Keep fixed icon boxes to avoid layout shift. Decorations do not receive focus or duplicate accessible labels.
- Reduced-motion enabled initially or during playback: static icons, final numbers and no fireworks or moving particles; completion and cleanup still occur exactly once. Off-screen/unmounted instances stop and dispose resources. No player loading in static/reduced-motion cases where avoidable.
- Narrow `CountUp` accessibility fix: observe reduced-motion in the existing shared component, cancel pending delay/interpolation when enabled and immediately render the correctly formatted target value. Cover all seven enumerated score/reward/header call sites. Enabling reduced motion mid-flight must not leave a partial number or wait for viewport observation; disabling it after completion must not replay the same value. Preserve existing decimal formatting and callback-at-most-once semantics; no counter rewrite outside this requirement.
- Client-only lazy player, locally hosted assets, `loop=false`, explicit playback control. Candidate: `lottie-web` SVG renderer (official README checked by parent), pending exact version pin and installation. React/Next compatibility and asset size are release gates, not assumptions. Asset load/render failure shows original static icons and leaves results usable.
- Pending handoff includes schema version, owner identity, attempt/event ID, timestamp and finite validated numbers; optional unknown streak remains unknown. Consume only for matching authenticated owner; discard legacy unowned/malformed/expired payloads. Account change/unmount cancels in-flight work and clears visible prior-owner celebration. Do not allow an old completion response to queue effects for a newly signed-in account.
- Use a bounded tab-scoped consumed marker plus component ref for duplicate suppression. Storage read/write errors must not fail the API completion or clear confirmed results. In-memory suppression plus fresh-response predicate is fallback; no claim of cross-device animation exactly-once. Preserve existing completion operation keys separately.
- Stabilize header callbacks or use callback refs; timers belong to one event ID. Deliver pending notification after storage write, then consume on both mount and notification so an already-mounted header works. Consume before playback; an old completion callback must not delete a newer pending reward.

# Phases, ownership and gates

All implementation phases are sequential to avoid overlapping ownership. Planner owns only this file. Parent assigns one integration owner for shared files; asset author owns only new animation assets. Proposed new filenames below are not existing symbols.

| Phase | Blockers | Owner / files | Exit criterion | Risk likelihood × impact / mitigation | Rollback |
|---|---|---|---|---|---|
| 1. Connect and author (1.5h) | Human browser Allow; successful scene read; authenticated editable Creator document | Asset owner: proposed `apps/web/public/animations/{streak,xp,star,fireworks}.json`; provenance/evidence in this document | Real scene read/edit observed; four compositions previewed, saved to workspace and downloaded using Creator export UI; local exports have no remote images/fonts; finite durations | High × Medium: connection/export unavailable. Stop asset-dependent work and record exact blocker; do not fabricate Creator provenance or replace with Motion | Remove only newly owned unused assets |
| 2. Presentation contract (1h) | Phase 1; final agreed scope | Integration owner: `apps/web/app/practice-completion.tsx`, `apps/web/app/ui/reward-celebration.tsx`, `apps/web/app/app-shell.tsx`, `apps/web/app/quiz-practice.tsx`, `apps/web/app/matching-practice.tsx`; proposed `apps/web/app/ui/practice-celebration-state.ts` | Threshold and replay tests pass; both official score displays use two decimals; zero XP remains zero; no inferred streak increase; owner-scoped handoff and timers deterministic | Medium × High: stale user/reward, remount replay, rounded boundary. Validate owner/event/counts and fail closed; stable lifecycle | Revert UI/payload changes together; discard new ephemeral payload version; no DB rollback |
| 3. Lottie integration (1.5h) | Phases 1–2; verified player API | Same integration owner: phase-2 UI files plus `apps/web/app/ui/count-up.tsx`; proposed `apps/web/app/ui/animated-reward-icon.tsx`, `apps/web/app/ui/practice-fireworks.tsx`; package manifest and lockfile if needed | All four Creator exports render; threshold fireworks only after server confirmation; static fallbacks and reduced motion work for icons and every score/reward/header counter | Medium × Medium: SSR/player import error, render cost, fetch failure. Lazy client boundary, one overlay, finite playback, fixed dimensions and fallback | Restore static renderers; remove added player dependency only after removing imports; retain assets optionally unused |
| 4. Validate (1h) | Phase 3 | Validation owner: focused tests under `apps/web/test/`, evidence in this document; no implementation edits without handback | Matrix below and web typecheck/build pass; screenshots and real browser results recorded with limits | Medium × Medium: fixture success mistaken for real backend/device proof. Label mocked vs actual; retain unresolved device coverage | Revert changed UI integration if gates fail; preserve evidence and existing business tests |

Backwards compatibility: no API/database/schema change, no backend score rewrite. Discarding old tab-local presentation payload affects only a one-time animation; numeric values refresh from server. Existing SVG/PNG icon API stays intact. No deployment or production resource change is part of this plan.

# Test matrix and observable acceptance

| Layer | Required cases |
|---|---|
| Unit: decision helper | 69.99, exact 7/10, >70, 100; below-70 rounded-to-70 ratio; zero/null/NaN/invalid/unsafe counts; incomplete/non-completed; fresh vs replay; mismatched attempt; +0 XP; unknown streak |
| Unit: handoff | Matching vs changed user, malformed/legacy/future/expired timestamp, storage unavailable, consume once, old event callback vs newer payload; one attempt vs new attempt |
| UI integration | Completion pending/error shows no effects; success starts once; progress fetch failure keeps honest XP and unknown streak; retry/reopen/Strict Mode/rerender does not duplicate; unmount clears timer/player; same-day second practice never pretends +1 day |
| Browser | Quiz and matching: 16/23 displays 69.57 with no fireworks; 7/10 displays 70.00 and one burst; header mounted and remounted, back/forward/reload; 320/390/desktop widths; focus/navigation works during fireworks; reduced motion initially and toggled mid-delay/mid-animation immediately settles score, reward and header counters; toggling back does not replay; animation asset blocked; logout/login isolation |
| Regression | Existing practice API tests, web typecheck/build; challenge receipt before deadline has no score-derived animation and no additional score fetch |

Targets: zero animation-caused horizontal overflow/layout shift in fixed icon boxes; no effect survives beyond its configured duration plus 500 ms cleanup allowance; all four assets use finite playback; one fireworks instance maximum; no animation-triggered XP mutation/API call. Record actual bytes and bundle impact rather than claiming unmeasured performance. Existing browser/device acceptance status is unaffected.

# Outstanding questions / blockers

1. Human must allow Edge's device-app/service access prompt. Then re-run scene read to prove Creator connection before any authoring. Global registration/server discovery have succeeded; document connection has not.
2. Actual Creator export UI download, composition quality, pinned `lottie-web` version and app runtime compatibility remain unverified. No assets authored or player installed yet.
3. If user intends fireworks for Weekly Challenge or teacher-graded V3 results as well, treat that as a separate explicitly scoped request; first pass is confirmed practice quiz/matching only.
