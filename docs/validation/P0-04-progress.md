# P0-04 — Tiến độ và bàn giao Spike Clerk, Webhook & MongoDB Atlas Transaction

Ngày cập nhật: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-04 — Spike Clerk, webhook và MongoDB transaction**  
Trạng thái: **Done** (đủ điều kiện nghiệm thu 100%)  
Tài liệu kiểm chứng chi tiết: [auth-db-spike.md](./auth-db-spike.md)  
Script probe kiểm thử tự động: [`.tools/auth-db-spike-probe.mjs`](../../.tools/auth-db-spike-probe.mjs)

---

## 1. Phần đã làm

1. **Tích hợp Clerk Backend SDK & Xác thực:**
   - Cài đặt exact baseline dependencies theo `plan.md`: `@clerk/backend: 3.20.1`, `@nestjs/mongoose: 12.0.0`, `mongoose: 9.10.2`.
   - Xây dựng `AuthGuard` ([`apps/api/src/auth/auth.guard.ts`](../../apps/api/src/auth/auth.guard.ts)) sử dụng `verifyToken` của `@clerk/backend`:
     - Kiểm tra bắt buộc header `Authorization: Bearer <token>`.
     - Xác thực chữ ký token, thời hạn (`exp`), `sub` claim.
     - Kiểm tra claim `azp` (nếu có) đối chiếu allowlist parties theo môi trường.
     - Từ chối chính xác các trường hợp thiếu token, token hỏng, token sai chữ ký, token hết hạn.

2. **Cơ chế Fallback hồ sơ & Module Users:**
   - Xây dựng Mongoose Schema `User` ([`apps/api/src/users/schemas/user.schema.ts`](../../apps/api/src/users/schemas/user.schema.ts)) với `clerkUserId` duy nhất (`unique: true`), mặc định `role: 'student'`, `locale: 'vi'`.
   - Xây dựng `UsersService` & `UsersController` với endpoint `GET /api/v1/users/me` được bảo vệ bởi `AuthGuard`:
     - Tự động tạo hồ sơ tối thiểu ở lần đăng nhập đầu nếu webhook chưa kịp đến (identity fallback theo `plan.md` mục 3.2).

3. **Xử lý Webhook Identity & Chống trùng lặp (Idempotency):**
   - Kích hoạt `rawBody: true` trong `NestFactory.create` ([`apps/api/src/main.ts`](../../apps/api/src/main.ts)) để bảo toàn byte thô của HTTP request.
   - Xây dựng Mongoose Schema `WebhookReceipt` ([`apps/api/src/webhooks/schemas/webhook-receipt.schema.ts`](../../apps/api/src/webhooks/schemas/webhook-receipt.schema.ts)) với compound unique index `{ provider: 1, eventId: 1 }`.
   - Xây dựng `WebhooksService` & `WebhooksController` (`POST /api/v1/webhooks/clerk`):
     - Xác minh chữ ký HMAC chuẩn Svix bằng `verifyWebhook` của `@clerk/backend/webhooks` với `CLERK_WEBHOOK_SIGNING_SECRET`.
     - Từ chối chữ ký giả/hỏng (HTTP 400), không ghi bất kỳ dữ liệu nào vào database.
     - Thực thi trong MongoDB Transaction: kiểm tra receipt đã xử lý chưa; nếu là delivery lặp thì trả về `duplicate: true` và không tạo bản ghi trùng; nếu mới thì cập nhật hồ sơ và ghi receipt nguyên tử trong cùng giao dịch.

4. **Kiểm chứng Transaction & Concurrency trên MongoDB Atlas:**
   - Xây dựng `SpikeService` & `SpikeController` ([`apps/api/src/spike/`](../../apps/api/src/spike/)):
     - Kiểm chứng Rollback: hủy giao dịch giữa chừng, xác nhận ngoài transaction tồn tại đúng 0 document (zero partial data).
     - Kiểm chứng Commit: hoàn tất giao dịch, xác nhận cả user và receipt được ghi nguyên tử.
     - Kiểm chứng Concurrency: bắn đồng thời 5 requests với cùng một unique key; xác nhận đúng 1 request thành công và 4 requests bị chặn bởi unique index của MongoDB (`E11000 duplicate key error`).

5. **Script Probe Tự Động Toàn Diện:**
   - Phát triển [`.tools/auth-db-spike-probe.mjs`](../../.tools/auth-db-spike-probe.mjs) tự động khởi chạy NestJS, gọi Clerk Backend API tạo user thật, lấy token thật, kiểm thử cả 11 kịch bản và dọn dẹp sạch sẽ.

---

## 2. Danh sách file đã tạo / thay đổi

| Đường dẫn | Thao tác | Mô tả |
| --- | --- | --- |
| `apps/api/package.json` | Thay đổi | Thêm exact dependencies: `@clerk/backend: 3.20.1`, `@nestjs/mongoose: 12.0.0`, `mongoose: 9.10.2` |
| `pnpm-lock.yaml` | Thay đổi | Cập nhật lockfile pnpm v12.6.0 |
| `apps/api/tsconfig.json` | Thay đổi | Thêm `skipLibCheck: true` để cách ly type definitions của external packages |
| `apps/api/src/main.ts` | Thay đổi | Bật `rawBody: true`, hỗ trợ nạp `.env` tự động, mở rộng allowed headers cho webhook Svix |
| `apps/api/src/app.module.ts` | Thay đổi | Nhập `MongooseModule`, `AuthModule`, `UsersModule`, `WebhooksModule`, `SpikeModule` |
| `apps/api/src/auth/auth.guard.ts` | Tạo mới | Guard xác thực Clerk JWT token kèm kiểm tra `azp` |
| `apps/api/src/auth/auth.module.ts` | Tạo mới | Module cung cấp `AuthGuard` |
| `apps/api/src/users/schemas/user.schema.ts` | Tạo mới | Mongoose Schema cho collection `users` |
| `apps/api/src/users/users.service.ts` | Tạo mới | Dịch vụ quản lý hồ sơ, identity fallback và webhook sync |
| `apps/api/src/users/users.controller.ts` | Tạo mới | Controller `GET /api/v1/users/me` bảo vệ bởi `AuthGuard` |
| `apps/api/src/users/users.module.ts` | Tạo mới | Module Users |
| `apps/api/src/webhooks/schemas/webhook-receipt.schema.ts` | Tạo mới | Mongoose Schema cho collection `webhookReceipts` |
| `apps/api/src/webhooks/webhooks.service.ts` | Tạo mới | Xử lý giao dịch nguyên tử webhook & receipt chống trùng lặp |
| `apps/api/src/webhooks/webhooks.controller.ts` | Tạo mới | Controller tiếp nhận webhook Clerk với xác minh chữ ký Svix |
| `apps/api/src/webhooks/webhooks.module.ts` | Tạo mới | Module Webhooks |
| `apps/api/src/spike/spike.service.ts` | Tạo mới | Service kiểm chứng rollback, commit và unique index race condition |
| `apps/api/src/spike/spike.controller.ts` | Tạo mới | Controller cung cấp các endpoint spike test |
| `apps/api/src/spike/spike.module.ts` | Tạo mới | Module Spike |
| `.tools/auth-db-spike-probe.mjs` | Tạo mới | Script probe tự động kiểm thử 11 kịch bản tích hợp |
| `docs/validation/auth-db-spike.md` | Tạo mới | Báo cáo chi tiết kết quả kiểm chứng P0-04 |
| `docs/validation/P0-04-progress.md` | Tạo mới | Tài liệu tiến độ và bàn giao này |
| `docs/kanban.md` | Thay đổi | Đánh dấu P0-04 sang `Done`, cập nhật P0-05 và P0-06 sang `Ready` |

---

## 3. Bằng chứng kiểm tra đã chạy & Kết quả

Quá trình chạy probe thực tế ghi nhận kết quả:
- **Tổng số kịch bản:** 11 / 11
- **Số kịch bản ĐẠT:** 11 (100%)
- **Số kịch bản THẤT BẠI:** 0 (0%)
- **Typecheck (`pnpm -r typecheck`):** Exit code 0 (sạch sẽ toàn bộ workspace).
- **Build (`pnpm -r build`):** Exit code 0 (Next Turbopack và tsc đều thành công).
- **Port Hygiene:** Cổng 3001 và 3000 được giải phóng hoàn toàn sau khi chạy probe, không tiến trình nền sót lại.

---

## 4. Kết luận và bước tiếp theo

1. Ticket `P0-04` hoàn thành đầy đủ tất cả các tiêu chí nghiệm thu được quy định trong `kanban.md`. Trạng thái chuyển thành **Done**.
2. Hai ticket phụ thuộc tiếp theo trong Phase 0:
   - **P0-05 — Spike audio riêng, expiry, Range và thu hồi** (phụ thuộc P0-03, P0-04): Đủ điều kiện và chuyển sang trạng thái **Ready**.
   - **P0-06 — Spike backup mã hóa và restore từ artifact** (phụ thuộc P0-03, P0-04): Đủ điều kiện và chuyển sang trạng thái **Ready**.
3. Tuân thủ nghiêm ngặt **AGENTS.md**: Dừng lại, không tự ý thực hiện ticket tiếp theo khi chưa có yêu cầu từ người dùng.
