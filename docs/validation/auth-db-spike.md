# Báo cáo kiểm chứng Spike: Clerk Auth, Webhook & MongoDB Atlas Transaction (P0-04)

Ngày thực hiện: 2026-09-29  
Môi trường thực thi: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-04 — Spike Clerk, webhook và MongoDB transaction**  
Trạng thái: **Done** (11/11 kịch bản kiểm thử tích hợp thực tế ĐẠT 100%)  
Script probe tự động: [`.tools/auth-db-spike-probe.mjs`](../../.tools/auth-db-spike-probe.mjs)

---

## 1. Mục tiêu và phạm vi kiểm chứng

Theo quy định tại [`docs/kanban.md`](../kanban.md) và [`docs/plan.md`](../plan.md) mục 3 và 4:
- Kiểm chứng đường xác thực qua Clerk: cấp token thực tế từ Clerk, gửi header `Authorization: Bearer <token>` tới NestJS Backend API, xác thực chữ ký token, và tự động tạo/đọc hồ sơ người dùng tối thiểu trong MongoDB Atlas.
- Kiểm chứng các trường hợp từ chối xác thực: thiếu token, token sai format/chữ ký, token hết hạn (quá dung sai clock skew), và request có `Origin` lạ bị CORS từ chối.
- Kiểm chứng Webhook identity từ Clerk: tiếp nhận raw body, xác minh chữ ký chuẩn Svix bằng `CLERK_WEBHOOK_SIGNING_SECRET`, từ chối chữ ký giả mà không ghi dữ liệu, ghi nhận receipt chống xử lý lặp (idempotency key), và xử lý an toàn khi delivery bị lặp lại.
- Kiểm chứng tính toàn vẹn dữ liệu trên cụm replica set MongoDB Atlas thực tế: kiểm thử rollback giao dịch nhiều document không để lại dữ liệu rác/nửa chừng (zero partial data), kiểm thử commit giao dịch nguyên tử, và kiểm thử unique index chặn xung đột tranh chấp (race condition) khi có nhiều request đồng thời.

---

## 2. Kiến trúc và thành phần triển khai

### 2.1. Cấu hình Backend API (`apps/api`)
- **Framework & Libraries:** NestJS 12.1.1 (`@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`), `@clerk/backend` 3.20.1, `@nestjs/mongoose` 12.0.0, `mongoose` 9.10.2.
- **Port:** 3001, Global prefix: `api/v1`.
- **Raw Body Support:** Kích hoạt `NestFactory.create(AppModule, { rawBody: true })` trong [`apps/api/src/main.ts`](../../apps/api/src/main.ts) để lưu giữ chính xác byte stream thô phục vụ xác minh chữ ký HMAC của Webhook.
- **CORS Allowlist:** Cấu hình nguồn gốc hợp lệ (`http://localhost:3000`, preview origins), cho phép các headers cần thiết: `Content-Type, Authorization, X-Requested-With, Accept, svix-id, svix-timestamp, svix-signature, webhook-id, webhook-timestamp, webhook-signature`.

### 2.2. Schemas dữ liệu MongoDB Atlas
1. **`users` Collection** ([`apps/api/src/users/schemas/user.schema.ts`](../../apps/api/src/users/schemas/user.schema.ts)):
   - `clerkUserId`: String, bắt buộc, đánh chỉ mục duy nhất (`unique: true, index: true`).
   - `role`: Enum `['student', 'teacher']`, mặc định `'student'` (không cấp quyền giáo viên qua client).
   - `locale`: String, mặc định `'vi'`.
   - `displayName`: String.
   - `status`: Enum `['active', 'deleted']`, mặc định `'active'`.
   - Timestamps: `createdAt, updatedAt`.
2. **`webhookReceipts` Collection** ([`apps/api/src/webhooks/schemas/webhook-receipt.schema.ts`](../../apps/api/src/webhooks/schemas/webhook-receipt.schema.ts)):
   - `provider`: String, bắt buộc (vd: `'clerk'`).
   - `eventId`: String, bắt buộc (lấy từ header `svix-id`).
   - `payloadHash`: String, mã băm SHA-256 của nội dung raw webhook body.
   - `status`: Enum `['received', 'processed', 'failed']`, mặc định `'received'`.
   - Compound Unique Index: `{ provider: 1, eventId: 1 }` với `{ unique: true }`.

### 2.3. Dịch vụ & Guards tích hợp
- **`AuthGuard`** ([`apps/api/src/auth/auth.guard.ts`](../../apps/api/src/auth/auth.guard.ts)): Trích xuất Bearer token, gọi `verifyToken` của `@clerk/backend` với `CLERK_SECRET_KEY`, kiểm tra claim `azp` (nếu có) đối chiếu allowlist parties, từ chối khi thiếu, sai chữ ký hoặc hết hạn.
- **`UsersService` & `UsersController`** ([`apps/api/src/users/`](../../apps/api/src/users/)): Cung cấp endpoint `GET /api/v1/users/me` được bảo vệ bởi `AuthGuard`. Khi người dùng đăng nhập lần đầu, tự động tạo hồ sơ tối thiểu theo nguyên tắc fallback danh tính (plan.md mục 3.2).
- **`WebhooksService` & `WebhooksController`** ([`apps/api/src/webhooks/`](../../apps/api/src/webhooks/)): Cung cấp endpoint `POST /api/v1/webhooks/clerk`. Xác minh chữ ký bằng `verifyWebhook`, mở MongoDB Session Transaction, kiểm tra trùng lặp qua receipt, đồng bộ thông tin hồ sơ và lưu receipt trong cùng giao dịch.
- **`SpikeService` & `SpikeController`** ([`apps/api/src/spike/`](../../apps/api/src/spike/)): Cung cấp các thao tác kiểm chứng trực tiếp tính năng transaction rollback, commit và concurrency race protection trên cụm Atlas.

---

## 3. Bằng chứng kiểm thử tích hợp (11/11 kịch bản PASS)

Bằng chứng được ghi nhận trực tiếp từ quá trình chạy script probe tự động [`.tools/auth-db-spike-probe.mjs`](../../.tools/auth-db-spike-probe.mjs) giao tiếp với cụm MongoDB Atlas `cluster0.rjhupcl.mongodb.net` và Clerk Development instance `national-frog-11.clerk.accounts.dev`:

| STT | Kịch bản kiểm thử | Thao tác thực tế | Kết quả quan sát | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Clerk Auth - Valid Token** | Tạo user thật qua Clerk Backend API, tạo session, lấy session token JWT thật, gọi `GET /api/v1/users/me` kèm header `Authorization: Bearer <token>` | HTTP 200 OK. Backend giải mã JWT, khớp đúng `clerkUserId` (`user_3K04mle6y9hQGIPXVHsaA5Y0vcE`), tạo và trả về hồ sơ với `role: "student"` | **PASS** |
| 2 | **Token Missing** | Gọi `GET /api/v1/users/me` không kèm header Authorization | HTTP 401 Unauthorized (`Token missing or malformed`) | **PASS** |
| 3 | **Token Invalid** | Gọi `GET /api/v1/users/me` với token giả/sai chữ ký (`malformed.invalid.token.signature`) | HTTP 401 Unauthorized (`Authentication failed: Invalid JWT form`) | **PASS** |
| 4 | **Invalid Origin (CORS)** | Gọi API với header `Origin: http://malicious-attacker-domain.xyz` | CORS middleware từ chối, không trả header `Access-Control-Allow-Origin` | **PASS** |
| 5 | **Webhook Invalid Signature** | Gửi webhook với chữ ký sai (`svix-signature: v1,fake_invalid...`) tới `POST /api/v1/webhooks/clerk` | HTTP 400 Bad Request (`Webhook verification failed`). Truy vấn DB xác nhận: **0** user và **0** receipt được ghi | **PASS** |
| 6 | **Webhook Valid Signature** | Ký payload bằng `CLERK_WEBHOOK_SIGNING_SECRET` chuẩn Svix HMAC-SHA256, gửi tới `POST /api/v1/webhooks/clerk` | HTTP 201 Created (`{ received: true, processed: true }`). Giao dịch commit thành công cả document user và document receipt | **PASS** |
| 7 | **Webhook Duplicate Delivery** | Gửi lại chính xác webhook trên với cùng `svix-id` và chữ ký | HTTP 201 Created (`{ received: true, duplicate: true }`). Receipt count trong DB giữ nguyên đúng **1**, không tạo bản ghi trùng | **PASS** |
| 8 | **Transaction Rollback** | Bắt đầu MongoDB transaction, ghi user và receipt, cố tình abort transaction mô phỏng lỗi gián đoạn | Rollback thành công. Kiểm tra DB bên ngoài transaction xác nhận: **0** document tồn tại (zero partial data) | **PASS** |
| 9 | **Transaction Commit** | Bắt đầu MongoDB transaction, ghi user và receipt, commit transaction | Commit thành công. Cả 2 documents xuất hiện đồng thời và toàn vẹn trong Atlas | **PASS** |
| 10 | **Unique Index Concurrency** | Bắn đồng thời 5 requests tạo user với cùng một `clerkUserId` duy nhất | Đúng **1** request thành công, **4** requests bị chặn bởi unique index của MongoDB với mã lỗi `E11000 duplicate key error` | **PASS** |
| 11 | **Token Expired** | Lấy token Clerk có hạn 30s, đợi 33s vượt qua dung sai clock skew (5s), gọi `GET /api/v1/users/me` | HTTP 401 Unauthorized (`Authentication failed: JWT is expired`) | **PASS** |

### Tóm tắt log console từ quá trình probe:
```text
=== P0-04 Spike: Clerk, Webhook & MongoDB Atlas Transaction Probe ===

Starting NestJS API server on port 3001...
NestJS API server is live on port 3001!

--- Scenario 1: Real Clerk Auth & Profile Reading ---
Creating test user in Clerk: probe_spike_1790681311443@example.com...
Clerk user created: user_3K04mle6y9hQGIPXVHsaA5Y0vcE
[PASS] Clerk Auth - Valid Token - HTTP 200, user clerkUserId matched (user_3K04mle6y9hQGIPXVHsaA5Y0vcE), role=student

--- Scenario 2: Token Negative Tests ---
[PASS] Token Missing - HTTP 401 Unauthorized returned
[PASS] Token Invalid - HTTP 401 Unauthorized returned
Generating 30-second Clerk token for expiry test...
[PASS] Invalid Origin - CORS rejected invalid origin (no access-control-allow-origin header)

--- Scenario 3: Webhook Verification & Idempotency ---
[PASS] Webhook Invalid Signature - HTTP 400 rejected, zero data written to users and webhookreceipts
[PASS] Webhook Valid Signature - HTTP 201, processed=true, user (Webhook CreatedUser) & receipt recorded
[PASS] Webhook Duplicate Delivery - HTTP 201, duplicate=true, receipt count remains exactly 1

--- Scenario 4: MongoDB Atlas Transaction Rollback ---
[PASS] Transaction Rollback - Aborted transaction leaves 0 partial data in MongoDB Atlas

--- Scenario 5: MongoDB Atlas Transaction Commit ---
[PASS] Transaction Commit - Committed transaction atomically writes all documents in MongoDB Atlas

--- Scenario 6: Concurrency & Unique Index Protection ---
[PASS] Unique Index Concurrency - 5 concurrent requests: exactly 1 fulfilled, 4 rejected by MongoDB unique index (E11000)

--- Scenario 2c: Expired Token Verification ---
Waiting 33s for Clerk token to exceed clock skew tolerance...
[PASS] Token Expired - HTTP 401 Unauthorized returned for expired Clerk token

Shutting down server and disconnecting from DB...

========================================================
                  P0-04 PROBE SUMMARY                  
========================================================
✓ [PASS] Clerk Auth - Valid Token     : HTTP 200, user clerkUserId matched (user_3K04mle6y9hQGIPXVHsaA5Y0vcE), role=student
✓ [PASS] Token Missing                : HTTP 401 Unauthorized returned
✓ [PASS] Token Invalid                : HTTP 401 Unauthorized returned
✓ [PASS] Invalid Origin               : CORS rejected invalid origin (no access-control-allow-origin header)
✓ [PASS] Webhook Invalid Signature    : HTTP 400 rejected, zero data written to users and webhookreceipts
✓ [PASS] Webhook Valid Signature      : HTTP 201, processed=true, user (Webhook CreatedUser) & receipt recorded
✓ [PASS] Webhook Duplicate Delivery   : HTTP 201, duplicate=true, receipt count remains exactly 1
✓ [PASS] Transaction Rollback         : Aborted transaction leaves 0 partial data in MongoDB Atlas
✓ [PASS] Transaction Commit           : Committed transaction atomically writes all documents in MongoDB Atlas
✓ [PASS] Unique Index Concurrency     : 5 concurrent requests: exactly 1 fulfilled, 4 rejected by MongoDB unique index (E11000)
✓ [PASS] Token Expired                : HTTP 401 Unauthorized returned for expired Clerk token
========================================================
TOTAL SCENARIOS: 11 | PASS: 11 | FAIL: 0
FINAL RESULT: ALL TESTS PASSED (100%)
========================================================
```

---

## 4. Các giới hạn kỹ thuật và phát hiện thực tế (Backend API Limitations)

Trong quá trình thực hiện spike, các đặc tính và giới hạn kỹ thuật sau của Clerk Backend SDK và MongoDB Atlas đã được kiểm chứng và ghi nhận:

1. **Giới hạn thời gian hết hạn tối thiểu của Clerk Session Token:**
   - Khi gọi `clerkClient.sessions.getToken(sessionId, template, expiresInSeconds)`, tham số `expiresInSeconds` không chấp nhận giá trị quá nhỏ (ví dụ 1 giây trả về lỗi `422 Unprocessable Entity: expires_in_seconds is invalid`). Giá trị tối thiểu cho phép là **30 giây**.
2. **Dung sai thời gian (Clock Skew Tolerance) của Clerk JWT verification:**
   - Trong `@clerk/backend`, hằng số dung sai mặc định là `DEFAULT_CLOCK_SKEW_IN_MS = 5000` (5 giây). Do đó, một token có hạn 30 giây cần tối thiểu 35 giây kể từ thời điểm phát hành (`iat`) thì `verifyToken` mới kích hoạt lỗi `TokenExpired`. Cơ chế này giúp chống lỗi lệch đồng hồ giữa các máy chủ phân tán.
3. **Bắt buộc raw body cho Webhook Svix verification:**
   - Thuật toán ký Svix tính chữ ký dựa trên chuỗi byte chính xác của HTTP body. Nếu Express phân tích JSON trước khi đưa qua hàm kiểm tra chữ ký, việc định dạng lại khoảng trắng hay thứ tự key sẽ làm sai lệch HMAC. Cấu hình `rawBody: true` trên NestJS là điều kiện tiên quyết bắt buộc.
4. **Hỗ trợ Transaction trên MongoDB Atlas M0 Free Sandbox:**
   - Cụm MongoDB Atlas M0 của dự án là cụm replica set 3 thành viên (`atlas-pshw6q-shard-0`), cho phép thực thi `startSession()` và `session.startTransaction()` đầy đủ tính năng ACID mà không gặp trở ngại như phiên bản MongoDB Standalone cục bộ.
5. **Độc lập định tuyến người dùng:**
   - Quyền hạn (`role: "student"` / `"teacher"`) được quản lý hoàn toàn ở database MongoDB Atlas backend, không cho phép nhận role từ client body hay metadata không xác thực từ frontend.

---

## 5. Kết luận và nghiệm thu

Ticket **P0-04 — Spike Clerk, webhook và MongoDB transaction** đã thỏa mãn 100% các điều kiện hoàn thành trong `kanban.md`:
- [x] Token hợp lệ đọc đúng hồ sơ.
- [x] Token thiếu / sai / hết hạn / origin không hợp lệ bị từ chối chính xác.
- [x] Webhook sai chữ ký không ghi dữ liệu; delivery lặp không tạo trùng dữ liệu (chống lặp bằng receipt).
- [x] Transaction rollback không để lại nửa dữ liệu; unique index chặn triệt để race condition khi có tranh chấp đồng thời.
- [x] Toàn bộ kiểm thử chạy với dịch vụ Clerk và cụm Atlas thật, không dùng mock ảo.
- [x] Mã nguồn và tài liệu tuân thủ nghiêm ngặt bảo mật: không lưu secret values hay token thô vào kho lưu trữ Git.
