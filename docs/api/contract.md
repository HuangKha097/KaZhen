# API contract — quy ước chung và route luyện tập

Nền HTTP/DTO được ghi nhận tại P1-01. Phần cuối tài liệu cập nhật API luyện tập và PDF theo mã nguồn ngày 2026-12-04. [Kiến trúc](../plan.md#23-api-contract-và-dto) · [PRD](../prd.md)

## HTTP

- Prefix `/api/v1`; JSON success `{ "data": ... }`. List dùng `{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }`.
- Mỗi request có UUID mới do server tạo, trả qua `X-Request-Id`; không tin ID client gửi. CORS expose `X-Request-Id`, `Retry-After`.
- Error `{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request.", "fields": { "userId": ["isString"] }, "retryable": false }, "requestId": "..." }`. `fields` chỉ xuất hiện khi validate DTO; là tên constraint, không chứa giá trị đã nhập. UI dịch theo code/constraint, không parse message.
- 400 BAD_REQUEST/VALIDATION_ERROR; 401 UNAUTHENTICATED hoặc GRANT_EXPIRED; 403 FORBIDDEN; 404 NOT_FOUND; 409 CONFLICT/OPERATION_KEY_CONFLICT; 413 PAYLOAD_TOO_LARGE; 416 RANGE_NOT_SATISFIABLE; 429 RATE_LIMITED; 500 INTERNAL_ERROR; 502 UPSTREAM_ERROR; 503 SERVICE_UNAVAILABLE; 504 UPSTREAM_TIMEOUT.
- `retryable=true` cho 429/502/503/504. Retry có giới hạn; nếu server có `Retry-After` thì tôn trọng header. Mutation chỉ retry với cùng operation key/payload. P1-01 không thêm rate limiter hoặc tự tạo Retry-After.
- Không trả stack trace, provider error, token hoặc giá trị DTO lỗi. Các lỗi audio upstream hiện được chuẩn hóa thành 502; grant hết hạn có mã riêng để UI xin lại quyền.
- Webhook Clerk tiếp tục xác minh **raw bytes** theo chữ ký provider, không áp dụng whitelist DTO của client vào payload Clerk. Audio thành công 200/206 giữ binary/Range headers; không bọc JSON. Lỗi trước khi stream bắt đầu dùng envelope chung; lỗi sau khi headers đã gửi kết thúc response.

## Validation và phân trang

Global ValidationPipe: class-validator/class-transformer, whitelist + forbidNonWhitelisted, không implicit conversion. Body DTO dùng class thật; trường ngoài DTO như `role`, `score`, `xp` bị 400 trước service. Empty body của spike từ chối mọi trường. Các controller feature sau phải khai báo DTO, không dùng interface/any cho body.

`PaginationDto`: page mặc định 1, limit mặc định 20, tối đa 100. Chỉ chuyển chuỗi số nguyên dương của query; từ chối chuỗi rỗng, số mũ, số lẻ, mảng, limit vượt biên và offset vượt safe integer. `paginationWindow` cung cấp skip/limit/sort; sort ổn định `{ createdAt: -1, _id: -1 }` phải được dùng trong DB **trước** phân trang. `pageResult` tạo data/meta. Chưa có endpoint danh sách nghiệp vụ trong ticket này; không tuyên bố đã kiểm chứng query/index DB.

`ObjectIdDto` kiểm tra 24 hex cho ID MongoDB. Không dùng nó cho ID Clerk/Cloudinary: route media hiện dùng public ID string URL-encoded. `UtcTimestampDto` yêu cầu ISO UTC có milliseconds và Z, kiểm tra ngày lịch hợp lệ. Ngày streak Việt Nam vẫn theo BR-03, chưa triển khai ở đây.

## Operation keys

`OperationKeyDto.operationKey`: 1–128 ký tự ASCII chữ/số/underscore/hyphen, bắt buộc; dành cho start/answer/complete theo plan. Key mới cho thao tác/lượt mới, cùng key cho retry. Đây là field body, không cần thêm CORS header.

`operationFingerprint(actorId, operation, resourceId, payload)` tạo SHA-256 từ JSON canonical (sort object keys, giữ thứ tự array). Chỉ truyền payload JSON đã validate và actor/resource đã xác minh ở server. Key không thuộc payload đem hash. Phạm vi record là actor + operation + resource + operationKey.

`replayOperation(stored, fingerprint)` trả lại result cũ nếu fingerprint giống; khác payload/scope trả 409 OPERATION_KEY_CONFLICT. Không dùng cache memory để tuyên bố idempotency bền vững. Ticket sở hữu start/answer/complete phải lưu key/fingerprint/result nguyên tử cùng mutation và unique index, kiểm tra race/restart/rollback. P1-01 chỉ kiểm chứng primitives replay/conflict; chưa triển khai lưu key hay cộng XP.

## Artifact OpenAPI nền P1-01

[openapi.json](openapi.json) là artifact của bộ `test:contract`, gồm 13 đường dẫn tính cả `/me` được thêm ở P1-03. Artifact dùng nội bộ, sinh từ controller thật với service giả lập. Phạm vi API bổ sung được ghi ở các controller và bảng route bên dưới. Ứng dụng không mount Swagger UI/JSON qua HTTP.

Ở mốc P1-01, artifact ghi các route thử nghiệm Phase 0 cùng nền contract. Xem [controller media](../../apps/api/src/media/media.controller.ts) để đối chiếu quyền và route upload/nghe đang dùng. Bằng chứng phân quyền nằm ở các suite của tính năng tương ứng.

Thay đổi envelope có chủ đích: client đọc `response.data` thay vì top-level payload; error đọc `error.code/fields`, không parse message. Các probe `.tools/*` của Phase 0 ghi nhận contract cũ, không phải suite nghiệm thu P1-01; cần migrate nếu dùng lại trên API mới. Báo cáo Phase 0 được giữ nguyên là bằng chứng lịch sử.

Tham khảo triển khai: [Nest validation](https://docs.nestjs.com/techniques/validation), [Nest OpenAPI](https://docs.nestjs.com/openapi/introduction).

## Hồ sơ — P1-03

Theo quyết định người dùng ngày 2026-09-30, `GET /me` là đường dẫn chuẩn theo plan; `GET /users/me` giữ tương thích và trả cùng envelope `{data:{status:"ok",user:{id,clerkUserId,role,locale,displayName,status,createdAt,updatedAt}}}`. Cả hai lấy chủ hồ sơ từ token, không nhận userId client, trả `Cache-Control: no-store`.

`PATCH /me` nhận duy nhất `displayName?: string`, `locale?: "vi" | "en"`; null, kiểu sai và trường thừa bị 400; trường bỏ qua giữ nguyên. Repository chỉ `$set` hai trường này vào hồ sơ active của subject trong token. Hồ sơ đã deleted bị 403, không phục hồi bằng PATCH. Password, username, external identities do Clerk quản lý; không sao chép vào MongoDB. Guard token hiện hữu được tái sử dụng; lifecycle webhook và hardening authorization đầy đủ vẫn thuộc các ticket sở hữu.

## Bài ôn từ PDF và lượt luyện

Các route sau nằm dưới `/api/v1` và dùng phiên đã xác thực.

| Route | Nội dung và quyền |
| --- | --- |
| `POST /lessons/:lessonId/pdf-review/stream` | Giáo viên sở hữu bài gửi multipart gồm PDF, `draftVersionId` và cấu hình. API trả NDJSON gồm tiến độ, kết quả hoặc lỗi. Có route JSON tương ứng không có hậu tố `/stream`. |
| `POST /lessons/:lessonId/pdf-review/pages/:page` | Giáo viên gửi một PDF và ID bản nháp để xem trang JPEG trước khi cắt ảnh cho câu hỏi. |
| `POST /lessons/:lessonId/pdf-review/activity` | Lưu multipart gồm `activity` là JSON theo `CreateActivityDto` và các PDF gốc. Yêu cầu `expectedDraftVersionId` khớp. |
| `POST /classes/:classId/challenges/pdf-review/stream` | Giáo viên quản lý lớp có thể tạo nháp câu trắc nghiệm cho thử thách tuần. Việc lưu/xuất bản đi theo API của thử thách. |
| `GET /practice-attempts/:attemptId` | Chủ lượt đọc nội dung và câu đã lưu để tiếp tục. `pdfSourceNames` chỉ có khi lượt chứa PDF nguồn và người học còn quyền nội dung. |
| `GET /practice-attempts/:attemptId/review-sources/:index` | Đọc PDF gốc theo chỉ số từ 0 trong danh sách tệp. API kiểm tra chủ lượt và quyền nội dung lớp rồi trả `application/pdf` với `Cache-Control: no-store`. |
| `GET /practice-attempts/:attemptId/units/:unitId/image` | Đọc JPEG đã gắn cho câu hỏi của lượt, qua cùng kiểm tra chủ lượt và quyền lớp. |
| `GET /practice-attempts/class-lesson/:id/results` | Giáo viên đang quản lý lớp xem lượt đã hoàn thành của bài ôn trong lớp, phân trang theo contract chung. Dữ liệu gồm tên hiển thị, hoạt động, phiên bản, điểm và thời điểm hoàn thành. |

Tất cả dạng bài dùng chung `POST /practice-attempts`, `POST /practice-attempts/:attemptId/answers` và `POST /practice-attempts/:attemptId/complete`. Lật thẻ gửi `review` hoặc `remembered` và trả đánh giá với điểm `null`. Ảnh và PDF là binary, nằm ngoài JSON envelope khi thành công. Mã lỗi lưu hoặc đọc PDF nguồn là `PDF_REVIEW_SOURCE_STORAGE` khi kho tệp không phục vụ được yêu cầu. [Kiểm thử API](../validation/practice-pdf-2026-12-04.md)
