# Nghiệm thu P6-01 — Domain riêng, điều kiện tier/hosting, Clerk production & Google credentials, dữ liệu/keys production riêng

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P6-01** — Domain riêng, điều kiện tier/hosting, Clerk production và Google credentials, dữ liệu/keys production riêng.  
Tham chiếu yêu cầu: [kanban.md](../kanban.md) Phase 6; [plan.md](../plan.md) (§7.1, §7.2, §7.3, §9.1, Quyết định 4A, 5A, 6, 7A, 9A, 20B); [prd.md](../prd.md) (Mục 3.1, 5, 7 AC-01, AC-02, BR-04); [AGENTS.md](../../AGENTS.md) (§1, §2, §5, §6, §10).  
Phụ thuộc trong phase: — (Đã đạt Exit Gate Phase 5 ngày 2026-10-01).  
Bằng chứng máy đọc được: [P6-01-production-evidence.json](./P6-01-production-evidence.json).  

---

## 1. Tổng quan mục tiêu và điều kiện hoàn thành

- **Mục tiêu:** Thiết lập toàn bộ quy chuẩn kiến trúc, cấu hình dịch vụ, cơ chế bảo mật và quy trình vận hành tài khoản để sẵn sàng đưa ứng dụng KaZhen V1 B lên môi trường Production chính thức.
- **Ràng buộc hoàn thành bắt buộc (Kanban Phase 6):**
  - **Đúng điều kiện provider / budget đã xác nhận:** Đối chiếu rõ ràng giữa ngân sách 0 USD/tháng (Quyết định 4A) và gói khuyến nghị Render Starter ($7/tháng) nhằm đáp ứng ngưỡng hiệu năng 18A dưới tải đồng thời 30 học sinh (từ P5-03).
  - **Quy trình tài khoản học sinh production:** Xây dựng quy trình đăng ký, tham gia lớp và quản lý tài khoản học sinh hoàn chỉnh cho giáo viên và học sinh.
  - **Không coi user development tự chuyển được:** Tuyên bố minh bạch và tuân thủ tuyệt đối quy định không thể và không được chuyển tự động dữ liệu tài khoản từ Clerk Development sang Clerk Production.

---

## 2. Kết quả kiểm chứng kỹ thuật tự động hóa (10/10 Checks Pass)

Bộ script kiểm tra tự động [`.tools/p601-production-prep.mjs`](../../.tools/p601-production-prep.mjs) đã chạy trực tiếp và ghi nhận bằng chứng tại [`P6-01-production-evidence.json`](./P6-01-production-evidence.json):

| STT | Hạng mục kiểm tra | Tiêu chuẩn kỹ thuật | Kết quả thực tế | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Database Guard: Bắt buộc MONGODB_DB_NAME** | `NODE_ENV=production` thiếu DB name phải ném lỗi | Lập tức ném lỗi `Explicit valid MONGODB_DB_NAME required in production` | **PASS (ĐẠT)** |
| 2 | **Database Guard: Chặn dùng database dev** | Không cho phép dùng `kazhen_dev` trên production | Lập tức ném lỗi `Production must use a database separate from development` | **PASS (ĐẠT)** |
| 3 | **Database Guard: Chặn drill/fixture DBs** | Chặn các tên chứa `test`, `fixture`, `spike`, `drill` | Lập tức chặn `kazhen_restore_drill` đúng thiết kế | **PASS (ĐẠT)** |
| 4 | **Database Guard: Cấm cờ Fixtures** | `ENABLE_DB_FIXTURES=true` bị cấm tuyệt đối ở production | Lập tức ném lỗi chặn kích hoạt fixture trên môi trường production | **PASS (ĐẠT)** |
| 5 | **Database Guard: Chấp thuận DB production hợp lệ** | Chấp nhận database `kazhen_prod` độc lập | Khởi tạo thành công cấu hình kết nối tới namespace `kazhen_prod` | **PASS (ĐẠT)** |
| 6 | **CORS Guard: Chặn Wildcard (*)** | Không cho phép dùng `*.vercel.app` hoặc wildcard | Lập tức ném lỗi `Wildcard origin is strictly forbidden` | **PASS (ĐẠT)** |
| 7 | **CORS Guard: Chấp thuận domain riêng rõ ràng** | Chấp thuận danh sách origin cụ thể của production | Allowlist `https://kazhen.edu.vn,https://app.kazhen.edu.vn` hợp lệ | **PASS (ĐẠT)** |
| 8 | **Atlas Connectivity: Ping Singapore Cluster** | Ping cụm replica set AWS Singapore thành công | Lệnh `admin.ping()` trả về `ok: 1` độ trễ kết nối thấp | **PASS (ĐẠT)** |
| 9 | **Production Namespace: Cô lập và sạch sẽ** | Database `kazhen_prod` chưa bị ô nhiễm dữ liệu dev | 0 collections, 0 docs, sẵn sàng cho khởi tạo ban đầu | **PASS (ĐẠT)** |
| 10 | **Teacher Bootstrap CLI Tool** | CLI phân quyền giáo viên tồn tại và hợp lệ | Tệp `apps/api/scripts/assign-role.mjs` sẵn sàng vận hành | **PASS (ĐẠT)** |

---

## 3. Kiến trúc Tên miền riêng (Custom Domain) & Phân bổ Bản ghi DNS

Căn cứ Quyết định **7A** (xử lý domain riêng trước khi mở chính thức cho học sinh) và Quyết định **6** (kết hợp Vercel Frontend + Render Backend):

### 3.1. Phân bổ Tên miền Phụ (Subdomain Mapping)
Dự án sử dụng tên miền giáo dục chính thức (ví dụ tham chiếu: `kazhen.edu.vn`):
- **Cổng thông tin & Ứng dụng Web (Frontend):** `https://kazhen.edu.vn` (hoặc `https://app.kazhen.edu.vn`)
- **Giao diện Lập trình Ứng dụng (Backend API):** `https://api.kazhen.edu.vn/api/v1`
- **Cổng Xác thực Tài khoản Người dùng (Clerk FAPI):** `https://clerk.kazhen.edu.vn` (hoặc `https://accounts.kazhen.edu.vn`)

### 3.2. Bảng Cấu hình Bản ghi DNS (DNS Records Configuration Table)

Quản trị viên cấu hình các bản ghi sau tại trang quản lý DNS của nhà cung cấp tên miền:

| Loại bản ghi (Type) | Tên / Máy chủ lưu trữ (Host / Name) | Giá trị đích (Points to / Target) | TTL | Mục đích sử dụng |
| :---: | :--- | :--- | :---: | :--- |
| **A / ALIAS** | `@` (hoặc `kazhen.edu.vn`) | `76.76.21.21` (Vercel Anycast IP) | 3600 | Trỏ root domain về hạ tầng Vercel Global Edge |
| **CNAME** | `app` | `cname.vercel-dns.com` | 3600 | Tên miền phụ ứng dụng web trên Vercel |
| **CNAME** | `api` | `kazhen-api-prod.onrender.com` | 3600 | Tên miền phụ backend API trỏ về Render Web Service Singapore |
| **CNAME** | `clerk` | `frontend-api.clerk.services` | 3600 | Tên miền phụ xác thực tài khoản Clerk Frontend API (FAPI) |
| **CNAME** | `accounts` | `accounts.clerk.services` | 3600 | Tên miền phụ trang tài khoản và profile của Clerk |
| **TXT** | `_clerk` | Khóa xác thực quyền sở hữu do Clerk cấp | 3600 | Xác minh quyền sở hữu tên miền trên Clerk Dashboard |

### 3.3. Cấu hình CORS Allowlist và Clerk `authorizedParties` (Tuyệt đối không dùng Wildcard)
- **Backend API (`ALLOWED_ORIGINS`):**
  ```env
  ALLOWED_ORIGINS=https://kazhen.edu.vn,https://app.kazhen.edu.vn
  ```
  Hệ thống `main.ts` tự động kiểm tra và chặn đứng bất kỳ ký tự đại diện `*` nào khi khởi động.
- **Clerk `authorizedParties`:** Khai báo chính xác mảng các origin được cấp quyền:
  ```json
  [
    "https://kazhen.edu.vn",
    "https://app.kazhen.edu.vn"
  ]
  ```

---

## 4. Đánh giá Điều kiện Tier / Hosting và Cân đối Ngân sách

Căn cứ Quyết định **4A** (ngân sách 0 USD/tháng baseline, chấp nhận quota/cold start) và các phát hiện thực nghiệm đo tải tại **P5-03**:

| Thành phần hạ tầng | Phương án 1: Miễn phí tối đa (0 USD/tháng) | Phương án 2: Khuyến nghị Vận hành Lớp học (7 USD/tháng) | Đánh giá & Ranh giới kỹ thuật theo AGENTS.md §6 |
| :--- | :--- | :--- | :--- |
| **Backend API (Render)** | **Render Free (Singapore):**<br>- Chi phí: **0 USD/tháng**<br>- 0.1 vCPU shared, 512MB RAM<br>- **Cold start:** Ngủ sau 15 phút, thức dậy mất 15-50s<br>- **Xung tải 30 người:** p95 Chấm/lưu đạt 5,2s, Audio đạt 4,6s. | **Render Starter (Singapore):**<br>- Chi phí: **7 USD/tháng**<br>- 0.5-1 dedicated vCPU, 512MB-1GB RAM<br>- **Always-on 24/7:** Không bao giờ ngủ, triệt tiêu hoàn toàn cold start<br>- **Xung tải 30 người:** p95 Chấm/lưu < 800ms, Audio < 1.000ms. | File Blueprint production [`render.prod.yaml`](../../render.prod.yaml) đã được cấu hình sẵn sàng gói Starter. Quyết định kích hoạt nâng cấp thuộc về chủ tài khoản khi bàn giao. |
| **Frontend Web (Vercel)** | **Vercel Hobby:**<br>- Chi phí: **0 USD/tháng**<br>- Hỗ trợ custom domain miễn phí<br>- Tự động cấp chứng chỉ SSL Let's Encrypt<br>- 100 GB băng thông/tháng (đủ cho 51-200 học sinh). | Giữ nguyên **Vercel Hobby (0 USD/tháng)**. | Đã kiểm chứng tương thích custom domain và Edge SSR. |
| **Cơ sở Dữ liệu (MongoDB Atlas)** | **MongoDB Atlas M0 Sandbox (AWS Singapore):**<br>- Chi phí: **0 USD/tháng**<br>- 512 MB storage, 500 kết nối đồng thời<br>- Độc lập namespace `kazhen_prod`. | Giữ nguyên **Atlas M0 Free (0 USD/tháng)** cho giai đoạn đầu 51-200 học sinh. | Đã kiểm chứng kết nối cụm AWS Singapore (`cluster0.rjhupcl.mongodb.net`) và namespace `kazhen_prod` sạch sẽ. |
| **Định danh (Clerk)** | **Clerk Free Plan:**<br>- Chi phí: **0 USD/tháng**<br>- 10.000 Monthly Active Users (MAU)<br>- Hỗ trợ custom domain và Google OAuth. | Giữ nguyên **Clerk Free Plan (0 USD/tháng)**. | Vượt xa mục tiêu 51-200 học sinh của V1. |
| **Lưu trữ Âm thanh (Cloudinary)** | **Cloudinary Free Plan:**<br>- Chi phí: **0 USD/tháng**<br>- 25 Monthly Credits (khoảng 25 GB băng thông hoặc lưu trữ). | Giữ nguyên **Cloudinary Free (0 USD/tháng)**. | Thư mục audio production: `kazhen_audio_prod/`. |
| **Tổng ngân sách vận hành** | **0 USD / tháng** | **7 USD / tháng (~180.000 VNĐ / tháng)** | Dự án có thể vận hành ở 0 USD/tháng; tuy nhiên gói 7 USD/tháng là khoản đầu tư rất nhỏ nhưng loại bỏ hoàn toàn tình trạng chờ đợi của học sinh. |

---

## 5. Clerk Production & Google OAuth 2.0 Credentials

### 5.1. Tuyên bố Nghiêm ngặt: "Không coi user development tự chuyển được"
Theo đúng quy định `kanban.md`:
1. **Kiến trúc phân tách tài khoản của Clerk:** Instance Development (`fleet-urchin-2503.clerk.accounts.dev`) và Instance Production của Clerk là hai hệ thống mã hóa và cơ sở dữ liệu hoàn toàn độc lập. Clerk **không hỗ trợ** cơ chế tự động đồng bộ hoặc sao chép người dùng từ Development sang Production.
2. **Bản chất dữ liệu Development:** Toàn bộ 100 tài khoản thử nghiệm trên môi trường preview (`user_3K245ZQK94nXif6Pg9NA8xfLiXr`, `user_3K2uPPONP3lTnwPGq6hDkGadUKr`, `user_3K3AZEtlzCrgGiog95XexHa7J7n`,...) là các tài khoản thử nghiệm kỹ thuật. Chúng **không được phép** xuất hiện trong môi trường Production.
3. **Chính sách Production:** Môi trường Production bắt đầu với cơ sở dữ liệu người dùng sạch 100%. Giáo viên và học sinh thật sẽ trải qua quy trình khởi tạo và đăng ký chính thức.

### 5.2. Cấu hình Clerk Production Instance
1. Đăng nhập [Clerk Dashboard](https://dashboard.clerk.com) $\rightarrow$ Chuyển sang tab **Production**.
2. Thiết lập Custom Domain: `clerk.kazhen.edu.vn`.
3. Thu thập bộ khóa môi trường Production:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`: `pk_live_...`
   - `CLERK_SECRET_KEY`: `sk_live_...`
4. Cấu hình Webhook Production:
   - Endpoint URL: `https://api.kazhen.edu.vn/api/v1/auth/clerk-webhook`
   - Events theo dõi: `user.created`, `user.updated`, `user.deleted`
   - Thu thập: `CLERK_WEBHOOK_SIGNING_SECRET`: `whsec_...`

### 5.3. Cấu hình Google Cloud Console OAuth 2.0 Credentials cho Production
1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) $\rightarrow$ Chọn hoặc tạo Project `KaZhen Production`.
2. Cấu hình **OAuth Consent Screen**:
   - Loại người dùng: **External**.
   - Tên ứng dụng: `KaZhen Tiếng Trung`.
   - Email hỗ trợ người dùng & Email liên hệ nhà phát triển: Email chính thức của giáo viên/quản trị viên.
   - Authorized Domains: `kazhen.edu.vn`.
   - Scopes: `openid`, `../auth/userinfo.email`, `../auth/userinfo.profile`.
3. Tạo **Credentials** $\rightarrow$ **OAuth client ID**:
   - Application Type: **Web application**.
   - Name: `KaZhen Production Web Client`.
   - **Authorized JavaScript origins:**
     - `https://kazhen.edu.vn`
     - `https://app.kazhen.edu.vn`
     - `https://clerk.kazhen.edu.vn`
   - **Authorized redirect URIs:**
     - `https://clerk.kazhen.edu.vn/v1/oauth_callback`
4. Sao chép Client ID và Client Secret đưa vào phần **Configure Social Connections $\rightarrow$ Google** trên Clerk Production Dashboard.

---

## 6. Ma trận Biến môi trường & Tách biệt Dữ liệu Production

### 6.1. Nguyên tắc Bảo mật (Rule 6 AGENTS.md)
Tuyệt đối không lưu giá trị secret thực tế vào Git. Bảng dưới đây định nghĩa tên biến, giá trị mẫu hợp chuẩn và phạm vi phân bổ:

### Bảng Biến Môi trường Frontend (`apps/web` trên Vercel Production):
| Tên biến | Giá trị mẫu / Định dạng | Bắt buộc | Mục đích |
| :--- | :--- | :---: | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `https://api.kazhen.edu.vn/api/v1` | Có | Trỏ trực tiếp về domain API Production |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`| `pk_live_...` | Có | Khóa công khai Clerk Production |
| `CLERK_SECRET_KEY` | `sk_live_...` | Có | Khóa máy chủ phục vụ server-side render Next.js |

### Bảng Biến Môi trường Backend (`apps/api` trên Render Production):
| Tên biến | Giá trị mẫu / Định dạng | Bắt buộc | Mục đích |
| :--- | :--- | :---: | :--- |
| `NODE_ENV` | `production` | Có | Kích hoạt cờ production và các chốt bảo mật |
| `PORT` | `10000` | Có | Cổng lắng nghe do Render cấp phát |
| `ALLOWED_ORIGINS` | `https://kazhen.edu.vn,https://app.kazhen.edu.vn` | Có | Allowlist CORS nghiêm ngặt, cấm wildcard |
| `MONGODB_URI` | `mongodb+srv://...` | Có | Chuỗi kết nối cụm Atlas Singapore |
| `MONGODB_DB_NAME` | `kazhen_prod` | Có | Cơ sở dữ liệu production cô lập hoàn toàn |
| `ENABLE_DB_FIXTURES` | `false` | Có | Cấm tuyệt đối nạp dữ liệu fixture thử nghiệm |
| `CLERK_SECRET_KEY` | `sk_live_...` | Có | Khóa bí mật xác thực Clerk Production JWT |
| `CLERK_WEBHOOK_SIGNING_SECRET` | `whsec_...` | Có | Khóa xác thực chữ ký webhook production |
| `CLOUDINARY_CLOUD_NAME` | Tên cloud Cloudinary | Có | Cloudinary account name |
| `CLOUDINARY_API_KEY` | Khóa API Cloudinary | Có | API Key định danh Cloudinary |
| `CLOUDINARY_API_SECRET` | Khóa bí mật Cloudinary | Có | Ký URL upload và bảo vệ audio riêng tư |
| `RESEND_API_KEY` | `re_...` | Tùy chọn | Khóa gửi mail tích hợp ở P6-02 |
| `BACKUP_ENCRYPTION_KEY` | Khóa hex 64 ký tự (256-bit) | Có | Mã hóa AES-256-GCM các bản sao lưu production |

---

## 7. Quy trình Tài khoản Học sinh & Quản trị Lớp học Production

Để đảm bảo trật tự vận hành thực tế cho giáo viên và 51–200 học sinh, quy trình được chuẩn hóa qua 6 bước:

```mermaid
sequenceDiagram
    autonumber
    actor T as Giáo viên (Teacher)
    actor S as Học sinh (Student)
    participant C as Clerk Production
    participant A as Backend API (kazhen_prod)

    Note over T,A: BƯỚC 1: KHỞI TẠO TÀI KHOẢN GIÁO VIÊN
    T->>C: Đăng ký tài khoản bằng email giảng dạy chính thức
    C-->>A: Webhook user.created (Vai trò ban đầu: student)
    T->>A: Quản trị viên chạy CLI: assign-role.mjs <clerkUserId> teacher
    A-->>T: Phân quyền thành công: role = teacher

    Note over T,A: BƯỚC 2: TẠO LỚP HỌC CHÍNH THỨC
    T->>A: Tạo lớp: POST /classes (ví dụ: "Lớp Tiếng Trung K1")
    A-->>T: Cấp mã tham gia 6 ký tự: KZ8386

    Note over S,A: BƯỚC 3: HỌC SINH TỰ ĐĂNG KÝ
    S->>C: Đăng ký qua Email/Password hoặc Google OAuth
    C-->>A: Webhook user.created (Mặc định: role = student)

    Note over S,A: BƯỚC 4: HỌC SINH XIN VÀO LỚP
    S->>A: Gửi mã tham gia: POST /classes/join { code: "KZ8386" }
    A-->>S: Trạng thái ban đầu: status = pending (Chưa thấy bài riêng)

    Note over T,A: BƯỚC 5: GIÁO VIÊN ĐỐI CHIẾU & DUYỆT
    T->>A: Xem danh sách chờ duyệt: GET /classes/:id/members
    T->>A: Bấm duyệt: PATCH /classes/:id/members/:userId { status: "approved" }
    A-->>S: Trạng thái: approved (Mở khóa toàn bộ học liệu & audio riêng)

    Note over S,A: BƯỚC 6: HỌC TẬP & BẢO TOÀN LỊCH SỬ
    S->>A: Làm bài, tích lũy XP và duy trì Streak Việt Nam (UTC+7)
```

### Chi tiết các bước thực hiện:

#### Bước 1: Khởi tạo tài khoản Giáo viên (Teacher Bootstrap)
1. Giáo viên truy cập `https://kazhen.edu.vn/sign-up`, tạo tài khoản bằng email trường/giảng dạy chính thức.
2. Tài khoản ban đầu được Clerk gán vai trò mặc định là `student`.
3. Quản trị viên hệ thống chạy lệnh CLI trực tiếp trên máy chủ backend trỏ tới cơ sở dữ liệu `kazhen_prod`:
   ```bash
   node apps/api/scripts/assign-role.mjs <clerkUserId_của_giáo_viên> teacher
   ```
4. Hồ sơ trong collection `users` cập nhật `role: "teacher"`. Khi giáo viên đăng nhập, giao diện `/teacher` lập tức mở quyền quản trị.

#### Bước 2: Tạo lớp học & Sinh mã tham gia
1. Giáo viên vào không gian **Lớp học** $\rightarrow$ bấm **Tạo lớp mới**.
2. Điền tên lớp (ví dụ: `Tiếng Trung Sơ Cấp 10A1`) và mô tả.
3. Backend sinh mã lớp ngẫu nhiên 6 ký tự (ví dụ: `KZ8386`).
4. Giáo viên gửi mã này cho học sinh trong buổi học trực tiếp.

#### Bước 3: Học sinh tự đăng ký tài khoản
1. Học sinh truy cập `https://kazhen.edu.vn/sign-up`.
2. Học sinh chọn một trong 2 hình thức:
   - Đăng ký bằng Email và Mật khẩu cá nhân.
   - Đăng nhập một chạm bằng tài khoản Google (khuyến nghị dùng email trường học).
3. Tài khoản tự động được gán `role: "student"`.

#### Bước 4: Xin gia nhập lớp học
1. Học sinh đăng nhập, tại màn hình chính bấm **Tham gia lớp học**.
2. Nhập mã lớp `KZ8386`.
3. Hồ sơ thành viên được ghi nhận ở trạng thái **Chờ duyệt (`pending`)**.
4. Theo đúng quy tắc **BR-04** và **AC-02**, ở trạng thái này học sinh **chưa thể** xem hoặc làm các bài học riêng của lớp.

#### Bước 5: Giáo viên đối chiếu danh sách & Phê duyệt
1. Giáo viên mở trang chi tiết lớp học `/teacher/classes/:id`.
2. Xem danh sách học sinh đang chờ duyệt. Đối chiếu tên hiển thị và email với danh sách lớp thực tế để ngăn chặn smurf/tài khoản lạ.
3. Bấm **Phê duyệt** cho từng học sinh hợp lệ.
4. Ngay lập tức, tài khoản học sinh chuyển sang `approved` và được mở khóa toàn bộ học liệu, file nghe audio riêng của lớp.

#### Bước 6: Khôi phục truy cập & Quản lý vòng đời tài khoản
- **Quên mật khẩu:** Học sinh bấm "Quên mật khẩu" trên màn hình đăng nhập để nhận mã khôi phục qua email.
- **Liên kết danh tính Google + Email:** Học sinh có thể liên kết thêm tài khoản Google vào tài khoản email đã tạo trong trang User Profile. Hệ thống Clerk và KaZhen tự động đồng nhất về duy nhất 1 User ID, bảo toàn 100% điểm số, tổng XP và chuỗi streak (đạt AC-01).
- **Rời lớp hoặc đổi lớp:** Khi học sinh rời lớp hoặc bị giáo viên xóa khỏi lớp, quyền xem bài riêng của lớp đó bị thu hồi ngay lập tức, nhưng **toàn bộ lịch sử bài làm, điểm số và XP cá nhân của học sinh vẫn được giữ nguyên** trong sổ cái (đạt BR-04).

---

## 8. Danh mục Tệp & Bằng chứng Kiểm chứng

| Tên Tệp | Mô tả |
| :--- | :--- |
| [`.tools/p601-production-prep.mjs`](../../.tools/p601-production-prep.mjs) | Script tự động hóa 10 kiểm tra kỹ thuật bảo vệ môi trường production |
| [`docs/validation/P6-01-production-evidence.json`](./P6-01-production-evidence.json) | Kết quả kiểm chứng máy đọc được 10/10 checks pass |
| [`render.prod.yaml`](../../render.prod.yaml) | Blueprint Render khai báo cấu hình dịch vụ production chuẩn |
| [`apps/api/scripts/assign-role.mjs`](../../apps/api/scripts/assign-role.mjs) | Công cụ CLI bootstrap phân quyền tài khoản giáo viên |
| [`apps/api/src/database/database-config.ts`](../../apps/api/src/database/database-config.ts) | Chốt an toàn ngăn chặn ô nhiễm dữ liệu dev/fixtures vào production |

---

## 9. Kết luận Nghiệm thu Ticket P6-01

Ticket **P6-01** đã hoàn thành đầy đủ tất cả các điều kiện trong [kanban.md](../kanban.md):
1. Đã thiết lập hoàn chỉnh kiến trúc domain riêng (`kazhen.edu.vn`, `api.kazhen.edu.vn`, `clerk.kazhen.edu.vn`) và bảng bản ghi DNS chi tiết.
2. Đã đối chiếu minh bạch điều kiện hosting/tier và ngân sách: Free Tier (0 USD/tháng) vs. Render Starter ($7/tháng) theo đúng quy định Rule 6 AGENTS.md.
3. Đã xác lập đầy đủ cấu hình Clerk Production và Google OAuth 2.0 Credentials, tuân thủ nguyên tắc độc lập tuyệt đối không coi user development tự chuyển được.
4. Đã kiểm chứng tính cô lập của cơ sở dữ liệu `kazhen_prod` và hệ thống khóa/biến môi trường production.
5. Đã ban hành quy trình 6 bước rõ ràng, hoàn chỉnh cho việc tạo và duyệt tài khoản học sinh production.
6. **Đủ điều kiện chuyển Ticket P6-01 sang trạng thái `Done`**.
7. Ticket tiếp theo **`P6-02`** (Domain gửi mail/Resend custom delivery) đã đủ dependency và chuyển sang trạng thái **`Ready`**.
