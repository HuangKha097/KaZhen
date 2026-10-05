# V2-P2-04 — Kiểm chứng luồng lớp và quyền xuyên suốt

## Phạm vi và kết luận

- Chỉ thực hiện V2-P2-04 trong [kanban V2](../kanban-v2.md); BR-04/05/06/07/08, AC-02/07/08/10 và plan §10. Không đổi PRD/plan hoặc thực thi ticket khác.
- Trạng thái: **Done**, nghiệm thu ngày 2026-10-04. **Exit gate Phase 2 đạt**: 4 ticket Done và một lớp chạy thật từ authoring đến công bố theo BR-07/08; không suy rộng sang production hoặc Phase 3.
- Đã đọc AGENTS.md và validation dependency [P2-01](V2-P2-01-progress.md), [P2-02](V2-P2-02-progress.md), [P2-03](V2-P2-03-progress.md).
- Môi trường: local NestJS/Next.js, MongoDB Atlas database mới `kazhen_test_v2p204_*`, Clerk development sessions thật, Cloudinary authenticated thật, Chrome headless Windows 1280×1000. Bốn QA identity hiện hữu, hai lớp fixture; chỉ seed role trong DB cách ly, không đổi role/tài khoản provider.
- Đề và tone WAV một giây là fixture tổng hợp. Không lưu secret/token trong evidence. Không triển khai production.

## Sửa lỗi trực tiếp trong ticket

1. Grant/renew audio lấy danh tính token; renew ràng buộc user/asset, stream ràng buộc asset và quyền hiện tại. Upload yêu cầu teacher xác thực. Owner/teacher bypass private audio phải có role teacher active hiện tại.
2. `current`/leaderboard kiểm teacher role active từ DB. Clock override chỉ với `NODE_ENV=test` và `ENABLE_TEST_CLOCK=true`; development bỏ qua header giả mạo.
3. Publish kiểm audio ready/private/đúng lớp/owner; student không lấy audio gắn draft. DELETE yêu cầu teacher owning active; audio còn được challenge tham chiếu nhận 409. Cleanup giới hạn owner và giữ audio lesson/activity/challenge.
4. UI xóa đề/kết quả khi fetch bị từ chối; runner đóng nội dung khi save/submit nhận 401/403. Modal không giữ điểm/lời giải cũ sau refetch lỗi quyền.
5. Test service cũ dùng deadline/duration điều khiển và audio giả được thay bằng runner API/browser thật. Runner làm mới token Clerk theo session, chờ deadline gốc, không sửa deadline/điểm/duration để tạo kết quả.

Probe trước sửa xác nhận guest giả identity lấy audio 201, demoted teacher đọc draft 200 và development nhận header tương lai công bố sớm. [Probe sau sửa](V2-P2-04-probe-evidence.json) trả 403, 403 và pending.

## Ma trận nghiệm thu

| Điều kiện | Bằng chứng thực tế |
| --- | --- |
| Teacher authoring đến publish | Browser sửa title, lưu version thật, xác nhận publish. Student/teacher lớp khác không list/get/patch/publish draft; student vào UI teacher bị từ chối. |
| Approved được thi; trạng thái khác không vượt quyền | HTTP Clerk sessions: guest 401 cho challenge/audio 403; ngoài lớp/lớp khác/pending/rejected/revoked 403 ở current, attempt, hai route leaderboard, start, audio grant. |
| Một lượt, sửa trước nộp, resume, khóa đề | Browser chọn sai, autosave, reload/resume cùng attempt/startedAt, sửa rồi nộp. PATCH title/deadline/questions và publish sau start đều 409; cuối luồng deadline/version/questions nguyên vẹn. |
| Audio riêng và teacher role | Nghe thật trên browser; Range 206/101 bytes; URL public 404. Guest giả body identity/demoted teacher audio 403; invalid audio không publish. DELETE 401/403/409 và cleanup giữ audio challenge; stream sau probe hoạt động. |
| Nộp/XP/streak | Stored attempt submitted, score/duration từ server. XP 0 → 10 → 10 khi replay cùng operationKey; một event challenge_completion, một daily activity, streak 1. |
| Trước hạn không kết quả/đáp án | Receipt/history/leaderboard không chứa score/rank/correctCount/correctIndex/explanation; no-store. Header tương lai không mở kết quả ở hai route leaderboard và own attempt. |
| Thu hồi giữa lượt và sau nộp | Save/submit/read 403, stream/renew vé cũ 403; browser đóng đề. Reapprove resume cùng startedAt. Sau nộp rồi revoke, attempt submitted và 10 XP còn; `/me/progress` vẫn truy cập được. |
| Công bố và membership hiện tại | Chờ deadline thật 2026-10-04T08:11:00Z (15:11 Việt Nam); score 100, rank 1, duration 12 giây và lời giải hiện trên API/browser. Reapprove khôi phục hàng, leave loại hàng; revoke sau công bố chặn API, xóa kết quả/lời giải đã tải khi refetch. Teacher thấy bảng rỗng sau khi mọi người nộp mất quyền. **Pass.** |

## Validation và artifacts

- `pnpm --filter @kazhen/api test:class-permissions`: **1/1 pass**, 0 fail/skip, 246978.97 ms. [Runtime evidence](V2-P2-04-runtime-evidence.json) có `success: true`, delta thực, deadline, browser và cleanup. Các lần runner lỗi trước đó không được tính pass.
- `pnpm -r typecheck`: pass sau bản sửa cuối. Build API/web pass; API build lại sau DELETE/cleanup, web build chứa sửa runner/modal quyền.
- 52/52 backend contracts liên quan pass, 0 skip: challenge, attempts, submission, leaderboard, media, lessons, progress. 6/6 web client tests pass.
- Broad backend contracts: 126/130 pass, 4 fail. Detached HEAD `cfbeba9` tái hiện cùng 4 fail: classes kỳ vọng NOT_FOUND thay vì CLASS_NOT_FOUND dẫn đến setup join bị ngắt, duplicate join tiếp theo/parent fail; contract module bootstrap fail. [Regression evidence](V2-P2-04-regression-evidence.json) ghi command/kết quả/baseline. Không bỏ qua fail hoặc sửa ticket V1 khác; worktree đã dọn.
- Review read-only kiểm guard, DI/schema, clock, cleanup và phạm vi; không còn blocker trực tiếp đã phát hiện sau sửa DELETE/cleanup. Không kết luận device/production/load/restore từ desktop local.

Ảnh: [draft](V2-P2-04-teacher-draft.png), [quy chế](V2-P2-04-student-rules.png), [resume](V2-P2-04-student-resume.png), [receipt trước hạn](V2-P2-04-student-submitted-before-deadline.png), [pending](V2-P2-04-publication-pending.png), [thu hồi giữa lượt](V2-P2-04-revoked-mid-attempt.png), [bảng hạng sau hạn](V2-P2-04-publication-leaderboard.png), [lời giải](V2-P2-04-publication-own-result.png), [thu hồi sau công bố](V2-P2-04-revoked-after-publication.png), [teacher bảng rỗng](V2-P2-04-teacher-current-membership-empty.png). Đã xem ảnh bảng hạng và thu hồi cuối: UI hết đề/điểm/lời giải, vẫn hiển thị 10 XP và streak 1.

## File thay đổi

- API: `challenges.controller.ts`, `challenge-attempts.controller.ts`, `challenges.module.ts`, `challenges.service.ts`; `media.controller.ts`, `media.module.ts`, `media.service.ts`.
- UI: `apps/web/app/student-challenges.tsx`, `challenge-leaderboard.tsx`.
- Tests: `leaderboard-contract.test.mjs`, `media-contract.test.mjs`, `v2-p2-04-class-permissions-flow.test.mjs`; `.tools/v2-p204-runtime.mjs`, `.tools/v2-p204-browser.mjs`.
- Evidence V2-P2-04 và `docs/kanban-v2.md`. Không thêm dependency/provider hoặc sửa environment file.

## Giới hạn, cleanup và bước tiếp theo

- History V2 chưa có trang tổng hợp riêng. Kiểm stored attempt/ledger và `/me/progress` giữ XP/streak; current/attempt/leaderboard/audio từ chối nội dung riêng khi mất quyền.
- Replay cùng operationKey đã lưu được kiểm qua HTTP. UI hiện tạo operationKey mới mỗi lần bấm nộp; **chưa kiểm chứng browser retry khi phản hồi nộp đầu bị mất sau commit**. Reload đọc attempt đã nộp. Không suy rộng pass sang tình huống này hoặc thay evidence dependency.
- Runner dọn từng resource độc lập: session QA mới, audio fixture đã tạo và DB đúng namespace. Ownership manifest tạm trong `artifacts/` ignored. Lần đầu lỗi cleanup Chrome đã phục hồi 5 session revoked, 1 asset destroyed và DB dropped: [recovery evidence](V2-P2-04-recovery-evidence.json).
- Còn profile Chrome tạm `C:/Users/HuangKha/AppData/Local/Temp/kazhen-v2p204-lkBR5p` từ lần lỗi đầu. Bộ duyệt tự động từ chối recursive deletion với lý do “blocked by policy”; session tương ứng đã revoked. Các lần sau dọn profile thành công.
- Cleanup lần pass: 7 session Clerk revoked, 1 Cloudinary asset destroyed, database dropped, profile Chrome removed, errors rỗng; ownership manifest được xóa. Không còn listener fixture ở 3000/3001/9234; không còn worktree so sánh.
- Không còn phần thiếu/blocker trong điều kiện V2-P2-04. Giữ các giới hạn và fail V1 nói trên để QA được giao sau xem xét; không tự mở ticket tiếp theo.
