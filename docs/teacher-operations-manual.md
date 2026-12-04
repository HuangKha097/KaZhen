# Hướng Dẫn Vận Hành Dành Cho Giáo Viên & Quản Trị Viên (KaZhen V1 B và V2)

> **Tài liệu V1 và bản hướng dẫn V2 chờ nghiệm thu production**
>
> **Phiên bản:** 1.1 (bổ sung V2-P4-02)
>
> **Ngày cập nhật:** 2026-10-05, giờ Việt Nam
> **Hệ thống:** Nền tảng học và luyện tập tiếng Trung KaZhen  
> **Phạm vi áp dụng:** Giáo viên soạn bài, Giáo viên chủ nhiệm lớp, Cán bộ hỗ trợ học đường và Kỹ sư quản trị hệ thống.

**V2 chưa nghiệm thu/bàn giao chính thức:** V2-P4-01 đang Blocked, gate preview/production còn thiếu. Giáo viên đọc [mục 8 — Thử thách tuần](#8-thử-thách-tuần-và-bảng-xếp-hạng-trong-lớp-v2) và [mục 9 — Checklist bàn giao](#9-checklist-thực-hành-và-bàn-giao-v2). Đầu mối nhận cẩm nang/phụ trách năm nhóm vận hành V2 là **giáo viên**, theo phản hồi người dùng ngày 2026-10-05 “đổi lại giáo viên đi”. Phân công không thay kết quả thực hành/QA hoặc cấp quyền dịch vụ cloud.

Các vai trò/đầu mối và số liệu ở mục 1–5/7 có nguồn lịch sử V1; không dùng chúng để khẳng định domain, tier/quota, email hay tương thích thiết bị production V2 đã được xác minh. Mục 6 đã được cập nhật theo runner backup/restore hiện tại. Trạng thái mới nhất: [kanban V2](./kanban-v2.md), [preflight production](./validation/V2-P4-01-progress.md), [biên bản P4-02](./validation/V2-P4-02-progress.md).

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
   - Tải audio từ giao diện giáo viên. KaZhen lưu trên Cloudinary và phát qua API có kiểm tra quyền, hỗ trợ tua qua HTTP Range.

2. **Bước 2: Tạo nội dung luyện tập tương tác:**
   - **Trắc nghiệm âm thanh / nghĩa từ (Quiz):**
     - Nhập câu hỏi Hán tự, Pinyin, và nghĩa tiếng Việt.
     - Tạo 4 phương án lựa chọn, chỉ định 1 đáp án chính xác.
     - Khi học sinh bấm **Kiểm tra**, hệ thống trả phản hồi và tính điểm thang 100 theo câu trả lời đầu tiên (BR-01).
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
     - Mỗi lượt luyện hoàn thành và được hệ thống ghi nhận nhận **10 XP**, kể cả lượt mới luyện lại cùng bài/game (BR-02); không yêu cầu ngưỡng điểm đạt. Gửi lại hoặc mở lại **cùng lượt đã hoàn thành** không cộng XP lần hai. Ví dụ hai lượt luyện độc lập nhận tổng 20 XP.

### 2.2. Tạo bài ôn từ PDF và xem kết quả

1. Trong **Bài Nghe & Đọc**, mở **Tạo bài ôn từ PDF**. Nếu đã có bản nháp, mở công cụ này ở **Hoạt động & Câu hỏi luyện tập**.
2. Chọn trắc nghiệm, ghép từ, xếp câu, nghe phản xạ hoặc lật thẻ. Thêm từ một đến ba PDF, tối đa 25 MiB mỗi tệp. Có thể chọn khoảng trang khi dùng một tệp.
3. Kiểm từng mục trước khi lưu. Màn duyệt hiện tệp và trang nguồn. Với trắc nghiệm, có thể cắt ảnh để gắn vào câu. Với nghe phản xạ, gắn bản thu đọc đúng câu cho từng mục được giữ.
4. Lưu nháp hoặc lưu và xuất bản khi biểu mẫu cho phép. PDF gốc được lưu cùng hoạt động. Học sinh có quyền có thể chọn tài liệu ở màn động viên để ôn lại rồi quay về lượt đang làm.
5. Với bài ôn của lớp, dùng **Kết quả lớp** để xem các lượt đã hoàn thành của bài có chấm điểm. Nếu đặt lịch đóng, học sinh không mở lượt mới sau mốc đó. Ngưỡng điểm tùy chọn trên màn kết quả trắc nghiệm giúp đọc kết quả; lượt vẫn hoàn thành theo BR-01.

Khi AI hoặc kho tệp báo lỗi, đọc thông báo ngay trong màn duyệt và thử lại từ bản nháp còn mở. [Cài đặt AI và kiểm thử PDF](./pdf-review-local.md)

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

### 6.1. Chính sách và phạm vi đã kiểm chứng

[Workflow hiện tại](../.github/workflows/backup.yml) chỉ sao lưu **preview `kazhen_dev`**. Lịch daily 18:00 UTC tương ứng **01:00 ngày hôm sau giờ Việt Nam**; lịch có thể chạy trễ, phải kiểm thời điểm snapshot thành công, không suy từ cron rằng dữ liệu luôn mới.

- Artifact mã hóa BSON/gzip/AES-256-GCM; xác thực checksum SHA-256. Khóa giải mã nằm riêng, không gửi qua chat hoặc commit cùng artifact.
- Giữ **7 bản thành công** theo retention runner; `retention-days` đơn lẻ không chứng minh đủ 7 bản. Kiểm artifact đúng nguồn, scope, run ID, checksum và tuổi snapshot **≤24 giờ**.
- Mục tiêu **RPO ≤24 giờ, RTO ≤4 giờ**, phải có phép đo restore. P3-03 main drill nguồn preview đạt RTO **24,140 giây**; kết quả không chứng minh recovery production hoặc SLA tương lai.
- Dump Atlas chứa dữ liệu/indexes/metadata và tham chiếu audio; **không chứa binary audio Cloudinary hoặc danh tính Clerk**. Cần giữ nguồn audio và kế hoạch khôi phục danh tính riêng theo plan.
- [Evidence/runbook P3-03](./validation/V2-P3-03-progress.md) đã đạt preview; [P4-01](./validation/V2-P4-01-progress.md) còn thiếu artifact/retention/restore đúng nguồn production. Không tìm artifact có tên production giả hoặc đổi nguồn workflow preview để tự coi production đã đạt.

### 6.2. Khi cần kiểm tra/khôi phục

1. Giáo viên ghi thời điểm sự cố, lớp/thử thách, trạng thái lưu/nộp và ảnh lỗi đã che thông tin riêng; chuyển cho người có quyền vận hành dịch vụ. Không gửi mật khẩu, mã xác minh, token, vé audio hoặc đáp án riêng vào báo cáo chung.
2. Người vận hành có quyền đọc repository chọn artifact đúng **nguồn/môi trường**, xác thực mã hóa/checksum và kiểm tuổi snapshot. Workflow chạy success nhưng không có artifact đúng nguồn/đủ mới chưa là backup đạt.
3. Diễn tập bằng runner đã được track trong checkout sạch, theo [runbook P3-03](./validation/V2-P3-03-progress.md#runbook-và-handoff). CLI hiện chỉ restore vào namespace **rỗng `kazhen_test_*`**, dài tối đa 38 bytes, có `ENABLE_DB_FIXTURES=true`, `NODE_ENV` khác production; target khác source. Không gọi restore trực tiếp vào `kazhen_prod` hoặc database đang phục vụ. Runner từ chối target có dữ liệu, không tự drop database cũ.
4. Sau restore kiểm records/BSON/indexes, đề khóa/đáp án riêng, draft/mốc bắt đầu, bài nộp/XP/day; bảng hạng 1-1-3 và retry không trùng thưởng. Chỉ dọn namespace do drill tạo và ghi cleanup thực.
5. Khi khôi phục dịch vụ thật, cần quy trình production/rollback được nghiệm thu ở P4-01, giữ attempts/XP và quyền hiện tại. Không đổi DB endpoint, restart service hoặc thông báo đã khôi phục chỉ dựa vào một file dump hay drill preview.

---

## 7. Quy Tắc Học Tập & Chuỗi Hoạt Động Cần Nhớ (Dành cho Giáo viên Hướng dẫn Học sinh)

- **Múi giờ tính Streak:** Toàn bộ chuỗi ngày học tập liên tục (Streak) được tính theo **Giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7)**. Học sinh học trước 23:59:59 hằng ngày sẽ được ghi nhận streak cho ngày đó.
- **Bảo vệ ngày nghỉ (Streak Freeze - BR-03):** Hệ thống tự động kích hoạt bảo vệ 1 ngày nghỉ trong tuần nếu học sinh lỡ quên học 1 ngày, không bị mất toàn bộ chuỗi streak tích lũy.
- **Điểm số & XP:**
  - Điểm bài tập được tính chuẩn xác từ $0.00$ đến $100.00$.
  - Mỗi lượt luyện hoàn thành được ghi nhận nhận 10 XP, kể cả lượt luyện mới cùng bài/game. Retry cùng lượt đã hoàn thành không nhận trùng; thử thách tuần chỉ một lượt và nộp hợp lệ nhận 10 XP.
- **Hỗ trợ đa thiết bị:** Học sinh có thể học mượt mà trên Máy tính để bàn (Desktop), Máy tính bảng (iPad/Tablet), và Điện thoại thông minh (iPhone, Android) với giao diện tối ưu cảm ứng và hỗ trợ chuyển đổi linh hoạt giữa Tiếng Việt và Tiếng Anh.

## 8. Thử thách tuần và bảng xếp hạng trong lớp (V2)

Hướng dẫn theo FR-11, BR-04/07/08, AC-07/08 và giao diện hiện có. Các bước dưới đây là quy trình dùng ứng dụng; chưa có buổi giáo viên tự thực hiện trên production để nghiệm thu bản hướng dẫn này.

### 8.1. Soạn đề riêng và đặt lịch tuần Việt Nam

1. Đăng nhập tài khoản **giáo viên**, mở **Không gian giáo viên → Thử thách tuần** (`/teacher?tab=challenges`). Chọn đúng lớp ở **Lớp học**. Trên điện thoại dùng điều hướng giáo viên tương ứng.
2. Kiểm danh sách thử thách của lớp trước khi chọn **Tạo thử thách mới**. Mỗi lớp có đúng **một thử thách tính hạng trong mỗi tuần lịch Việt Nam**; nếu kỳ đó đã có, mở **Soạn / Quản lý** của kỳ hiện có. Không tạo đề khác để cho học sinh thi lại.
3. Nhập **Năm (Việt Nam)**, **Số thứ tự tuần ISO**, tiêu đề; đối chiếu **Khung thời gian tuần lịch Việt Nam** hiển thị. Đặt **Thời điểm mở đề (Giờ Việt Nam)** và **Hạn chót nộp bài (Giờ Việt Nam)** trong cùng tuần, hạn sau giờ mở. Tuần tính từ thứ Hai đến Chủ nhật theo Asia/Ho_Chi_Minh; giờ trên máy học sinh không quyết định hạn server.
4. Chọn **Thêm câu hỏi**. Soạn câu chọn một đáp án riêng cho thử thách: nội dung rõ, các lựa chọn, radio đáp án đúng và **giải thích bắt buộc**. Không lấy nguyên câu đã công khai đáp án/giải thích trong bài luyện. V2 không đưa game, nói/viết hoặc ảnh chấm tay vào điểm thử thách.
5. Nếu có câu nghe, vào mục **Audio**, chọn đúng audio riêng của lớp do giáo viên sở hữu, đã xử lý sẵn sàng; dùng **Sao chép ID** để lấy **Mã Asset ID** rồi gắn vào câu hỏi. Ô soạn hiện có nhãn “Cloudinary Audio Public ID”, nhưng ứng dụng gửi `audioAssetId` và kiểm **Asset ID của app**; không nhập URL public hoặc tự đoán mã Cloudinary. Nghe thử trước khi xuất bản. Audio thiếu/quyền sai/chưa sẵn sàng phải được xử lý trước khi đề dùng được.
6. Chọn **Lưu bản nháp**, đợi thông báo lưu thành công; mở lại cùng đề để đối chiếu dữ liệu đã lưu. Nháp chỉ dành cho giáo viên có quyền. Chọn **Xem trước** để đọc toàn bộ câu, nghe audio, kiểm đáp án/giải thích và lịch. Teacher preview có đáp án; không chia sẻ màn hình/ảnh đáp án cho học sinh trước công bố.

### 8.2. Kiểm tra trước khi xuất bản

- Đúng lớp, đúng năm/tuần, không trùng kỳ; giờ mở/hạn đúng giờ Việt Nam và cùng tuần.
- Có đủ câu hỏi riêng, lựa chọn, một đáp án đúng và giải thích; câu nghe phát được bằng mã audio hợp lệ, không lộ URL public.
- Đã kiểm bản nháp/xem trước; không có lỗi chưa xử lý. Danh sách thành viên đã được duyệt đúng học sinh.
- Đã thông báo một lượt duy nhất, thời gian tính cả mất mạng, phải trả lời đủ và server ghi nhận **trước hạn**, kết quả công bố khi tới hạn. Không hứa kéo dài hạn sau khi đã có người bắt đầu.

Chọn **Xuất bản thử thách → Đồng ý xuất bản**, đợi server xác nhận và danh sách hiện **Đã xuất bản**. Nếu lỗi, kiểm thông báo rồi sửa hoặc tải lại **cùng đề** để xác minh trạng thái; không coi thao tác nhấn nút là đã xuất bản. Học sinh chỉ bắt đầu khi tới giờ mở và có quyền lớp.

### 8.3. Khóa đề và hỗ trợ học sinh làm bài

Ngay khi học sinh đầu tiên bắt đầu, **đề/đáp án/luật/lịch bị khóa bất biến**. Danh sách hiện **Đã khóa đề (Có học sinh thi)**; giáo viên dùng **Xem đề (Đã khóa)**. Không đổi hạn/đáp án/câu hỏi, xóa lượt hoặc tạo lượt thứ hai để xử lý sự cố.

Hướng dẫn học sinh:

1. Vào **Lớp học** (`/classes`), chọn lớp tại khối **Thử thách tuần trong lớp**. Nếu chưa duyệt hoặc bị thu hồi quyền, liên hệ giáo viên kiểm membership.
2. Chọn **Xem quy chế & Bắt đầu**, đọc luật rồi **Tôi đã hiểu quy chế & Bắt đầu làm bài**. Mỗi học sinh đúng một lượt; mở lại/tab khác không reset thời điểm bắt đầu.
3. Chọn/sửa câu trả lời trước nộp. Không có feedback đúng/sai/giải thích trước công bố. Đợi trạng thái **Đã lưu trên máy chủ**; đang lưu hoặc báo lỗi chưa chứng minh lựa chọn đã được ghi nhận. Trên máy tính có phím số/chữ lựa chọn và mũi tên chuyển câu; trên điện thoại chạm phương án và nút chuyển câu.
4. Khi cần quay lại, đợi lưu rồi dùng **Tiếp tục làm bài (Resume)** ở cùng thử thách. Reload/resume đọc cùng lượt/các lựa chọn đã lưu; thời gian vẫn tính cả gián đoạn. Nếu chưa lưu, giữ màn hình và thử lại trước khi rời, tránh làm mất lựa chọn chỉ còn tại máy.
5. Trả lời **100% câu hỏi**, chọn **Nộp bài thi → Xác nhận nộp bài** trước hạn đủ thời gian để server ghi nhận. Chưa nhận xác nhận không được coi là đã nộp. Giữ bài hiện tại, dùng nút thử nộp lại để xác minh **cùng bài nộp**; không sửa đáp án trong lúc đang xác minh nộp.
6. Server ghi nhận nộp hợp lệ: có biên nhận/trạng thái **Đã nộp bài**, nhận ngay **10 XP** và hoạt động streak trong ngày Việt Nam. Retry bài đã ghi nhận không cộng thêm XP, kể cả kiểm tra lại sau hạn.

Đúng thời điểm hạn và sau hạn server không nhận nộp mới. Bài bỏ dở/chưa nộp hợp lệ không có điểm/hạng/XP thử thách, không tự nộp và không có lượt thi lại. Đồng hồ/countdown phía học sinh chỉ hỗ trợ theo dõi; xác nhận server là căn cứ ghi nhận.

### 8.4. Công bố, đồng hạng và membership

Trước hạn chỉ xem biên nhận/thời điểm công bố, không điểm/hạng/đáp án. Đúng/sau hạn, mở **Bảng xếp hạng** ở giáo viên hoặc **Xem bảng xếp hạng & kết quả** ở học sinh để xem kết quả theo quyền. Lời giải/đáp án của học sinh chỉ hiện sau hạn.

Bảng hạng dùng **điểm chưa làm tròn giảm dần**, rồi **thời gian tăng dần** từ start đến submit, tính cả mất mạng. UI hiện điểm hai chữ số; hai điểm trông giống nhau vẫn có thể xếp khác vì giá trị chưa làm tròn. Nếu bằng cả điểm và thời gian, hai học sinh đồng hạng 1 thì người kế tiếp hạng 3 (**1, 1, 3**). XP/streak/luyện tập không cộng vào thứ hạng.

Chỉ thành viên **hiện được duyệt** xuất hiện; bảng lớp chỉ hiển thị tên hiển thị, điểm, thời gian, hạng. Không công khai email, Clerk ID, dữ liệu xác thực hoặc đáp án riêng của học sinh khác. Khi học sinh rời lớp/bị thu hồi, người đó mất quyền đề/audio/bảng lớp và bị loại khỏi tập xếp hạng; XP/lịch sử cá nhân hợp lệ trước đó được giữ. Nếu phê duyệt lại, quyền và tập xếp hạng cập nhật theo membership hiện tại, không mở lượt thi mới.

### 8.5. Xử lý lỗi thường gặp

| Hiện tượng | Cách hỗ trợ |
| --- | --- |
| Kỳ lớp/tuần đã có | Mở kỳ hiện có trong danh sách; kiểm lớp/năm/tuần, không tạo kỳ trùng |
| Nháp thiếu câu/đáp án/giải thích hoặc lịch sai | Đối chiếu mục 8.1/8.2, sửa rồi lưu/xem trước; không bỏ qua lỗi xuất bản |
| Đề đã khóa | Giữ nguyên đề/lịch/lượt; ghi sự cố để người phụ trách xem xét, không sửa DB để mở khóa |
| Chưa mở/hết hạn hoặc chưa duyệt/mất quyền | Kiểm lịch/membership đúng lớp; server quyết định quyền/hạn, không đổi giờ thiết bị để vượt cổng |
| Đang lưu/lỗi mạng hoặc conflict | Giữ màn hình, dùng **Thử lại**, đợi lưu thật; không coi lựa chọn đang hiển thị là dữ liệu đã lưu. Nếu vẫn mất đáp án sau reload, ghi lại bước lỗi và báo giáo viên phụ trách |
| Nộp thiếu câu | Hoàn tất câu còn trống trước hạn, rồi xác nhận nộp cùng lượt |
| Nộp chưa rõ kết quả | Dùng retry/xác minh cùng bài nộp; kiểm biên nhận, không tạo tài khoản/lượt mới hoặc cộng XP thủ công |
| Vé audio hết hạn/bị thu hồi | Dùng điều khiển thử lại của trình phát nếu có; kiểm đăng nhập/quyền lớp và audio đúng Asset ID. Báo mã lỗi/thời điểm nếu vẫn lỗi, không chia sẻ vé hoặc đổi audio thành public |
| Nút tiếp tục bị che/không chạm được | Ghi model/OS/browser/viewport, trang và bước tái hiện; báo lỗi UI. Không ghi QA đạt chỉ vì desktop hoặc emulation dùng được |

Báo lỗi chỉ cần thời điểm giờ Việt Nam, lớp/tuần, trình duyệt/OS/thiết bị/mạng và bước đã thực hiện, trạng thái lưu/biên nhận, mã lỗi hoặc ảnh đã che thông tin riêng. Không yêu cầu học sinh gửi mã xác minh email, mật khẩu, token hoặc đáp án thử thách vào kênh hỗ trợ chung.

## 9. Checklist thực hành và bàn giao V2

**Đầu mối nhận tài liệu/phụ trách V2: giáo viên**, do người dùng chỉ định ngày 2026-10-05. Ma trận V1 mục 1 là nguồn năm nhóm trách nhiệm; phạm vi V2 dưới đây giữ các nhóm, cập nhật đầu mối theo chỉ định mới. Chưa có biên bản người nhận tự thực hành trên production. Giáo viên phối hợp người có quyền kỹ thuật khi cần cloud/backup/restore; việc ghi tên vai trò không cấp quyền dịch vụ hoặc thay role trong app.

| Nhóm vận hành hiện có | Phụ trách/nhận bàn giao V2 | Nội dung phải kiểm trước ký nhận |
| --- | --- | --- |
| Học liệu | Giáo viên | Soạn câu riêng/audio, lịch VN, lưu/preview/publish, khóa sau start |
| Lớp học | Giáo viên | Approved/revoke/leave/reapprove và quyền/bảng hạng hiện tại |
| Tài khoản | Giáo viên | Hướng dẫn login/recovery đúng môi trường, không thu mật khẩu/mã xác minh |
| Quota/hiệu năng | Giáo viên | Nhận báo cáo 18A/device/cold/quota đã xác minh; chuyển vấn đề cho người vận hành có quyền, không tự mua gói |
| Backup/restore | Giáo viên | Nhận manifest nguồn production, run/artifact/checksum/freshness/drill, phối hợp người có quyền và giữ khóa riêng |

Thực hành nghiệm thu với tài khoản/học liệu/môi trường đã được P4-01 xác minh:

- [ ] Giáo viên dùng tài liệu tự tạo kỳ lớp/tuần đúng lịch, soạn câu riêng/audio hợp lệ, lưu/mở lại/preview/xuất bản và thấy lỗi dữ liệu sai.
- [ ] Học sinh approved đọc luật, bắt đầu, sửa/lưu, reload/resume giữ đáp án/clock; giáo viên thấy đề khóa và không đổi được.
- [ ] Nộp đủ trước hạn, nhận biên nhận/+10 XP/streak một lần; retry giữ cùng bài nộp/thưởng, incomplete/late không nhận thưởng.
- [ ] Trước hạn không score/rank/đáp án; sau hạn công bố đúng raw score/time/1-1-3, privacy/membership/revoke đúng.
- [ ] Vòng luyện V1 giữ first-answer/feedback, hai lượt luyện mới +20 XP, retry cũ +0 và persistence/quyền đúng; có regression evidence nguồn production.
- [ ] Browser/device/4G/warm/cold và ngưỡng 18A có kết luận đạt đúng điều kiện plan.
- [ ] Backup nguồn production đủ 7 bản thành công, bản mới ≤24h; restore cách ly giữ records/types/indexes/attempts/XP và RPO≤24h/RTO≤4h; rollback giữ dữ liệu đã kiểm chứng.
- [ ] Giáo viên xác nhận đã nhận tài liệu, hiểu quy trình hỗ trợ/backup, ghi ngày thực hành, môi trường/commit, evidence và lỗi còn lại.

**Hiện các ô thực hành đều chưa được nghiệm thu production.** P4-01/P3-04 còn Blocked; P4-02 chưa Done và exit gate V2/Phase 4 chưa đạt. Kết quả preview được dẫn trong [review P3-04](./validation/V2-P3-04-progress.md); không thay kết quả production hoặc xác nhận người nhận đã làm được hướng dẫn.

---
Nguồn WHAT: [PRD](./prd.md) FR-11/BR-04/07/08/AC-07/08. HOW: [plan](./plan.md) §7.2–7.5/10.9. Evidence/biên bản: [V2-P4-02](./validation/V2-P4-02-progress.md). Tài liệu được lưu tại `docs/teacher-operations-manual.md`; phần V2 chờ nghiệm thu và bàn giao chính thức.
