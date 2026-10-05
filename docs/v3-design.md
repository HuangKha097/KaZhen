# V3 — Thiết kế bài nói/viết, nộp bài và giáo viên chấm rubric

Ngày lập: 2026-10-05, giờ Việt Nam. Trạng thái: **thiết kế đề xuất, chưa triển khai/chưa nghiệm thu**.

Nguồn WHAT: [PRD](./prd.md), BR-03/04/05/06 và mục V3. Nguồn lịch sử: [research](./research.md), lựa chọn 19C/21C/31A. Nguồn stack/HOW: [plan](./plan.md). Điều phối: [kanban V3](./kanban-v3.md). Thiết kế này không đổi luật V1/V2 hoặc chứng nhận V2 đã hoàn thành.

## 1. Phạm vi và độ chắc chắn

| Nhóm | Đã xác nhận / kế thừa | Chưa xác nhận |
| --- | --- | --- |
| Nói | Người dùng xác nhận ghi âm trên web **hoặc** upload; giáo viên chấm rubric và phản hồi | MIME thực hỗ trợ, thời lượng/bytes, rubric cụ thể, nộp lại |
| Viết | Research 21C: gõ chữ Hán hoặc gửi ảnh viết tay; giáo viên chấm | Số ảnh, cách kết hợp text/ảnh, độ dài, rubric |
| Streak | BR-03: nộp hợp lệ và lưu thành công tính hoạt động ngày ngay, không chờ điểm | Tiêu chí hợp lệ phải chốt; XP bài mở chưa có mức/thời điểm |
| Điểm | Research: điểm tổng thang 100 từ rubric giáo viên, trạng thái chưa chấm rõ ràng | Tiêu chí, trọng số, công thức, làm tròn, sửa điểm/công bố |
| Quyền (đề xuất chờ duyệt) | Đề xuất bài nộp riêng cho chủ sở hữu và giáo viên có quyền hiện tại; chưa là BR đã xác nhận | P0-02 phải duyệt policy và quyền lịch sử sau đổi/rời lớp cùng PRD |
| Stack | Next.js/Tailwind, NestJS, MongoDB Atlas, Clerk, Cloudinary, Resend, Vercel/Render, pnpm, REST `/api/v1` | Runtime recording/private-upload/restore binary V3 chưa kiểm chứng |

V3 không gồm AI chấm/nhận dạng chữ viết, giám sát, TTS, OTP login, import, trò chơi mới, bảng hạng liên lớp, thưởng thứ hạng hoặc chuyển provider. Điểm nói/viết không tham gia Weekly Challenge/Leaderboard V2. Không dùng tỷ lệ câu trắc nghiệm đúng để chấm bài mở.

V2 còn blocker hiệu năng/device/production; người dùng chưa có 30 người QA thật. Lập tài liệu V3 được giao riêng; không xem thiếu QA là miễn gate, không tự triển khai V3 hoặc sửa dependency V2.

## 2. Quyết định phải chốt trước code phụ thuộc

Các lựa chọn sau là câu hỏi, **chưa có lựa chọn mặc định được phê duyệt**. Mọi quyết định ghi ngày/người xác nhận, sửa PRD trước plan/board; quyết định kỹ thuật không tự đổi BR.

| ID | Cần quyết định | Lựa chọn để người dùng cân nhắc | Gate bị chặn |
| --- | --- | --- | --- |
| D01 | Rubric, tiêu chí/mức điểm/trọng số, công thức chuẩn hóa và làm tròn | Chung theo kỹ năng hoặc tùy hoạt động; trọng số đều hoặc khai báo | Publish rubric, chấm điểm, V3-AC-01/05 |
| D02 | Bài nộp hợp lệ, nội dung bắt buộc và text/ảnh có thể kết hợp không | Chọn một phương thức hoặc cho kết hợp; yêu cầu độ dài/độ rõ cụ thể | Validation/submit/streak, V3-AC-03/04/07 |
| D03 | Có nộp lại không, ai mở lại, trước/sau chấm; revision nào được chấm | Một lần hoặc nhiều revision với điều kiện; chưa chọn số lần | State machine, unique indexes, retry, lịch sử |
| D04 | Sửa điểm, audit, công bố điểm/feedback cho học sinh | Công bố ngay sau chấm hoặc giáo viên công bố riêng; regrade có revision | Assessment và DTO hiển thị, V3-AC-05/06 |
| D05 | Lịch mở/đóng, nộp muộn, sửa lịch sau có bài nộp | Không hạn hoặc hạn theo activity; trước/đúng/sau hạn phải có luật | Server clock, publish/submit, V3-AC-01/04 |
| D06 | Allowlist MIME, dung lượng/thời lượng, số file/ảnh/độ dài text | Chọn sau spike codec và quota thực; không ghi số suy đoán | Recorder/upload/submit validation, V3-AC-02/03 |
| D07 | Giữ/xóa media, bản nháp, lịch sử; quota và backup file | Thời hạn theo chính sách được xác nhận, backup binary hay cơ chế recovery được kiểm chứng | Cleanup/restore/RPO-RTO/release, V3-AC-06/08 |
| D08 | XP bài mở: có hay không, mức, thời điểm và khóa chống trùng | Không XP hoặc XP lúc nộp/chấm theo BR mới đã duyệt | Reward design/V3-AC-07; không mặc định 10 XP |

Không công bố SLA chấm bài khi chưa có cam kết. Không gắn TTL xóa dữ liệu học sinh trước D07. Mất quyền lớp phải chặn truy cập nội dung lớp ngay; quyền truy cập bản lịch sử riêng của học sinh sau rời lớp cần được đặc tả, không suy diễn thành quyền xem đề/media lớp.

## 3. Baseline code và ranh giới module

Đã đọc code hiện có, không có module nộp bài mở/assessment V3:

- [media.controller.ts](../apps/api/src/media/media.controller.ts): upload hiện yêu cầu role teacher, `fileBase64`; quyền tài sản `public/class` dành cho học liệu, không đủ cho bài nộp cá nhân.
- [media-asset.schema.ts](../apps/api/src/media/schemas/media-asset.schema.ts): định dạng mp3/wav/m4a và scope public/class; không được gắn ảnh bài nộp vào schema này như thể đã hỗ trợ.
- [transaction.service.ts](../apps/api/src/database/transaction.service.ts): transaction snapshot/majority, callback có thể retry, không chạy HTTP/email side effect bên trong.
- [daily-activity.schema.ts](../apps/api/src/progress/schemas/daily-activity.schema.ts): unique `(userId, localDate)`; có thể dùng cơ chế hoạt động ngày hiện có sau submit hợp lệ.
- [xp-event.schema.ts](../apps/api/src/progress/schemas/xp-event.schema.ts): `eventType` hiện chỉ practice/challenge, tham chiếu `attemptId`, amount default 10. Không gọi schema này để cấp XP V3 khi D08 chưa chốt.
- [backup-core.mjs](../.tools/backup-core.mjs): backup BSON/database; không chứng minh sao lưu Cloudinary binary hoặc Clerk identities.

**Đề xuất HOW:** module bài mở riêng trong `apps/api/src` và các màn web tương ứng khi ticket được giao. Tái dùng auth, membership repositories, transaction và lịch Việt Nam sau kiểm chứng contract. Không nối submission vào `challengeattempts`, không đổi scoring/reward/leaderboard V2. Tên module/collections/API dưới đây là **đề xuất, chưa tồn tại**.

## 4. Mô hình dữ liệu đề xuất

### 4.1. Hoạt động và rubric có phiên bản

| Collection đề xuất | Dữ liệu | Ràng buộc đề xuất |
| --- | --- | --- |
| `openActivities` | `_id`, `classId`, `teacherId`, `kind` speaking/writing, draft/published/archived, `currentVersionId`, `revision`, timestamps | ID nội bộ; publish cần role+ownership hiện tại; sửa nháp bằng OCC |
| `openActivityVersions` | `activityId`, `version`, instruction VI/EN, method policy, rubric snapshot, lịch nếu D05, policy D02/D03/D06/D08 đã duyệt | Unique `(activityId, version)`; published version bất biến; không rewrite version đã có submission |
| Rubric snapshot | criterion ID ổn định, label, mô tả mức đạt, maximum, weight, công thức/rounding version | Validate hữu hạn, không âm, tổng trọng số hợp lệ theo D01; không chỉ lưu rubric pointer |

Liên kết với lesson/class là quyết định placement phải ghi ở baseline V3-P0-02; đề xuất hoạt động lớp có thể liên kết học liệu bằng ID/version. Không chọn cách gắn bắt buộc khi PRD chưa quy định. Thay đề/rubric cần version mới, bài đang làm giữ version đã pin. Chính sách có cho bắt đầu phiên bản mới và chuyển bản nháp phải chốt; không tự di chuyển câu trả lời.

### 4.2. Draft và bài nộp bất biến

| Collection đề xuất | Dữ liệu | Ràng buộc đề xuất |
| --- | --- | --- |
| `openSubmissionDrafts` | `activityVersionId`, `activityId`, `classId`, `userId`, `revision`, `text`, danh sách asset IDs sẵn sàng, thời điểm save server | OCC; unique slot theo D03; draft không được tính streak/XP |
| `openSubmissions` | `submissionId`, activity/version/user/class, `submissionRevision`, snapshot nội dung+rubric/policy, `submittedAt`, idempotency request hash/receipt, media metadata/checksum | Immutable nội dung sau commit; retry cùng request trả cùng receipt; khóa revision theo D03 |
| `openSubmissionHeads` | activity/user, con trỏ draft/submitted/assessment hiện tại, revision | Đề xuất chỉ khi D03 cần nhiều revision; tránh mutable history, unique `(activityId, userId)` |
| `openAssessments` | submission ID/revision, rubric snapshot checksum, criterion scores, feedback, total raw/display, teacherId, assessment revision, publication metadata | Assessment revision audit; unique `(submissionId, assessmentRevision)`; formula version server |
| `openMediaIntents` | owner, draft/version/class, purpose audio/image, issued/confirmed/failed, reserved bytes, expiry, random public ID, provider metadata | Intent không phải quyền đọc; unique intentId/provider publicId; expiry không tự xóa referenced assets |
| `openSubmissionAssets` | owner, class, intent/submission refs, resource type, authenticated delivery type, format/bytes/duration/width/height/checksum, pending/ready/failed/deleting | Unique provider ID; nội dung cá nhân, không public/class-wide; liên kết chéo owner bị từ chối |

Đề xuất indexes danh sách: teacher queue `(classId, submittedAt, _id)`; student history `(userId, submittedAt, _id)`; draft `(userId, activityVersionId)`; asset orphan `(status, updatedAt)` có kiểm tra reference. Chiều và unique keys phụ thuộc D03/permission query, phải EXPLAIN trên dữ liệu thực; indexes không được coi tồn tại chỉ vì có trong schema. Không dùng TTL cho bài nộp, assessment hoặc media trước D07.

### 4.3. Transaction và race

Submit nhận `expectedRevision`, `idempotencyKey`, content hash; đọc quyền/version/policy hiện tại, xác nhận tất cả media ready và của owner, kiểm tra nội dung theo D02. Trong một transaction: chốt snapshot, ghi receipt duy nhất, ghi hoạt động ngày qua cơ chế hiện có; cập nhật draft/head nếu được chốt. Sau commit mới báo thành công. Session/repository mọi thao tác transaction phải dùng cùng session, callback retry không upload/send mail.

- Hai tab sửa: compare-and-swap revision; 409 trả revision hiện tại/metadata conflict, không âm thầm overwrite cả nội dung. UI giữ local edits và hướng dẫn merge.
- Submit retry do mất response: cùng key + cùng payload trả receipt cũ; cùng key payload khác trả conflict. Không tạo submission/streak event lần hai.
- Thu hồi membership đồng thời submit/grant: cần fence/version hoặc conditional write với membership hiện tại trong transaction; đọc kiểm tra trước transaction đơn thuần không đủ ngăn TOCTOU. Chọn thiết kế sau spike race.
- Deadline nếu có: server clock và mốc từ version policy; test trước/đúng/sau hạn theo D05. Không dùng clock client, không kế thừa luật một lượt Weekly Challenge sang bài mở.
- Chấm/regrade không ghi lại hoạt động ngày: streak chỉ từ valid submit. XP khi chấm lần đầu chỉ áp dụng nếu D08 chọn thời điểm đó; regrade/retry không thưởng trùng. Nếu D08 cho XP: đề xuất source discriminator/id duy nhất và migration tương thích, không nhét submission vào `attemptId` không có contract. Key phải chặn trùng cả retry và regrade theo luật đã duyệt.

## 5. Media riêng tư và ghi âm web

### 5.1. Lifecycle upload đề xuất

1. Học sinh tạo/resume draft có quyền; backend reserve upload intent gắn owner/draft/version, allowlist và quota đã duyệt.
2. Backend cấp upload signature hạn chế đúng tài sản/purpose/type; client upload bằng giao thức được spike xác minh. Không cấp secret Cloudinary hoặc chữ ký cho public delivery tùy ý.
3. Confirm trên backend đọc metadata đáng tin từ provider/decoder: actual format/resource type/bytes/duration/dimensions; không tin extension, client MIME hoặc client duration.
4. Liên kết asset ready với đúng draft và owner bằng OCC; học sinh preview qua authenticated gateway. Retry confirm phải idempotent, không tính quota đôi.
5. Submit chỉ dùng asset ready có reference hợp lệ. Failed/pending/expired intent không được coi là bài đã nộp.
6. Cleanup đề xuất có grace period theo D07, đọc lại refs/backup holds, đánh dấu deleting có fence rồi xóa; race confirm/submit với cleanup phải chứng minh không mất binary đã tham chiếu. Xóa provider ngoài transaction và reconcile lỗi/retry, không blind-delete theo prefix.

Cloudinary xếp audio vào `resource_type=video`; delivery type `authenticated` bảo vệ cả original và derived. Đây là đặc tả provider, **chưa chứng minh cấu hình ứng dụng V3 đúng**. [Cloudinary upload parameters](https://cloudinary.com/documentation/upload_parameters).

Backend gateway kiểm tra authenticated owner hoặc giáo viên có quyền hiện tại mỗi lần cấp/renew/stream; không cấp cho classmates chỉ vì membership approved. Signed URL/grant không được log/serialize công khai, trả `Cache-Control: no-store`, Range audio khi phù hợp; revoke phải được kiểm chứng với vé đã cấp. Không có URL Cloudinary công khai trong DTO học sinh/teacher list. Thumbnail ảnh cũng phải private; tránh request IP/assetId đoán được. CORS/CSRF theo auth baseline; rate limiting/quota được chốt và đo, không thêm provider scan khi chưa được giao.

### 5.2. Recorder UI

`getUserMedia()` yêu cầu secure context và quyền microphone; phải xử lý denied/no-device/device-busy thay vì coi nút ghi âm là đã hỗ trợ. [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

Feature detect `MediaRecorder`, kiểm tra MIME bằng `isTypeSupported()`, sau đó thử thực tế record→stop→upload→playback. Kết quả true vẫn có thể thất bại do thiếu tài nguyên; browser/codec không được ghi PASS chỉ bằng feature detect. [MDN isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static).

UI đề xuất: idle → xin quyền → recording → stopping → preview local → uploading → confirmed → saved draft → submitted. Luôn có lựa chọn upload cho người không dùng recorder. Pause/resume nếu được hỗ trợ phải QA; không hứa hoạt động nền iOS, tự khôi phục audio sau đóng tab hoặc lưu bền từ chunk `dataavailable`. Recorder stop/unmount/error phải stop tracks, bỏ timer/listeners và revoke blob URLs; nghe lại/chọn xóa/ghi lại phải phân biệt bản local với asset server đã lưu.

Trong giới hạn được duyệt, hiển thị đồng hồ/size và cảnh báo trước mất recording chưa upload. Không đánh dấu “đã lưu” trước confirm/save server; reload có draft server mới bảo đảm resume. Chunk persistence/offline recording là thiết kế cần quyết định riêng, không âm thầm thêm.

### 5.3. Writing UI

Text input hỗ trợ composition Hanzi IME: không submit giữa `compositionstart/end`, đếm độ dài theo quy tắc được chốt, giữ ký tự Unicode sau save/reload. Image input hiển thị thumbnail private, trạng thái upload/confirm/fail, xem rõ và thay/xóa draft theo D02/D06; MIME/dimensions kiểm tra server. Không OCR hoặc tự chấm chữ viết. Nếu D02 chọn một phương thức, UI không tự kết hợp text và ảnh.

## 6. Contract API đề xuất — chưa tồn tại

Tất cả routes dưới prefix `/api/v1`; sử dụng auth/DTO/envelope/error baseline thực sau P0. Bảng là đặc tả dự kiến, không ví dụ API đang chạy. Không dùng Clerk ID/teacherId do client gửi để quyết định quyền.

VI/EN là ngôn ngữ giao diện; không tự buộc giáo viên viết đề/feedback bằng hai ngôn ngữ hoặc thêm dịch tự động. Trường instructions VI/EN ở mô hình là lựa chọn biểu diễn đề xuất, cần xác nhận trong P0-02.

| Method + route đề xuất | DTO/response chính | Quyền và concurrency |
| --- | --- | --- |
| `POST /classes/:classId/open-activities` | kind, instructions; ID/revision draft | Giáo viên quản lý lớp hiện tại |
| `PATCH /open-activities/:id` | expectedRevision, draft content/rubric/policy; revision | Teacher owner; OCC 409 |
| `POST /open-activities/:id/publish` | expectedRevision; immutable version ID | Validate D01/02/05/06/08; 409 conflict |
| `POST /open-activities/:id/archive` | expectedRevision; status | Archive không xóa bài/assessment; active draft semantics phải chốt |
| `GET /classes/:classId/open-activities` | Published projection + cursor | Approved member hoặc teacher; không lộ drafts |
| `GET /open-activities/:id` | Instructions/policy/rubric version | Quyền class hiện tại; no-store |
| `POST /open-activities/:id/draft` | pinned version; draft ID/revision | Owner authorized; idempotent create theo slot D03 |
| `GET /open-submission-drafts/:id` | server text/assets/revision | Owner; quyền content theo PRD |
| `PATCH /open-submission-drafts/:id` | expectedRevision, full content/assets; revision/savedAt | Owner; server validation, 409 giữ local edits |
| `POST /open-submission-drafts/:id/media-intents` | purpose, claimed file info; bounded signature | Owner + limits/quota, claims không là trusted metadata |
| `POST /open-media-intents/:id/confirm` | provider reference; sanitized asset | Revalidate owner/reference/provider; idempotent |
| `DELETE /open-submission-drafts/:id/assets/:assetId` | expectedRevision; detached draft | Chỉ unlink khi chưa submitted; cleanup separate |
| `POST /open-submission-drafts/:id/submit` | expectedRevision, idempotency key/hash; receipt | Atomic submit/streak; server clock; no media pending |
| `GET /me/open-submissions` | own history/status cursor | Không lộ người khác; projection theo D04 |
| `GET /open-submissions/:id` | snapshot/assessment published | Owner hoặc teacher authorized; no-store |
| `GET /classes/:classId/open-submissions` | grading queue, filters/cursor | Teacher authorized; submission revision rõ |
| `POST /open-submissions/:id/assessments` | criterion scores, feedback, expectedRevision/key | Teacher authorized; snapshot rubric; server total |
| `POST /open-assessments/:id/publish` | expectedRevision/key | Chỉ nếu D04 chọn explicit publication |
| `POST /open-submission-assets/:id/grant` | private gateway ticket/expiry | Owner/current teacher; current rights; no-store |
| `GET /open-submission-assets/:id/stream` | authenticated binary/Range | Recheck rights, resource visibility; grant bound |

Status đề xuất theo HTTP baseline: 400 schema/rubric/content-invalid; 401 session; 403 quyền; 404 tài nguyên không được tiết lộ nếu policy lựa chọn; 409 stale revision/request-hash/state; 413 payload vượt limit đã chốt; 415 MIME không hỗ trợ; 429 quota/rate; 5xx lỗi tạm thời. Mã domain errors và cách che existence phải chốt trong contract trước UI. Không dùng 200 receipt trước transaction commit, không tự báo bài được chấm khi chỉ lưu draft assessment.

## 7. Chấm rubric và feedback

Teacher queue phân biệt chưa nộp/chờ chấm/assessment nháp/đã chấm/đã công bố theo D03/D04, không giả score=0 cho chưa chấm. Form criterion scores đúng IDs/mức/range của rubric snapshot; phản hồi text safe-render, không nhận HTML chưa sanitize. Cần phản hồi tổng hoặc mỗi criterion theo D01/D04 đã chọn; không tự áp đặt tất cả feedback bắt buộc.

**Công thức đề xuất để duyệt, không phải BR:** `100 × Σ(weight_i × score_i / max_i) / Σ(weight_i)` với `max_i > 0`, tổng weight dương. D01 có thể chọn công thức khác; backend lưu formula version và raw total, chỉ làm tròn hiển thị theo PRD đã chốt. Không nhận total client làm authoritative, không làm tròn mỗi criterion rồi cộng nếu rule không quy định.

Assessment phải gắn đúng submission revision và rubric snapshot; rubric mới không đổi điểm lịch sử. Các tab chấm concurrent phải OCC/idempotency, không âm thầm ghi đè; vẫn giữ phạm vi một giáo viên. Regrade nếu được phép tạo assessment revision mới, audit ai/lúc nào/lý do theo D04; học sinh chỉ thấy trạng thái/feedback được công bố theo luật. Không tự gửi email hoặc push notification, không cộng điểm vào bảng hạng V2. XP lần chấm đầu theo D08 nếu được chọn; sửa điểm không cấp thêm XP hoặc streak.

## 8. Backup, migration, quota và rollback

Additive migration đề xuất: collections/indexes V3 riêng, không rename/drop V1/V2; version schema và policy có manifest. Migration dry-run/verifyindexes trên nguồn được xác nhận, rollback compatibility bằng release trước khi dữ liệu V3 tồn tại; không chạy migration tự động chỉ vì frontend deploy.

Backup DB hiện tại không đủ bảo đảm bài nộp có thể nghe/xem sau disaster. P4-03 cần manifest submission/media/version/checksum và cơ chế backup/recovery binary được duyệt D07; snapshot nhất quán trong lúc upload/submit/regrade, version/refs/assessment/identity mapping được phục hồi. Không yêu cầu backup Clerk identity vào DB dump như thể đã tồn tại; auth linkage phải kiểm chứng không dùng identity preview thay production.

Restore vào namespace đích rỗng/cách ly, kiểm tra index/options/EJSON/types/contents, private binary checksum và truy cập bằng owner/teacher thực. Không restore đè production để QA. RPO/RTO và retention phải đối chiếu plan/source được chọn, chưa có V3 binary SLA; giữ gate mở thay tuyên bố dump thành công là full restore. Backup/recovery binary có thể ảnh hưởng storage/bandwidth/credit: tính thực theo số bài/kích thước/truy xuất/retention được duyệt; quota hiện tại phải xác minh, không suy từ tier tên.

Rollback đề xuất vô hiệu routes/menu V3 hoặc về build đã chứng minh đọc V1/V2; giữ submitted data/media/assessment và manifest để khôi phục. Phải kiểm chứng rollback trong lúc có pending upload và tránh orphan cleanup xóa asset của phiên bản đã rollback. Không tự mua tier/domain hoặc bỏ rollback pause đang áp dụng cho frontend V2.

## 9. Ma trận nghiệm thu đề xuất theo PRD V3

| AC | Oracle và kiểm tra bắt buộc | Evidence / giới hạn |
| --- | --- | --- |
| V3-AC-01 | Teacher draft/publish/version; invalid rubric/policy bị chặn; version cũ giữ đề/rubric | API + Atlas indexes/race + teacher UI; D01/02/05/06 phải chốt |
| V3-AC-02 | Recorder thực xin quyền/ghi/stop/upload/playback và upload fallback; denied/unsupported/error không mất trạng thái sai | Thiết bị/browser thật, MIME actual; không dùng feature detect thay runtime |
| V3-AC-03 | Hanzi IME + upload ảnh theo D02; server MIME/content validation; save/reload giữ đúng | API + UI/ảnh actual, private thumbnail; D06 |
| V3-AC-04 | Draft OCC, submit immutable, retry cùng receipt; loss-response/reload giữ data; no duplicate | Atlas transaction/race/rollback; luật D03/D05 rõ |
| V3-AC-05 | Criterion/server total đúng snapshot; feedback/status, publication/regrade theo D04 | Ground truth rubric đã duyệt, đồng thời/range/rounding |
| V3-AC-06 | Owner/current teacher only; guest/classmate/other teacher/revoked chặn; direct binary+thumbnail/private originals chặn | DTO/log/cache/stream/old grants + membership TOCTOU |
| V3-AC-07 | Valid-submit ghi hoạt động ngày Việt Nam ngay; retry/regrade không cấp trùng; XP đúng D08; V1/V2 nguyên vẹn | Delta thực + boundary/collision cùng ngày, không assert count ≥0 |
| V3-AC-08 | Device/VI-EN/touch/IME, load/cold/playing/Web Vitals, backup đầy đủ, production/handoff | Môi trường/revision/tier/quota thật; missing QA/30 người vẫn ghi chưa kiểm chứng |

Mỗi artifact ghi commit, URL/môi trường đã xác minh, DB namespace không secret, source policy version, timestamp Việt Nam, thiết bị/browser versions, mẫu dữ liệu có kiểm soát, assertions và cleanup. Không lưu binary học sinh, PII, token/grant trong report công khai. Browser emulation/synthetic HTTP phải phân biệt real-device/real-browser workload; không làm đẹp p95 bằng trộn replay hoặc bỏ mẫu lỗi.

## 10. Đầu vào sẵn sàng và handoff

Chỉ chuyển ticket Ready khi dependency/exit gate đạt, D liên quan đã có quyết định, nguồn runtime/input cần thiết có thật và người dùng giao ticket. Freeze baseline V1/V2 cho thiết kế không đồng nghĩa V2 exit passed; phát hành V3 phải có release baseline được nghiệm thu hoặc quyết định nguồn/đường phát hành riêng ghi rõ, không miễn lỗi nền.

Chưa triển khai endpoint/schema/media flow trong tài liệu này. Bước tiếp theo nếu được giao: V3-P0-01 đối chiếu baseline, rồi V3-P0-02 hỏi/chốt D01–D08 và placement/policy truy cập lịch sử. Thiếu Android/30 người/production không tự tạo tài khoản hay khai PASS; ghi blocker và thực hiện phần độc lập theo phạm vi được giao.
