# P0-03 — Environment Manifest & Quota Thực Tế

Ngày lập: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Nguồn: [plan.md](../plan.md) §7 & §9, [prd.md](../prd.md) §2–3, [kanban.md](../kanban.md) ticket P0-03, [AGENTS.md](../../AGENTS.md)  
Trạng thái kiểm chứng: **Đã kiểm chứng cấu hình code/CORS/manifest; Tài nguyên cloud và credentials đang Chờ cấu hình / Chưa kiểm chứng theo Rule 6 của AGENTS.md.**

---

## 1. Mục tiêu và nguyên tắc quản lý môi trường

- **Mục tiêu:** Xác định và chuẩn bị đúng tài nguyên môi trường thử nghiệm cho Phase 0 (các spike P0-04, P0-05, P0-06) trong ngân sách **0 USD/tháng**, đảm bảo tính tách biệt, bảo mật secrets và kiểm soát quota thực tế.
- **Nguyên tắc bí mật (Plan §7.3 & AGENTS.md §6):**
  - Không ghi hoặc commit giá trị secret thực tế vào Git, tài liệu markdown hoặc gửi qua chat.
  - Phân tách rõ ràng giữa biến công khai client (`NEXT_PUBLIC_*`) và secrets chỉ nằm tại backend API / CI runner.
  - Phân biệt rõ giữa quyết định kỹ thuật đã chọn với tài nguyên cloud thực tế. Nếu chưa kết nối kiểm chứng được thì ghi rõ **Chưa kiểm chứng**, không tự biến "đã chọn" thành "đã hoạt động".

---

## 2. Kiến trúc các môi trường (Quyết định 9A, 7A, 4A)

Dự án duy trì 3 cấp độ môi trường rõ ràng:

| Môi trường | Mục đích | Frontend (Web) | Backend (API) | Database (Atlas) | Auth & Media |
| --- | --- | --- | --- | --- | --- |
| **Local Dev** | Spike Phase 0 & phát triển tính năng | `http://localhost:3000` | `http://localhost:3001` (prefix `/api/v1`) | Cluster Atlas dev (hoặc local replica set spike) | Clerk Development instance; Cloudinary Free; Resend sandbox |
| **Preview Online** | Kiểm thử tích hợp online một bản ổn định (9A) | Vercel Hobby (`https://ka-zhen.vercel.app`) | Render Web Service Free Singapore (`https://kazhen-api.onrender.com`) | MongoDB Atlas AWS Singapore M0 (`kazhen_dev`) | Clerk Development instance; Cloudinary Free; Resend sandbox |
| **Production** | Vận hành chính thức (Phase 6, Backlog) | Vercel / Domain riêng | Render / Domain riêng | Atlas Production (độc lập dữ liệu) | Clerk Production (domain riêng, >100 users); Cloudinary; Resend domain xác minh |

> [!IMPORTANT]
> - Domain mặc định `*.vercel.app` và `*.onrender.com` chỉ dùng cho preview/development (Quyết định 7A).
> - Clerk development instance chỉ hỗ trợ tối đa 100 users, chỉ phục vụ tài khoản thử nghiệm. Production bắt buộc dùng domain riêng và instance production tách biệt dữ liệu.

---

## 3. Manifest 7 dịch vụ, Tiers và Quota thực tế

Căn cứ quyết định 20B (người dùng xác nhận có tài khoản tại 7 dịch vụ), dưới đây là hiện trạng kiểm chứng và rào cản quota thực tế:

| Dịch vụ | Vai trò trong V1 | Tier dự kiến | Giới hạn / Quota kỹ thuật thực tế | Hiện trạng kiểm chứng |
| --- | --- | --- | --- | --- |
| **GitHub** | Mã nguồn private, CI, backup artifact (19A) | GitHub Free | 500 MB artifact storage; 2.000 phút Actions/tháng chia sẻ toàn tài khoản. | **Có tài khoản (20B)**. Local chưa gắn remote URL; chưa cấu hình Actions workflow (`Chưa kiểm chứng`). |
| **Vercel** | Hosting Next.js App Router cho preview | Vercel Hobby | Dành cho non-commercial; 100 GB băng thông/tháng; Node 24.x tự cập nhật minor. | **Đã kiểm chứng (P5-01)**. Domain preview `https://ka-zhen.vercel.app` hoạt động, SSR/HTML 22KB đạt. |
| **Render** | Hosting NestJS Web Service độc lập | Render Free (Singapore) | **Cold start:** Tự ngủ sau 15 phút không có traffic, mất 50–60 giây để khởi động lại. Ephemeral disk. | **Đã kiểm chứng (P5-01)**. Service `https://kazhen-api.onrender.com` kết nối Atlas Singapore, CORS allowlist đạt. |
| **MongoDB Atlas** | DB chính lưu users, classes, lessons, attempts, XP | M0 Sandbox Free (AWS Singapore) | 512 MB storage; tối đa 500 kết nối đồng thời; **Không có automated backup tích hợp** (buộc dùng mongodump theo 15A/19A). | **Đã kiểm chứng kết nối mạng TLS & DNS**. Cluster `cluster0.rjhupcl.mongodb.net`, 3 replica members qua cổng 27017, replicaSet `atlas-pshw6q-shard-0`, chứng chỉ Let's Encrypt hợp lệ. |
| **Clerk** | Authentication, Google/email/user session, webhooks | Development Instance | **Tối đa 100 users** trên development instance; Backend API rate limit: 100 requests/10 giây; email Delivered by Clerk (8A). | **Đã kiểm chứng instance**. Instance `national-frog-11.clerk.accounts.dev`, JWKS endpoint trả HTTP 200 OK và public key hợp lệ. |
| **Cloudinary** | Lưu trữ audio bài học (10A–14A) | Free Tier | **25 monthly credits** dùng chung cho dung lượng lưu trữ, băng thông truyền tải và transformations. | **Đã kiểm chứng cloud name**. Cloud name `dvk7n6gay`, CDN endpoint trả HTTP 200 OK. |
| **Resend** | Email transactional (thử nghiệm sandbox) | Resend Free | 3.000 email/tháng, 100 email/ngày. Tên miền mặc định `resend.dev` **chỉ gửi được đến chính email chủ tài khoản**. | **Đã kiểm chứng API key**. Key `re_HbJd...` phản hồi hợp lệ từ Resend API với phân quyền gửi mail (restricted sending key). |

---

## 4. Cấu hình CORS & `authorizedParties`

### 4.1. CORS tại Backend API (`apps/api`)
Cấu hình CORS đã được triển khai tại [`apps/api/src/main.ts`](../../apps/api/src/main.ts):
- **Cơ chế:** Đọc biến môi trường `process.env.ALLOWED_ORIGINS` (chuỗi danh sách origin phân tách bởi dấu phẩy). Mặc định fallback là `http://localhost:3000`.
- **Allowed Methods:** `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
- **Allowed Headers:** `Content-Type, Authorization, X-Requested-With, Accept`.
- **Credentials:** `true`.
- **Quy tắc chặn:** Không dùng wildcard `*` hay regex lỏng lẻo cho toàn bộ `*.vercel.app`. Chỉ cho phép đúng domain frontend được khai báo.

### 4.2. Kết quả kiểm chứng runtime CORS ([`.tools/cors-probe.mjs`](../../.tools/cors-probe.mjs))
Chạy probe tự động kiểm tra trên cổng 3001 ngày 2026-09-29:
1. Origin `http://localhost:3000`: Trả header `Access-Control-Allow-Origin: http://localhost:3000` (Status 200) → **ĐẠT**.
2. Origin `http://preview.example.com` (trong allowlist): Trả header `Access-Control-Allow-Origin: http://preview.example.com` (Status 200) → **ĐẠT**.
3. Origin lạ `http://malicious-domain.com`: **Không trả header Access-Control-Allow-Origin** (Origin bị từ chối) → **ĐẠT**.
4. Request không có Origin (curl / health probe nội bộ): Trả HTTP 200 `{"status":"ok","service":"api"}` → **ĐẠT**.
5. Preflight `OPTIONS` request: Trả HTTP 204 No Content với đầy đủ headers allow methods/headers → **ĐẠT**.

### 4.3. Clerk `authorizedParties`
Khi khởi tạo Clerk middleware / token verification tại backend API (ticket P0-04 / P1-05), `authorizedParties` bắt buộc phải khớp chính xác danh sách origins:
```json
[
  "http://localhost:3000",
  "https://<tên-project>.vercel.app"
]
```

---

## 5. Ma trận phân bổ biến môi trường (Secrets Matrix)

Tuyệt đối không lưu giá trị bí mật ở đây. Bảng này định nghĩa tên biến và phạm vi phân bổ:

| Tên biến | Phạm vi sử dụng | Dịch vụ cung cấp | Mục đích |
| --- | --- | --- | --- |
| `PORT` | Backend (`apps/api`) | Process / Render | Cổng lắng nghe API (local: 3001; Render: do host tự cấp qua env). |
| `ALLOWED_ORIGINS` | Backend (`apps/api`) | Tự cấu hình | Danh sách origin frontend được phép gọi API qua CORS. |
| `MONGODB_URI` | Backend (`apps/api`) | MongoDB Atlas | Chuỗi kết nối MongoDB Atlas (SRV format có credentials & DB name). |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend (`apps/web`) | Tự cấu hình | URL gốc gọi backend API (local: `http://localhost:3001/api/v1`). |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Frontend (`apps/web`) | Clerk | Khóa công khai khởi tạo Clerk Provider phía browser. |
| `CLERK_SECRET_KEY` | Backend & Frontend SSR | Clerk | Khóa bí mật backend dùng để xác thực session token và gọi Clerk Backend API. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Backend (`apps/api`) | Clerk Webhooks | Khóa bí mật xác minh chữ ký Svix cho Clerk webhook identity sync. |
| `CLOUDINARY_CLOUD_NAME` | Backend (`apps/api`) | Cloudinary | Tên cloud Cloudinary. |
| `CLOUDINARY_API_KEY` | Backend (`apps/api`) | Cloudinary | Khóa API định danh Cloudinary. |
| `CLOUDINARY_API_SECRET` | Backend (`apps/api`) | Cloudinary | Khóa bí mật dùng để sinh chữ ký upload và quản lý media riêng. |
| `RESEND_API_KEY` | Backend (`apps/api`) | Resend | Khóa API sandbox để kiểm tra gửi email tích hợp. |
| `BACKUP_MONGODB_URI` | GitHub Actions secret | MongoDB Atlas | Chuỗi kết nối riêng biệt cho job mongodump backup (P0-06). |
| `BACKUP_ENCRYPTION_KEY` | GitHub Actions secret | Tự tạo (GPG/OpenSSL) | Khóa mã hóa file dump trước khi đẩy lên GitHub artifact. |

---

## 6. Hạn chế thực tế và bàn giao Phase 0

1. **Credentials môi trường thử nghiệm:** Đã được người dùng cấu hình trực tiếp vào các file `.env` cục bộ (`apps/api/.env` và `apps/web/.env.local`, các file này được Git ignore an toàn). Các kết nối mạng DNS, TLS và endpoint JWKS/CDN/API đã được kiểm chứng hoạt động.
2. **Preview Online (Vercel & Render):** Đã triển khai và kiểm chứng toàn diện ở ticket P5-01: frontend `https://ka-zhen.vercel.app` và backend `https://kazhen-api.onrender.com/api/v1` hoạt động ổn định trong ngân sách 0 USD/tháng với 8/8 probe tests ĐẠT.
3. **Git Remote:** Workspace hiện tại chưa có remote URL; cần khởi tạo remote repository private khi chuẩn bị luồng backup GitHub Actions ở P0-06.
4. **Không lưu trữ secrets trong báo cáo:** Toàn bộ giá trị mật khẩu, secret keys, signing secret không được đưa vào tài liệu theo đúng quy tắc plan §7.3 và AGENTS.md §6.
