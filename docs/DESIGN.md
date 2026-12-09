# Technical Design Document (DESIGN) — KaZhen

> **Trạng thái nguồn chuẩn:** Tài liệu này quản lý thiết kế kỹ thuật chi tiết, hợp đồng API, mô hình cơ sở dữ liệu, xác thực & phân quyền, caching, pipeline AI, tích hợp dịch vụ ngoài, xử lý lỗi, hệ thiết kế giao diện và chiến lược kiểm thử.
> **Tham chiếu liên quan:** Yêu cầu nghiệp vụ & trạng thái tính năng tại [PRD.md](./PRD.md) · Kiến trúc tổng thể & hạ tầng tại [ARCHITECTURE.md](./ARCHITECTURE.md) · Lý do quyết định tại [ADR.md](./ADR.md).

---

## 1. Hệ thiết kế giao diện & Trải nghiệm người dùng (UI/UX — "Mơ & Kem")

Ứng dụng web (`apps/web`, Next.js 16 App Router + React 19 + Tailwind CSS 4) áp dụng hệ nhận diện **Mơ & Kem** (xem [ADR-009](./ADR.md#adr-009-hệ-thiết-kế-giao-diện-mơ--kem-và-khung-ứng-dụng-bền-vững)):

### 1.1. Design Tokens & Typography

| Token / Thành phần | Giá trị kỹ thuật | Quy tắc áp dụng |
| --- | --- | --- |
| **Canvas / Surface** | `#FFF8F2` (kem ấm) / `#FFFFFF` (trắng) | Nền ứng dụng và bề mặt đọc/biểu mẫu; hạn chế lồng card nhiều lớp. |
| **Primary Accent** | `#DF783F` (nhận diện) · `#B75022` (nút chính) · `#A7441B` (chữ nhấn) | Đảm bảo độ tương phản WCAG AA với chữ trắng trên nút chính và chữ nhấn trên nền `#FFE5CF` (peach). |
| **Ink (Chữ chính)** | `#332D29` (cocoa đậm) | Văn bản chính; trạng thái đúng/sai/cảnh báo dùng màu ngữ nghĩa riêng kèm nhãn chữ và biểu tượng. |
| **Font Việt / Anh / Pinyin** | `Nunito Sans` (`next/font/local`, variable weight 200–1000) | Lưu nội bộ tại `apps/web/app/fonts/` theo giấy phép SIL OFL; hiển thị đầy đủ dấu Tiếng Việt và thanh điệu Pinyin. |
| **Font Chữ Hán** | `Noto Sans SC` (`next/font/google`) | Hiển thị Hán tự giản thể rõ nét ở kích thước đọc bài và khung luyện tập. |

### 1.2. Khung ứng dụng, Âm thanh & Chuyển động
- **Persistent Workspace Shell:** `ApplicationShell` đặt một lần trong `app/layout.tsx` để giữ nguyên thanh điều hướng khi chuyển route (desktop dùng top navigation, mobile dùng bottom bar có đệm safe-area); các màn `/sign-in`, `/sign-up` (nền WebGL/canvas `ShapeGrid` + chữ vẽ SVG) và `/practice` dùng khung chuyên biệt.
- **Điều phối âm thanh (`audioCoordinator`):** Khối nhạc nền (BGM Player) trên header (và thẻ đầu menu avatar trên màn `< 640px`) tự động tạm dừng khi học sinh phát audio bài học, câu luyện hoặc ghi âm, và tự phát tiếp khi hoàn tất.
- **Khung luyện tập thống nhất (`/practice`):** Phục vụ cả 5 dạng bài (`quiz`, `matching`, `sentence_order`, `dictation`, `flashcard`) với thanh tiến độ trên cùng, vùng tương tác ở giữa và phản hồi cuối trang. Mascot KaZhen xuất hiện động viên (khi sai 2 câu liên tiếp, kèm mục **Ôn lại bài ngay** nếu lượt có PDF nguồn) hoặc ăn mừng chuỗi đúng, tôn trọng `prefers-reduced-motion`.

---

## 2. Hợp đồng API REST (`/api/v1`)

Toàn bộ API của `apps/api` đặt dưới prefix `/api/v1` (cấu hình tại `apps/api/src/contract/http-contract.ts`).

### 2.1. Envelope, Validation, Phân trang & Idempotency
- **Success Envelope:** Đơn lẻ trả `{ "data": ... }`; danh sách phân trang trả `{ "data": [...], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }`; `204 No Content` và các luồng stream nhị phân (`audio/*`, `image/*`, `application/pdf`, HTTP `200`/`206`) hoặc `application/x-ndjson` nằm ngoài JSON envelope khi thành công.
- **Error Envelope:** `{ "error": { "code": "...", "message": "...", "fields"?: { "field": ["constraintName"] }, "currentRevision"?: 3, "retryable": false }, "requestId": "<uuid-v4>" }`. Server tự sinh `X-Request-Id` mới cho mỗi request và expose `X-Request-Id`, `Retry-After` qua CORS. `fields` chỉ trả tên ràng buộc validator, tuyệt đối không phản hồi lại giá trị đầu vào hay stack trace.
- **Global ValidationPipe:** `class-validator` + `class-transformer` với `whitelist: true`, `forbidNonWhitelisted: true`, `forbidUnknownValues: true`, tắt ép kiểu ngầm (`enableImplicitConversion: false`). Mọi trường nhạy cảm gửi thừa từ client (`role`, `score`, `xp`, `userId`) đều bị chặn `400 VALIDATION_ERROR` trước khi vào service.
- **Phân trang (`PaginationDto`):** Mặc định `page = 1`, `limit = 20` (tối đa `100`), yêu cầu sắp xếp có khóa phụ ổn định (ví dụ `{ createdAt: -1, _id: -1 }`) trước khi cắt trang.
- **Operation Keys (`OperationKeyDto`):** Các thao tác đột biến trạng thái quan trọng (`start`, `answers`, `complete`, `submit`, `publish`, `reopen`) nhận `operationKey` (`1..128` ký tự `[A-Za-z0-9_-]`). Hàm `operationFingerprint(actorId, operation, resourceId, payload)` băm `SHA-256` trên JSON chuẩn hóa:
  - Gửi lại cùng key + cùng payload → trả lại biên nhận/kết quả đã cam kết (idempotent replay).
  - Gửi cùng key nhưng khác payload hoặc khác phạm vi → từ chối `409 OPERATION_KEY_CONFLICT`.
- **OpenAPI Baseline Fixture:** Bộ kiểm thử `test:contract` đối chiếu schema controller nền với artifact nội bộ `docs/api/openapi.json` và xác nhận server **không** mở công khai `/docs`, `/docs-json` hay `/openapi.json` trên runtime (`404`).

### 2.2. Danh mục Endpoint theo Module

| Nhóm nghiệp vụ | Phương thức & Đường dẫn dưới `/api/v1` | Xác thực / Quyền & Hành vi chính |
| --- | --- | --- |
| **Health & Webhooks** | `GET /health`<br>`POST /webhooks/clerk`<br>`POST /webhooks/clerk-email` | Công khai cho health probe; Webhooks xác minh chữ ký HMAC Svix trên **raw body** (`CLERK_WEBHOOK_SIGNING_SECRET`) cho đồng bộ danh tính và hàng đợi gửi email qua Resend. |
| **Hồ sơ & Tiến độ** | `GET /me`, `GET /users/me`, `PATCH /me`<br>`GET /me/progress`, `GET /progress/*` | Clerk Bearer JWT. `PATCH /me` nhận `displayName`, `locale` (`vi`\|`en`) và `phoneNumber` tùy chọn (`string` chuẩn hóa E.164 hoặc `null` để xóa); `GET /me` đính kèm `canReviewTeachers` và mảng `restrictions: [{ type, expiresAt }]` (chỉ hạn chế đang hiệu lực, không lộ tên luật/điểm rủi ro); trả `Cache-Control: no-store`. |
| **Lớp học** | `POST /classes`, `GET /classes`, `POST /classes/join`<br>`PATCH /classes/:classId/members/:memberId` | Giáo viên tạo lớp (sinh mã 6 ký tự) và duyệt/từ chối/thu hồi thành viên; học sinh gửi mã tham gia hoặc rời lớp. |
| **Bài học & Media học liệu** | `GET /lessons`, `POST /lessons`, `GET /lessons/:id`, `PATCH /lessons/:id`, `POST /lessons/:id/publish`<br>`POST /media/upload`, `POST /media/:assetId/grant`, `POST /media/:assetId/renew`, `GET /media/:assetId/stream` | Khách xem bài `public` đã xuất bản; thành viên `approved` xem bài `class`. Audio học liệu phát qua Backend Streaming Proxy hỗ trợ `Range` (`206 Partial Content`), kiểm tra lại membership trên mỗi request. |
| **Tạo bài từ PDF & Luyện tập** | `POST /lessons/:lessonId/pdf-review` (và `/stream` NDJSON)<br>`POST /lessons/:lessonId/pdf-review/pages/:page`<br>`POST /lessons/:lessonId/pdf-review/activity`<br>`POST /classes/:classId/challenges/pdf-review/stream`<br>`POST /practice-attempts`, `GET /practice-attempts/:attemptId`<br>`POST /practice-attempts/:attemptId/answers`, `POST /practice-attempts/:attemptId/complete`<br>`GET /practice-attempts/:attemptId/review-sources/:index`<br>`GET /practice-attempts/:attemptId/units/:unitId/image`<br>`GET /practice-attempts/class-lesson/:id/results`<br>`GET /me/practice-attempts` | Giáo viên tạo nháp câu hỏi từ 1–3 PDF, render trang JPEG để cắt ảnh câu hỏi, lưu hoạt động kèm PDF gốc trên Cloudinary `authenticated`. Học sinh làm bài, chấm câu trả lời đầu tiên, đọc PDF nguồn/ảnh cắt khi còn quyền lớp và cộng +10 XP nguyên tử khi hoàn thành. |
| **Thử thách tuần (V2)** | `POST /classes/:classId/challenges`, `GET /classes/:classId/challenges`<br>`GET /classes/:classId/challenges/:id`, `PATCH /classes/:classId/challenges/:id`<br>`POST /classes/:classId/challenges/:id/publish`<br>`GET /classes/:classId/challenges/current`<br>`POST /challenges/:id/start`, `PATCH /challenges/:id/attempt`<br>`POST /challenges/:id/submit`, `GET /challenges/:id/leaderboard` | Giáo viên quản lý đề tuần Việt Nam (chặn sửa `409` khi `isLocked = true`). Học sinh `approved` bắt đầu 1 lượt duy nhất (khóa đề nguyên tử), autosave theo `revision` OCC, nộp đủ 100% câu trước `deadline` (+10 XP & streak). Bảng hạng ẩn điểm trước hạn, xếp hạng `1, 1, 3` sau hạn. |
| **Bài Nói/Viết & Rubric (V3)** | `POST /classes/:classId/open-activities`, `GET /classes/:classId/open-activities`<br>`GET /open-activities/:id`, `PATCH /open-activities/:id`<br>`POST /open-activities/:id/publish`, `POST /open-activities/:id/archive`<br>`POST /open-activities/:id/draft`, `GET /open-submission-drafts/:id`, `PATCH /open-submission-drafts/:id`<br>`POST /open-submission-drafts/:id/media-intents`, `POST /open-media-intents/:id/confirm`<br>`DELETE /open-submission-drafts/:id/assets/:assetId`, `POST /open-submission-drafts/:id/submit`<br>`POST /open-submissions/:id/reopen`, `GET /me/open-submissions`<br>`GET /open-submissions/:id`, `GET /open-submissions/:id/history`<br>`GET /classes/:classId/open-submissions`<br>`POST /open-submissions/:id/assessments`, `PATCH /open-assessments/:id`, `POST /open-assessments/:id/publish`<br>`POST /open-submission-assets/:id/grant`, `POST /open-submission-assets/:id/grant/renew`<br>`GET` & `HEAD /open-submission-assets/:id/stream` | 25 route tách biệt trong `OpenWorkModule`. Mọi đột biến kiểm tra `expectedRevision` (OCC) và `operationKey`. Upload media qua intent có hạn mức → xác nhận metadata thực từ Cloudinary/decoder → nộp bất biến (+10 XP lần đầu tại `openRewardEvents`) → chấm rubric theo trọng số → stream binary qua vé `60 giây` gắn cứng actor & reference. |
| **AI Tutor & Gói nâng cấp** | `GET /plans`, `GET /chat/entitlement`<br>`GET /chat`, `DELETE /chat`<br>`POST /chat/requests`, `GET /chat/requests/:id`, `DELETE /chat/requests/:id`<br>`GET /chat/requests/:id/events` (NDJSON), `PUT /chat/requests/:id/feedback` | `GET /plans` công khai danh mục gói tham khảo; các route `/chat*` yêu cầu Clerk JWT, kiểm soát 1 request hoạt động/tài khoản (lease `210s`), đặt trước và quyết toán lượt Tutor trong transaction. |
| **Xét duyệt giảng viên** | `GET /teacher-applications/me`, `POST /teacher-applications/me`<br>`GET /teacher-applications`, `GET /teacher-applications/:userId`<br>`POST /teacher-applications/:userId/review`<br>`GET /teacher-applications/:userId/proofs/:id` | Chủ hồ sơ `student` lưu nháp hoặc nộp multipart kèm 1–3 minh chứng (PDF/JPG/PNG ≤ 2 MiB, kiểm magic bytes). Giai đoạn chuyển tiếp: quyền reviewer chấp nhận `TEACHER_REVIEWER_CLERK_IDS` **hoặc** principal có `admin.teacher_reviews.*` (kế hoạch bỏ biến env sau khi chuyển hẳn sang `/admin/teacher-applications/*`). |
| **Admin Console & Kiểm toán (`AdminModule`)** | `GET /admin/me`, `POST /admin/session/heartbeat`, `POST /admin/session/logout`<br>`POST /admin/action-intents`, `GET /admin/action-intents/:id`<br>`POST /admin/action-intents/:id/approve` \| `/confirm` \| `/cancel`<br>`GET /admin/audit-events`, `GET /admin/audit-events/verify`<br>`POST /admin/audit-events/exports` (stream `.xlsx`)<br>`GET /admin/overview`<br>`GET /admin/users`, `GET /admin/users/:userId`, `POST /admin/users/:userId/pii/reveal`<br>`POST /admin/users/:userId/suspend` \| `/unsuspend`, `POST /admin/users/:userId/sessions/revoke`, `PATCH /admin/users/:userId/role`<br>`GET /admin/teacher-applications*`, `POST /admin/teacher-applications/:userId/review`<br>`GET /admin/classes`, `GET /admin/classes/:classId`, `POST /admin/classes/:classId/archive` \| `/restore`<br>`GET /admin/lessons`, `POST /admin/lessons/:id/unpublish`<br>`GET /admin/media/stats`, `GET /admin/media/orphans`, `POST /admin/media/cleanup`<br>`GET /admin/ai/accounts*`, `POST /admin/ai/accounts/:userId/entitlement-adjustments`, `GET /admin/ai/health`, `GET /admin/ai/feedback`<br>`GET /admin/ops/mail-outbox`, `POST /admin/ops/mail-outbox/:id/retry`, `GET /admin/ops/webhook-receipts`<br>`GET /admin/admins*`, `GET /admin/sessions`, `POST /admin/sessions/:sid/revoke`<br>`GET /admin/system-settings`, `PATCH /admin/system-settings`<br>`GET /admin/security/overview`, `GET /admin/security/cases*`, `POST /admin/security/cases/:id/acknowledge` \| `/resolve` \| `/false-positive`<br>`GET /admin/users/:userId/risk`, `POST /admin/users/:userId/restrictions`, `DELETE /admin/users/:userId/restrictions/:id`, `PATCH /admin/security/rules/:ruleId` | Chuỗi bảo vệ 7 lớp (`AdminIpAllowlistGuard` → `AuthGuard` → `AdminPrincipalGuard` → `AdminConsoleSessionGuard` → `PermissionGuard` → `StepUpGuard` → `AdminRateLimitGuard`), luôn gắn `Cache-Control: no-store`. Không phải admin / thiếu MFA `L1` / ngoài allowlist IP đều nhận `404 NOT_FOUND`. Mọi đột biến yêu cầu `reason` (`10..500` ký tự) + `operationKey` và ghi `admin_audit_events` hash-chain trong cùng transaction. Không có bất kỳ endpoint đọc nội dung bài nộp, rubric, chat hay media riêng tư. |

*(Lưu ý: `SpikeController` dưới `/spike/*` chỉ phục vụ các phép kiểm hạ tầng có rào chắn `ENABLE_DB_FIXTURES=true` trên database `kazhen_test_*`, bị vô hiệu hóa hoàn toàn trên môi trường vận hành).*

| Hộp thư | Endpoint dưới `/api/v1` | Quyền |
| --- | --- | --- |
| Người dùng | `GET /notifications?filter=all\|unread&page&limit`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` | Phiên Clerk và hồ sơ KaZhen; truy vấn theo `users._id` từ guard. |
| Admin đọc | `GET /admin/notifications`, `GET /admin/notifications/stats`, `GET /admin/notifications/:id` | `admin.ops.read`; danh sách phân trang và lọc tiêu đề, trạng thái, loại, nguồn. |
| Admin soạn | `POST /admin/notifications`, `PATCH /admin/notifications/:id`, `POST /admin/notifications/preview-recipients` | `admin.ops.manage`; chỉnh bản nháp theo revision. |
| Admin phát hành | `POST /admin/notifications/:id/publish`, `POST /admin/notifications/:id/revoke`, `DELETE /admin/notifications/:id` | `admin.ops.manage`, Clerk step-up L2 và audit theo operation key. |

---

## 3. Thiết kế Cơ sở dữ liệu (MongoDB Atlas)

![Mô hình dữ liệu và 42 Collections của KaZhen](./diagrams/data-model-erd.svg)

Hệ thống sử dụng **MongoDB Atlas Replica Set** thông qua Mongoose 9.10.2 (`strict: "throw"`, tắt `autoIndex` trên các schema sản phẩm để kiểm soát chỉ mục tường minh) kết hợp một số collection chuyên biệt dùng MongoDB native driver trong cùng connection pool.

### 3.1. Quản lý Chỉ mục & Giao dịch (`FoundationsModule` & `TransactionService`)
- **Bootstrap Gate:** `FoundationIndexesService.onApplicationBootstrap` tạo và đối chiếu `listIndexes()` cho các foundation models trước khi mở cổng nhận traffic; nếu thiếu/sai cấu hình chỉ mục hoặc xuất hiện TTL trái phép thì ứng dụng dừng khởi động thay vì tự xóa dữ liệu. Các collection V3 dùng công cụ migration bổ sung (`apps/api/scripts/v3-p1-01-migrate.mjs`) có chế độ dry-run và JSON Schema validator mức `strict` trên server MongoDB.
- **Giao dịch đa tài liệu:** `TransactionService.run(callback)` mở phiên giao dịch replica set (`readConcern: "snapshot"`, `writeConcern: "majority"`, `readPreference: "primary"`). Mọi lệnh truy vấn trong callback truyền `session` và `await` tuần tự; tuyệt đối không gọi HTTP/Cloudinary/Resend bên trong callback vì driver có thể retry toàn bộ hàm khi gặp xung đột tạm thời.

### 3.2. Danh mục 42 collections nền (Billing và auth mở rộng bên dưới)

| Nhóm | Tên Collection vật lý | Ràng buộc / Chỉ mục chính & Vai trò |
| --- | --- | --- |
| **Nền tảng & Định danh (4)** | `users` | Unique `clerkUserId`; lưu `role` (`student`\|`teacher`), `locale`, `displayName`, `status` (`active`\|`suspended`\|`deleted`), `revision` (OCC), `lastEventTimestamp`. Không lưu mật khẩu. |
| | `classes` | Unique `code` (6 ký tự); `teacherId`, `name`, `status`. |
| | `classmemberships` | Unique `(classId, userId)`, index `(classId, status)`; lưu `statusHistory[]` và `submitFence` chống race thu hồi quyền lúc đang nộp bài. |
| | `webhookreceipts` | Unique `(provider, eventId)`; lưu `payloadHash`, `status` chống xử lý lặp webhook Clerk/email. |
| **Học liệu & Media V1 (5)** | `lessons` | Index `(teacherId, status)`, `(scope, classId, status)`; lưu `currentVersion`, `publishedVersion`, `opensAt`, `closesAt`, `passScore`. |
| | `lessonversions` | Unique `(lessonId, version)`, index `(status, lessonId)`; lưu bản chụp văn bản đọc, Pinyin, bản dịch, `audioAssetId`, `allowedClassIds`. |
| | `activities` | Index `lessonVersionId`; lưu `type` (5 dạng luyện), `units[]`, `readingText`, `pdfSources[]`. |
| | `mediaassets` | Unique `assetId`, index `(classId, scope)`, `(ownerId, status)`; quản lý audio học liệu và `authenticatedMp3PublicId`. |
| | `mediagrants` | Unique `grantTicket`, index `assetId`, `userId`; vé nghe tạm thời `300 giây` cho proxy stream V1/V2. |
| **Luyện tập & Tiến độ (5)** | `practiceattempts` | Unique `(userId, creationKey)`, partial unique `(userId, completionOperationKey)`, index `(userId, createdAt, _id)`; lưu tiến trình và điểm lượt luyện. |
| | `practiceanswers` | Unique `(attemptId, unitId)`, unique `(attemptId, operationKey)`; khóa cứng `firstAnswer` của từng câu/cặp. |
| | `xpEvents` | Unique `(userId, attemptId, eventType)`, index `(userId, createdAt)`; sổ cái +10 XP cho `practice_completion` và `challenge_completion`. |
| | `dailyActivities` | Unique `(userId, localDate)` (`YYYY-MM-DD` giờ Việt Nam); cơ sở tính chuỗi streak hằng ngày. |
| | `streakProtections` | Unique `(userId, weekStartLocalDate)`; đảm bảo tối đa 1 ngày bảo vệ/tuần lịch Việt Nam. |
| **Thử thách tuần V2 (2)** | `weeklychallenges` | Unique `(classId, weekNumber, year)`, index `(classId, status, startAt, deadline)`; lưu câu hỏi riêng và cờ khóa đề `isLocked`. |
| | `challengeattempts` | Unique `(challengeId, userId)`, leaderboard index `(challengeId, status, score: -1, durationSeconds: 1)`, history index `(classId, userId, status)`. |
| **Bài mở & Rubric V3 (10)** | `openActivities` | Index `(classId, status, updatedAt, _id)`; quản lý đề nói/viết, OCC qua `editingRevision`. |
| | `openActivityVersions` | Unique `(activityId, version)`; **append-only**, lưu bản chụp đề, rubric, `methodPolicy`, lịch và `policy` kèm `snapshotChecksum`. |
| | `openSubmissionHeads` | Unique `(activityId, userId)`; slot pin phiên bản đề của học sinh, giữ con trỏ nháp, bản nộp hiện hành và `reopenPermit`. |
| | `openSubmissionDrafts` | Unique `(slotId)`, index `(userId, activityVersionId)`; bản nháp đầy đủ có `textMarks` và `revision` CAS. |
| | `openSubmissions` | Unique `(slotId, submissionRevision)`, index `(userId, submittedAt, _id)`, `(classId, submittedAt, _id)`; **append-only** kèm `mediaSnapshots`. |
| | `openAssessments` | Unique `(submissionId, assessmentRevision)`; whole-document save OCC (`__v`), khóa bất biến ngay khi `status = "published"`. |
| | `openOperationReceipts` | Unique `(actor, operation, resource, key)`; **append-only** biên nhận idempotency cho mọi mutation V3. |
| | `openMediaIntents` | Unique theo cụm `providerIdentity`, index `(status, expiresAt, _id)`; đặt chỗ hạn mức upload `15 phút`. |
| | `openSubmissionAssets` | Unique theo cụm `providerIdentity`, index `(status, updatedAt, _id)`; lưu metadata đã giải mã, `refs[]`, `backupHolds[]`, `deletionFence`. |
| | `openRewardEvents` | Unique `(activityId, userId)`; **append-only** +10 XP lần nộp hợp lệ đầu tiên, được `XpEventsRepository.getUserTotalXp` cộng gộp khi đọc tổng XP. |
| **AI Chat & Xét duyệt GV (5)** | `ai_chat_accounts` | `_id` là Clerk User ID; quản lý gói (`student_plus`, `teacher_pro`, `paid`), hạn mức tháng UTC, cửa sổ rate limit và khóa `active`/`leaseUntil`. |
| | `ai_chat_requests` | `_id` dạng `<userId>:<requestId>`, index `(userId, startedAt)`, **TTL index `expiresAt` (7 ngày)**; lưu trạng thái job, kết quả và báo cáo phản hồi. |
| | `ai_chat_knowledge` | Lưu các đoạn văn bản/trang PDF học liệu đã duyệt theo `audience`, hash tệp và vector/từ khóa phục vụ RAG nội bộ. |
| | `teacher_applications` | `_id` là Clerk User ID; lưu hồ sơ chuyên môn, lịch sử xét duyệt, bản chụp các lần gửi và binary minh chứng (`mongo.Binary` ≤ 2 MiB/tệp). |
| | `teacher_application_mail` | Index `(status, nextAt)`, **TTL index `expiresAt` (7 ngày)**; hàng đợi transactional outbox gửi thông báo qua Resend có lease & exponential backoff. |
| **Admin Console & Kiểm toán (9)** | `admin_principals` | `_id` là Clerk User ID, index `status`; lưu `roles[]` (`super_admin`, `ops_admin`, `teacher_reviewer`, `content_moderator`, `support`, `auditor`), `status` (`active`\|`revoked`), `grantedBy`, `revokedBy`, `revision` (OCC). |
| | `admin_console_sessions` | Unique `sid`, index `(adminId, revokedAt)`, **TTL index `expiresAt`**; quản lý phiên console độc lập (idle timeout mặc định `15 phút`, thời hạn tuyệt đối `8 giờ`). |
| | `admin_action_intents` | Unique `(actorId, operationKey)`, index `(actorId, status)`, **TTL index `expiresAt` (5 phút)**; lưu payload chuẩn hóa + `payloadHash` dùng 1 lần gắn cứng `actorId` + `sid` và danh sách `approvals[]` cho luật 4 mắt (`grant_admin_role`). |
| | `admin_audit_events` | Unique `seq`, index `(actorId, at)`, `(target.type, target.id, at)`, **TTL index `at` = `365 ngày` (`31.536.000s`, không cho phép rút ngắn)**; **append-only** hash-chain (`prevHash` → `hash` SHA-256), IP/UA băm HMAC-SHA256, không chứa PII thô. |
| | `admin_audit_checkpoints` | Unique `day` (`YYYY-MM-DD` giờ Việt Nam), **không đặt TTL**; lưu `lastSeq`, `lastHash`, `eventCount` hằng ngày qua job có lease để neo kiểm chứng chuỗi băm sau khi bản ghi cũ hết hạn TTL. |
| | `admin_operation_receipts` | Unique `(actorId, operation, resourceId, operationKey)`, **TTL index `expiresAt` (7 ngày)**; biên nhận idempotency cho toàn bộ đột biến Admin Console. |
| | `admin_identity_outbox` | Index `(status, nextAt)`, **TTL index `expiresAt` (30 ngày)**; transactional outbox thu hồi phiên đăng nhập Clerk khi tạm khóa hoặc buộc đăng xuất (lease + exponential backoff tối đa 5 lần). |
| | `admin_mail_outbox` | Unique `dedupeKey`, index `(recipientUserId, kind, status, nextAt)`, `(status, nextAt)`, **TTL index `expiresAt` (14 ngày)**; gom lô 15 phút thông báo hạn chế tài khoản và cảnh báo an ninh mức cao gửi qua Resend. |
| | `system_settings` | `_id` chuỗi (`"global"`, `"audit_chain_head"`, `"lease:*"`); lưu `maintenanceMode`, `featureFlags`, ngưỡng `abuseRules` (OCC `revision`), đầu chuỗi `seq`/`hash` kiểm toán và khóa lease phân tán. |
| **An ninh & Chống lạm dụng (4)** | `security_signals` | Index `(userId, at)`, `(type, at)`, **TTL index `at` (30 ngày)**; lưu metadata tín hiệu bất thường (`ipHmac`, `routeTemplate` đã lược ID, `promptHash` SHA-256, không chứa PII hay nội dung chat). |
| | `security_counters` | Unique `(key, bucket)`, index `(userId, bucket)`, `(metric, bucket)`, **TTL index `expiresAt` (2 ngày)**; bộ đếm hành vi theo phút UTC được gom trong RAM và flush mỗi `30 giây` bằng `$inc` (chấp nhận mất tối đa một cửa sổ 30s trong RAM khi tiến trình restart). |
| | `abuse_cases` | Index `(status, severity, updatedAt)`, `(userId, status)`; gộp cảnh báo đang mở theo từng người dùng kèm `riskScore` suy giảm theo chu kỳ nửa đời 24 giờ và lịch sử xử lý (`open` → `acknowledged` → `resolved` \| `false_positive`). |
| | `user_restrictions` | Index `(userId, type)`, **TTL index `expiresAt`** (bắt buộc có `expiresAt` với `source: "system"`); lưu hạn chế tạm thời đảo ngược được (`chat_cooldown`, `chat_reduced_quota`, `chat_disabled`, `join_blocked`, `upload_blocked`, `request_slowdown`). |
| **Billing, ưu đãi và dữ liệu lịch sử (6)** | `subscriptions` | Unique `activationKey`, unique sparse `renewalHistory.activationKey`, partial unique `userId` (`status: "active"`), index `(userId, expiresAt: -1)`; lưu chu kỳ `MONTHLY`/`YEARLY`, giá VNĐ nguyên, cờ `welcomeOfferApplied` và đồng bộ `ai_chat_accounts` trong transaction. Gia hạn cùng gói cộng từ ngày hết hạn, không reset credit đã dùng. Ưu đãi Admin dùng `source: admin_grant`, `adminGrantedBy`, `grantReason`, các trường thu hồi và `supersededAt` khi mua gói. |
| | `user_phone_bindings` | Partial unique `userId` (`status: "active"`), partial unique `phoneHash` (`status: "active"`), index `(phoneHash, status)`; dữ liệu liên kết cũ lưu hash và số che bớt, được giải phóng khi tài khoản bị xóa. Hồ sơ tùy chọn dùng `users.phoneNumber`. |
| | `promotion_redemptions` | Unique `(promotionId, userId)`, unique `(promotionId, phoneHash)`, unique `activationKey`, **TTL index `retentionUntil`** (mặc định 365 ngày); tồn tại độc lập với vòng đời `users` (không cascade delete khi xóa tài khoản). |
| | `phone_verification_limits` | Unique `key`, **TTL index `expiresAt`**; dữ liệu giới hạn OTP cũ tự hết hạn. Các route OTP Billing đã gỡ. |
| | `payment_orders` | Unique `paymentCode`, unique `(userId, idempotencyKey)`, phân trang `(userId, createdAt, _id)` và `(status, createdAt, _id)`; snapshot giá/gói/tài khoản nhận, `environment`, OCC `revision`; **không TTL**. Trạng thái `PENDING`, `PAID`, `EXPIRED`, `CANCELLED`, `NEEDS_REVIEW`. |
| | `payment_transactions` | Unique `(provider, environment, providerTransactionId)`; index theo đơn, mã thanh toán và trạng thái; **không TTL**. Lưu hash payload, tài khoản che bớt và `receivingAccountHash` SHA-256 của tài khoản nhận đã xác minh; không lưu narrative ngân hàng mới vì có thể chứa PII người gửi. Bản ghi cũ thiếu hash không được đối soát cấp quyền, cần xác minh/vận hành riêng. |

### 3.1. SePay Payment & Billing

- Backend định giá theo `billing/plan-catalog.ts`, giữ Student Plus `89.000đ/tháng`, Teacher Pro `199.000đ/tháng` cùng ưu đãi tháng/năm trong [PRD](./PRD.md). Không nhận giá, role hay ngày hết hạn từ client. Kích hoạt dùng giá snapshot của đơn, kể cả khi bảng giá thay đổi.
- API có xác thực: `POST/GET /api/v1/billing/orders`, `GET /api/v1/billing/orders/:orderId`, `POST /api/v1/billing/orders/:orderId/cancel`; chỉ chủ sở hữu trong môi trường cấu hình được đọc/hủy đơn. Response đơn có `serverNow` để Checkout tính countdown; server quyết định thời hạn.
- Webhook: `POST /api/v1/webhooks/sepay`, hỗ trợ alias `POST /api/webhooks/sepay` cho cấu hình Ngrok hiện có. Chỉ nhận JSON, xác thực `X-SePay-Signature: sha256=<hex>` trên `<X-SePay-Timestamp>.<raw bytes>`, so sánh constant-time và cửa sổ mặc định ±300 giây. Giới hạn kiểm chứng payload 64 KiB. Contract theo [SePay HMAC](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc).
- Sau xác thực HMAC, nhánh `CONNECTIVITY_TEST` chỉ nhận profile Gửi thử đã quan sát: `id: 0`, gateway `SePay`, tài khoản placeholder toàn số 0, các dấu hiệu test đồng nhất trong code/content/description, tiền VNĐ nguyên hợp lệ; ngày/reference nếu có phải hợp lệ. Không cố định số tiền mẫu. Profile chưa nhận diện đi qua validator giao dịch thật (`id > 0`, bắt buộc ngày giao dịch), không tự trả thành công. Probe trả `201 {success:true}` và không truy cập persistence tài chính, subscription hoặc credit. Nguồn: [SePay Gửi thử](https://developer.sepay.vn/vi/sepay-webhooks/tao-webhook); sample test không chứng minh thanh toán thật.
- Chỉ tự kích hoạt với tiền vào, đúng tài khoản nhận snapshot, đúng mã và đúng số tiền; thời điểm chuyển tiền phải trong cửa sổ của đơn. Webhook đến trễ vẫn được xử lý nếu chuyển khoản đúng hạn. Sai lệch, thanh toán sau hủy hoặc ngoài hạn chuyển sang đối soát; giao dịch thiếu mã không tự cấp quyền.
- Order, transaction, subscription và entitlement được ghi tuần tự trong `TransactionService.run` (`snapshot`/`majority`). Giao dịch khớp đơn dùng giá snapshot và kiểm tra tài khoản, vai trò hiện tại trong DB. Unique transaction ID và activation key ngăn webhook retry cấp quyền/gia hạn trùng. Lỗi DB rollback để có thể gửi lại; HTTP `201` và `{success:true}` chỉ trả sau commit.
- Admin dùng `/api/v1/admin/payments/{overview,orders,transactions}` và `POST /api/v1/admin/payments/transactions/:id/reconcile`. Quyền `admin.ops.read`/`admin.ops.manage`, thao tác đối soát yêu cầu MFA mức L2, operation key và audit cùng transaction. Không cho giao dịch sai tài khoản hoặc khác môi trường kích hoạt subscription. Overview/danh sách mặc định lọc môi trường đang cấu hình; chọn môi trường khác chỉ ở API quản trị đọc.
- `SEPAY_ENABLED`, `SEPAY_ENVIRONMENT`, `SEPAY_BANK_NAME`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME`, `SEPAY_PAYMENT_PREFIX`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_ORDER_EXPIRY_MINUTES`, `SEPAY_WEBHOOK_TOLERANCE_SECONDS` cấu hình phía server. Production phải bật rõ ràng và đặt `live`/`production`; thiếu/sai môi trường hoặc cấu hình sandbox thì fail closed. Dùng DB, secret và tài khoản sandbox riêng, không tái sử dụng cho production.
- SePay retry tối đa 7 lần, khoảng cách 1/1/2/3/5/8/13 phút, khi mất kết nối/timeout hoặc bật retry khi HTTP ngoài 2xx; quá cửa sổ dùng nhật ký gửi lại thủ công và đối soát Admin. Chưa có worker Transaction API vì không yêu cầu API credential. Nguồn: [SePay webhook/retry](https://docs.sepay.vn/tich-hop-webhooks.html).
- Kiểm chứng ngày 09/12/2026: HTTP/unit và MongoDB replica-set fixture `kazhen_test_*` đã chạy, bao gồm probe không ghi dữ liệu và thanh toán sandbox mô phỏng. Request Gửi thử từ SePay qua Ngrok trước sửa đã được đối chiếu: HMAC hợp lệ, response `400 VALIDATION_ERROR` tại `id: 0`; đây là khác biệt profile kiểm tra kết nối, không phải lỗi raw body. Sau cập nhật API/Web local, probe ký HMAC gửi qua HTTPS Ngrok trả `201 CONNECTIVITY_TEST`, chữ ký giả/timestamp cũ trả `401`, payload chưa nhận diện trả `400`. **Chưa kiểm chứng** lần Gửi thử mới từ Dashboard sau sửa, chuyển tiền thật hoặc production. Test DB yêu cầu `ENABLE_DB_FIXTURES=true`, non-production và tự xóa DB tạm.
- Security gate chưa đạt production: `pnpm audit --prod` ngày 09/12/2026 báo 3 Critical, 11 High, 17 Moderate, 1 Low trong dependency hiện tại (không thêm dependency ở đợt SePay này). Bao gồm [Next.js Image Optimization RCE](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [Next.js cache RCE](https://github.com/advisories/GHSA-673q-mjm6-r5xr), [MongoDB driver SRV validation](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) và các advisory Mongoose/body-parser. Đây là kết quả audit phiên bản, chưa chứng minh khả năng khai thác trong cấu hình triển khai; cần xử lý dependency và regression trước production. MCP Safe scan source Billing/Admin Ops không báo finding; scan tĩnh không thay thế dependency audit hoặc kiểm thử SePay thực.

### 3.2. Ưu đãi do Admin cấp

- **Admin → Người dùng → Gói dịch vụ và ưu đãi.** Tìm theo tên, email đầy đủ hoặc ID. Chọn tài khoản, thời hạn và xem ngày dự kiến. Xác nhận với lý do 10–500 ký tự. Cấp lại phải tích xác nhận. Thu hồi từ dòng ưu đãi còn hiệu lực.
- `GET /api/v1/admin/users/:userId/billing` trả gói hiện tại và lịch sử ưu đãi. `POST /api/v1/admin/users/:userId/promotions` nhận `planId`, `durationDays` (1–365, mặc định 30), `confirmRepeat`, `reason`, `operationKey`. `POST /api/v1/admin/users/:userId/promotions/:promotionId/revoke` nhận `reason` và `operationKey`. Hai thao tác ghi yêu cầu `admin.ops.manage` và MFA L2, dùng audit receipt cùng transaction. Lịch sử đọc tối đa 50 lần cấp gần nhất và giữ các redemption cũ theo TTL hiện có.
- Tái sử dụng partial unique index của subscription active theo user và operation receipt. Grant và thu hồi cập nhật AI entitlement trong cùng transaction, giữ bộ đếm đã dùng. Gói trả phí chặn cấp chồng. Khi mua cùng gói còn ưu đãi, đóng ưu đãi và cộng kỳ đã mua từ mốc hết hạn của ưu đãi. Hết hạn được tính lúc đọc bằng giờ server. Grant không tạo dòng thanh toán.
- Schema thêm các field tùy chọn vào `subscriptions` và `users.phoneNumber`. Không cần backfill hoặc đổi index. Giữ các subscription, đơn, giao dịch và redemption lịch sử. Đơn giảm giá cũ dùng giá snapshot và kiểm tra lịch sử đã dùng theo tài khoản.
- Mục AI Tutor chỉ điều chỉnh credit. Mọi thao tác cấp gói mới dùng mục Người dùng để kiểm tra vai trò và bảo toàn gói đang hoạt động.

---

### 3.3. Notification Center

`notifications` lưu nội dung văn bản, loại, mức ưu tiên, nguồn và vòng đời. `notification_recipients` lưu mỗi lần phân phối theo khóa duy nhất `(notificationId, userId)`; `userId` tham chiếu ObjectId của `users`. Chỉ thông báo đã phát hành, còn hạn 7 ngày và có biên nhận của chính người dùng mới xuất hiện trong hộp thư và số chưa đọc. Thu hồi ẩn ngay ở lần tải tiếp theo. Admin giữ lịch sử phân phối và tổng hợp số gửi/nhận/đọc trong 90 ngày; hai collection chưa có TTL xóa dữ liệu.

Admin xem trước số lượng theo role, entitlement thực tế hoặc danh sách tài khoản. Backend tính lại tập người nhận lúc gửi, dùng transaction ghi biên nhận theo lô 200 và chuyển trạng thái sau khi ghi thành công. Đích điều hướng là các tuyến nội bộ cho phép và tiếp tục qua kiểm tra quyền của trang đích. Nội dung được hiển thị dưới dạng văn bản.

Trong Admin Console, mở **Vận hành → Thông báo → Tạo thông báo**. Chọn nhóm nhận, kiểm tra bản xem trước và số người, rồi lưu bản nháp. Mở **Chi tiết → Gửi** để xác nhận với MFA. Mục **Đã gửi** hiển thị số người nhận và lượt đọc; muốn rút lại thông báo, dùng **Chi tiết → Thu hồi** và ghi lý do.

Thông báo hệ thống được đưa vào hàng đợi MongoDB sau khi nghiệp vụ chính thành công. Cùng một đơn thanh toán đã kích hoạt dùng chung khóa sự kiện giữa webhook SePay và đối soát thủ công. Gửi thử kết nối và giao dịch chờ xử lý không tạo thông báo. Các producer còn lại gồm cấp/thu hồi ưu đãi, xét duyệt giảng viên, tạm khóa/khôi phục tài khoản, duyệt vào lớp, xuất bản bài học/bài tập và bài thi. Kết quả thử thách tuần chỉ được gửi sau hạn cho học sinh đã nộp và vẫn thuộc lớp. Kết quả rubric chỉ gửi cho chủ bài nộp đủ quyền và không chứa điểm hay phản hồi. Khi lớp hoặc lịch thay đổi trước lúc phân phối, bộ xử lý kiểm tra lại trạng thái nguồn.

`AdminOutboxService` dùng nhịp 30 giây hiện có để xử lý thông báo đến hạn và phát hiện gói/ưu đãi hết hạn trong 7 ngày gần đây. Trường hợp còn gói thay thế hợp lệ, đã thu hồi hoặc cùng gói đã gia hạn được loại khỏi phân phối. Đợt phân phối lỗi được thử lại có backoff. Nếu chưa ghi được sự kiện vào MongoDB, mỗi tiến trình thử lại tối đa 100 sự kiện đang chờ trong bộ nhớ và ghi mã lỗi; tiến trình dừng trước khi ghi bền vững có thể làm mất sự kiện chưa lưu. Các ngả gọi lại nghiệp vụ có khóa ổn định nên có thể ghi lại cùng sự kiện an toàn.

## 4. Xác thực, Phân quyền, Media riêng tư & Caching

![Chuỗi tương tác Upload Media riêng tư, Nộp bài nguyên tử và Chấm Rubric V3](./diagrams/seq-open-work-lifecycle.svg)

### 4.1. Xác thực & Đồng bộ danh tính (Clerk)
- Trong Clerk Dashboard → User & authentication → Phone, bỏ yêu cầu số điện thoại khi đăng ký. Email/Google và MFA cho Admin tiếp tục dùng cấu hình Clerk. Số tùy chọn của KaZhen lưu riêng trong `users.phoneNumber`, chỉ trả cho chủ hồ sơ qua `/me`, xóa khi chủ tài khoản xóa hồ sơ.
- Trình duyệt lấy session JWT qua Clerk SDK và gọi API bằng header `Authorization: Bearer <token>` (không phụ thuộc cookie chéo domain giữa Vercel và Render).
- `AuthGuard` tại NestJS xác minh chữ ký JWT, hạn dùng và nguồn phát hành qua `@clerk/backend`. Ở request đầu tiên sau khi đăng ký (khi webhook có thể đến trễ), `UsersService.findOrCreateFromClerk` khởi tạo hồ sơ `student` an toàn mà không ghi đè `role` nội bộ đã cấp.
- Webhook `/api/v1/webhooks/clerk` xử lý `user.created`, `user.updated`, `user.deleted` idempotent trong cùng transaction với `webhookreceipts`, dùng `lastEventTimestamp` chặn sự kiện đến muộn (out-of-order) và vô hiệu hóa tài khoản đã xóa (`status: "deleted"`).

### 4.2. Phân quyền đa tầng & Bảo vệ Media
- **RBAC & Ownership:** `RolesGuard` kiểm tra `users.role`; quyền lớp kiểm tra trực tiếp `classes.teacherId` và `classmemberships.status === "approved"` trên DB. Với đối tượng riêng tư V3, truy cập trái phép và không tồn tại đều trả `404 OPEN_RESOURCE_NOT_FOUND` để chống dò quét ID.
- **Media Proxy & Cổng xác thực (Cloudinary):**
  - Toàn bộ audio bài riêng, PDF gốc và audio/ảnh bài nộp V3 lưu trên Cloudinary với `delivery_type: "authenticated"` (audio dùng `resource_type: "video"`).
  - Server **không bao giờ** trả URL Cloudinary đã ký trực tiếp về trình duyệt cho học liệu riêng hay bài nộp, vì URL CDN còn hạn không thể thu hồi tức thì khi học sinh bị xóa khỏi lớp (xem [ADR-006](./ADR.md#adr-006-bảo-vệ-media-riêng-tư-bằng-cloudinary-authenticated-và-backend-streaming-proxy)). Thay vào đó, API cấp `opaqueTicket` ngắn hạn (`300s` cho bài học V1/V2, `60s` gắn cứng actor + reference cho V3) và stream byte-range (`206 Partial Content`) qua NestJS sau khi kiểm tra lại quyền hiện hành.
  - Ở bước `confirm` upload V3, backend tự đọc và kiểm chứng metadata/header thực (container, codec, thời lượng WebM/MP4/MP3/WAV, kích thước pixel JPEG/PNG/WebP), từ chối mọi file giả mạo phần mở rộng hoặc vượt trần D06.

### 4.3. Chiến lược Caching
- **Dữ liệu nhạy cảm & cá nhân:** Mọi response hồ sơ (`/me`), lượt làm bài, đề riêng, bảng hạng trước hạn, luồng chat, toàn bộ `/api/v1/admin/*` và stream media riêng tư đều gắn `Cache-Control: no-store`.
- **Tài sản giao diện tĩnh:** Bộ 37 icon PNG trong `apps/web/public/images/icons/` được script `sync-app-icons.mjs` băm `SHA-256` nội dung thành query string `?v=<16-hex>` tại thời điểm build để tận dụng cache trình duyệt dài hạn mà vẫn tự làm mới tức thì khi cập nhật asset.

### 4.4. Bảo mật Admin Console, Step-Up Clerk Reverification & Chống lạm dụng (ADR-015)
- **Giới hạn IP & Trust Proxy:** Express chỉ giải mã `X-Forwarded-For` theo số hop cố định `ADMIN_TRUST_PROXY_HOPS` (mặc định `1` trên Render/production, `0` ở local); tuyệt đối không đọc `X-Forwarded-For` thô. `AdminIpAllowlistGuard` biên dịch `ADMIN_IP_ALLOWLIST` bằng `node:net` `BlockList` ngay lúc khởi động (sai cú pháp từ chối boot; rỗng trên `NODE_ENV=production` tự động chặn toàn bộ — fail closed, trả `404 NOT_FOUND` kèm signal `admin_ip_denied`).
- **RBAC theo Permission & Step-up `fva`:** Quyền kiểm tra trên tập `Permission` tĩnh từ `admin_principals` (bootstrap `super_admin` đầu tiên và người duyệt thứ hai chỉ qua CLI `pnpm --filter @kazhen/api admin:bootstrap`). Step-up kiểm tra claim `fva = [f1Age, f2Age]` của Clerk session token v2:
  - `L1` (vào console): bắt buộc `fva[1] !== -1 && fva[1] <= 720` phút (thiếu MFA hoặc quá 12h trả `404 NOT_FOUND`).
  - `L2` (thao tác nhạy cảm: khóa/mở user, đổi role, xem PII, điều chỉnh hạn mức AI, duyệt giảng viên, xử lý case an ninh): `fva[1] <= 10` phút; không đạt trả `403 STEP_UP_REQUIRED` kèm `reverification: { level: "second_factor", afterMinutes: 10 }`.
  - `L3` (thao tác nguy hiểm: quản lý admin, cấu hình hệ thống, dọn media, xuất Excel audit, chỉnh ngưỡng luật an ninh): `fva[1] <= 5` phút (`reverification: { level: "multi_factor", afterMinutes: 5 }`) **kết hợp** `AdminActionIntent` dùng 1 lần (TTL 5 phút, khớp `actorId` + `sid` + `payloadHash`). Riêng `grant_admin_role` bắt buộc luật 4 mắt (`requiredApprovals = 1` từ một admin khác có `admin.admins.manage`; nếu chưa có người duyệt thứ hai trả `409 APPROVER_UNAVAILABLE`).
- **Chống spam, Rate Limit & Lộ trình siết `azp`:**
  - `RateLimitGuard` + `SecurityEnforcementInterceptor` giới hạn theo nhóm chính sách (`default`, `join_class`, `media_grant`, `upload`, `teacher_apply`) trên khóa `userId` hoặc `HMAC(IP)` mà không phá cơ chế rate limit riêng của `ChatModule`.
  - Cờ `AUTH_REQUIRE_AZP` mặc định `"false"` để ghi nhận tín hiệu `token_missing_azp` và thống kê tỉ lệ theo ngày trên `/api/v1/admin/security/overview`; **trạng thái siết bắt buộc (`AUTH_REQUIRE_AZP=true`): Chưa áp dụng**.

---

## 5. Kiến trúc Pipeline AI Local (`apps/ai-service`, PDF Review & AI Tutor)

![Pipeline AI Tutor theo ngữ cảnh và Tạo bài ôn từ PDF](./diagrams/c4-l3-ai-pipeline.svg)

### 5.1. Dịch vụ trung gian `apps/ai-service` (Cổng `3002`)
`apps/ai-service/server.mjs` là HTTP gateway nội bộ tách biệt cấu hình/khóa model khỏi `apps/api`:
- **Hàng đợi ưu tiên 1 slot (Capacity mặc định `12` tác vụ chờ):** Vì `llama.cpp` chạy Qwen cấu hình 1 slot suy luận để kiểm soát RAM/CPU, `createModelQueue` lập lịch theo mức ưu tiên: **Priority 1 (`chat-tutor`)** → **Priority 2 (`grading` — alias dự phòng, hiện chưa kích hoạt tự chấm)** → **Priority 3 (`pdf-review`)**. Tác vụ chờ đủ `60 giây` được nâng lên mức `0` (anti-starvation). Yêu cầu `pdf-review-ocr` gọi trực tiếp sang container `PaddleOCR-VL-1.6` riêng, không bị nghẽn bởi hàng đợi Qwen.
- **Giao thức & Hủy tác vụ:**
  - `GET /api/v1/models` và `GET /api/v1/models/:id`: kiểm tra sức khỏe và đối chiếu danh mục model thực tế trên `llama.cpp`.
  - `POST /api/v1/chat/completions`: trả JSON chuẩn cho `pdf-review` / `pdf-review-ocr` (timeout `420s`, chờ hàng tối đa `180s`); riêng `chat-tutor` trả luồng `application/x-ndjson` (`{"state":"QUEUED"}` → `{"state":"THINKING"}` → `{"result":...}`, chờ hàng tối đa `75s`, suy luận tối đa `85s`).
  - `DELETE /api/v1/tutor-requests/:id`: rút ngay tác vụ Tutor đang nằm trong hàng đợi (`200`), hoặc trả `409` nếu model đã bắt đầu tính toán (khi đó API bỏ kết quả muộn nhưng vẫn giữ slot tới khi upstream trả về để phản ánh đúng trạng thái bận của `llama.cpp`).
- **Circuit Breaker:** Sau `3` lỗi suy luận Tutor liên tiếp, mạch tự ngắt (`503 AI_SERVICE_UNAVAILABLE`) trong `30 giây`, sau đó chỉ cho phép `1` request thăm dò (half-open probe) trước khi mở lại bình thường.

### 5.2. Luồng Tạo bài ôn từ PDF (`PdfReviewModule`)
1. Nhận 1–3 tệp PDF (≤ `25 MiB`/tệp), phân bổ đều số mục cần tạo cho từng tệp.
2. Trích xuất lớp văn bản bằng `pdfjs-dist` trước; chỉ gọi `PaddleOCR-VL-1.6` cho các trang thiếu chữ trong ngân sách tối đa `9 trang OCR` và phân tích tối đa `6 trang hình/biểu đồ` (khi bật `PDF_REVIEW_AI_VISION=1`).
3. Chia nhóm ngữ cảnh (≤ `6.000 ký tự`/lượt, tối đa 5 mục/nhóm). Với dạng **Trắc nghiệm**, hệ thống chạy **quy trình kiểm chứng 2 lượt độc lập**: lượt 1 sinh câu hỏi kèm trích dẫn, lượt 2 yêu cầu Qwen tự giải lại dựa trên các đoạn văn bản đánh số — chỉ giữ lại câu có đáp án trùng khớp giữa hai lượt.

### 5.3. Luồng Trợ lý ứng dụng & AI Tutor (`ChatModule`)
1. **Kiểm soát tần suất & Phiên:** Giới hạn tại MongoDB mặc định `15 requests/phút`, cách nhau tối thiểu `1.000 ms` (vượt ngưỡng trả `429` kèm `Retry-After`), tối đa `1` request đang chạy/tài khoản với lease `210 giây`.
2. **Định tuyến 2 tầng & Bảo vệ đáp án:** Các câu hỏi thao tác ứng dụng, gói thành viên, hồ sơ giảng viên được trả lời trực tiếp từ kho hướng dẫn đã duyệt (`chat-help.ts`) kết hợp dữ liệu thật của tài khoản mà **không trừ lượt Tutor** (vẫn hoạt động khi Qwen bận hoặc hết lượt). Với câu hỏi học thuật hoặc gợi ý câu đang luyện, backend kiểm tra trạng thái lượt làm trên DB: nếu câu chưa được kiểm tra hoặc thuộc kỳ thi chưa công bố thì chỉ cấp gợi ý phương pháp, tuyệt đối không dịch đáp án hay tiết lộ lời giải.
3. **Kho kiến thức (RAG) & Từ điển:** Kết hợp quy tắc ngữ pháp nội bộ (`chat-policy.ts`), các trang PDF học liệu đã duyệt nhập qua `ingest-chat-knowledge.mjs` (tìm theo từ khóa Hán tự hoặc vector qua dịch vụ tùy chọn `multilingual-e5-small`), và tra từ chính xác trên file `CC-CEDICT` cục bộ (khi bật `CHAT_EXTERNAL_KNOWLEDGE_ENABLED=true`, không gửi dữ liệu người dùng ra internet). Ẩn email/chuỗi nhạy cảm trước khi đưa hội thoại sang Qwen.

---

## 6. Chiến lược Xử lý lỗi & Quy tắc Retry

| HTTP Status | Mã lỗi tiêu biểu | Retryable | Hành vi xử lý bắt buộc ở Client & Server |
| :---: | --- | :---: | --- |
| `400` | `VALIDATION_ERROR`, `CHALLENGE_*`, `OPEN_CONTENT_INVALID`, `OPEN_DEADLINE_PASSED`, `MEDIA_DURATION_TOO_LONG` | `false` | Hiển thị lỗi theo mã/trường trên UI ngôn ngữ hiện tại; giữ bản nháp cục bộ để người dùng sửa, tạo `operationKey` mới cho thao tác mới. |
| `401` | `UNAUTHENTICATED`, `ADMIN_SESSION_EXPIRED`, `GRANT_EXPIRED`, `OPEN_GRANT_EXPIRED` | `false` | Nếu là vé media hết hạn: tự gọi endpoint `/renew` hoặc `/grant` để lấy vé mới và giữ nguyên vị trí phát; nếu hết phiên Clerk hoặc phiên Admin Console: xóa cache hiển thị nhạy cảm và yêu cầu xác thực lại. |
| `403` / `404` | `FORBIDDEN`, `ACCOUNT_SUSPENDED`, `ACCOUNT_RESTRICTED`, `STEP_UP_REQUIRED`, `ADMIN_FORBIDDEN`, `FORBIDDEN_CLASS_ACCESS`, `NOT_FOUND`, `OPEN_RESOURCE_NOT_FOUND` | `false` | Với `STEP_UP_REQUIRED`: chuyển `error.reverification` cho Clerk `useReverification` để mở xác thực MFA rồi gửi lại; với `ACCOUNT_RESTRICTED`: hiển thị thời hạn `error.restriction.expiresAt`; với lỗi quyền khác: dừng truy cập ngay, không lộ sự tồn tại của tài nguyên riêng tư hay Admin Console. |
| `409` | `OPERATION_KEY_CONFLICT`, `REVISION_CONFLICT`, `APPROVER_UNAVAILABLE`, `ADMIN_INTENT_*`, `CHALLENGE_LOCKED_ATTEMPTS_EXIST`, `OPEN_REVISION_CONFLICT`, `CHAT_ACTIVE_REQUEST` | `false` | Với lỗi xung đột `revision` (OCC đa tab): đọc `currentRevision` trả về, giữ nội dung sửa cục bộ để người dùng hợp nhất, không tự ghi đè. |
| `413` / `415` / `416` | `PAYLOAD_TOO_LARGE`, `EXPORT_TOO_LARGE`, `OPEN_FILE_TOO_LARGE`, `OPEN_MEDIA_TYPE_UNSUPPORTED`, `RANGE_NOT_SATISFIABLE` | `false` | Từ chối file vượt giới hạn policy, bản xuất Excel vượt trần `200.000` dòng (cần chia nhỏ khoảng thời gian) hoặc sai định dạng thực tế sau khi kiểm magic bytes/decoder. |
| `429` | `RATE_LIMITED`, `ACCOUNT_RESTRICTED`, `OPEN_QUOTA_EXCEEDED`, `CHAT_ERROR_COOLDOWN` | `true` | Tôn trọng tuyệt đối header `Retry-After` hoặc thời gian chờ cooldown; chặn vòng lặp gửi lại tức thời. |
| `502` / `503` / `504` | `UPSTREAM_ERROR`, `SERVICE_UNAVAILABLE`, `UPSTREAM_TIMEOUT` | `true` | Giữ nguyên trạng thái "Chưa lưu/Đang thử lại"; với mutation chỉ được phép retry có giới hạn bằng **đúng `operationKey` cũ** để chống tạo bản ghi hoặc cộng thưởng trùng. |

---

## 7. Chiến lược Kiểm thử (Testing Strategy)

Dự án sử dụng trình chạy kiểm thử bản địa `node --test` (Node.js 24) kết hợp kiểm tra kiểu tĩnh TypeScript nghiêm ngặt trên toàn workspace:

1. **Kiểm tra kiểu & Build tĩnh (`pnpm typecheck` & `pnpm build`):** Bắt buộc đồng bộ danh mục icon (`sync-app-icons.mjs --check`), sinh kiểu route Next.js (`next typegen`) và biên dịch `tsc` không lỗi cho cả `@kazhen/api` và `@kazhen/web`.
2. **Contract & Unit Tests (Không cần kết nối dịch vụ ngoài):**
   - Kiểm tra envelope, DTO whitelist, operation fingerprint, công thức điểm V1/V2/V3, xếp hạng `1, 1, 3`, bộ lọc quyền, state machine nháp/nộp V3, chuỗi bảo mật 7 lớp Admin Console / audit hash-chain / xuất `.xlsx` / chống lạm dụng (`test:admin`), luồng PDF review, chống trôi hợp đồng OpenAPI (`test:contract`, `test:practice`, `test:scoring`, `test:challenges`, `test:attempts`, `test:submission`, `test:leaderboard`) và bộ test giao diện/known-totals trên `@kazhen/web` (`apps/web/test/*.test.mjs`, bao gồm `admin-dashboard.test.mjs`).
3. **Replica-Set Database Integration Tests (`apps/api/test/*-db.test.mjs`, `test:admin-db`, `chat-lifecycle.test.mjs`):**
   - Chạy trên MongoDB Replica Set thật (Atlas hoặc container replica set cục bộ) với cờ an toàn `ENABLE_DB_FIXTURES=true` và `NODE_ENV !== "production"`.
   - Mỗi lần chạy tự cấp phát một database cách ly mang tiền tố `kazhen_test_*` (độ dài tên `≤ 38 bytes` tương thích giới hạn Atlas), kiểm chứng unique indexes, concurrent race conditions, rollback transaction, rồi tự `dropDatabase()` khi kết thúc. Thiếu kết nối thật test sẽ báo lỗi rõ ràng, không dùng mock để báo PASS giả.
4. **Browser, Load & DR Harnesses (`.tools/*.mjs`):**
   - Kiểm thử giao diện headless/trình duyệt thật ở các kích thước `320px`, `390px`, `768px`, `1280px`, phóng đại `200%`, bàn phím/IME và reduced motion.
   - Kiểm thử sao lưu/khôi phục mã hóa (`.tools/backup-core.test.mjs`, `.tools/v2-p303-drill.mjs`) xác nhận bảo toàn BSON types, indexes, bảng hạng và tính bất biến của thưởng sau khi khôi phục vào namespace cách ly.
