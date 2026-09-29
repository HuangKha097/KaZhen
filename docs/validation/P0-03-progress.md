# P0-03 — Tiến độ và bàn giao xác nhận môi trường thử nghiệm & quota

Ngày cập nhật: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-03 — Xác nhận môi trường thử nghiệm và quota thực tế**  
Trạng thái: **Done** (đủ điều kiện nghiệm thu)  
Tài liệu manifest chi tiết: [environment-manifest.md](./environment-manifest.md)  
Script probe CORS: [.tools/cors-probe.mjs](../../.tools/cors-probe.mjs)  
Script probe Atlas TLS: [.tools/atlas-probe.mjs](../../.tools/atlas-probe.mjs)  
Script probe Clerk: [.tools/clerk-probe.mjs](../../.tools/clerk-probe.mjs)  
Script probe Cloudinary: [.tools/cloudinary-probe.mjs](../../.tools/cloudinary-probe.mjs)  
Script probe Resend: [.tools/resend-probe.mjs](../../.tools/resend-probe.mjs)  

---

## 1. Phần đã làm

1. **Cấu hình CORS allowlist tại Backend API (`apps/api`):**
   - Đã cập nhật [`apps/api/src/main.ts`](../../apps/api/src/main.ts) tích hợp `app.enableCors()`:
     - Đọc danh sách origin từ biến môi trường `process.env.ALLOWED_ORIGINS` hoặc `process.env.FRONTEND_ORIGIN` (mặc định `http://localhost:3000`).
     - Cho phép request nội bộ không origin (curl, mobile, health probe).
     - Cho phép origin nằm trong allowlist, từ chối origin lạ.
     - Cho phép methods: `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
     - Cho phép headers: `Content-Type, Authorization, X-Requested-With, Accept`.
     - `credentials: true`.
   - Kiểm tra kiểu TypeScript chặt chẽ (`strict: true`).

2. **Cập nhật mẫu biến môi trường (`.env.example`):**
   - [`apps/web/.env.example`](../../apps/web/.env.example): Khai báo đầy đủ placeholder `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`.
   - [`apps/api/.env.example`](../../apps/api/.env.example): Khai báo đầy đủ placeholder `PORT`, `ALLOWED_ORIGINS`, `MONGODB_URI`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `CLOUDINARY_*`, `RESEND_API_KEY`.

3. **Cấu hình môi trường local (`.env` & `.env.local`):**
   - Đã tạo `apps/web/.env.local` và `apps/api/.env` chứa credentials thực tế do người dùng cung cấp.
   - Cả 2 file đều nằm trong `.gitignore`, không bị Git theo dõi.
   - Tuyệt đối không lưu giá trị bí mật/mật khẩu trong tài liệu markdown hay commit.

4. **Xây dựng kịch bản kiểm chứng tự động:**
   - CORS Probe ([`.tools/cors-probe.mjs`](../../.tools/cors-probe.mjs)): Kiểm tra 5 trường hợp origin và preflight.
   - MongoDB Atlas Probe ([`.tools/atlas-probe.mjs`](../../.tools/atlas-probe.mjs)): Phân giải DNS SRV, TXT và bắt tay TLS trên cổng 27017 tới cả 3 replica members.
   - Clerk Probe ([`.tools/clerk-probe.mjs`](../../.tools/clerk-probe.mjs)): Giải mã domain và gọi endpoint JWKS lấy signing keys.
   - Cloudinary Probe ([`.tools/cloudinary-probe.mjs`](../../.tools/cloudinary-probe.mjs)): Kiểm tra định tuyến CDN cho cloud name.
   - Resend Probe ([`.tools/resend-probe.mjs`](../../.tools/resend-probe.mjs)): Kiểm tra phản hồi xác thực API key.

5. **Tài liệu Environment Manifest ([`environment-manifest.md`](./environment-manifest.md)):**
   - Phân tích chi tiết tier, quota, rào cản kỹ thuật của 7 dịch vụ (GitHub, Vercel, Render, Atlas, Clerk, Cloudinary, Resend) và ma trận biến môi trường.

---

## 2. Danh sách file đã tạo / thay đổi

| Đường dẫn | Thao tác | Mô tả |
| --- | --- | --- |
| `apps/api/src/main.ts` | Thay đổi | Thêm CORS allowlist linh hoạt theo `ALLOWED_ORIGINS` / `FRONTEND_ORIGIN` |
| `apps/web/.env.example` | Thay đổi | Cập nhật placeholder biến môi trường web frontend |
| `apps/api/.env.example` | Thay đổi | Cập nhật placeholder biến môi trường backend API theo plan.md |
| `apps/web/.env.local` | Tạo mới | Cấu hình local web (được Git ignore) |
| `apps/api/.env` | Tạo mới | Cấu hình local api (được Git ignore) |
| `.tools/cors-probe.mjs` | Tạo mới | Script kiểm chứng tự động CORS |
| `.tools/atlas-probe.mjs` | Tạo mới | Script kiểm chứng DNS SRV & TLS kết nối Atlas cluster |
| `.tools/clerk-probe.mjs` | Tạo mới | Script kiểm chứng JWKS Clerk instance |
| `.tools/cloudinary-probe.mjs` | Tạo mới | Script kiểm chứng CDN endpoint Cloudinary |
| `.tools/resend-probe.mjs` | Tạo mới | Script kiểm chứng API key Resend |
| `docs/validation/environment-manifest.md` | Tạo mới | Manifest môi trường, quota và secrets matrix |
| `docs/validation/P0-03-progress.md` | Tạo mới | Báo cáo tiến độ và bàn giao này |
| `docs/kanban.md` | Thay đổi | Cập nhật trạng thái P0-03 sang `Done` |

---

## 3. Bằng chứng kiểm tra đã chạy & Kết quả

| Dịch vụ / Thao tác | Kịch bản kiểm tra | Kết quả quan sát | Trạng thái |
| --- | --- | --- | --- |
| **CORS Backend** | Origin `localhost:3000` | Header `Access-Control-Allow-Origin: http://localhost:3000` | **ĐẠT** |
| **CORS Backend** | Origin `preview.example.com` | Header `Access-Control-Allow-Origin: http://preview.example.com` | **ĐẠT** |
| **CORS Backend** | Origin lạ `malicious-domain.com` | Không trả header `Access-Control-Allow-Origin` | **ĐẠT** |
| **CORS Backend** | Preflight `OPTIONS` | HTTP 204 No Content, headers allow method/headers đầy đủ | **ĐẠT** |
| **CORS Backend** | Direct probe không origin | HTTP 200 `{"status":"ok","service":"api"}` | **ĐẠT** |
| **MongoDB Atlas** | DNS SRV resolve `cluster0.rjhupcl.mongodb.net` | Tìm thấy 3 replica set members (`shard-00-00`, `01`, `02`) | **ĐẠT** |
| **MongoDB Atlas** | DNS TXT resolve | `authSource=admin&replicaSet=atlas-pshw6q-shard-0` | **ĐẠT** |
| **MongoDB Atlas** | TLS Socket handshake cổng 27017 | Bắt tay TLS thành công cả 3 members; Cert `*.rjhupcl.mongodb.net` còn hạn đến tháng 12/2026 | **ĐẠT** |
| **Clerk** | Decode domain & Ping JWKS | `https://national-frog-11.clerk.accounts.dev/.well-known/jwks.json` trả HTTP 200 OK, 1 key | **ĐẠT** |
| **Cloudinary** | Ping CDN endpoint | `https://res.cloudinary.com/dvk7n6gay/image/upload/v1/sample.jpg` trả HTTP 200 OK | **ĐẠT** |
| **Resend** | Authenticate API key | Trả HTTP 401 với thông điệp: `"This API key is restricted to only send emails"` (key hợp lệ quyền gửi) | **ĐẠT** |
| **Typecheck** | `pnpm.exe typecheck` | Exit 0 toàn bộ workspace | **ĐẠT** |
| **Build** | `pnpm.exe build` | Exit 0 toàn bộ workspace | **ĐẠT** |
| **Port Hygiene** | Cổng 3000 và 3001 | Sau kiểm tra giải phóng sạch sẽ, không có tiến trình chạy ngầm | **ĐẠT** |

---

## 4. Giới hạn và bàn giao

- **Môi trường cục bộ:** Toàn bộ credentials và kết nối mạng đến MongoDB Atlas, Clerk, Cloudinary, Resend đã sẵn sàng trên máy local để thực hiện spike tiếp theo (**P0-04 — Spike Clerk, webhook và MongoDB transaction**).
- **Preview Online:** Việc deploy online lên Vercel và Render giữ đúng lộ trình theo kế hoạch (P5-01 / Phase 5); Phase 0 tập trung kiểm chứng các rủi ro tích hợp cốt lõi.
- **An toàn bảo mật:** Không có secret value nào bị lộ trong Git hay các tài liệu tài liệu dự án.

---

## 5. Kết luận và bước tiếp theo

1. Ticket `P0-03` hoàn thành đầy đủ tất cả các tiêu chí nghiệm thu được quy định trong `kanban.md`. Trạng thái chuyển thành **Done**.
2. Ticket `P0-04` (*Spike Clerk, webhook và MongoDB transaction*) đã đủ dependency (P0-02 và P0-03) và chuyển sang trạng thái **Ready**.
3. Tuân thủ nghiêm ngặt **AGENTS.md**: Dừng lại, không tự ý thực hiện ticket `P0-04` khi chưa có yêu cầu từ người dùng.
