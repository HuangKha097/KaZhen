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
| **Hồ sơ & Tiến độ** | `GET /me`, `GET /users/me`, `PATCH /me`<br>`GET /me/progress`, `GET /progress/*` | Clerk Bearer JWT. `PATCH /me` chỉ nhận `displayName` và `locale` (`vi`\|`en`); `GET /me` đính kèm `canReviewTeachers` khi Clerk ID thuộc danh sách reviewer; trả `Cache-Control: no-store`. |
| **Lớp học** | `POST /classes`, `GET /classes`, `POST /classes/join`<br>`PATCH /classes/:classId/members/:memberId` | Giáo viên tạo lớp (sinh mã 6 ký tự) và duyệt/từ chối/thu hồi thành viên; học sinh gửi mã tham gia hoặc rời lớp. |
| **Bài học & Media học liệu** | `GET /lessons`, `POST /lessons`, `GET /lessons/:id`, `PATCH /lessons/:id`, `POST /lessons/:id/publish`<br>`POST /media/upload`, `POST /media/:assetId/grant`, `POST /media/:assetId/renew`, `GET /media/:assetId/stream` | Khách xem bài `public` đã xuất bản; thành viên `approved` xem bài `class`. Audio học liệu phát qua Backend Streaming Proxy hỗ trợ `Range` (`206 Partial Content`), kiểm tra lại membership trên mỗi request. |
| **Tạo bài từ PDF & Luyện tập** | `POST /lessons/:lessonId/pdf-review` (và `/stream` NDJSON)<br>`POST /lessons/:lessonId/pdf-review/pages/:page`<br>`POST /lessons/:lessonId/pdf-review/activity`<br>`POST /classes/:classId/challenges/pdf-review/stream`<br>`POST /practice-attempts`, `GET /practice-attempts/:attemptId`<br>`POST /practice-attempts/:attemptId/answers`, `POST /practice-attempts/:attemptId/complete`<br>`GET /practice-attempts/:attemptId/review-sources/:index`<br>`GET /practice-attempts/:attemptId/units/:unitId/image`<br>`GET /practice-attempts/class-lesson/:id/results`<br>`GET /me/practice-attempts` | Giáo viên tạo nháp câu hỏi từ 1–3 PDF, render trang JPEG để cắt ảnh câu hỏi, lưu hoạt động kèm PDF gốc trên Cloudinary `authenticated`. Học sinh làm bài, chấm câu trả lời đầu tiên, đọc PDF nguồn/ảnh cắt khi còn quyền lớp và cộng +10 XP nguyên tử khi hoàn thành. |
| **Thử thách tuần (V2)** | `POST /classes/:classId/challenges`, `GET /classes/:classId/challenges`<br>`GET /classes/:classId/challenges/:id`, `PATCH /classes/:classId/challenges/:id`<br>`POST /classes/:classId/challenges/:id/publish`<br>`GET /classes/:classId/challenges/current`<br>`POST /challenges/:id/start`, `PATCH /challenges/:id/attempt`<br>`POST /challenges/:id/submit`, `GET /challenges/:id/leaderboard` | Giáo viên quản lý đề tuần Việt Nam (chặn sửa `409` khi `isLocked = true`). Học sinh `approved` bắt đầu 1 lượt duy nhất (khóa đề nguyên tử), autosave theo `revision` OCC, nộp đủ 100% câu trước `deadline` (+10 XP & streak). Bảng hạng ẩn điểm trước hạn, xếp hạng `1, 1, 3` sau hạn. |
| **Bài Nói/Viết & Rubric (V3)** | `POST /classes/:classId/open-activities`, `GET /classes/:classId/open-activities`<br>`GET /open-activities/:id`, `PATCH /open-activities/:id`<br>`POST /open-activities/:id/publish`, `POST /open-activities/:id/archive`<br>`POST /open-activities/:id/draft`, `GET /open-submission-drafts/:id`, `PATCH /open-submission-drafts/:id`<br>`POST /open-submission-drafts/:id/media-intents`, `POST /open-media-intents/:id/confirm`<br>`DELETE /open-submission-drafts/:id/assets/:assetId`, `POST /open-submission-drafts/:id/submit`<br>`POST /open-submissions/:id/reopen`, `GET /me/open-submissions`<br>`GET /open-submissions/:id`, `GET /open-submissions/:id/history`<br>`GET /classes/:classId/open-submissions`<br>`POST /open-submissions/:id/assessments`, `PATCH /open-assessments/:id`, `POST /open-assessments/:id/publish`<br>`POST /open-submission-assets/:id/grant`, `POST /open-submission-assets/:id/grant/renew`<br>`GET` & `HEAD /open-submission-assets/:id/stream` | 25 route tách biệt trong `OpenWorkModule`. Mọi đột biến kiểm tra `expectedRevision` (OCC) và `operationKey`. Upload media qua intent có hạn mức → xác nhận metadata thực từ Cloudinary/decoder → nộp bất biến (+10 XP lần đầu tại `openRewardEvents`) → chấm rubric theo trọng số → stream binary qua vé `60 giây` gắn cứng actor & reference. |
| **AI Tutor & Gói nâng cấp** | `GET /plans`, `GET /chat/entitlement`<br>`GET /chat`, `DELETE /chat`<br>`POST /chat/requests`, `GET /chat/requests/:id`, `DELETE /chat/requests/:id`<br>`GET /chat/requests/:id/events` (NDJSON), `PUT /chat/requests/:id/feedback` | `GET /plans` công khai danh mục gói tham khảo; các route `/chat*` yêu cầu Clerk JWT, kiểm soát 1 request hoạt động/tài khoản (lease `210s`), đặt trước và quyết toán lượt Tutor trong transaction. |
| **Xét duyệt giảng viên** | `GET /teacher-applications/me`, `POST /teacher-applications/me`<br>`GET /teacher-applications`, `GET /teacher-applications/:userId`<br>`POST /teacher-applications/:userId/review`<br>`GET /teacher-applications/:userId/proofs/:id` | Chủ hồ sơ `student` lưu nháp hoặc nộp multipart kèm 1–3 minh chứng (PDF/JPG/PNG ≤ 2 MiB, kiểm magic bytes). Reviewer được cấu hình duyệt/đình chỉ nguyên tử cùng `users.role` và đẩy thông báo vào mail outbox. |

*(Lưu ý: `SpikeController` dưới `/spike/*` chỉ phục vụ các phép kiểm hạ tầng có rào chắn `ENABLE_DB_FIXTURES=true` trên database `kazhen_test_*`, bị vô hiệu hóa hoàn toàn trên môi trường vận hành).*

---

## 3. Thiết kế Cơ sở dữ liệu (MongoDB Atlas — 29 Collections)

![Mô hình dữ liệu và 29 Collections của KaZhen](./diagrams/data-model-erd.svg)

Hệ thống sử dụng **MongoDB Atlas Replica Set** thông qua Mongoose 9.10.2 (`strict: "throw"`, tắt `autoIndex` trên các schema sản phẩm để kiểm soát chỉ mục tường minh) kết hợp một số collection chuyên biệt dùng MongoDB native driver trong cùng connection pool.

### 3.1. Quản lý Chỉ mục & Giao dịch (`FoundationsModule` & `TransactionService`)
- **Bootstrap Gate:** `FoundationIndexesService.onApplicationBootstrap` tạo và đối chiếu `listIndexes()` cho các foundation models trước khi mở cổng nhận traffic; nếu thiếu/sai cấu hình chỉ mục hoặc xuất hiện TTL trái phép thì ứng dụng dừng khởi động thay vì tự xóa dữ liệu. Các collection V3 dùng công cụ migration bổ sung (`apps/api/scripts/v3-p1-01-migrate.mjs`) có chế độ dry-run và JSON Schema validator mức `strict` trên server MongoDB.
- **Giao dịch đa tài liệu:** `TransactionService.run(callback)` mở phiên giao dịch replica set (`readConcern: "snapshot"`, `writeConcern: "majority"`, `readPreference: "primary"`). Mọi lệnh truy vấn trong callback truyền `session` và `await` tuần tự; tuyệt đối không gọi HTTP/Cloudinary/Resend bên trong callback vì driver có thể retry toàn bộ hàm khi gặp xung đột tạm thời.

### 3.2. Danh mục đầy đủ 29 Physical Collections trong Source Code

| Nhóm | Tên Collection vật lý | Ràng buộc / Chỉ mục chính & Vai trò |
| --- | --- | --- |
| **Nền tảng & Định danh (4)** | `users` | Unique `clerkUserId`; lưu `role` (`student`\|`teacher`), `locale`, `displayName`, `status`, `lastEventTimestamp`. Không lưu mật khẩu. |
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

---

## 4. Xác thực, Phân quyền, Media riêng tư & Caching

![Chuỗi tương tác Upload Media riêng tư, Nộp bài nguyên tử và Chấm Rubric V3](./diagrams/seq-open-work-lifecycle.svg)

### 4.1. Xác thực & Đồng bộ danh tính (Clerk)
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
- **Dữ liệu nhạy cảm & cá nhân:** Mọi response hồ sơ (`/me`), lượt làm bài, đề riêng, bảng hạng trước hạn, luồng chat và stream media riêng tư đều gắn `Cache-Control: no-store`.
- **Tài sản giao diện tĩnh:** Bộ 35 icon PNG trong `apps/web/public/images/icons/` được script `sync-app-icons.mjs` băm `SHA-256` nội dung thành query string `?v=<16-hex>` tại thời điểm build để tận dụng cache trình duyệt dài hạn mà vẫn tự làm mới tức thì khi cập nhật asset.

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
| `401` | `UNAUTHENTICATED`, `GRANT_EXPIRED`, `OPEN_GRANT_EXPIRED` | `false` | Nếu là vé media hết hạn: tự gọi endpoint `/renew` hoặc `/grant` để lấy vé mới và giữ nguyên vị trí phát; nếu hết phiên Clerk: xóa cache hiển thị nhạy cảm và yêu cầu đăng nhập lại. |
| `403` / `404` | `FORBIDDEN`, `FORBIDDEN_CLASS_ACCESS`, `NOT_FOUND`, `OPEN_RESOURCE_NOT_FOUND` | `false` | Dừng truy cập ngay; không lộ sự tồn tại của tài nguyên riêng tư người khác. |
| `409` | `OPERATION_KEY_CONFLICT`, `CHALLENGE_LOCKED_ATTEMPTS_EXIST`, `OPEN_REVISION_CONFLICT`, `CHAT_ACTIVE_REQUEST` | `false` | Với lỗi xung đột `revision` (OCC đa tab): đọc `currentRevision` trả về, giữ nội dung sửa cục bộ để người dùng hợp nhất, không tự ghi đè. |
| `413` / `415` / `416` | `PAYLOAD_TOO_LARGE`, `OPEN_FILE_TOO_LARGE`, `OPEN_MEDIA_TYPE_UNSUPPORTED`, `RANGE_NOT_SATISFIABLE` | `false` | Từ chối file vượt giới hạn policy hoặc sai định dạng thực tế sau khi kiểm magic bytes/decoder. |
| `429` | `RATE_LIMITED`, `OPEN_QUOTA_EXCEEDED`, `CHAT_ERROR_COOLDOWN` | `true` | Tôn trọng tuyệt đối header `Retry-After` hoặc thời gian chờ cooldown; chặn vòng lặp gửi lại tức thời. |
| `502` / `503` / `504` | `UPSTREAM_ERROR`, `SERVICE_UNAVAILABLE`, `UPSTREAM_TIMEOUT` | `true` | Giữ nguyên trạng thái "Chưa lưu/Đang thử lại"; với mutation chỉ được phép retry có giới hạn bằng **đúng `operationKey` cũ** để chống tạo bản ghi hoặc cộng thưởng trùng. |

---

## 7. Chiến lược Kiểm thử (Testing Strategy)

Dự án sử dụng trình chạy kiểm thử bản địa `node --test` (Node.js 24) kết hợp kiểm tra kiểu tĩnh TypeScript nghiêm ngặt trên toàn workspace:

1. **Kiểm tra kiểu & Build tĩnh (`pnpm typecheck` & `pnpm build`):** Bắt buộc đồng bộ danh mục icon (`sync-app-icons.mjs --check`), sinh kiểu route Next.js (`next typegen`) và biên dịch `tsc` không lỗi cho cả `@kazhen/api` và `@kazhen/web`.
2. **Contract & Unit Tests (Không cần kết nối dịch vụ ngoài):**
   - Kiểm tra envelope, DTO whitelist, operation fingerprint, công thức điểm V1/V2/V3, xếp hạng `1, 1, 3`, bộ lọc quyền, state machine nháp/nộp V3, luồng PDF review và chống trôi hợp đồng OpenAPI (`test:contract`, `test:practice`, `test:scoring`, `test:challenges`, `test:attempts`, `test:submission`, `test:leaderboard`, `apps/web/test/*.test.mjs`).
3. **Replica-Set Database Integration Tests (`apps/api/test/*-db.test.mjs`, `chat-lifecycle.test.mjs`):**
   - Chạy trên MongoDB Replica Set thật (Atlas hoặc container replica set cục bộ) với cờ an toàn `ENABLE_DB_FIXTURES=true` và `NODE_ENV !== "production"`.
   - Mỗi lần chạy tự cấp phát một database cách ly mang tiền tố `kazhen_test_*` (độ dài tên `≤ 38 bytes` tương thích giới hạn Atlas), kiểm chứng unique indexes, concurrent race conditions, rollback transaction, rồi tự `dropDatabase()` khi kết thúc. Thiếu kết nối thật test sẽ báo lỗi rõ ràng, không dùng mock để báo PASS giả.
4. **Browser, Load & DR Harnesses (`.tools/*.mjs`):**
   - Kiểm thử giao diện headless/trình duyệt thật ở các kích thước `320px`, `390px`, `768px`, `1280px`, phóng đại `200%`, bàn phím/IME và reduced motion.
   - Kiểm thử sao lưu/khôi phục mã hóa (`.tools/backup-core.test.mjs`, `.tools/v2-p303-drill.mjs`) xác nhận bảo toàn BSON types, indexes, bảng hạng và tính bất biến của thưởng sau khi khôi phục vào namespace cách ly.
