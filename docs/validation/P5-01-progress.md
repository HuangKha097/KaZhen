# P5-01 — Tiến độ triển khai Preview Online (Vercel & Render)

Ngày cập nhật: 2026-10-01  
Trạng thái: **In Progress** (Chờ người dùng khởi tạo service trên Vercel/Render và cung cấp URL preview thực tế để probe nghiệm thu)  
Ticket: **P5-01 — Deploy phiên bản ứng dụng đầy đủ lên một preview ổn định Vercel/Render; environment, health và pipeline phù hợp budget.**  
Tham chiếu: [kanban.md](../kanban.md) Phase 5, [plan.md](../plan.md) §7.1, §7.2, §7.3, §9.2, [AGENTS.md](../../AGENTS.md) §6  

---

## 1. Mục tiêu và phạm vi ticket

- **Mục tiêu:** Đưa toàn bộ ứng dụng KaZhen V1 B (gồm Backend API NestJS và Frontend Web Next.js) lên một môi trường preview online công khai, ổn định trong ngân sách **0 USD/tháng** (Render Free Singapore + Vercel Hobby), sử dụng domain mặc định (`*.onrender.com` và `*.vercel.app`) theo Quyết định 7A, 9A.
- **Ràng buộc nghiêm ngặt (Plan §7.3 & AGENTS.md §6):**
  - Không bịa đặt hoặc giả định URL deployment nếu chưa kiểm chứng trực tiếp trên môi trường thực tế.
  - CORS allowlist và Clerk `authorizedParties` phải khớp chính xác domain frontend, tuyệt đối cấm wildcard `*.vercel.app`.
  - Giữ bí mật toàn bộ keys/secrets, không commit secrets vào Git.
  - Sử dụng Clerk Development instance (tối đa 100 users) và MongoDB Atlas cụm AWS Singapore M0.

---

## 2. Các thành phần và file đã cấu hình

| Đường dẫn file | Thao tác | Mục đích / Trách nhiệm |
| --- | --- | --- |
| [`render.yaml`](../../render.yaml) | Tạo mới | Blueprint Infrastructure-as-Code cho Render Web Service: chỉ định Node.js 24, region Singapore, plan Free (0 USD), build/start command cho pnpm workspace, health check `/api/v1/health`, khai báo đầy đủ danh sách biến môi trường bảo mật (`sync: false`). |
| [`apps/web/vercel.json`](../../apps/web/vercel.json) | Tạo mới | Cấu hình triển khai Next.js App Router trên Vercel cho monorepo pnpm. |
| [`.tools/preview-probe.mjs`](../../.tools/preview-probe.mjs) | Tạo mới | Script kiểm chứng tự động toàn diện preview online: Health check, CORS allowlist, CORS rejection với domain lạ, kết nối MongoDB Atlas qua API `/lessons`, kiểm tra render HTML trang chủ, route sign-in, route giáo viên, và đo đạc cold start Render. |
| [`package.json`](../../package.json) | Cập nhật | Bổ sung script `"preview:probe": "node .tools/preview-probe.mjs"`. |

---

## 3. Hướng dẫn thiết lập chi tiết trên Render và Vercel

### Bước 1: Triển khai Backend API lên Render (`apps/api`)

1. Đăng nhập [Render Dashboard](https://dashboard.render.com/).
2. Chọn **New +** -> **Web Service** (hoặc **Blueprint** kết nối repository `HuangKha097/KaZhen`).
3. Nếu tạo Web Service thủ công:
   - **Repository:** Kết nối repository `HuangKha097/KaZhen`.
   - **Name:** `kazhen-api` (hoặc tên tùy chọn).
   - **Region:** `Singapore (Southeast Asia)` (bắt buộc theo Plan §7.1 Quyết định 5A).
   - **Branch:** `main`.
   - **Root Directory:** (để trống - chạy từ repo root).
   - **Runtime:** `Node`.
   - **Build Command:** `pnpm install --frozen-lockfile && pnpm --filter @kazhen/api build`
   - **Start Command:** `pnpm --filter @kazhen/api start`
   - **Instance Type:** `Free` (0 USD/tháng theo Quyết định 4A).
   - **Health Check Path:** `/api/v1/health`
4. Cấu hình **Environment Variables** trên Render:
   - `NODE_VERSION`: `24.21.0`
   - `NODE_ENV`: `preview` *(hoặc `development`, báo hiệu môi trường Preview Online Phase 5)*
   - `MONGODB_DB_NAME`: `kazhen_dev` *(dùng chung dữ liệu test theo Quyết định 9A)*
   - `PORT`: `10000` (hoặc để Render tự cấp)
   - `ALLOWED_ORIGINS`: `http://localhost:3000,https://<tên-project-web>.vercel.app` *(cập nhật sau khi có domain Vercel ở Bước 2)*
   - `MONGODB_URI`: Giá trị kết nối MongoDB Atlas từ file `apps/api/.env`
   - `CLERK_SECRET_KEY`: Khóa `sk_test_...` từ Clerk Dashboard
   - `CLERK_WEBHOOK_SIGNING_SECRET`: Khóa `whsec_...` từ Clerk Webhook
   - `CLOUDINARY_CLOUD_NAME`: `dvk7n6gay`
   - `CLOUDINARY_API_KEY`: Khóa từ file `apps/api/.env`
   - `CLOUDINARY_API_SECRET`: Khóa từ file `apps/api/.env`
   - `RESEND_API_KEY`: Khóa `re_...` từ file `apps/api/.env`
5. Nhấn **Deploy Web Service** và chờ Render hoàn tất build. Lấy URL dịch vụ (ví dụ: `https://kazhen-api.onrender.com`).

---

### Bước 2: Triển khai Frontend Web lên Vercel (`apps/web`)

1. Đăng nhập [Vercel Dashboard](https://vercel.com/dashboard).
2. Chọn **Add New...** -> **Project** -> Chọn repository `HuangKha097/KaZhen`.
3. Trong phần cấu hình Project:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** Nhấn `Edit` và chọn thư mục `apps/web`.
   - **Build and Output Settings:** Giữ mặc định (đã có trong `apps/web/vercel.json`).
4. Thêm các biến môi trường (**Environment Variables**):
   - `NEXT_PUBLIC_API_BASE_URL`: `https://<render-service-name>.onrender.com/api/v1` *(sử dụng URL Render vừa tạo ở Bước 1)*
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`: Khóa `pk_test_...` từ Clerk Dashboard
   - `CLERK_SECRET_KEY`: Khóa `sk_test_...` từ Clerk Dashboard
5. Nhấn **Deploy** và chờ Vercel hoàn tất. Lấy URL preview (ví dụ: `https://kazhen-web.vercel.app`).

---

### Bước 3: Đồng bộ CORS & Clerk `authorizedParties`

1. Quay lại Render Dashboard của `kazhen-api`:
   - Cập nhật biến `ALLOWED_ORIGINS`: thêm chính xác URL Vercel (ví dụ: `http://localhost:3000,https://kazhen-web.vercel.app`).
   - Khởi động lại dịch vụ hoặc lưu để Render tự deploy cấu hình mới.
2. Tại Clerk Dashboard -> Cài đặt Domain / Allowed Origins:
   - Thêm URL Vercel vào danh sách redirect URLs và allowed origins nếu có yêu cầu.

---

## 4. Kiểm tra đã chạy tại local

Toàn bộ mã nguồn, cấu hình và kiểm thử regression đã được kiểm tra trên môi trường local:
- `pnpm typecheck`: Exit 0 trên toàn bộ workspace (`@kazhen/api` và `@kazhen/web`).
- `pnpm --filter @kazhen/api build`: Exit 0 (TypeScript compile).
- `pnpm --filter @kazhen/web build`: Exit 0 (Next.js production build, 6 routes tĩnh/động).
- `pnpm --filter @kazhen/api test:contract`: 10/10 tests pass (Contract, RequestId, Envelope, Error masking).
- `node --test classes/lessons/practice/completion regression`: 60/60 tests pass (Classes, Lessons, Attempts, Scoring, XP 10, Streak Vietnam).
- `.tools/preview-probe.mjs`: Kiểm tra cú pháp và CLI parameters thành công.

---

## 5. Bằng chứng còn thiếu và rào cản (Blocker)

- **Trạng thái deployment:** Người dùng chưa triển khai lên Vercel và Render.
- **Rào cản:** Cần các URL preview công khai thực tế (`https://<service>.onrender.com` và `https://<project>.vercel.app`) để thực hiện probe kiểm chứng theo quy định của AGENTS.md §6.
- **Chưa thể chuyển Done:** Theo quy định của `kanban.md`, ticket chỉ được đánh dấu **Done** khi có bằng chứng chạy probe thực tế kết nối: `Vercel Web -> Render API -> MongoDB Atlas / Cloudinary` và lưu kết quả vào `docs/validation/P5-01-preview-evidence.json`.

---

## 6. Bước tiếp theo để hoàn thành ticket

1. Người dùng thực hiện triển khai theo hướng dẫn tại mục 3 và cung cấp hai URL preview.
2. Chạy lệnh kiểm chứng tự động:
   ```powershell
   node .tools/preview-probe.mjs --api-url "https://<service>.onrender.com" --web-url "https://<project>.vercel.app"
   ```
3. Sau khi probe xác nhận 8/8 kịch bản ĐẠT:
   - Tạo file bằng chứng `docs/validation/P5-01-preview-evidence.json`.
   - Cập nhật tài liệu này với các kết quả đo đạc thực tế (cold start time, response latency).
   - Cập nhật `docs/kanban.md` chuyển trạng thái P5-01 sang **Done**.
