# V2-P3-01 — Regression V1 và thời gian/race/privacy V2

## Phạm vi và kết luận

- Chỉ thực hiện V2-P3-01 theo [kanban V2](../kanban-v2.md), AC-01 → AC-10 và BR-01 → BR-08. Không thực hiện P3-02, P3-03 hoặc P3-04.
- Trạng thái: **Done**, nghiệm thu 2026-10-04. Chỉ xác nhận regression V1 và hành vi V2 theo bằng chứng bên dưới; không kết luận QA preview, load/device, backup/restore hay exit gate Phase 3.
- Đã đọc AGENTS.md, ticket và PRD/plan liên quan; dependency Phase 2 V2-P2-04 cùng evidence đã hoàn tất.
- `pnpm install --frozen-lockfile`: pass. Không thêm package/dependency.

## Thay đổi phục vụ kiểm chứng

- Thử thách: start lock, membership fence và attempt insert cùng transaction Atlas; lỗi sau các write rollback cả ba. Start/publish/edit dùng điều kiện version và trạng thái khóa để stale request không ghi đè start hay thay đổi từ phiên khác. Tuần ISO không tồn tại (ví dụ week 53 trong năm 52 tuần) bị từ chối. Quyền teacher hiện hành tiếp tục lấy từ DB.
- Regression tests: fixture HTTP của `contract.test.mjs` xác thực route media bằng role từ profile DB; test lớp sửa mã lỗi mong đợi để phản ánh contract `CLASS_NOT_FOUND`; assertions thật cho resume, khóa đề, sửa bài, quá hạn, retry, điểm/streak và history. Media integration kiểm tra byte audio thật, Range và membership/audio permission trên Atlas/Cloudinary.
- Foundation DB test xác nhận bảy collection startup hiện hành theo tên; thêm unique race, rollback/commit, additive indexes và TTL rejection. Cập nhật assertion stale cố định bốn collection.
- Không đổi PRD/plan/schema yêu cầu sản phẩm. Thay đổi ứng dụng tập trung ở CAS/transaction/range đúng các failure mode tìm được trong ticket.

## Ma trận AC

| AC | Test/evidence được nối với yêu cầu |
| --- | --- |
| AC-01 | `P1-06-auth-ui-evidence.json`, `webhooks.test.mjs`, `webhooks-db.test.mjs`, `profile.test.mjs`, `profile-db.test.mjs`, `guards-db.test.mjs`: Clerk development session/profile, webhook identity lifecycle, session cũ sau revoke/delete và lưu profile thật. Những luồng Google/password/email-verification không được phát lại trong ticket này. |
| AC-02 | `classes-contract.test.mjs`, `classes-db.test.mjs`, `student-lessons.test.mjs`, `media-contract.test.mjs`: join/pending/approved/leave/revoke, lớp khác, role và quyền nội dung private. |
| AC-03 | `teacher-authoring.test.mjs`, `lessons-contract.test.mjs`, `media-db.test.mjs`: draft/version/publish, upload teacher, audio thật và bảo vệ file private; audio fixture thật được nghe/Range đọc bytes. |
| AC-04 | `scoring-contract.test.mjs`, `practice-contract.test.mjs`, `practice-db.test.mjs`, `quiz-db.test.mjs`, `matching-db.test.mjs`: 17/20 = 85, feedback ngay, câu trả lời đầu tiên khóa điểm, quiz/matching lưu và reload. |
| AC-05 | `completion-contract.test.mjs`, `completion-db.test.mjs`: hai lượt luyện độc lập nhận thưởng, retry cùng operationKey không cộng trùng, lỗi giữa transaction rollback; đối chiếu ledger thật. |
| AC-06 | `streak-contract.test.mjs`, `streak-db.test.mjs`, `vietnam-time.js`: ngày VN, nhiều activity/ngày, bảo vệ/tuần và Chủ nhật–thứ Hai; kiểm index/dữ liệu trên Atlas. |
| AC-07 | `challenges-contract.test.mjs`, `attempts-contract.test.mjs`, `submission-contract.test.mjs`, `attempts-db.test.mjs`, `submission-db.test.mjs`: một lượt, resume, OCC, đủ/thiếu đáp án, deadline−1/đúng hạn/deadline, same-key replay; lỗi transaction và concurrent start trên replica set. |
| AC-08 | `leaderboard-contract.test.mjs`, `leaderboard-db.test.mjs` và evidence API/browser từ V2-P2-04: điểm raw, thời gian, đồng hạng 1-1-3, phân trang, trước/sau hạn, danh tính và membership hiện tại. |
| AC-09 | 8 web client tests (`audio-coordinator`, `challenges-api`, `practice-api`) và `P1-06-auth-ui-evidence.json` cho Clerk UI, độ rộng 320/390/1280, báo lỗi và đổi ngôn ngữ. Kiểm thử thiết bị ở đây gồm các bằng chứng lịch sử/desktop, không phải ma trận thiết bị preview mới. |
| AC-10 | `resume-history-db.test.mjs`, `practice-contract.test.mjs`, `student-lessons.test.mjs`, `teacher-authoring.test.mjs`, `webhooks-db.test.mjs`: dữ liệu còn sau reload, phân quyền lịch sử, audio bytes, retry và rollback; V2-P2-04 có lưu/reload/submit thật và kiểm delta XP. |

Các tên suite DB là test chạy thật trên Atlas replica set hoặc cụm Atlas đã cấu hình với database namespace ngẫu nhiên, rỗng lúc bắt đầu, có index tạo/kiểm và drop sau mỗi lượt. Mock contract test dùng để kiểm điều kiện HTTP/DTO; transaction/index race không được kết luận chỉ từ mock.

## Kết quả validation

- `pnpm install --frozen-lockfile`: pass.
- `pnpm -r typecheck`: pass; `pnpm -r build`: pass. API build chạy lại sau thay đổi cuối: pass.
- 12 backend contract suites: **133 pass, 0 fail, 0 skip**. Bao gồm classes, media/role, first-answer/scoring, XP/streak, history, deadline, submit/replay, publication/rank/privacy.
- 18 Atlas DB suites: **26 pass, 0 fail, 0 skip**. Gồm V1 practice/profile/classes/media/lessons/scoring/matching/streak/completion/history/webhook và V2 challenge/start/submission/leaderboard. Atlas start transaction test bổ sung rollback sau lock+attempt+membership fence, retry và hai start đồng thời: DB chỉ có một attempt, cùng ID/startedAt; fence tăng đúng một lần khi commit và về 0 sau rollback. [Evidence start/rollback/race](V2-P3-01-attempts-db-evidence.json); [evidence audio/membership thật](V2-P3-01-v1-media-db-evidence.json).
- Web client tests: **8 pass, 0 fail**.
- Coverage với `node --experimental-test-coverage --test --test-coverage-include='dist/**/*.js'` trên 12 API contract suites: **76.73% lines, 61.54% branches, 68.84% functions** trong các module `dist/**/*.js` được suite nạp. Đây là tổng quan phạm vi test, không phải ngưỡng đạt cho từng module; ticket không đặt ngưỡng coverage số riêng.
- Test foundation ban đầu bắt lỗi assertion cũ đòi 4 collections. Sau khi sửa thành danh sách bảy collection hiện hành, foundation Atlas suite pass **9/9**; toàn bộ 18 DB suite chạy lại sạch pass.
- Repeated DB suites tạo evidence lịch sử tự động; những file `docs/validation/P*-db-evidence.json` ngoài V2-P3-01 được phục hồi về trạng thái ban đầu để không cập nhật nghiệm thu ticket khác.

## File đã sửa và giới hạn

- API challenge: `challenges.service.ts`, `weekly-challenges.repository.ts`; HTTP/contracts `attempts-contract.test.mjs`, `challenges-contract.test.mjs`, `classes-contract.test.mjs`, `contract.test.mjs`, `database.test.mjs`.
- Atlas/regression suites: `attempts-db.test.mjs`, `media-db.test.mjs`, `media-contract.test.mjs`, `teacher-authoring.test.mjs`, `student-lessons.test.mjs`.
- Artifacts mới của ticket: [Atlas attempt evidence](V2-P3-01-attempts-db-evidence.json), [Atlas media evidence](V2-P3-01-v1-media-db-evidence.json). Các V2-P2-04 files trong workspace thuộc ticket dependency đã Done, được giữ nguyên.
- Giới hạn: AC-01 evidence kiểm session/profile/webhook và role; không replay OAuth Google, password reset hay email verification. AC-09 không chạy ma trận thiết bị/browser preview thật. Các giới hạn này được giữ rõ; P3-01 không tuyên bố hoàn thành các phép thử thuộc P3-02 hoặc production.
- Cleanup: test DB được drop; hai Cloudinary asset do media DB test sở hữu được xóa; không lưu token/secret hoặc tài khoản mới. Không còn test namespace/migration/provider resource do suite này tạo.
- Không còn blocker trong tiêu chí V2-P3-01. **Không tự khởi động V2-P3-02/03/04.**
