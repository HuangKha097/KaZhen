# API contract — P1-01

Nguồn: plan §2.3; PRD BR-01/02 (điểm/XP do server tính, retry không cộng trùng). Ticket này cung cấp nền contract, không triển khai business endpoints của các ticket sau.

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

## OpenAPI và giới hạn scaffold

[openapi.json](openapi.json) hiện có 13 path (P1-03 thêm `/me`), sinh bằng Nest Swagger. Có input DTO, bearer auth của profile, response envelopes, error schema, metadata phân trang và binary stream. Response data của các spike giữ object mở do các schema business thuộc ticket sau. Artifact dùng nội bộ trong repo; **không mount Swagger UI/JSON qua HTTP**, kể cả production. Test so sánh artifact để phát hiện drift. Export dùng controller thật với service giả lập, không kết nối provider.

Routes `/users/me`, `/media/upload`, grant/renew/membership và `/spike/*` là routes Phase 0, không phải API nghiệp vụ hoàn chỉnh theo bảng route dự kiến của plan. Giữ nguyên đường dẫn trong P1-01. DTO media vẫn nhận identity fixture của spike; auth/ownership giáo viên và loại bỏ fixture routes thuộc P1-05/P2. Không coi whitelist là kiểm chứng phân quyền production.

Thay đổi envelope có chủ đích: client đọc `response.data` thay vì top-level payload; error đọc `error.code/fields`, không parse message. Các probe `.tools/*` của Phase 0 ghi nhận contract cũ, không phải suite nghiệm thu P1-01; cần migrate nếu dùng lại trên API mới. Báo cáo Phase 0 được giữ nguyên là bằng chứng lịch sử.

Tham khảo triển khai: [Nest validation](https://docs.nestjs.com/techniques/validation), [Nest OpenAPI](https://docs.nestjs.com/openapi/introduction).

## Hồ sơ — P1-03

Theo quyết định người dùng ngày 2026-09-30, `GET /me` là đường dẫn chuẩn theo plan; `GET /users/me` giữ tương thích và trả cùng envelope `{data:{status:"ok",user:{id,clerkUserId,role,locale,displayName,status,createdAt,updatedAt}}}`. Cả hai lấy chủ hồ sơ từ token, không nhận userId client, trả `Cache-Control: no-store`.

`PATCH /me` nhận duy nhất `displayName?: string`, `locale?: "vi" | "en"`; null, kiểu sai và trường thừa bị 400; trường bỏ qua giữ nguyên. Repository chỉ `$set` hai trường này vào hồ sơ active của subject trong token. Hồ sơ đã deleted bị 403, không phục hồi bằng PATCH. Password, username, external identities do Clerk quản lý; không sao chép vào MongoDB. Guard token hiện hữu được tái sử dụng; lifecycle webhook và hardening authorization đầy đủ vẫn thuộc các ticket sở hữu.

## Media API — P2-04

Các route spike `/media/upload`, `/media/membership/set-status` và `DELETE /media/:assetId` đã được gỡ khỏi API. P0-05 vẫn là bằng chứng lịch sử, không phải contract hiện hành.

- `POST /api/v1/media/upload-signature`: chỉ giáo viên có Clerk token và role trong DB. Body `{scope: "public"|"class", classId?: string, mimeType: string, sizeBytes: number}`; lớp riêng phải là lớp active của chính giáo viên. Trả `assetId`, URL Cloudinary video upload, các signed fields cố định (`authenticated`, `eager MP3`, `overwrite=false`), giới hạn 20.000.000 bytes/300 giây. Browser kiểm tra size/MIME trước khi gửi; backend kiểm tra metadata thật ở bước confirm.
- `POST /api/v1/media/confirm`: cùng giáo viên gọi với `{assetId}` sau upload. Backend đọc Cloudinary Admin API với `media_metadata`, kiểm tra public ID, delivery type, định dạng MP3/M4A/WAV, bytes, duration, audio codec và không có video; kiểm tra bản MP3 sẵn sàng. File không hợp lệ bị xóa trên Cloudinary và không được gắn vào bài.
- Khi xuất bản, mọi `audioAssetId` trong nội dung/câu hỏi phải ở trạng thái ready, đúng giáo viên, đúng public/class và classId. ID thiếu/chưa xác nhận/sai quyền bị từ chối.
- `POST /api/v1/media/:assetId/grant`: cấp vé 300 giây sau khi kiểm tra asset đang gắn với phiên bản xuất bản hiện hành. Khách được nghe bài public; bài class chỉ giáo viên sở hữu hoặc thành viên approved. Bài nháp và asset chưa gắn không cấp vé cho người học.
- `POST /api/v1/media/:assetId/renew` với `{grantTicket}`: kiểm tra lại quyền, cấp vé mới 300 giây. Client giữ vị trí phát và tiếp tục yêu cầu Range bằng vé mới. Vé cũ hết hạn không phát được; nếu membership đã mất quyền thì không gia hạn.
- `GET /api/v1/media/:assetId/stream?grantTicket=...`: backend kiểm tra vé đúng asset, còn hạn và quyền lớp thực tế trên **mỗi** request, chuyển tiếp Range/206 và trả MP3 binary. Cloudinary URL ký không trả cho client. Khi rời/bị thu hồi, request byte tiếp theo nhận 403; bytes đã buffer không thể thu hồi.

Asset không còn được bản draft/published/archived nào tham chiếu và đã tồn tại quá 24 giờ được cleanup khi API khởi động và mỗi giờ khi API đang chạy. Bản ghi failed/pending cũng được xét; lỗi Cloudinary giữ bản ghi để thử lại. Grant hết hạn có TTL index và vẫn bị kiểm tra hạn ở service, không dựa vào thời điểm MongoDB dọn TTL. Bằng chứng runtime: `docs/validation/P2-04-live-evidence.json`.
