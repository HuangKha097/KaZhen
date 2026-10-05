# V2-P3-04 — Nghiệm thu preview V2 và gate phát hành

Ngày review cập nhật: **2026-10-05**, Asia/Saigon. **Trạng thái: Blocked — CHƯA ĐẠT, không Done.**

Đã cập nhật nghiệm thu, review privacy/race/time/UI/device/18A/restore và checklist production trong phạm vi V2-P3-04. **Gate preview và exit gate Phase 3 chưa đạt; chưa đủ điều kiện giao phát hành V2-P4-01.** Backup V2 đã đạt theo P3-03; blocker còn lại thuộc P3-02. Không triển khai hoặc sửa dependency, không deploy, chạy backup/restore, thay tier, sửa PRD/plan hoặc miễn mục tiêu.

## Nguồn và cách review

- Đã đọc `AGENTS.md`, ticket chính thức trong [kanban V2](../kanban-v2.md), [PRD](../prd.md) FR-11/14, BR-01 → BR-08 và AC-01 → AC-10.
- HOW: [plan](../plan.md) §7.2–7.5 và §10.4–10.9; [review D-03 → D-07](./v2-document-review.md).
- Dependency: [P3-01](./V2-P3-01-progress.md), [P3-02](./V2-P3-02-progress.md), [P3-03 đã Done](./V2-P3-03-progress.md).
- Đối chiếu raw [Atlas start/rollback/race](./V2-P3-01-attempts-db-evidence.json), [Atlas media](./V2-P3-01-v1-media-db-evidence.json), [workload sau sửa audio](./V2-P3-02-load-v2p302_mutpnyhw_eb2351.json), [phân vị mới](./V2-P3-02-performance-v2p302_mutpnyhw_eb2351.json), [autosave API](./V2-P3-02-autosave-preview-evidence.json), [resume trên alias](./V2-P3-02-resume-live-ui-evidence.json), [main restore drill](./V2-P3-03-actions-drill.json), [7 artifact đã xác thực](./V2-P3-03-final-retention-evidence.json) và [rollback deployment](./V2-P3-03-deployment-preservation.json).
- Đọc bằng chứng liên quan [P1-04](./V2-P1-04-progress.md), [P2-01](./V2-P2-01-progress.md), [P2-04](./V2-P2-04-progress.md); đọc test assertions submission/leaderboard và runner/workflow backup ở chế độ read-only.

Đây là review bằng chứng đã lưu, **không phải một lượt QA ứng dụng/device hoặc backup/restore mới**. Phân vị/sample count được tính lại từ raw để đối chiếu summary. Thử đọc metadata GitHub mới trả HTTP 404 bằng phiên CLI hiện có; ghi [kết quả đọc provider](./V2-P3-04-backup-provider-review.json), không suy repository/artifact đã mất. PASS dưới đây chỉ áp dụng cho phạm vi test và môi trường được dẫn; không suy thành production hoặc PASS toàn gate. Không chạy lại suite có bằng chứng đủ. [Artifact review có hash nguồn và quyết định gate](./V2-P3-04-gate-evidence.json) ghi snapshot mới; [review ngày 2026-10-04](./V2-P3-04-review-2026-10-04.json) giữ nguyên để truy vết.

## Dependency và quyết định gate

| Điều kiện | Trạng thái thực tế | Quyết định |
| --- | --- | --- |
| V2-P3-01 | Done; regression V1, race/time/privacy V2 có test thực/Atlas replica set | Kế thừa kết quả trong giới hạn báo cáo |
| V2-P3-02 | **Blocked**; save/chấm vẫn vượt mục tiêu; thiếu device/4G/cold/Web Vitals/`playing`. Audio HTTP và autosave/resume đã có bản sửa/evidence | Chặn nghiệm thu P3-04 |
| V2-P3-03 | **Done**; main clean runner, 7 artifact, restore BSON/index/XP/rank và RPO/RTO có evidence thực | Gỡ blocker backup của review cũ, kế thừa kết quả đúng môi trường preview |
| Preview gate / Phase 3 | **CHƯA ĐẠT** | Giữ V2-P3-04 Blocked |
| Điều kiện production / V2-P4-01 | **CHƯA ĐỦ** | Không phát hành; V2-P4-01 giữ Backlog |

Người dùng báo chỉ có **iPhone/iOS 27.0/Safari/Viettel 4G**, chưa ghi model/major Safari và chưa có kết quả đầy đủ sau sửa lỗi. Sau báo PASS tổng quát, người dùng báo vé audio lỗi, reload mất đáp án và nút Resume bị che; không coi PASS tổng quát là nghiệm thu các lỗi này. Phản hồi gần nhất về Android và 30 người/4G: **“Chưa có thêm thiết bị/người QA”**. Lệnh giao P3-04 không miễn tiêu chí, thay ngưỡng hoặc phê duyệt nâng tier. Các phê duyệt secrets/merge/rollback của P3-03 chỉ áp dụng các thao tác đã nêu.

## AC-07 — từng điều kiện thử thách tuần

| Điều kiện bắt buộc | Kết quả review | Nguồn và giới hạn |
| --- | --- | --- |
| Một đề/lớp/tuần Việt Nam, lịch hợp lệ, câu riêng | **PASS phạm vi regression** | P3-01 challenge/index/week tests; P2-04 authoring/publish thật; chưa suy từ một fixture preview thành mọi dữ liệu production |
| Khóa bất biến sau start đầu | **PASS** | P3-01 Atlas rollback sau lock+attempt+membership fence; P2-04 PATCH/publish sau start bị chặn, deadline/version/questions không đổi |
| Đúng một lượt/học sinh, concurrent start | **PASS** | Raw P3-01 hai request trả cùng ID/startedAt và một document; P3-02 60 start cho 30 user, 30 attempt duy nhất |
| Sửa trước nộp, không feedback, resume không reset | **PASS sau sửa, phạm vi API/emulation đã test** | P3-02 tái hiện payload một câu ghi đè draft; f63d388 gửi full snapshot/serialized revision. API thật rapid edits và 409 merge giữ 3 câu/attempt/startedAt; IAB 390×844 trên alias giữ 3 lựa chọn sau reload/resume. Không suy thành Safari/4G thật |
| Nộp đủ 100%, dùng bộ cuối để chấm | **PASS** | P1-04/P3-01 submission tests; P3-02 28 nộp hợp lệ, 2 nộp thiếu bị từ chối, score raw 2/3 đúng lưu DB |
| Ghi nhận trước hạn, đúng/sau hạn từ chối | **PASS test boundary và preview warm** | P3-01 deadline−1/đúng deadline/sau deadline; P3-02 dùng deadline gốc của từng workload, start/save/submit trễ bị chặn. **Cold deadline chưa kiểm chứng** |
| Thưởng ngay 10 XP/streak, không thưởng bài bỏ dở | **PASS** | P3-02 28 submitted, 28 XP events tổng 280 XP, 28 dailyActivities; 2 chưa nộp không được thưởng |
| Replay/retry không trùng thưởng | **PASS phạm vi server và fault injection** | P3-01 submit race/rollback; P3-02 discard phản hồi sau server success rồi retry cùng key, XP delta 0. UI mất mạng vật lý/reconnect **Chưa kiểm chứng** |

Các assertions nghiệp vụ mới không phát hiện duplicate lượt/điểm/thưởng hoặc lộ kết quả trong phạm vi đã test. Lỗi mất đáp án đã được tái hiện và sửa, không bỏ qua báo lỗi operator; các phép thử thiết bị/tải/cold còn thiếu vẫn chặn gate. Atomic transaction rollback khác với rollback deployment ở §10.9.

Mâu thuẫn diễn đạt còn trong nguồn: snippet plan §10.5 dùng `now > deadline`, nhưng đoạn văn cùng mục và PRD BR-07/AC-07 yêu cầu đóng cổng ngay khi `now === deadline`. Evidence boundary P1-04/P3-01 ghi đúng deadline bị từ chối. Ghi nhận khác biệt snippet, không sửa PRD/plan hoặc dùng snippet để cho phép nộp đúng hạn trong review này; không coi đây là fail runtime mới.

## AC-08 — từng điều kiện công bố/bảng hạng

| Điều kiện bắt buộc | Kết quả review | Nguồn và giới hạn |
| --- | --- | --- |
| Trước hạn chỉ receipt/thời điểm công bố, không score/rank/đáp án | **PASS** | P3-01 DTO/publication; P2-04 API/browser và header tương lai không mở sớm; P3-02 30 response pending, không dữ liệu kết quả, `no-store` |
| Đúng/sau hạn công bố điểm và lời giải trong lớp | **PASS phạm vi đã test** | P3-01 boundary/publication, P2-04 API/browser chờ deadline gốc, P3-02 28 rows sau hạn; chưa kiểm backend cold |
| Raw score giảm dần, thời gian tăng dần kể cả gián đoạn | **PASS** | P2-01/P3-01 tests raw float cùng số hiển thị vẫn xếp khác; duration từ server; P3-02 đối chiếu timestamp DB |
| Đồng hạng 1,1,3 và rank toàn tập trước phân trang | **PASS phạm vi regression/browser đã lưu** | P2-01/P3-01 ranking/pagination assertions; P3-02 Edge hiển thị 1,1,3 |
| Chỉ approved hiện tại xuất hiện; revoke/leave mất quyền | **PASS** | P2-04 revoke giữa lượt/sau nộp/sau công bố và refetch xóa UI; reapprove/leave cập nhật bảng, không mất XP hợp lệ |
| Chỉ display name/score/time/rank, không email/Clerk ID/thông tin auth | **PASS** | P3-01/P2-04 privacy tests; P3-02 30 published responses không email/Clerk ID/answers. Không suy thành audit mọi cache/proxy ngoài các response đã kiểm |

## Regression V1 và privacy/race/time

| AC | Kết quả kế thừa |
| --- | --- |
| AC-01 | **PASS phạm vi session/profile/webhook/role** từ P3-01. Google/password recovery/email verification và inbox production **Chưa kiểm chứng mới** |
| AC-02 | **PASS** join/pending/approved/revoke/leave, lớp khác và student không có quyền teacher; P3-01 và P2-04 |
| AC-03 | **PASS chức năng regression và HTTP audio sau sửa**: 30/30 Range 206, 0 lỗi audio trong workload mới. `playing`/seek/expiry/auth trên thiết bị thật và dưới điều kiện 18A vẫn **Chưa kiểm chứng đầy đủ** |
| AC-04 | **PASS** first-answer/feedback ngay, điểm 17/20=85, quiz/matching lưu; P3-01 không đổi BR-01 |
| AC-05 | **PASS** hai lượt luyện độc lập +10/+10 XP, replay cùng lượt +0, rollback/retry; P3-01 |
| AC-06 | **PASS test ngày VN/tuần/protection/boundary** theo P3-01; không suy inbox/device từ test này |
| AC-09 | **CHƯA ĐẠT** toàn bộ ma trận preview. Edge teacher VI/EN và IAB 390×844/resume có evidence; báo cáo iPhone còn thiếu metadata/QA sau sửa. Chrome Android, hai major versions, auth/touch/keyboard/playback/seek/expiry đầy đủ còn thiếu |
| AC-10 | **PASS persistence/access/retry phạm vi regression và HTTP preview**; **Chưa kiểm chứng đầy đủ** mạng mất thực/cold/thiết bị khác trên preview mới |

P3-01 báo **133/133 backend contract tests**, **26/26 Atlas DB tests** trên 18 suites, **8/8 web client tests**, frozen install/typecheck/build đạt. P3-02 bản sửa f63d388 có **14/14 autosave/submission/API-client tests**, web typecheck/build đạt. Đây là kết quả ghi trong dependency, không báo đã rerun trong P3-04. [Tinh chỉnh card giao riêng ngày 2026-10-05](./card-redesign/README.md) có typecheck/build và preview local, chưa deploy; không dùng QA thị giác đó để PASS toàn bộ AC-09/18A hoặc nghiệm thu snapshot đang phục vụ.

P2-04 từng có 4 fail trên broad contract baseline; P3-01 đã sửa assertion contract/classes/foundation và chạy lại thành công. Giữ evidence lịch sử, dùng kết quả P3-01 mới cho regression. Privacy/race/time có assertion hành vi thật; không lấy mock transaction làm chứng minh Atlas hoặc 404 audio làm PASS.

## 18A, tải và UI/device

| Gate | Kết luận |
| --- | --- |
| 30 user/session thật | **PASS HTTP lab**: 30 real Clerk users/sessions, 400 HTTP samples, 30 attempt duy nhất, 28 nộp/280 XP. Không phải 30 browser/phone vật lý |
| Chấm/lưu p95 ≤1500ms | **FAIL lab / gate chưa đạt**: save n=30 p95 **1532,39069ms**; nộp/chấm đầu n=28 p95 **4852,32935ms**. Không trộn replay để hạ phân vị, không bỏ mẫu chậm |
| Audio p95 bắt đầu ≤2000ms | **PASS HTTP bytes**, 30/30 Range 206 và 0 lỗi audio sau sửa; **Chưa kiểm chứng** `playing`. Grant→101 bytes Range p95 3779,823135ms là phép đo khác, không thay event bắt đầu phát hoặc dùng để PASS ngưỡng 2s |
| LCP p75 ≤2500ms, INP ≤200ms, CLS ≤0,1 | **Chưa kiểm chứng** ở preview V2 theo điều kiện plan |
| 4G ổn định/warm, các browser hai major versions | Warm backend có workload; 4G, Chrome preview và bản major trước **Chưa kiểm chứng** |
| Android/iPhone thật, phone ≥360px | **CHƯA ĐẠT** ma trận thật. IAB 390×844 đã test autosave/resume/nộp và nút không bị navigation che; emulation không thay Android/Safari/4G. Báo cáo iPhone có metadata chưa đủ và chưa xác nhận lại toàn luồng sau sửa |
| Cold start đến học/lưu/nghe dùng được, deadline cold | **Chưa kiểm chứng**; không gọi latency đầu là cold nếu chưa chứng minh spin-down |

Workload mới có **400 samples, 0 lỗi ngoài dự kiến, 8 từ chối validation đúng**, `functionalPassed=true`; `thresholds18A.conditionsMet=false`. Hai kết luận khác nhau: assertions chức năng đạt trong HTTP lab, gate 18A chưa đạt. Raw failure cũ vẫn giữ: 5 audio 502, save 1711,50ms và chấm 4661,96ms; [review cũ](./V2-P3-04-review-2026-10-04.json) không bị đổi thành PASS. [DB-only diagnostic](./V2-P3-02-db-burst-muts086y_b334f7.json) không thay HTTP/browser/4G gate, không chứng minh nâng tier sẽ đạt. D-05/06 tiếp tục chặn gate.

## Backup/restore V2 — đạt theo evidence P3-03

PR #1 đã merge 7 file runner/workflow vào main 9162c81; checkout sạch/frozen install/API build, main run 37204317369 và daily tự nhiên 37233516776 PASS. P3-03 đã Done ngày 2026-10-05. Review lần này đối chiếu raw drill/retention, không chạy lại backup/restore hoặc sửa workflow.

| Tiêu chí P3-03 / plan 15A/19A | Kết luận |
| --- | --- |
| Checkout sạch chạy Actions thành công, run/artifact IDs đúng nguồn V2 | **PASS preview** — main 37204317369, daily schedule 37233516776, nguồn kazhen_dev |
| Artifact mã hóa chứa weeklychallenges/challengeattempts/đáp án riêng/XP, không lộ secret | **PASS** — AES-256-GCM/SHA256/canonical BSON; 7 artifact được download/xác thực độc lập, không plaintext answers/token |
| Restore records/types/indexes và challenge→attempt→XP, xếp hạng đúng | **PASS** — preview 20 collections/274 records/61 indexes; fixture 30 records/27 indexes, raw ranking 1-1-3, revoked bị loại, snapshot submit nhất quán |
| Replay sau restore không trùng XP | **PASS** — same-key retry sau restore/hạn không đổi XP/day/submittedAt/answers; unique/race từ chối trùng trong fixture schema |
| Có 7 bản thành công, bản mới ≤24h, RPO ≤24h / RTO ≤4h đo thực | **PASS tại phép đo đã lưu** — retention thực 7, snapshot mới nhất 2026-10-04T20:48:54.906Z; age 8,06h lúc 2026-10-05T04:52:39.252Z; RTO preview 24,140s, RPO drill 62,975s. Không coi schedule best-effort là SLA |
| Binary Cloudinary và identity Clerk | Ranh giới đã ghi trong runbook; dump Atlas chỉ chứa metadata/tham chiếu, không thay backup audio gốc hoặc danh tính Clerk |

Catalog preview được restore đúng thực trạng: weeklychallenges/challengeattempts chỉ có index `_id_`. Unique indexes/race được chứng minh trên fixture schema; điều này không xác nhận migration/index readiness của database đang phục vụ hoặc production. P3-03 không tự thêm index vào DB hoạt động. Freshness tính lại từ timestamp snapshot trong artifact gate chỉ là tuổi của bản đã xác thực trước đó; GitHub API hiện trả 404 nên **Chưa kiểm chứng lại** availability/retention hiện thời. Không phủ định nghiệm thu P3-03 hoặc suy 404 nghĩa backup đã mất.

## Checklist production — điều kiện chặn V2-P4-01

| Hạng mục cần xác minh | Bằng chứng hiện có / phần còn thiếu |
| --- | --- |
| Phiên bản đã nghiệm thu | Snapshot app ghi nhận: frontend f63d388, backend e95bc7b; P3-02 chưa qua gate. Main eaff0bc chứa merge backup/evidence; working tree còn QA/card edits chưa release. Cần release snapshot tái lập và được QA đúng snapshot |
| Deployment và domain | P3-03 ghi lúc 2026-10-05T05:02:58.192Z: Vercel 8GrKaQhW9 READY/Current Domains ka-zhen.vercel.app sau rollback về f63d388, Render e95bc7b LIVE. Đây là URL mặc định phục vụ preview; custom domain sở hữu/DNS/TLS production **Chưa kiểm chứng hiện tại** |
| Clerk | Instance runtime được chứng minh là **development**, không phải production/live keys. Instance production/issuer/authorized origins và tài khoản thật **Chưa kiểm chứng**; không chuyển user dev thành production bằng suy đoán |
| Atlas / cấu hình | Runtime preview chứng minh `kazhen_dev`, `NODE_ENV=preview`. Manifest cũ có `kazhen_prod` không chứng minh API production V2 đang dùng DB đó; collections/indexes/data/quyền production **Chưa kiểm chứng mới** |
| Email | Plan 8A chọn Clerk gửi auth, Resend chỉ tích hợp thử đến khi có domain xác minh. Signup/recovery/verification delivery thực trên production và quota **Chưa kiểm chứng**; không dùng tỷ lệ inbox >99% trong manifest cũ làm kết quả đo mới |
| Tier/quota/ngân sách | Evidence P3-02: Vercel Hobby, Render Free Singapore; Atlas Free/AWS Hong Kong/MongoDB 8.0.34 đã đọc dashboard 2026-10-04; Cloudinary Free credits 1,41/25 là snapshot 2026-10-03. P3-03 ghi GitHub existing Pro, usage có độ trễ/làm tròn, giữ trần bảo thủ của plan. Quota/quyền dùng/tải production **Chưa kiểm chứng mới**; không có phê duyệt nâng tier/overage |
| CORS/Clerk origins, secrets riêng | Phải xác minh với origin production thực; không công khai secrets. Preview config không chứng minh production tách dữ liệu/credentials đúng |
| Hành trình thực V1/V2 và 18A/device | Chưa đủ theo các bảng trên; chưa nghiệm thu với học sinh/học liệu production |
| Backup và rollback release | **Restore preview V2 đã PASS**; nguồn production/retention/freshness production và DR production **Chưa kiểm chứng**. Rollback alias frontend đã thực hiện theo phê duyệt; auto-promote đang tạm ngăn theo evidence P3-03. Cần quyết định promotion tiếp theo và kiểm tương thích/index/attempt/XP trước release |

Checklist đối chiếu plan và evidence có timestamp; chỉ thử đọc GitHub metadata trong P3-04, không đổi provider. Không dùng manifest P0-01 hoặc QA card local để ghi production đạt/phát sinh phí. Giữ ngân sách và mọi điều kiện production chưa được chứng minh.

## Điều kiện rollback và bảo toàn dữ liệu

Theo plan §10.9: nếu V2 lỗi lượt/điểm/thưởng/hạn/quyền hoặc rò dữ liệu, phương án là tắt entry Thử thách tuần hoặc ngừng routes V2, giữ vòng V1 và dữ liệu hiện có. Nếu tiếp tục lỗi audio/nộp/hiệu năng dưới tải, không mở rộng phát hành khi gate còn fail.

Trước rollback thực phải xác minh revision đích tương thích collections V1/V2 và media/guards hiện tại, bảo toàn attempts đã nộp/operation key/XP/dailyActivities, có backup nguồn đúng và đường khôi phục đã test. Không drop collection, xóa bài nộp hoặc cộng lại XP để sửa thứ hạng. Snapshot main cũ **không tự được coi là rollback an toàn**: P2-04/P3-01 đã sửa privacy/transaction, cần kiểm giữ các sửa đó khi chọn bản rollback.

Có evidence **Instant Rollback frontend** về f63d388/8GrKaQhW9, được người dùng phê duyệt rõ; Render vẫn e95bc7b, backup trên main tiếp tục active. Vercel tự deploy commit backup dù skip-unaffected enabled là sai lệch đã ghi nhận; không coi cờ skip là bảo đảm alias giữ nguyên. Chưa có drill tắt entry/routes V2 và đối chiếu attempts/XP trước/sau DR trên production. P3-04 không gỡ rollback, đổi deployment, tắt service hoặc thực hiện ticket phát hành.

## File thay đổi, validation và handoff

Chỉ cập nhật evidence/exit gate thuộc P3-04 trong `docs/kanban-v2.md`, progress/gate JSON P3-04; lưu review JSON cũ và kết quả provider read-only; thêm `.tools/v2-p304-review.mjs` để kiểm tài liệu, nguồn và phân vị. Tổng hợp lại 17 trạng thái hiện có là 13 Done/2 Blocked/2 Backlog; dòng tổng trước đó chưa tính P3-03 Done, đã sửa số đếm, không đổi trạng thái ticket khác. Giữ toàn bộ edits/artifacts dependency/card có trước; không sửa ứng dụng/test/workflow.

Validation P3-04 được chạy bằng `node .tools/v2-p304-review.mjs`: ticket/status/link, SHA-256 nguồn, phân vị recompute từ samples, identity/integrity, restore/ranking/cleanup và retention snapshot. Số nguồn/liên kết, snapshot age và kết quả chính xác nằm trong [gate JSON](./V2-P3-04-gate-evidence.json). `git diff --check` phải đạt. Không chạy lại tests ứng dụng hoặc workload có evidence đủ, không báo QA runtime mới.

Blocker cụ thể: **P3-02 save/chấm p95 vượt 1500ms; chưa có ma trận thiết bị thật/hai major versions, 30 browser/4G, `playing`, Web Vitals và cold start đầy đủ**. Backup không còn là blocker thiếu evidence. Production còn thiếu cấu hình/live keys/nguồn DB/email/domain/readiness/DR như checklist. Đã làm xong phần review độc lập, chưa hoàn tất ticket theo điều kiện Done.

Bước tiếp theo có thể giao riêng:

1. **Tiếp tục V2-P3-02** khi có thiết bị/4G và hướng khắc phục để bổ sung evidence các fail/thiếu; không tự miễn threshold. Nếu giải pháp ảnh hưởng kiến trúc/chi phí cần quyết định rõ của người dùng theo AGENTS.
2. **V2-P3-03 đã Done**. Khi cần review freshness/storage hiện thời, dùng phiên GitHub có quyền đọc repository; không chạy backup/restore để thay nghiệm thu dependency trong P3-04. Theo dõi nguồn preview riêng với production.
3. **Tiếp tục V2-P3-04** khi P3-02 có evidence đáp ứng tiêu chí; review các ô thay đổi, không lặp mọi suite đủ evidence. Chỉ khi gate preview đạt và đầu vào production đủ mới chuyển V2-P4-01 Ready.

Agent tiếp theo đọc handoff này, gate JSON và raw dependency trước khi tiếp tục. Giữ **V2-P3-04 Blocked**, Phase 3 **chưa đạt**; P3-01/P3-03 Done, P3-02 Blocked và P4 Backlog được giữ nguyên. Không tự bắt đầu ticket khác. Review lịch sử 2026-10-04 thiếu P3-03/5 audio errors đã được lưu riêng, không ghi đè raw failure thành PASS.
