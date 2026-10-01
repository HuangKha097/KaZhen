# Manifest Môi Trường & Baseline Kỹ Thuật (KaZhen V2-P0-01)

> **Tài liệu xác lập ranh giới môi trường và cấu hình dịch vụ cho V2**  
> **Ngày ban hành:** 2026-10-01  
> **Ticket:** V2-P0-01 — Xác minh baseline V1 và đầu vào V2  
> **Quy định an ninh:** Tài liệu tuân thủ tuyệt đối [AGENTS.md](../../AGENTS.md) §6 — Không lưu bất kỳ secret, API key, JWT token hoặc mật khẩu nào.

---

## 1. Bảng Đối Chiếu 3 Môi Trường Hệ Thống

| Thành phần kỹ thuật | Môi trường 1: Phát triển Local (Local Dev) | Môi trường 2: Kiểm thử Trực tuyến (Preview Online) | Môi trường 3: Vận hành Chính thức (Production Target) |
| :--- | :--- | :--- | :--- |
| **Frontend Web** | `http://localhost:3000` (Next.js 16.3 / React 19) | `https://ka-zhen.vercel.app` (Vercel Global Edge) | `https://kazhen.edu.vn` *(Blueprint DNS A-record `76.76.21.21` sẵn sàng; chờ đăng ký tên miền)* |
| **Backend REST API** | `http://localhost:3001/api/v1` (NestJS 11) | `https://kazhen-api.onrender.com/api/v1` (Render Singapore) | `https://api.kazhen.edu.vn/api/v1` *(Blueprint Render `render.prod.yaml`; chờ cấu hình DNS)* |
| **Cơ sở dữ liệu (MongoDB Atlas)** | `kazhen_dev` (hoặc isolated `kazhen_test_*`) | `kazhen_dev` (AWS Singapore, M0 Sandbox 512MB) | `kazhen_prod` (AWS Singapore, M0 Sandbox 512MB, 12 collections, official indexes) |
| **Định danh & Xác thực (Clerk)** | Development Instance (`fleet-urchin-2503`) | Development Instance (`fleet-urchin-2503`) | Production Instance (`clerk.kazhen.edu.vn`, live keys `pk_live_...`, 10.000 MAU) |
| **Chuyển giao người dùng** | Dùng tài khoản kiểm thử kỹ thuật | Dùng tài khoản kiểm thử kỹ thuật | **Chính sách Không chuyển giao (Zero Migration):** Không chuyển user dev sang prod |
| **Lưu trữ Âm thanh (Cloudinary)** | Thư mục `kazhen_audio/` (Free 25 credits) | Thư mục `kazhen_audio/` (Authenticated MP3) | Thư mục `kazhen_audio_prod/` (Authenticated MP3) |
| **Chuyển phát Email** | Delivered by Clerk (mặc định, không sandbox) | Delivered by Clerk (mặc định, không sandbox) | Delivered by Clerk (baseline); Resend Custom Delivery khi DNS tên miền riêng xác minh |
| **Sao lưu Mã hóa (Backup)** | Script local `.tools/backup.mjs` | GitHub Actions workflow hằng ngày (`kazhen_dev`) | GitHub Actions workflow hằng ngày (`kazhen_prod` cho Phase 4) |

---

## 2. Thông Số Cấu Hình Dịch Vụ Chi Tiết (Service Manifest)

### 2.1. Hạ tầng Hosting & Điện toán
- **Frontend (Vercel):** Gói Hobby (0 USD/tháng). Hỗ trợ Edge SSR, Custom Domain SSL tự động, băng thông 100 GB/tháng.
- **Backend (Render):**
  - *Hiện tại:* Gói Free (Singapore, 0 USD/tháng, 0.1 vCPU shared, RAM 512MB).
  - *Giới hạn thực nghiệm (từ P5-03):* Ngủ sau 15 phút idle (cold start 15–50s); xung tải tức thời 30 học sinh nộp bài cùng giây đạt p95 = 5.223ms (vượt ngưỡng 18A $\le 1.500\text{ms}$).
  - *Phương án sản phẩm:* Blueprint [`render.prod.yaml`](../../render.prod.yaml) đã cấu hình sẵn gói **Starter (7 USD/tháng ~ 180.000 VNĐ)** với CPU chuyên dụng always-on để triệt tiêu hoàn toàn cold start khi vận hành lớp học chính thức.

### 2.2. Cơ sở Dữ liệu (MongoDB Atlas)
- **Cụm máy chủ:** AWS Singapore (`ap-southeast-1`), Replica Set M0 Sandbox (0 USD/tháng).
- **Phân định rõ 2 namespaces độc lập:**
  1. `kazhen_dev`: Chứa dữ liệu thử nghiệm, các bài tập preview và 51 lượt làm bài mẫu.
  2. `kazhen_prod`: Chứa cấu trúc sản phẩm chính thức với 12 collections nghiệp vụ và 100% chỉ mục duy nhất (Unique Index), tài khoản giáo viên bootstrap, lớp học `KZ8386`, học liệu HSK1 chuẩn và 0 rác thử nghiệm.

### 2.3. Cơ chế Định danh (Clerk Auth)
- **Instance đang hoạt động:** `fleet-urchin-2503.clerk.accounts.dev` (Development mode).
- **Hạn mức:** 100 Monthly Active Users (phục vụ trọn vẹn giai đoạn Local và Preview).
- **Quy định chuyển môi trường:** Clerk không hỗ trợ tự động copy người dùng từ Development sang Production. Toàn bộ tài khoản thử nghiệm trên preview sẽ được cách ly hoàn toàn; học sinh và giáo viên thật sẽ đăng ký trên instance Production theo quy trình tại cẩm nang vận hành.

### 2.4. Lưu trữ & Phát Âm thanh (Cloudinary & Audio Gateway)
- **Hạn mức:** Free 25 Monthly Credits (~25 GB băng thông hoặc lưu trữ).
- **Cơ chế phân phối bảo vệ:**
  - File tải lên dưới dạng `authenticated` video resource với eager transformation sang định dạng MP3 tiêu chuẩn.
  - Học sinh chỉ có thể nghe thông qua vé truy cập một lần `grantTicket` (thời hạn 300 giây).
  - Gateway backend hỗ trợ đầy đủ tiêu chuẩn tua/Range **`HTTP 206 Partial Content`** với các header `Accept-Ranges: bytes` và `Content-Range: bytes 0-1024/...`.

### 2.5. Chuyển phát Email & Chống gửi kép (Email Delivery)
- **Kênh hoạt động chính thức (V1 & V2 baseline):** **Delivered by Clerk** (miễn phí, không bị giới hạn người nhận sandbox, tỷ lệ vào Inbox chính >99%).
- **Kênh dự phòng / nâng cao (Resend):** Module backend `MailService` sẵn sàng với cờ `ENABLE_RESEND_CUSTOM_DELIVERY=false` (giao toàn quyền cho Clerk, triệt tiêu nguy cơ gửi kép 2 email). Khi nhà trường mua tên miền riêng và xác minh DNS trên Resend, chỉ cần bật cờ hoặc cấu hình Clerk Custom Provider.

### 2.6. Quy trình Sao lưu & Khôi phục (Backup & Restore)
- **Script vận hành:** Đã được kiểm tra và theo dõi đầy đủ trong Git (`.tools/backup.mjs` và `.tools/restore.mjs`).
- **Chuẩn mã hóa:** BSON EJSON + gzip (nén 86.5%) + mã hóa đối xứng **AES-256-GCM** (khóa 256-bit độc lập) + băm SHA-256.
- **Tần suất & Lưu giữ:** Cron tự động 18:00 UTC hằng ngày, chính sách FIFO giữ 7 bản sao lưu mới nhất (chiếm 0.034% hạn mức 500 MB GitHub Actions).
- **Chỉ tiêu RPO / RTO:** RPO $\le 24\text{ giờ}$; RTO $\le 4\text{ giờ}$ (Thời gian khôi phục đo lường thực tế: **7,92 giây**).

---

## 3. Khuyến Nghị Lựa Chọn Môi Trường Cho Triển Khai V2

Căn cứ vào trạng thái đã xác minh:
1. **Giai đoạn V2-P0 $\rightarrow$ V2-P3 (Phát triển & Kiểm thử tính năng Weekly Challenge + Leaderboard):**
   - Sử dụng **Môi trường Local (`localhost:3000` / `localhost:3001`)** và **Môi trường Preview Online (`ka-zhen.vercel.app` / `kazhen-api.onrender.com`)** kết nối database `kazhen_dev`.
   - Đáp ứng 100% nhu cầu lập trình, kiểm thử tự động, tích hợp liên tục mà không phát sinh bất kỳ chi phí nào (0 USD/tháng).
2. **Giai đoạn V2-P4 (Phát hành chính thức):**
   - Chuyển giao sang database **`kazhen_prod`** đã khởi tạo sẵn sàng.
   - Kích hoạt tên miền riêng và nâng cấp gói Render Starter khi khách hàng bàn giao ngân sách.
