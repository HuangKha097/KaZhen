# V3-P0-01 — Baseline V1/V2 và khoảng trống V3

Ngày kiểm tra: **2026-10-05**, Asia/Saigon. Trạng thái: **Done — chỉ baseline audit**. Phạm vi: nguồn sản phẩm/kỹ thuật, commit, manifest môi trường, schema/auth/reward/media/backup và ma trận đã biết/chưa kiểm chứng. Không triển khai V3, sửa dependency V2, migration, tạo fixture, backup mới hoặc deploy.

## Nguồn và dependency

Đã đọc [AGENTS](../../AGENTS.md), [ticket V3](../kanban-v3.md), [PRD](../prd.md) §3.3/7.3, BR-03/04/06, V3-AC-06/07/08; [plan](../plan.md) §2.1, §3–5, §7.4/7.5, §10.5/10.9 và §11; [research](../research.md) 19C/21C/31A; [thiết kế V3 đề xuất](../v3-design.md). Research không thay stack trong plan.

Dependency đã đối chiếu: [V2-P3-01](./V2-P3-01-progress.md), [P3-02](./V2-P3-02-progress.md), [P3-03](./V2-P3-03-progress.md), [P3-04](./V2-P3-04-progress.md), [P4-01](./V2-P4-01-progress.md), [P4-02](./V2-P4-02-progress.md). [Audit trước](./v2-audit-v3-preparation-2026-10-05.md) là lịch sử; trạng thái/commit cũ không được diễn giải thành trạng thái mới. [Manifest máy đọc](./V3-P0-01-baseline-evidence.json) lưu timestamp, catalog/index thật, nguồn SHA-256 và kiểm tra bảo toàn phạm vi.

## Mốc tham chiếu và freeze

- Git local `main`, remote `refs/heads/main` và tag `deploy/2026-10-05-main-04d07b8` cùng SHA **04d07b8a34d63365307e1d6262d5d9647edd55d9**, tree **8f53c9f37e7580a894c876259fa8f0514c9ff4b8**. Đọc remote mới bằng `git ls-remote`; không push/fetch/merge. App/config/runner/workflow trong workspace không khác HEAD khi audit.
- Đây là **snapshot tham chiếu triển khai/design của V3**, đã được người dùng yêu cầu tích hợp/deploy trong công việc trước. Không có release V2 đã nghiệm thu đầy đủ. Mốc release được phép rollout chính thức vẫn **chưa xác lập**, do bốn ticket V2 Blocked.
- Freeze của baseline là commit/tree và hashes nguồn trong artifact; thay đổi baseline sau này phải ghi snapshot mới và đánh giá regression. Không khóa một chính sách V3 mới trong audit. PRD §7.3 và design 0.1 vẫn dự thảo; **D01–D08 chưa được duyệt**. Code/migration phụ thuộc giữ gate P0. Không cần quyết định đổi stack, tier hoặc luật sản phẩm để hoàn thành audit này.
- Các file deployment/P1 preflight đã có trước audit được giữ nguyên, kể cả phần chưa commit. Hash chúng được kiểm tra trước/sau; baseline app không bao gồm việc tuyên bố các preflight đã triển khai.

## Manifest môi trường và độ chắc chắn

| Thành phần | Đã biết / bằng chứng | Chưa kiểm chứng / giới hạn |
| --- | --- | --- |
| Frontend | [Deployment trước](./deployment-main-2026-10-05.json), kiểm lúc 08:55 UTC: Vercel `dpl_DvC1ApNo5qWPj7Juq7fKXZ92xsLb`, main/04d07b8, Ready/Production Current, [ka-zhen.vercel.app](https://ka-zhen.vercel.app) | Browser provider hiện không kết nối được; không xác minh lại Current alias/commit bằng dashboard trong P0-01. HTTP mới 200 không tự chứng minh SHA đang phục vụ |
| Backend | Cùng artifact: Render `srv-dav0hnfpn0mc739hdqpg`, deployment `dep-db1m9f5g1s2s73as6s30`, main/04d07b8, Live, Node 24.21.0/pnpm 12.6.0; [API](https://kazhen-api.onrender.com/api/v1/health) | Provider state kế thừa có timestamp. Probe mới xác nhận hoạt động, không chứng minh effective env/commit bằng endpoint health |
| Runtime/dependencies | packageManager 12.6.0; Next 16.3.6, React 19.3.0, Nest 12.1.1, Mongoose 9.10.2, Clerk Next 7.9.7/backend 3.20.1, Cloudinary 2.11.0, Tailwind 4.3.3, TS 6.0.3 trong package/lock hiện có | Node dùng chạy probe/catalog là bundled **24.19.0**, khác baseline local/Render **24.21.0** trong plan. Chưa chạy lại full install/build/tests bằng đúng 24.21.0 trong P0-01; không sửa baseline phiên bản |
| DB preview | Đọc trực tiếp catalog/index bằng kết nối local đã cấu hình, namespace **kazhen_dev**, 20 collections; không đọc records học sinh. Backup P3-03 cũng dùng namespace này | Không lấy local URI hoặc blueprint làm bằng chứng API đang dùng namespace nào. Effective DB của deployment mới/DB production/quyền production chưa kiểm chứng mới |
| Atlas resource | P3-02 đã quan sát Cluster0/Free/MongoDB 8.0.34/AWS Hong Kong ngày 2026-10-04 | Tier/version/region/quota hiện thời chưa đọc lại. Region Singapore trong blueprint Render là hosting backend, không chứng minh Atlas cùng region; không suy nâng tier sẽ đạt p95 |
| Clerk | HTML frontend mới chứa host public `fleet-urchin-2503.clerk.accounts.dev`; cấu hình local backend có secret development (chỉ ghi loại/presence). P3-01 có session/profile/webhook/role evidence | Không lưu key/token; hostname không thay auth E2E. Live instance/issuer/origins/key pair, Google/recovery/verification/inbox production chưa kiểm chứng |
| Media | Schema/service và P3-01/P3-02 xác nhận Cloudinary audio `video/authenticated`, MP3 delivery nội bộ, grant/Range và quyền học liệu | Không upload/xóa file hoặc gọi quota provider trong audit. Audio/image/thumbnail bài nộp V3, codec ghi âm thật, owner/current teacher và binary recovery chưa kiểm chứng |
| Email | Local Resend key có cấu hình; plan dùng Clerk cho auth development/preview | Presence không chứng minh domain xác minh, gửi/inbox/quota production; không gửi email |
| Backup | Workflow trên main còn daily 18:00 UTC, monthly drill 19:00 UTC ngày 1, preview kazhen_dev, giữ 7 snapshots thành công; P3-03 có clean runner/restore thật | Không download/restore/dispatch lại. Availability/freshness/retention hiện thời và nguồn production chưa kiểm chứng mới; BSON không chứa backup binary Cloudinary/identity Clerk |
| Production/handoff | Hosting frontend nhãn Production, API đáp ứng; đầu mối vận hành đã được người dùng đổi sang **giáo viên** | Nhãn hosting không đồng nghĩa production acceptance. QA đủ AC, nguồn dữ liệu/Clerk production/backup đúng nguồn, rollback giữ bài nộp và giáo viên thực hành/ký nhận còn thiếu |

Cấu hình local chỉ ghi tên namespace, loại Clerk và boolean presence. `NODE_ENV` local không đặt; `render.yaml` khai báo preview/kazhen_dev là cấu hình repository, không thay quan sát effective env. Không lưu connection string, credential, grant, nội dung bài làm hoặc dữ liệu danh tính.

## Đối chiếu code và catalog thực

| Ranh giới | Thực trạng | Khoảng trống V3 / gate |
| --- | --- | --- |
| Schema/version | Activity là quiz/matching có đáp án cố định; chưa có module/model/route bài mở, rubric, assessment hoặc upload intent V3 trong source. Foundation bootstrap quản lý bảy model User/Class/Membership/WebhookReceipt/Lesson/LessonVersion/Activity | Assignment/Submission/Assessment/version snapshot trong design là đề xuất. P0-02 chốt placement/state/policy; P1-01 chỉ triển khai khi Exit P0 đạt |
| V2 indexes | Catalog mới của **weeklychallenges/challengeattempts chỉ `_id_`**. Schema khai báo unique class/week/year và challenge/user, nhưng `autoIndex:false`; hai model không thuộc foundation bootstrap | Khai báo schema/unique race ở fixture không chứng minh indexes preview/production. Giữ khoảng trống migration/index readiness V2; không tạo index, deduplicate hoặc sửa ticket V2 |
| Catalog khác | Có cả `xpEvents/xpevents`, `dailyActivities/dailyactivities`, `streakProtections/streakprotections`, `classmemberships/memberships`. Unique ledger/day hiện có trên tên collection tương ứng; grant có TTL expiresAt | Không gộp/xóa legacy collection hoặc suy source nào đang được mọi deployment đọc. Backup phải giữ tên phân biệt hoa/thường. TTL grant không cho phép TTL xóa bài nộp V3 trước D07 |
| Auth/quyền | AuthGuard verify Clerk token/sub, azp khi có, profile deleted bị chặn. OwnershipGuard kiểm client identity; `allowTeacher` chỉ kiểm role. Class/service kiểm chủ lớp và membership hiện tại | Role teacher đơn lẻ không chứng minh quyền chấm/xem bài của lớp khác. Owner/current teacher/history sau rời lớp và TOCTOU phải chốt P0-02, chứng minh P1-02/P3-03 |
| Transaction/retry | Transaction snapshot/majority; callback có thể retry, không HTTP/email trong transaction. V2 có OCC/membership fence, fingerprint/receipt để chống ghi/thưởng trùng | Chưa có transaction valid-submit/streak V3. Không gọi upload/email trong callback; snapshot/revision/resubmit theo D02/03/05, không kế thừa một lượt V2 cho bài mở |
| Streak/XP | DailyActivity unique user/localDate; BR-03 ngày Việt Nam. XpEvent chỉ practice_completion/challenge_completion, attemptId và amount mặc định 10 | Valid submit đã commit tính streak ngay theo BR-03; nháp/chấm/regrade không tạo activity lại. **D08 chưa chọn** nên không thêm event/mức/thời điểm XP V3. Không đưa điểm rubric vào leaderboard |
| Media/privacy | Upload học liệu teacher-only; scope public/class. `checkUserAccess` cho approved classmates đọc học liệu class; grant/stream kiểm quyền hiện hành. Cleanup chỉ nhận refs lesson version/activity/challenge | Không dùng scope class cho bài nộp cá nhân. Thiếu student intent/confirm, trusted file metadata, image/thumbnail privacy, owner/current teacher, refs/backup holds và cleanup race. Limits học liệu không tự thành limits bài nộp; chờ D06/D07 và spike P0-03 |
| Backup/restore | Backup core snapshot records/catalog, canonical BSON/gzip/AES-GCM/SHA256, giữ indexes/options; restore namespace rỗng cách ly có opt-in. P3-03 đã chứng minh replay/XP/rank sau restore | Metadata/refs không thay binary/identity recovery. Recovery bài nói/ảnh, retention/quota/orphan/backup hold cần D07 và evidence P4-03 trước release |

Nguồn code cụ thể được hash trong JSON: foundation models/index service, schema V2, auth/ownership/classes, transaction/operations, media controller/service/schema, daily activity/XP và backup core/workflow. Không lấy mock transaction hoặc một HTTP 200 làm ground truth index/privacy/reward.

## Kế thừa V2 và các gate giữ nguyên

| Dependency | Kết luận đã lưu | Giới hạn vẫn giữ |
| --- | --- | --- |
| P3-01 Done | 133 backend contract tests, 26 Atlas DB tests trong 18 suites, 8 web tests; regression/race/rollback/privacy | Không replay full OAuth/recovery/email/device production trong audit này |
| P3-02 Blocked | Workload 400 HTTP samples/0 lỗi ngoài dự kiến, 30 Clerk users, audio 30/30 Range 206; bản sửa audio/draft/resume có evidence | Save p95 **1532.39069 ms**, first submit p95 **4852.32935 ms**, vượt **1500 ms**. Không trộn replay/outlier để PASS. 30 sessions HTTP không phải 30 người/browser/4G |
| P3-03 Done | Preview restore 20 collections/274 records/61 indexes, fixture 30 records/27 indexes; 7 artifacts xác thực tại 04:52 UTC, RTO 24.140s, RPO drill 62.975s | Tuổi snapshot 8.06h chỉ tại phép đo cũ; không tuyên bố freshness hiện thời. Không phải production/binary/Clerk DR |
| P3-04 Blocked | Review AC/regression/backup trong giới hạn evidence | Preview/Phase 3 chưa đạt do P3-02; không miễn gate |
| P4-01 Blocked | Preflight production đã ghi đầu vào thiếu | Release QA, DB/index/Clerk production, domain/email/quota, backup và rollback đúng nguồn chưa đạt |
| P4-02 Blocked | Cẩm nang/checklist và vai trò giáo viên đã chuẩn bị | Chưa giáo viên thực hành/ký nhận, dependency production còn Blocked |

V2 vẫn **13 Done / 4 Blocked**. Người dùng hiện chỉ báo iPhone/iOS 27.0/Safari/Viettel 4G, thiếu model/browser metadata/full luồng sau sửa; chưa có Android hoặc 30 người QA. Còn thiếu hai major versions theo plan, Chrome/Edge desktop đủ matrix, `playing` p95≤2000ms, LCP p75≤2500ms, INP≤200ms, CLS≤0.1, mạng mất/retry vật lý và cold start riêng. Không gọi probe 348ms là phép thử cold/warm hoặc p95 của workload.

[Audit regression trước](./v2-audit-v3-preparation-2026-10-05.json) có build/typecheck đạt, web 17 pass; API 222 entries gồm **220 pass/2 fail** do fixture tuần 40 cố định khi ngày thực sang tuần 41. Diagnostic clock tuần 40 đạt 14/14 không thay broad failure. Giữ lỗi này như gap test baseline, không sửa test/API ngoài ticket. Plan §10.5 hiện dùng `now >= deadline`, phù hợp PRD/runtime boundary; nhận xét snippet cũ trong P3-04 là lịch sử đã được audit tài liệu trước cập nhật.

## Validation và điều kiện Done

- Fresh read-only probe: **8/8 PASS** health, CORS allowlist/preflight/không cho origin ngoài danh sách, lessons API, web root/sign-in/teacher. Endpoint teacher 200 không xác nhận authorization E2E; lessons response không chứng minh namespace production.
- Fresh remote SHA/tag khớp local; đọc catalog/index thực **20 collections** bằng pool 1, đóng kết nối; không tạo namespace, không đọc/export records, không upload hoặc cần cleanup tài nguyên.
- Public HTML auth hostname và hash có timestamp; trạng thái provider mới không kiểm được do browser không khả dụng, đã ghi giới hạn thay vì PASS giả.
- Kiểm JSON, local Markdown links, 23 ticket unique/tổng trạng thái; hàng của 22 ticket khác giữ nguyên so snapshot trước audit. Kiểm hashes toàn bộ file đã có, V2 board/PRD/plan/research/AGENTS/app không đổi; `git diff --check` đạt. Kết quả cụ thể trong JSON.
- Chỉ thay `docs/kanban-v3.md` (P0-01 và tổng trạng thái/ghi chú tương ứng), tạo progress này và baseline JSON. Không rerun suite có fixture/write DB, install/build hoặc publish; không coi kiểm tài liệu là QA V3 PASS.

| Điều kiện ticket | Kết luận |
| --- | --- |
| Đọc nguồn và sáu dependency | Đạt; nguồn/giới hạn/hash truy vết |
| Manifest commit/DB/Clerk/media/deployment | Đạt; phân biệt fresh/local/kế thừa/chưa kiểm chứng |
| Đối chiếu schema/auth/reward/backup thật | Đạt; source và catalog DB mới, runtime dependency có phạm vi |
| Matrix đã biết/chưa kiểm chứng, giữ V2/device/30 người/production | Đạt; không thay ticket hoặc miễn gate |
| Release baseline/freeze/decision | Đạt audit: snapshot tham chiếu 04d07b8; release acceptance chưa xác lập, D01–D08/implementation tiếp tục chờ P0-02/03; không quyết định thay thiết kế trong P0-01 |
| Không chứa secrets, scope/validation | Đạt; không lưu credential/session/bài làm, bảo toàn file ngoài scope |

Ticket audit không còn validation bắt buộc thiếu; các mục chưa kiểm chứng được ghi đúng yêu cầu matrix, không biến thành PASS triển khai. **Exit P0 chưa đạt**, P0-02/P0-03 chưa Done, P1-01/02/03 giữ Blocked và chưa chuyển Phase 2.

## Bước tiếp theo khi được giao riêng

V3-P0-02 cần người dùng chốt D01–D08, placement và quyền lịch sử sau rời lớp; chốt đầu vào D06/D07 cho spike P0-03 trước numeric limits cuối cùng. Chỉ sau Exit P0 mới thực thi P1. Thiếu QA thật/hiệu năng/production V2 tiếp tục chặn release, không chặn việc hoàn thành chính audit baseline này. Không tự bắt đầu ticket tiếp theo.
