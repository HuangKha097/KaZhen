# Hướng Dẫn Vận Hành Dành Cho Giáo Viên & Quản Trị Viên (KaZhen V1 B)

> **Tài liệu bàn giao vận hành chính thức**  
> **Phiên bản:** 1.0 (V1 B Baseline)  
> **Ngày ban hành:** 2026-10-01  
> **Hệ thống:** Nền tảng học và luyện tập tiếng Trung KaZhen  
> **Phạm vi áp dụng:** Giáo viên soạn bài, Giáo viên chủ nhiệm lớp, Cán bộ hỗ trợ học đường và Kỹ sư quản trị hệ thống.

---

## 1. Tổng Quan Hệ Thống & Phân Định Trách Nhiệm (RACI Matrix)

Hệ thống KaZhen V1 B được thiết kế chuyên biệt cho việc dạy và học tiếng Trung (HSK1 - HSK2) thông qua luyện tập từ vựng, trắc nghiệm phản hồi tức thì, ghép thẻ Hán tự và nghe audio bản ngữ.

Để đảm bảo hệ thống vận hành ổn định, thông suốt và an toàn dữ liệu, trách nhiệm vận hành được phân định rõ ràng theo ma trận sau:

| Lĩnh vực vận hành | Người phụ trách chính (Accountable / Responsible) | Nhân sự phối hợp (Consulted / Informed) | Đầu mối khẩn cấp (Escalation) |
| :--- | :--- | :--- | :--- |
| **1. Soạn & Xuất bản bài học (Publish)** | **Giáo viên phụ trách học liệu** (Lead Content Teacher) | Giáo viên bộ môn | `quachhoangkha097@gmail.com` |
| **2. Quản lý lớp & Duyệt học sinh (Class)** | **Giáo viên chủ nhiệm lớp** (Class Teacher) | Cán bộ quản lý đào tạo | `quachhoangkha097@gmail.com` |
| **3. Hỗ trợ tài khoản & Khôi phục (Recovery)** | **Cán bộ hỗ trợ kỹ thuật** (IT Support) | Giáo viên chủ nhiệm | `quachhoangkha097@gmail.com` |
| **4. Giám sát Quota & Hiệu năng (Quota)** | **Kỹ sư vận hành hệ thống** (DevOps / SysAdmin) | Ban giám hiệu | `quachhoangkha097@gmail.com` |
| **5. Sao lưu & Khôi phục thảm họa (Disaster Recovery)** | **Kỹ sư trưởng phụ trách dữ liệu** (Lead Data Engineer) | Toàn thể giáo viên | `quachhoangkha097@gmail.com` |

---

## 2. Hướng Dẫn Soạn Thảo & Xuất Bản Bài Học (Lesson Authoring & Publishing)

### 2.1. Quy trình 4 bước tạo bài học mới
1. **Bước 1: Chuẩn bị học liệu âm thanh (Audio Assets):**
   - Định dạng khuyến nghị: `.mp3` chất lượng tiêu chuẩn (128 kbps, dung lượng < 2 MB/file).
   - Đặt tên file rõ ràng, không dấu, ví dụ: `hsk1_bai1_chao_hoi.mp3`.
   - Âm thanh được tải lên thông qua giao diện giáo viên; hệ thống tự động lưu trữ bảo mật trên Cloudinary (thư mục `kazhen_audio_prod/`) và phát qua gateway bảo vệ có hỗ trợ tua/Range (HTTP 206 Partial Content).

2. **Bước 2: Tạo nội dung luyện tập tương tác:**
   - **Trắc nghiệm âm thanh / nghĩa từ (Quiz):**
     - Nhập câu hỏi Hán tự, Pinyin, và nghĩa tiếng Việt.
     - Tạo 4 phương án lựa chọn, chỉ định 1 đáp án chính xác.
     - *Quy tắc nghiệp vụ BR-01:* Hệ thống phản hồi kết quả ngay lập tức khi học sinh chọn. Điểm số (100.00) được chốt cố định theo lần chọn đầu tiên để đảm bảo tính công bằng.
   - **Ghép thẻ Hán tự (Card Matching):**
     - Tạo các cặp thẻ tương ứng: `[Hán tự]` $\leftrightarrow$ `[Pinyin / Nghĩa tiếng Việt]`.
     - Học sinh có thể làm đi làm lại không giới hạn số lần cho đến khi thành thạo.

3. **Bước 3: Lưu nháp và kiểm thử nội dung (Draft Mode):**
   - Bài học mới tạo luôn ở trạng thái **Bản nháp (Draft)**.
   - Ở trạng thái Draft, bài học chỉ hiển thị đối với giáo viên tạo bài. Học sinh hoàn toàn không nhìn thấy và không thể truy cập bài nháp.
   - Giáo viên vào làm thử với tư cách học sinh để kiểm tra âm thanh, lỗi chính tả, và độ chính xác của đáp án.

4. **Bước 4: Xuất bản chính thức (Publish):**
   - Nhấn nút **"Xuất bản" (Publish)** trên thanh công cụ bài học.
   - Khi bài học chuyển sang trạng thái **Published**:
     - Toàn bộ học sinh trong lớp được phê duyệt sẽ nhìn thấy bài học trên bảng điều khiển.
     - *Quy tắc nghiệp vụ:* Học sinh được tự do lựa chọn bài học theo nhu cầu cá nhân, **không bị khóa tuần tự** (non-sequential learning).
     - Lần đầu tiên hoàn thành bài học đạt điểm, học sinh nhận ngay **10 XP** (BR-02). Các lần làm lại sau đó giúp ôn tập và ghi nhận điểm số nhưng không cộng thêm XP (tính Idempotent bảo vệ sổ cái).

---

## 3. Hướng Dẫn Quản Lý Lớp Học & Phê Duyệt Học Sinh (Class & Enrollment)

### 3.1. Tạo lớp học và cấp mã lớp
1. Giáo viên đăng nhập tài khoản giáo viên, truy cập menu **"Quản lý lớp học" (Classes)**.
2. Nhấn nút **"Tạo lớp học mới"**, nhập tên lớp (ví dụ: `Tiếng Trung Sơ Cấp K26 - Lớp A`).
3. Hệ thống tự động sinh một **Mã lớp duy nhất gồm 6 ký tự** (ví dụ: `KZ8386`).
4. Giáo viên gửi mã lớp này cho học sinh qua thông báo lớp học hoặc nhóm liên lạc.

### 3.2. Quy trình kiểm duyệt học sinh vào lớp (Pending $\rightarrow$ Approved)
1. **Học sinh gửi yêu cầu:** Học sinh đăng ký tài khoản, đăng nhập, nhập mã lớp `KZ8386` và nhấn "Tham gia lớp".
2. **Trạng thái chờ duyệt (Pending):** Khi học sinh vừa nhập mã, trạng thái thành viên là `pending`. Ở trạng thái này, học sinh **chưa** thể xem nội dung bài học hoặc nộp bài tập của lớp.
3. **Giáo viên phê duyệt (Approved):**
   - Giáo viên mở chi tiết lớp học $\rightarrow$ mục **"Yêu cầu tham gia chờ duyệt" (Pending Requests)**.
   - Đối chiếu họ tên, mã số học sinh.
   - Nhấn nút **"Chấp thuận" (Approve)**: Học sinh lập tức chuyển sang trạng thái `approved` và được quyền học tập.
   - Nhấn nút **"Từ chối" (Reject)** nếu phát hiện tài khoản lạ ngoài danh sách lớp.

### 3.3. Thu hồi quyền thành viên & Chuyển lớp
- Khi học sinh nghỉ học hoặc chuyển sang lớp khác:
  - Giáo viên mở danh sách thành viên lớp $\rightarrow$ tìm tên học sinh $\rightarrow$ chọn **"Thu hồi quyền / Xóa khỏi lớp" (Revoke / Remove)**.
  - Sau khi thu hồi, học sinh ngay lập tức bị chặn mã lỗi 403 Forbidden khi cố truy cập bài tập của lớp đó, bảo vệ tính riêng tư của dữ liệu lớp học.

---

## 4. Hướng Dẫn Hỗ Trợ Học Sinh & Khôi Phục Tài Khoản (Account Recovery)

### 4.1. Học sinh quên mật khẩu
1. **Tự khôi phục qua giao diện:**
   - Tại màn hình đăng nhập, học sinh nhấn link **"Quên mật khẩu?" (Forgot Password)**.
   - Nhập địa chỉ email đã đăng ký.
   - Hệ thống Clerk gửi mã xác minh 6 chữ số vào hòm thư học sinh.
   - Học sinh nhập mã và đặt lại mật khẩu mới.
2. **Khuyến cáo quan trọng về gửi thư:**
   - Trong giai đoạn V1, hệ thống sử dụng hạ tầng **"Delivered by Clerk"** mặc định. Thư gửi được tới 100% địa chỉ email học sinh (Gmail, Outlook, Yahoo, email trường) mà không bị giới hạn sandbox.
   - Nếu học sinh báo chưa nhận được thư:
     - Nhắc học sinh kiểm tra hòm thư **Spam / Thư rác / Quảng cáo**.
     - Kiểm tra học sinh có gõ nhầm chính tả địa chỉ email không.
     - Nhấn nút "Gửi lại mã" sau 60 giây.

### 4.2. Học sinh đăng nhập bằng Google nhưng muốn đổi mật khẩu
- Tài khoản đăng nhập qua Google OAuth được liên kết an toàn với cùng hồ sơ học sinh.
- Học sinh có thể vào phần **"Hồ sơ cá nhân" (User Profile)** $\rightarrow$ **"Bảo mật" (Security)** để thiết lập thêm mật khẩu hoặc liên kết thêm phương thức đăng nhập mà không bị mất tiến trình học tập, XP hay chuỗi streak (AC-01).

### 4.3. Quản lý phân quyền tài khoản (Phân quyền Giáo viên / Học sinh)
- Mặc định toàn bộ tài khoản đăng ký mới là **Học sinh (Student)**.
- Khi cần nâng cấp tài khoản của một giáo viên mới hoặc thu hồi quyền giáo viên:
  - Cán bộ kỹ thuật sử dụng công cụ CLI:
    ```bash
    # Nâng cấp thành Giáo viên:
    node apps/api/scripts/assign-role.mjs <clerkUserId> teacher

    # Thu hồi quyền Giáo viên trở về Học sinh:
    node apps/api/scripts/assign-role.mjs <clerkUserId> student
    ```
  - Thay đổi có hiệu lực tức thì: Khi bị thu hồi về `student`, tài khoản sẽ bị chặn 403 ngay lập tức khi cố tạo lớp hoặc xuất bản bài tập.

---

## 5. Hướng Dẫn Giám Sát Quota & Giới Hạn Dịch Vụ (Service Quota & Limits)

Nhằm duy trì hệ thống hoạt động ổn định trong ngân sách tối ưu (0 USD/tháng baseline, hoặc gói nâng cao $7/tháng), các giới hạn sau cần được theo dõi định kỳ:

| Dịch vụ | Gói dịch vụ | Hạn mức / Quota | Hiện tượng khi chạm ngưỡng & Cách xử lý |
| :--- | :--- | :--- | :--- |
| **Render Web Service** (Backend) | Free (0 USD) | 0.1 vCPU shared, ngủ sau 15 phút idle | **Hiện tượng:** Cold start 15–50s ở request đầu tiên sau thời gian nghỉ. Khi 30 học sinh cùng nộp bài cùng giây, p95 phản hồi có thể kéo dài ~5s.<br>**Khuyến nghị:** Nâng cấp gói **Starter ($7/tháng ~180k VNĐ)** để có CPU chuyên dụng always-on 24/7. |
| **MongoDB Atlas** (Database) | M0 Sandbox (0 USD) | 512 MB dung lượng, 500 kết nối đồng thời | **Hiện tượng:** Dữ liệu hiện tại chỉ chiếm ~180 KB (<0.04% hạn mức). Đủ cho hơn 1.000 học sinh học tập thường xuyên.<br>**Cách xử lý:** Giám sát dung lượng hằng tháng qua Atlas Dashboard; chạy nén gzip trong backup. |
| **Clerk Auth** (Định danh) | Free Plan (0 USD) | 10.000 Monthly Active Users (MAU) | **Hiện tượng:** Vượt xa quy mô 51–200 học sinh của V1. Không có nguy cơ vượt hạn mức. |
| **Cloudinary** (Lưu trữ Audio) | Free Plan (0 USD) | 25 Monthly Credits (~25 GB băng thông/lưu trữ) | **Cách xử lý:** Luôn tối ưu file mp3 < 2 MB trước khi tải lên; không tải video nặng hoặc tài liệu không liên quan lên Cloudinary. |
| **Resend** (Email Marketing) | Free Plan (0 USD) | 3.000 emails/tháng, 100 emails/ngày | **Chính sách V1:** Duy trì gửi email qua Clerk ("Delivered by Clerk") để không tiêu tốn quota Resend và không bị chặn sandbox. |
| **GitHub Actions** (Backup) | Free Tier (0 USD) | 500 MB artifact storage, 2.000 phút/tháng | **Chính sách:** Cơ chế FIFO tự động giữ tối đa 7 bản sao lưu mới nhất (7 bản ~170 KB, chỉ chiếm 0.034% dung lượng). |

---

## 6. Quy Trình Ứng Cứu Sự Cố & Khôi Phục Dữ Liệu (Disaster Recovery & Restore)

### 6.1. Chính sách sao lưu tự động (Backup Policy)
- **Lịch chạy tự động:** Hằng ngày lúc **18:00 UTC** (tức **01:00 AM giờ Việt Nam UTC+7**) thông qua GitHub Actions workflow.
- **Tiêu chuẩn an ninh:** Toàn bộ dữ liệu MongoDB được xuất dưới dạng BSON EJSON, nén gzip (giảm 86.5% kích thước) và mã hóa đối xứng **AES-256-GCM** với khóa 256-bit độc lập.
- **Tính toàn vẹn:** Mỗi bản sao lưu được kiểm tra mã băm SHA-256 trước và sau khi lưu trữ.
- **Chỉ tiêu vận hành:**
  - Mục tiêu RPO (Điểm khôi phục dữ liệu): $\le 24 \text{ giờ}$.
  - Mục tiêu RTO (Thời gian khôi phục dịch vụ): $\le 4 \text{ giờ}$ (Thời gian thực nghiệm đo được: **< 10 giây**).

### 6.2. Các bước khôi phục dữ liệu khẩn cấp khi gặp sự cố
Khi xảy ra sự cố nghiêm trọng (lỗi xóa nhầm dữ liệu, sự cố cluster database):

1. **Bước 1: Tải bản sao lưu mới nhất:**
   - Quản trị viên truy cập GitHub Repository $\rightarrow$ tab **Actions** $\rightarrow$ chọn workflow run thành công gần nhất.
   - Tải artifact `backup-kazhen-production-...zip` về máy trạm vận hành.
2. **Bước 2: Chuẩn bị khóa giải mã:**
   - Lấy biến môi trường bí mật `BACKUP_ENCRYPTION_KEY` (được lưu trữ an toàn riêng biệt, không lưu trong Git).
3. **Bước 3: Thực hiện lệnh khôi phục (Restore):**
   ```bash
   # Cú pháp: node .tools/restore.mjs <đường_dẫn_tệp_sao_lưu.json> <tên_database_đích>
   node .tools/restore.mjs backups/backup-kazhen-2026-10-01T21-34-39-923Z.json kazhen_prod
   ```
4. **Bước 4: Kiểm tra tính nhất quán sau khôi phục:**
   - Hệ thống tự động giải mã AES-256-GCM, kiểm tra SHA-256 checksum.
   - Nạp toàn bộ documents và tự động tái lập 100% các chỉ mục (indexes), bao gồm các ràng buộc duy nhất (Unique Index).
5. **Bước 5: Khởi động lại dịch vụ:**
   - Khởi động lại Render API service để kết nối lại connection pool.
   - Thông báo cho giáo viên và học sinh tiếp tục sử dụng bình thường.

---

## 7. Quy Tắc Học Tập & Chuỗi Hoạt Động Cần Nhớ (Dành cho Giáo viên Hướng dẫn Học sinh)

- **Múi giờ tính Streak:** Toàn bộ chuỗi ngày học tập liên tục (Streak) được tính theo **Giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7)**. Học sinh học trước 23:59:59 hằng ngày sẽ được ghi nhận streak cho ngày đó.
- **Bảo vệ ngày nghỉ (Streak Freeze - BR-03):** Hệ thống tự động kích hoạt bảo vệ 1 ngày nghỉ trong tuần nếu học sinh lỡ quên học 1 ngày, không bị mất toàn bộ chuỗi streak tích lũy.
- **Điểm số & XP:**
  - Điểm bài tập được tính chuẩn xác từ $0.00$ đến $100.00$.
  - 10 XP được thưởng vào hồ sơ học sinh cho lần đầu tiên hoàn thành mỗi bài tập.
- **Hỗ trợ đa thiết bị:** Học sinh có thể học mượt mà trên Máy tính để bàn (Desktop), Máy tính bảng (iPad/Tablet), và Điện thoại thông minh (iPhone, Android) với giao diện tối ưu cảm ứng và hỗ trợ chuyển đổi linh hoạt giữa Tiếng Việt và Tiếng Anh.

---
*Tài liệu được lưu trữ tại `docs/teacher-operations-manual.md` và là tài sản vận hành chính thức của dự án KaZhen.*
