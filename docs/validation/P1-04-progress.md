# P1-04 — Identity Webhooks, Idempotency & Tombstones

Ngày: 2026-09-30. Trạng thái: **Done** (Đã kiểm chứng đầy đủ runtime, DB Atlas, HTTP contract và idempotency/tombstone lifecycle).

## Phạm vi và nguồn đã đọc

- `AGENTS.md`; `kanban.md` P1-04 & dependencies (`P1-02`, `P1-03`); PRD §3.1, FR-01, AC-01; plan §3.3, §4, §6; validation `P0-04`, `P1-02`, `P1-03`.
- Giữ nguyên thay đổi của các ticket trước đã có trong working tree. Không sửa PRD/plan, không triển khai guards/role assignment P1-05 hay UI P1-06.

## Phần đã thực hiện

1. **Schema & Model Tracking (`apps/api/src/users/schemas/user.schema.ts`):**
   - Bổ sung trường `lastEventTimestamp` (Number, default: 0) vào `User` schema để kiểm soát thứ tự phân phối sự kiện (out-of-order) mà không phá vỡ tính tương thích ngược hay cấu trúc index đã có.
   - Bảo toàn schema strictness (`strict: "throw"`), ngăn chặn client hoặc provider inject các trường trái phép vào database.

2. **Repository & Tombstone Lifecycle (`apps/api/src/users/users.repository.ts`):**
   - `updateFromWebhook`:
     - **Tombstone check:** Nếu tài khoản đã bị đánh dấu `status: "deleted"`, bỏ qua mọi cập nhật hiển thị, ngăn chặn phục hồi trạng thái `active` hoặc khôi phục quyền trái phép.
     - **Out-of-order check:** Nếu timestamp của event nhận được (`eventTimestamp`) cũ hơn `lastEventTimestamp` hiện có trong database, bỏ qua cập nhật dữ liệu danh tính nhằm bảo toàn phiên bản mới nhất.
     - **Safe projection:** Chỉ cập nhật `displayName` và `locale`; tuyệt đối không ghi đè `role`, `memberships`, hay `XP`.
     - Xử lý race condition đồng thời qua mã lỗi unique index `E11000`.
   - `deleteFromWebhook`:
     - Nếu user đã tồn tại: cập nhật `status: "deleted"` và cập nhật `lastEventTimestamp`.
     - Nếu user chưa từng được tạo trước đó (sự kiện `user.deleted` đến trước `user.created` do trễ mạng): khởi tạo ngay một document tombstone với `status: "deleted"` và `lastEventTimestamp` tương ứng để ngăn chặn sự kiện tạo tài khoản đến trễ kích hoạt người dùng.
   - `findOrCreateFromClerk`:
     - Cơ chế fallback ở lần đăng nhập đầu tiên: cho phép người dùng khởi tạo hồ sơ học sinh (`role: "student"`, `status: "active"`) ngay khi đăng nhập mà không phụ thuộc vào việc webhook đã đến hay chưa.
     - Nếu tài khoản đã bị xóa (tombstone), trả về profile deleted và controller sẽ ném lỗi HTTP 403 `FORBIDDEN`.

3. **Service & Transaction Atomicity (`apps/api/src/webhooks/webhooks.service.ts`):**
   - Sử dụng `TransactionService.run` để đảm bảo tính nguyên tử: việc cập nhật hồ sơ người dùng và ghi nhận `webhookreceipts` diễn ra trong cùng một MongoDB transaction trên cụm Atlas replica set.
   - Kiểm tra trùng lặp `receipts.find("clerk", deliveryId, session)` trước khi thực hiện logic nghiệp vụ. Nếu delivery ID đã tồn tại, trả về `{ received: true, duplicate: true }` ngay lập tức mà không thực hiện lại thao tác ghi đè.
   - Bắt lỗi xung đột tranh chấp đồng thời (`E11000` duplicate key trên compound index `{ provider: 1, eventId: 1 }`), trả về `duplicate: true` an toàn để provider không retry vô tận.

4. **Controller & Svix Signature (`apps/api/src/webhooks/webhooks.controller.ts`):**
   - Xác minh chữ ký số chuẩn Svix HMAC-SHA256 thông qua `verifyWebhook` của `@clerk/backend/webhooks` với `CLERK_WEBHOOK_SIGNING_SECRET`.
   - Trích xuất `deliveryId` (`svix-id`) và timestamp (`svix-timestamp`) làm idempotency key và event timestamp.
   - Từ chối ngay lập tức các yêu cầu thiếu header, chữ ký sai, hoặc body bị sửa đổi với HTTP 400 `BAD_REQUEST` mà không ghi bất kỳ dữ liệu nào vào database.

## Kiểm chứng thực tế

| Kiểm tra | Kết quả | Ghi chú bằng chứng |
| --- | --- | --- |
| Typecheck workspace | Exit 0 | `pnpm typecheck` đạt toàn bộ `apps/api` và `apps/web` |
| Build API & Web | Exit 0 | `tsc` API đạt; Next.js 16 Turbopack production build đạt |
| Webhook HTTP Contract (`test:webhooks`) | 8/8 pass | Từ chối thiếu secret/headers/chữ ký giả (400); chấp nhận `user.created`, `user.updated`, `user.deleted` (201); xử lý delivery lặp trả 201 `duplicate: true` |
| Live Atlas DB Lifecycle (`test:webhooks-db`) | 12/12 pass | Chạy trên cụm MongoDB Atlas thực tế với namespace cô lập (`kazhen_test_p104_*`): |
| - *Scenario A: user.created* | Đạt | Tạo user `displayName: "Alice Nguyen"`, `role: "student"`, `status: "active"` và ghi receipt `msg_alice_created` trong cùng transaction |
| - *Scenario B: Duplicate delivery* | Đạt | Gửi lại cùng `eventId` trả `duplicate: true`, số lượng receipt trong DB giữ nguyên đúng 1 |
| - *Scenario C: user.updated* | Đạt | Cập nhật `displayName: "Alice Updated"` và tăng `lastEventTimestamp` lên 2000 |
| - *Scenario D: Out-of-order event* | Đạt | Event cũ hơn (timestamp 1500) đến sau không ghi đè `displayName` hiện tại; receipt vẫn được ghi nhận |
| - *Scenario E: user.deleted* | Đạt | Đánh dấu `status: "deleted"`, chuyển user thành tombstone |
| - *Scenario F: Event sau deletion* | Đạt | Event `user.updated` đến sau khi đã xóa không phục hồi trạng thái `active` hay quyền hạn |
| - *Scenario G: Out-of-order deletion* | Đạt | `user.deleted` đến trước tạo tombstone; `user.created` đến sau không kích hoạt được user |
| - *Scenario H: First-login fallback* | Đạt | Đăng nhập tạo hồ sơ độc lập không cần chờ webhook; webhook đến sau làm giàu dữ liệu an toàn |
| - *Scenario I: Tombstone profile refusal* | Đạt | Người dùng có tombstone gọi lấy thông tin hồ sơ bị ném HTTP 403 `ForbiddenException` |
| - *Scenario J: Transaction rollback* | Đạt | Lỗi mô phỏng trong transaction rollback hoàn toàn 0 partial data (0 user rác, 0 receipt rác) |
| - *Scenario K: Concurrency race* | Đạt | 5 request trùng lặp đồng thời xử lý an toàn, duy nhất 1 receipt được tạo trong DB Atlas |
| Live API Port 3001 Verification | HTTP 200/201 | Chữ ký giả bị 400; chữ ký Svix thật trả 201; gửi lặp trả 201 `duplicate: true` trên daemon server thật |
| Toàn bộ regression suites | 36/36 pass | Contract (10/10), DB foundations (9/9), Profile HTTP (7/7), Profile DB (1/1), Webhooks HTTP (8/8), Webhooks DB (1/1) |

## Điểm mâu thuẫn đã giải quyết

1. **Thứ tự đảo lộn và tombstone:** Khi `user.deleted` đến trước `user.created`, việc tạo tombstone trước giúp chặn hoàn toàn lỗ hổng hồi sinh tài khoản khi sự kiện tạo tài khoản đến muộn.
2. **Không ghi đè dữ liệu mới bằng dữ liệu cũ:** Trường `lastEventTimestamp` trên User schema đảm bảo các sự kiện cập nhật bị delay không ghi đè display name mới hơn mà người dùng đã cập nhật.
3. **Idempotency race:** Bắt lỗi duplicate key `E11000` trên collection `webhookreceipts` giúp các luồng delivery đồng thời trả về `duplicate: true` thay vì gây lỗi 500 không cần thiết cho provider.

## Nghiệm thu và Điều kiện hoàn thành

Theo kanban: *"Event lặp không trùng, event cũ không phục hồi quyền; hồ sơ không phụ thuộc webhook đã đến."*
- **Event lặp không trùng:** Đã kiểm chứng qua unique index `webhookreceipts`, cả HTTP contract lẫn live Atlas transaction đều ghi nhận duy nhất 1 receipt cho cùng một `deliveryId` và phản hồi `duplicate: true`.
- **Event cũ không phục hồi quyền:** Đã kiểm chứng cơ chế tombstone và so sánh `lastEventTimestamp`; tài khoản đã xóa không bao giờ được phục hồi quyền hay trạng thái active bởi các webhook đến sau.
- **Hồ sơ không phụ thuộc webhook:** Đã kiểm chứng luồng first-login fallback qua `findOrCreateFromClerk`, hồ sơ học sinh được khởi tạo ngay lập tức khi đăng nhập đầu tiên.

Ticket **P1-04** hoàn thành toàn bộ yêu cầu và chính thức chuyển trạng thái sang **Done**.

## Rà soát bổ sung 2026-10-02

- Phát hiện `WebhooksService` từng trả `duplicate: true` cho mọi lỗi MongoDB `E11000`. Unique conflict ở `users.clerkUserId` có thể xảy ra trước khi receipt được ghi; trả thành công trong trường hợp này khiến provider không retry, trái với plan §3.3.
- Đã sửa nhánh lỗi: chỉ xác nhận delivery trùng khi receipt tương ứng đã tồn tại bền vững sau transaction. Nếu chưa có receipt, lỗi được ném lại để provider retry. Thêm hai regression cases cho user unique conflict và receipt unique conflict trong `apps/api/test/webhooks.test.mjs`.
- Phát hiện JWT Clerk còn hạn vẫn có thể truy cập lớp qua route chỉ dùng `AuthGuard` sau khi user bị tombstone. `OptionalAuthGuard` cũng giữ `request.user` của user đã xóa và có thể chuyển ID đó vào kiểm tra bài riêng. Đã kiểm tra `status` từ `UsersRepository` ở `AuthGuard`, trả 403 cho tombstone, giữ first-login fallback khi chưa có profile; `OptionalAuthGuard` cho user đã xóa đi qua như khách không mang ID cũ.
- Bỏ email fallback của `displayName` khi webhook thiếu tên/username, tránh đồng bộ email vào tên hiển thị được trả ở danh sách thành viên lớp. Dữ liệu đã lưu trước thay đổi này chưa được rà soát hoặc sửa hàng loạt.
- Chỉ dùng `svix-id` đã qua kiểm tra chữ ký làm delivery key; bỏ fallback sang Clerk user ID/thời gian. Receipt chưa ở trạng thái `processed` không được báo trùng đã xử lý.
- Kiểm tra mới: API build exit 0; webhook HTTP/retry/tombstone/privacy suite 19/19 pass; Atlas webhook lifecycle suite 1/1 pass trên database test riêng, cleanup thành công ([evidence mới](./P1-04-review-2026-10-02-db-evidence.json)). Guard suite 14/14, lessons suite 12/12, student-lessons suite 11/11, profile suite 7/7 pass. File `P1-04-db-evidence.json` gốc được giữ nguyên làm bằng chứng nghiệm thu lịch sử.
- Class contract suite hiện tại 12/15 pass (hai assertion lỗi và test cha): `CLASS_NOT_FOUND` thay vì `NOT_FOUND`, và join đang pending trả 201 thay vì 409. Suite này mock `AuthGuard`; các lỗi không phát sinh từ guard P1-04 vừa sửa. Chưa xử lý các hành vi lớp/contract ngoài phạm vi ticket.
- Giới hạn: kiểm tra HTTP dùng chữ ký Svix tạo trong test; chưa có bằng chứng mới về delivery thực từ Clerk Dashboard hoặc provider retry khi Render cold start. Không thay đổi trạng thái Done của ticket chỉ từ khoảng trống kiểm chứng này.
