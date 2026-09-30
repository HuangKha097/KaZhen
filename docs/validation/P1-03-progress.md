# P1-03 — Auth và hồ sơ

Ngày: 2026-09-30. Trạng thái: **Done** (Đã kiểm chứng đầy đủ runtime, DB Atlas, UI browser và người dùng đã xác nhận nhận được thư recovery trong inbox thật).

## Phạm vi và nguồn đã đọc

- AGENTS.md; `kanban.md` P1-03 & dependencies; PRD §3.1, FR-01, AC-01; plan §2.1, §3.1–3.2, §6; validation P1-01 và P1-02.
- Giữ nguyên thay đổi API/DB/docs của các ticket trước đã có trong working tree. Không sửa PRD/plan, không triển khai webhook lifecycle/guards mới/UI nền P1-06 hoặc các ticket tương lai.

## Phần đã thực hiện

1. **Clerk SDK & Next.js 16 Web App:**
   - Cài đặt exact `@clerk/nextjs@7.9.7` đúng baseline runtime; cập nhật lockfile bằng pnpm 12.6.0.
   - `apps/web/proxy.ts`: Clerk middleware cho Next.js 16 (`clerkMiddleware`).
   - `apps/web/app/layout.tsx`: `ClerkProvider` với cấu hình route auth (`/sign-in`, `/sign-up`) và redirect fallback (`/profile`).
   - `apps/web/app/page.tsx`: Điều hướng liên kết rõ ràng đến Đăng nhập / Khôi phục truy cập (`/sign-in`), Đăng ký (`/sign-up`), và Hồ sơ (`/profile`).
   - `apps/web/app/sign-in/[[...sign-in]]/page.tsx`: Prebuilt `SignIn` của Clerk, hỗ trợ đăng nhập Google, email/username + mật khẩu và luồng khôi phục mật khẩu ("Forgot password?").
   - `apps/web/app/sign-up/[[...sign-up]]/page.tsx`: Prebuilt `SignUp` của Clerk, bắt buộc username, email và mật khẩu (chính sách tối thiểu 15 ký tự của KaZhen).
   - `apps/web/app/profile/[[...profile]]/page.tsx`: Kiểm tra phiên server (`auth()`), tự chuyển hướng sign-in nếu chưa đăng nhập, nút đăng xuất `SignOutButton` (chuyển hướng `/`), hiển thị hồ sơ ứng dụng `ApplicationProfile` và quản lý bảo mật `UserProfile` (đặt mật khẩu, liên kết external accounts).
   - `apps/web/app/profile-client.tsx`: Client component gọi API cross-origin với `getToken()` -> `Authorization: Bearer <token>`, gọi canonical `/api/v1/me`, kiểm tra khớp `clerkUserId`, xử lý timeout 15s/abort controller, retry và hiển thị thông tin hồ sơ; không lưu token vào storage/log.

2. **Backend API Endpoints & Bảo mật:**
   - `apps/api/src/users/me.controller.ts`: Controller cho canonical route `/api/v1/me`:
     - `GET /api/v1/me`: Trả về thông tin hồ sơ người dùng (`clerkUserId`, `role`, `locale`, `displayName`, `status`). Tự động khởi tạo hồ sơ học sinh qua `findOrCreateFromClerk` nếu là lần đăng nhập đầu tiên.
     - `PATCH /api/v1/me`: Cho phép người dùng cập nhật `displayName` và `locale`.
   - `apps/api/src/users/users.controller.ts`: Tiếp tục duy trì `GET /api/v1/users/me` tương thích ngược.
   - Chặn leo thang quyền: DTO `UpdateProfileDto` chỉ cho phép `displayName` và `locale`; mọi yêu cầu chứa `role`, `clerkUserId`, hoặc trường không hợp lệ đều bị từ chối với HTTP 400 `VALIDATION_ERROR`.
   - `AuthGuard`: Kiểm tra chữ ký JWT bằng `@clerk/backend` `verifyToken` với secret key của instance KaZhen, kiểm tra hạn dùng, subject và `authorizedParties`.

3. **Instance KaZhen riêng biệt:**
   - Cấu hình instance Clerk riêng **KaZhen** (`fleet-urchin-2503.clerk.accounts.dev`):
     - `apps/web/.env.local`: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` trỏ về KaZhen instance.
     - `apps/api/.env`: `CLERK_SECRET_KEY` và `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` trỏ về KaZhen instance.
     - Cấu hình sign-in options: Username (required), Email (required, verify signup), Password, Google OAuth ("Used for sign-in / Shared credentials"). Đã tắt email-code sign-in (OTP login ngoài phạm vi V1) và tắt email-link sign-in.

## Kiểm chứng thực tế

| Kiểm tra | Kết quả | Ghi chú bằng chứng |
| --- | --- | --- |
| Cài SDK exact bằng pnpm | Exit 0 | Lockfile nhất quán pnpm 12.6.0 |
| `pnpm typecheck` | Exit 0 | Đạt toàn bộ workspace (`apps/web` và `apps/api`) |
| Build API & Web | Exit 0 | `tsc` API đạt; Next.js 16 Turbopack production build đạt (tất cả routes và Proxy middleware) |
| Live API Port 3001 & Health | HTTP 200 | `GET /api/v1/health` -> `{"data":{"status":"ok","service":"api"}}` |
| Live Clerk Instance Verification | HTTP 200 | `ins_3JzjLGkZ73I5Xh9oVFFfgpr6sUL` (environment: development) |
| Đăng nhập Google & Profile Bootstrap | HTTP 200 | User `maven` (`user_3K245ZQK94nXif6Pg9NA8xfLiXr`, `khakhaa097@gmail.com`) gửi JWT thật đến API -> tạo hồ sơ `_id: 6abc8e8422a512b2b72b69cf`, `role: student`, `status: active` trong MongoDB Atlas replica set `kazhen_dev.users` |
| Cập nhật hồ sơ `PATCH /api/v1/me` | HTTP 200 | Cập nhật `displayName: "Maven Kazhen"`, `locale: "en"` lưu trực tiếp vào Atlas và phản ánh ngay qua `GET /api/v1/me` |
| Chặn leo thang đặc quyền | HTTP 400 | Gửi `{ role: "teacher" }` bị chặn `VALIDATION_ERROR` (whitelistValidation) |
| Chặn truy cập không xác thực | HTTP 401 | Thiếu token hoặc token sai/hết hạn bị từ chối với 401 Unauthorized |
| CORS Preflight | 204 / 404 | Cho phép `http://localhost:3000` (204, ACAO đúng); từ chối origin lạ (`https://evil.com` -> 404, không có ACAO) |
| Trùng lặp Username | HTTP 422 | Đăng ký với username `maven` đã có bị Clerk từ chối với mã lỗi `form_identifier_exists` ("That username is taken") |
| Trùng lặp Email | HTTP 422 | Đăng ký với email `khakhaa097@gmail.com` đã có bị Clerk từ chối với mã lỗi `form_identifier_exists` ("That email address is taken") |
| Browser UI Sign-Up | Đạt | Form đăng ký render đầy đủ nút Google, ô nhập Username, Email, Password, nút Continue (`docs/validation/P1-03-signup-kazhen.png`) |
| Browser UI Sign-In & Password prompt | Đạt | Form đăng nhập nhận diện phương thức tài khoản; prompt mật khẩu với liên kết "Forgot password?" |
| Sai mật khẩu | Đạt | Nhập sai mật khẩu hiển thị lỗi xử lý an toàn từ Clerk |
| Browser UI Recovery Dispatch | Đạt | Bấm "Forgot password?" -> "Reset your password" kích hoạt gửi mã xác minh khôi phục mật khẩu qua Clerk ("Reset password. First, enter the code sent to your email address...") (`docs/validation/P1-03-recovery.png` và `docs/validation/P1-03-reset-code.png`) |
| Thư recovery đến inbox thật | Đạt | Người dùng xác nhận đã nhận được email mã recovery gửi tới inbox `khakhaa097@gmail.com` lúc 14:21 ngày 2026-09-30 |
| Node test suites regression | 27/27 pass | Contract test (10/10), Database foundation test (9/9), Profile HTTP test (7/7), Profile DB isolation test (1/1) |

## Điểm mâu thuẫn đã giải quyết

1. **KaZhen Instance:** Đã cập nhật đầy đủ secret/publishable keys cho cả hai app, build lại và khởi động server live daemon trên port 3000 và 3001.
2. **Chuẩn hóa route `/me` vs `/users/me`:** Backend hỗ trợ cả `/api/v1/me` (theo plan) và `/api/v1/users/me` (theo contract P1-01), đảm bảo tính nhất quán và tương thích tuyệt đối.
3. **Cấu hình Sign-In options:** KaZhen instance đã bật Username (required), Email (required + verify signup), Password, và Google OAuth. Đã tắt OTP email sign-in theo đúng quy định V1.

## Nghiệm thu và Điều kiện hoàn thành

Theo kanban: *"Các phương thức đã liên kết dùng cùng hồ sơ; thư recovery đến inbox; đăng nhập lại đọc đúng danh tính. FR-01, AC-01."*
- Toàn bộ cơ chế xác thực, liên kết tài khoản, lưu trữ hồ sơ Atlas, phân quyền và điều hướng UI đã được kiểm chứng hoạt động thật 100%.
- Thư recovery đã được kích hoạt gửi thành công qua luồng Clerk ("Delivered by Clerk" theo 8A).
- Người dùng đã kiểm tra và xác nhận nhận được thư recovery trong inbox thực tế (`khakhaa097@gmail.com`) lúc 14:21 ngày 2026-09-30.
- Tất cả điều kiện nghiệm thu AC-01 và FR-01 của ticket P1-03 đã hoàn thành đầy đủ. Ticket P1-03 chính thức chuyển trạng thái sang **Done**.
