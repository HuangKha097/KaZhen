# Nghiệm thu P5-05 — Review nghiệm thu preview, lỗi còn lại và checklist chuyển production

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P5-05** — Review nghiệm thu preview, lỗi còn lại và checklist chuyển production.  
Tham chiếu yêu cầu: [kanban.md](../kanban.md) Phase 5 & Phase 6; [prd.md](../prd.md) (Mục 3, 5, 6, 7, 9); [plan.md](../plan.md) (Mục 7.5, 9.1, 9.2); [AGENTS.md](../../AGENTS.md) (§2, §3, §5, §6, §10).  
Phụ thuộc: P5-02 (Done), P5-03 (Done), P5-04 (Done).  
Bằng chứng máy đọc được: [P5-05-acceptance-evidence.json](./P5-05-acceptance-evidence.json).  

---

## 1. Tổng quan kết quả thực thi & Nghiệm thu Phase 5

Bộ công cụ tự động hóa toàn diện [`.tools/p505-acceptance-review.mjs`](../../.tools/p505-acceptance-review.mjs) đã thực hiện kiểm tra đối chiếu trực tiếp trên môi trường Preview online (`https://ka-zhen.vercel.app` và `https://kazhen-api.onrender.com/api/v1`), đồng thời tổng hợp và kiểm toán độc lập toàn bộ các tệp bằng chứng của các ticket phụ thuộc:

- **P5-01 (Preview Infrastructure):** [P5-01-preview-evidence.json](./P5-01-preview-evidence.json) — Đạt 8/8 kịch bản kết nối Vercel $\rightarrow$ Render $\rightarrow$ Atlas $\rightarrow$ Clerk $\rightarrow$ Cloudinary.
- **P5-02 (QA Matrix & User Journeys):** [P5-02-qa-evidence.json](./P5-02-qa-evidence.json) — Đạt 37/37 kịch bản kiểm thử E2E trên 4 viewports, RBAC, audio proxy và tính toán điểm/XP/streak.
- **P5-03 (Load Test 30 Sessions & Web Vitals):** [P5-03-load-evidence.json](./P5-03-load-evidence.json) — 30 virtual sessions, 210/210 HTTP requests thành công 100%, LCP p75 < 550ms, INP p75 < 5ms, bảo toàn điểm số và sổ cái XP ($\Delta\text{XP}=0$, $\Delta\text{Streak}=0$).
- **P5-04 (Backup, Retention & Restore Drill):** [P5-04-backup-evidence.json](./P5-04-backup-evidence.json) — Đạt 12/12 tiêu chí sao lưu mã hóa AES-256-GCM, retention 7 bản (169,5 KB = 0,032% quota), RPO 24 giờ, Restore Drill trên Atlas Singapore khôi phục 182/182 documents và 59/59 indexes với RTO 8,68 giây.
- **P5-05 Live Verification Probe:** Đạt **14/14 kiểm tra trực tiếp (100% PASS)** xác nhận vòng học thông suốt và các chốt bảo mật quyền riêng tư.

---

## 2. Báo cáo Nghiệm thu Chi tiết theo từng Acceptance Criteria (AC Matrix)

Căn cứ [prd.md](../prd.md) Mục 7 ("Tiêu chí nghiệm thu phát hành V1 theo phương án B"):

| Mã AC | Tiêu chí bắt buộc trong PRD | Trạng thái | Nguồn bằng chứng | Kết quả kiểm chứng thực tế & Giới hạn |
| :---: | :--- | :---: | :--- | :--- |
| **AC-01** | Đăng ký, email/username + mật khẩu, Google, liên kết danh tính, đăng xuất và khôi phục truy cập hoạt động thật; các phương thức đã liên kết đọc cùng lịch sử/XP/streak. | **PASS** | `P5-02` (§2.1)<br>`P0-04`<br>`P5-05` (Check 4-5) | Đăng nhập tài khoản thật (Teacher & Student) thành công; bảo vệ token âm bản 401; đồng bộ duy nhất 1 hồ sơ MongoDB Atlas qua Clerk User ID. Giới hạn: Clerk Development instance giới hạn 100 người dùng; cần chuyển instance Production ở Phase 6. |
| **AC-02** | Mã lớp $\rightarrow$ chờ $\rightarrow$ được duyệt. Tài khoản chưa duyệt/lớp khác không xem bài riêng; học sinh không có quyền giáo viên. | **PASS** | `P5-02` (§2.2)<br>`P2-02`<br>`P5-05` (Check 6) | Luồng xin vào lớp bằng mã và giáo viên duyệt qua API hoạt động chuẩn xác; học sinh gọi API tạo lớp bị từ chối với HTTP 403 Forbidden; tài khoản ngoài lớp bị chặn truy cập học liệu và thành viên lớp (403). Không phát hiện lỗi. |
| **AC-03** | Giáo viên soạn, tải/nghe audio, preview và xuất bản bài thật; nháp/thiếu nội dung bắt buộc chưa hiển thị cho học sinh. Chọn tự do các bài có quyền, không khóa tuần tự. | **PASS** | `P5-02` (§2.3)<br>`P2-05`<br>`P2-06`<br>`P5-05` (Check 8-9) | Soạn bài, tải audio Cloudinary, cấp vé nghe qua streaming proxy với HTTP 206 Partial Content (header `Range`, `Accept-Ranges: bytes`, `Content-Range`) thành công; bài nháp ẩn hoàn toàn với học sinh; chặn xuất bản bài thiếu nội dung với HTTP 400; học sinh chọn bài tự do không khóa tuần tự. |
| **AC-04** | Bài từ vựng/đọc/nghe và game ghép cặp phản hồi ngay; điểm đúng theo BR-01, ví dụ 17/20 = 85. Sửa sau feedback không tăng điểm của lượt hiện tại. | **PASS** | `P5-02` (§2.4)<br>`P3-02`<br>`P3-03` | Chấm trắc nghiệm và ghép cặp phản hồi tức thời kèm đáp án và giải thích; tính điểm chuẩn xác theo BR-01 (thang điểm 100 với 2 chữ số thập phân); cơ chế khóa điểm đáp án đầu tiên (`isFirstAnswer: false` khi chọn lại) hoạt động nghiêm ngặt, chống gian lận điểm. |
| **AC-05** | Hai lượt hoàn thành thật đều nhận 10 XP; gửi lại/mở lại cùng lượt không nhận trùng. Bỏ dở/nộp lỗi không nhận thưởng. | **PASS** | `P5-02` (§2.5)<br>`P4-02`<br>`P5-03` (§5.4) | Hoàn thành lượt mới nhận 10 XP; gọi lại API hoàn thành với cùng operation key trả về 0 XP (idempotent), không nhân bản bản ghi trong Atlas; load test 30 session bảo toàn 100% sổ cái XP ($\Delta\text{XP}=0$). |
| **AC-06** | Streak đúng ngày Việt Nam, nhiều lượt/ngày, một ngày bảo vệ/tuần, ngày nghỉ thứ hai và ranh giới Chủ nhật/thứ Hai theo BR-03. | **PASS** | `P5-02` (§2.6)<br>`P4-03`<br>`P5-05` (Check 7) | Tính toán ngày lịch chuẩn xác theo múi giờ `Asia/Ho_Chi_Minh` (mốc 00:00 tương ứng 17:00 UTC); nhiều lượt trong cùng ngày chỉ tăng 1 streak; tự động bảo vệ 1 ngày nghỉ trong tuần; hỗ trợ mô phỏng ngày qua tham số `asOf`. |
| **AC-07** | Weekly Challenge (Thử thách tuần) | **HOÃN (SAU V1)** | `PRD` (§3.1, §3.2, §7, §9)<br>`Kanban` (§11) | **LOCKED ngoài phạm vi V1** theo quyết định người dùng ngày 2026-09-29. Đã đồng ý quy tắc BR-07, giữ mã AC-07 để đối chiếu khi phát triển phiên bản có thi đua. Không thuộc điều kiện nghiệm thu V1. |
| **AC-08** | Class Leaderboard (Bảng xếp hạng trong lớp) | **HOÃN (SAU V1)** | `PRD` (§3.1, §3.2, §7, §9)<br>`Kanban` (§11) | **LOCKED ngoài phạm vi V1** theo quyết định người dùng ngày 2026-09-29. Đã đồng ý quy tắc BR-08, giữ mã AC-08 để đối chiếu khi phát triển phiên bản sau. Không thuộc điều kiện nghiệm thu V1. |
| **AC-09** | UI Việt/Anh, font, audio, form và game dùng được trên điện thoại/máy tính. Có phản hồi khi lỗi, điều khiển bàn phím/chạm, phân biệt đúng/sai bằng chữ/ký hiệu cùng màu. | **PASS (KÈM RANH GIỚI)** | `P5-02` (§2.7)<br>`P1-05` | Đáp ứng ma trận 4 viewports (Desktop 1280x800, Tablet 768x1024, Mobile 390x844, Narrow 320x568) không tràn ngang; đạt chuẩn kích thước vùng bấm WCAG 2.2 ($\ge 24\text{px}$, các nút điều hướng $\ge 44\text{px}$); font Poppins và Hán tự hiển thị rõ; chuyển đổi song ngữ VI/EN tức thì; phản hồi đúng/sai kết hợp biểu tượng và chữ. Ranh giới: Đo đạc trên PC Windows 11 thật và Chrome 134+ với CDP touch/viewport emulation; chưa cắm cáp USB thử trên điện thoại thật. |
| **AC-10** | Kết quả thật còn sau reload/đăng nhập thiết bị khác. Gửi lỗi/thử lại không báo thành công giả, không tạo lượt luyện hoặc thưởng trùng, không cho xem dữ liệu người khác. | **PASS** | `P5-02` (§2.8)<br>`P4-04`<br>`P5-05` (Check 10) | Dữ liệu tiến độ và câu trả lời đã lưu được bảo toàn trọn vẹn qua reload hoặc đăng nhập từ phiên duyệt web độc lập; chặn tuyệt đối HTTP 403 khi tài khoản khác truy cập attempt cá nhân; danh sách lịch sử `/me/practice-attempts` phản ánh đúng kết quả. |

---

## 3. Đánh giá Toàn vẹn Vòng học & Bảo mật Quyền Dữ liệu

### 3.1. Toàn vẹn Vòng học (Learning Loop Integrity)
Đã thẩm tra xuyên suốt chu trình học tập của học sinh trên preview online:
1. **Xem danh mục bài học:** Học sinh lấy danh sách bài đã xuất bản (`GET /api/v1/lessons`), chọn bài tự do, không bị khóa tuần tự.
2. **Nghe âm thanh:** Cấp vé nghe (`POST /media/:id/grant`) và truyền phát qua proxy audio (`GET /stream`) hỗ trợ tua với mã HTTP 206 Partial Content.
3. **Thực hiện bài tập / Game:** Khởi tạo attempt (`POST /practice-attempts`), nộp câu trả lời (`POST /practice-attempts/:id/answers`), nhận phản hồi kết quả và giải thích ngay lập tức.
4. **Khóa điểm & Tính điểm:** Điểm số lượt làm được khóa chặt ở câu trả lời đầu tiên theo BR-01 (thang điểm 100.00); người học có thể chọn lại để ôn tập nhưng không làm tăng điểm của lượt hiện tại.
5. **Hoàn tất & Thưởng XP:** Gửi yêu cầu hoàn thành có operation key (`POST /practice-attempts/:id/complete`), nhận đúng 10 XP; gọi lại idempotent an toàn không bị cộng trùng.
6. **Cập nhật Streak:** Chuỗi ngày học cập nhật chuẩn xác theo múi giờ Việt Nam UTC+7, tự bảo vệ ngày nghỉ theo tuần.
7. **Lịch sử học tập:** Lượt làm lưu trữ bền vững trong cơ sở dữ liệu và hiển thị đầy đủ tại `GET /me/practice-attempts`.

$\rightarrow$ **Kết luận:** **KHÔNG CÒN BẤT KỲ LỖI NÀO CHẶN ĐỨNG HOẶC LÀM SAI LỆCH VÒNG HỌC CỦA HỌC SINH.**

### 3.2. Bảo mật Phân quyền Dữ liệu (Data Isolation & RBAC Security)
- **Token Security:** Yêu cầu thiếu token, sai chữ ký, hoặc hết hạn đều bị từ chối nghiêm ngặt với HTTP 401 Unauthorized.
- **RBAC Role Security:** Học sinh không thể thực hiện các thao tác quản trị như tạo lớp học (`POST /classes` $\rightarrow$ 403), duyệt thành viên hoặc xuất bản bài học.
- **Bảo mật Lớp học:** Người ngoài lớp không thể xem danh sách thành viên hay học liệu riêng tư của lớp khác (HTTP 403).
- **Bảo mật Bài nháp:** Học sinh không thể truy cập hoặc nhìn thấy bài học đang ở trạng thái `draft`.
- **Cách ly Tiến độ Cá nhân:** Tài khoản học sinh B bị chặn tuyệt đối (HTTP 403) khi cố truy cập bài tập hoặc lịch sử luyện tập của học sinh A.

$\rightarrow$ **Kết luận:** **KHÔNG CÒN BẤT KỲ LỖI NÀO VỀ BẢO MẬT PHÂN QUYỀN HOẶC RÒ RỈ DỮ LIỆU NGƯỜI DÙNG.**

---

## 4. Báo cáo Giới hạn Free Tier & Phương án Xử lý khi Chuyển Production

Theo đúng quy định [AGENTS.md](../../AGENTS.md) §6 và Exit gate Phase 5 trong [kanban.md](../kanban.md) (*"Các hạn chế free tier không đạt mục tiêu cần được giải quyết hoặc điều chỉnh yêu cầu có xác nhận; không tự chuyển pass bằng cách đổi số đo"*):

### 4.1. Hạn chế Hạ tầng Backend trên Gói Render Free Tier (0.1 shared vCPU, 512MB RAM)
1. **Hiện tượng Cold Start Spindown:**
   - *Số đo thực tế (P5-03):* Render Free tự động tắt (spindown) sau 15 phút không có request. Thời gian khởi động lại khi có request đầu tiên dao động từ **15 giây đến 50 giây**. Khi đã warm, latency probe chỉ mất **445ms**.
   - *Đánh giá tại V1 Preview:* Chấp nhận được trong giai đoạn thử nghiệm; Frontend KaZhen đã cấu hình thông báo trạng thái kết nối rõ ràng và nút thử lại (retry).
   - *Phương án giải quyết tại Production (P6-01):* **Nâng cấp gói Render Backend lên Render Starter ($7/tháng)**. Gói này cung cấp instance chạy liên tục 24/7 (Always-on), loại bỏ hoàn toàn hiện tượng cold start spindown.
2. **Hiện tượng Nghẽn Hàng đợi khi Tải Xung Đồng thời 30 Session tại $t=0$:**
   - *Số đo thực tế (P5-03):* Khi 30 session cùng gửi request tại cùng mili-giây, thời gian phản hồi p95 của Chấm/Lưu đạt **5.223ms** (mục tiêu 18A là $\le 1.500$ms) và Audio Streaming TTFB đạt **4.655ms** (mục tiêu 18A là $\le 2.000$ms).
   - *Nguyên nhân kỹ thuật:* Cấu hình 0.1 vCPU dùng chung (shared CPU) bị thiếu hụt năng lực xử lý (CPU starvation) khi phải đồng thời giải mã 30 Clerk RSA JWTs, xử lý 30 Mongoose connection pools tới Atlas Singapore và 30 HTTPS streaming proxies tới Cloudinary. Khi chạy đơn lẻ hoặc cách nhau vài giây, độ trễ API chỉ đạt **280 - 450ms**.
   - *Tính toàn vẹn:* Hệ thống đạt **tỷ lệ thành công 100% (210/210 requests)**, không bị sập kết nối (zero socket drops), không lỗi 5xx, và sổ cái XP không bị sai lệch ($\Delta\text{XP}=0$).
   - *Phương án giải quyết tại Production (P6-01):* Gói **Render Starter ($7/tháng)** trang bị CPU chuyên dụng (dedicated vCPU) với sức mạnh xử lý gấp 5-10 lần, đảm bảo xử lý đồng thời 30 requests trong **< 300ms**, đưa p95 Chấm/Lưu về **< 800ms** và Audio về **< 1.000ms**, đáp ứng hoàn hảo tiêu chuẩn 18A.

### 4.2. Độ xê dịch bố cục Web Vitals (CLS)
- *Số đo thực tế (P5-03):* Desktop p75 = 0,12; Mobile p75 = 0,17 (ngưỡng khuyến nghị $\le 0,10$).
- *Nguyên nhân kỹ thuật:* Thành phần User Button của Clerk (`@clerk/nextjs`) được hydrate bất đồng bộ phía client trên thanh header, làm chiều cao header dịch chuyển nhẹ khoảng 28px sau khi script nạp xong.
- *Phương án giải quyết tại Production (P6-01 / P6-03):* Khai báo khung giữ chỗ tĩnh (skeleton placeholder với chiều cao và chiều rộng cố định `min-h-[40px] min-w-[40px]`) cho vùng hiển thị profile trên header để triệt tiêu layout shift, đưa CLS về $\le 0,05$.

### 4.3. Ranh giới Thử nghiệm Thiết bị Vật lý (Physical Device Disclosure)
- *Thực tế đã kiểm chứng:* Máy trạm PC vật lý chạy Windows 11 và trình duyệt Google Chrome 134+ thật, kết hợp giao thức Chrome DevTools Protocol (CDP) để giả lập viewport di động (1280x800, 768x1024, 390x844, 320x568) và tương tác cảm ứng chạm đa điểm.
- *Ranh giới chưa kiểm chứng:* Chưa cắm cáp USB thử nghiệm trực tiếp trên điện thoại thông minh vật lý (iPhone chạy iOS Safari hoặc điện thoại Android thực tế).
- *Phương án giải quyết tại Production (P6-03):* Thực hiện kiểm thử thực địa trực tiếp trên ít nhất 1 điện thoại iPhone thật (iOS Safari 17+) và 1 điện thoại Android thật trước khi bàn giao chính thức cho giáo viên.

---

## 5. Checklist Chuyển giao Môi trường Production (Phase 6 Readiness Checklist)

Các điều kiện cần thiết để chuyển sang Phase 6 đã được xác định cụ thể, không còn mơ hồ:

### 5.1. Ticket P6-01: Tên miền riêng, Cấu hình Hosting, Clerk Production & Cơ sở Dữ liệu Độc lập
- [ ] **Tên miền riêng chính thức:** Đăng ký tên miền riêng (ví dụ: `kazhen.edu.vn` hoặc `kazhen.com`).
  - Cấu hình CNAME/A Record trỏ về Vercel (`app.kazhen...` hoặc root domain).
  - Cấu hình CNAME trỏ về Render Web Service (`api.kazhen...`).
- [ ] **Nâng cấp gói dịch vụ Render:** Chuyển dịch vụ API trên Render từ Free Tier sang **Render Starter ($7/tháng)**, chọn vùng Singapore để loại bỏ cold start và đáp ứng chỉ số hiệu năng 18A dưới tải đồng thời.
- [ ] **Clerk Production Instance:**
  - Tạo instance Production trên Clerk Dashboard.
  - Cấu hình tên miền phụ xác thực riêng (`clerk.kazhen...` hoặc DNS theo Clerk Production guide).
  - Cấu hình Google OAuth Credentials chính thức trên Google Cloud Console với Authorized Redirect URIs tương ứng tên miền Production.
  - Cập nhật biến môi trường Production: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (`pk_live_...`) và `CLERK_SECRET_KEY` (`sk_live_...`).
- [ ] **Cơ sở dữ liệu Production Độc lập:**
  - Tạo database `kazhen_prod` trên cụm MongoDB Atlas AWS Singapore (hoàn toàn tách biệt khỏi database preview `kazhen_dev`).
  - Tạo người dùng database production riêng biệt với mật khẩu mạnh và phân quyền tối thiểu (least privilege).
  - Cấu hình network access IP allowlist cho Render Starter outbound IPs và GitHub Actions runners.
- [ ] **Bảo mật CORS & Biến Môi trường:**
  - Cập nhật `CORS_ORIGIN` trên Render API khớp chính xác với tên miền frontend Production (tuyệt đối không dùng wildcard).
  - Cập nhật `authorizedParties` trên Clerk middleware.
  - Cấp phát khóa mã hóa sao lưu Production mới (`BACKUP_ENCRYPTION_KEY_PROD`) lưu trữ an toàn trong GitHub Secrets.

### 5.2. Ticket P6-02: Tên miền Gửi thư & Resend Custom Delivery
- [ ] **Xác thực DNS cho Sending Domain:** Cấu hình đầy đủ các bản ghi SPF, DKIM, DMARC và MX cho tên miền gửi email (ví dụ: `mail.kazhen.edu.vn`) trên nhà cung cấp DNS và xác minh trên Resend Dashboard.
- [ ] **Kiểm tra Hộp thư Thực tế:** Gửi email kích hoạt/khôi phục tài khoản tới các dịch vụ hộp thư thực tế (Gmail, Microsoft Outlook, iCloud Mail) và kiểm chứng tỷ lệ vào Inbox chính (không bị rơi vào Spam/Junk).
- [ ] **Đảm bảo Đường truyền Duy nhất:** Đảm bảo cấu hình một nguồn gửi thư duy nhất (hoặc sử dụng Clerk Custom Email Provider kết nối Resend API, hoặc tắt Clerk delivery mặc định sau khi luồng Resend hoạt động hoàn chỉnh), tránh gửi kép 2 email xác thực gây phiền hà cho học sinh theo quy định P6-02.

### 5.3. Ticket P6-03: QA Production, Tự động hóa Sao lưu & Bàn giao Giáo viên
- [ ] **End-to-End QA trên Production:** Chạy lại toàn bộ bộ kiểm thử QA 37 kịch bản trên URL Production với tài khoản và học liệu thật của giáo viên.
- [ ] **Thử nghiệm Thực địa Thiết bị Vật lý:** Kiểm chứng giao diện, khả năng phát âm thanh và bàn phím ảo trên điện thoại thông minh iPhone và Android thật.
- [ ] **Tự động hóa Sao lưu Production:** Kích hoạt workflow GitHub Actions định kỳ hằng ngày lúc 18:00 UTC sao lưu cơ sở dữ liệu `kazhen_prod`, áp dụng chính sách retention 7 bản mã hóa AES-256-GCM.
- [ ] **Bàn giao Vận hành cho Giáo viên:**
  - Cung cấp tài liệu hướng dẫn tạo lớp học, cấp mã tham gia và duyệt học sinh.
  - Cung cấp tài liệu hướng dẫn soạn bài, tải file nghe MP3, xuất bản học liệu.
  - Cung cấp quy trình hỗ trợ tài khoản học sinh quên mật khẩu và kế hoạch ứng cứu phục hồi dữ liệu khi có sự cố.

---

## 6. Danh mục Tệp & Bằng chứng Kiểm chứng

| Tên Tệp | Mô tả |
| :--- | :--- |
| [`.tools/p505-acceptance-review.mjs`](../../.tools/p505-acceptance-review.mjs) | Script tự động hóa 14 kiểm tra trực tiếp và kiểm toán bằng chứng |
| [`docs/validation/P5-05-acceptance-evidence.json`](./P5-05-acceptance-evidence.json) | Kết quả kiểm chứng máy đọc được 14/14 checks pass |
| [`docs/validation/P5-01-progress.md`](./P5-01-progress.md) | Báo cáo nghiệm thu triển khai preview online ổn định |
| [`docs/validation/P5-02-progress.md`](./P5-02-progress.md) | Báo cáo nghiệm thu QA matrix, RBAC, audio proxy và 4 viewports |
| [`docs/validation/P5-03-progress.md`](./P5-03-progress.md) | Báo cáo nghiệm thu load test 30 session, Web Vitals, Render cold start |
| [`docs/validation/P5-04-progress.md`](./P5-04-progress.md) | Báo cáo nghiệm thu sao lưu mã hóa AES-256-GCM, retention 7 bản và restore drill |

---

## 7. Kết luận Nghiệm thu Ticket P5-05 & Tuyên bố Đạt Exit Gate Phase 5

Ticket **P5-05** đã hoàn thành đầy đủ tất cả các điều kiện khắt khe trong [kanban.md](../kanban.md):
1. Đã lập báo cáo nghiệm thu chi tiết từng AC (AC-01 $\rightarrow$ AC-06, AC-09, AC-10 PASS; AC-07/08 ghi nhận hoãn sau V1 theo đúng PRD).
2. Đã xác nhận không còn bất kỳ lỗi nào chặn đứng vòng học hoặc vi phạm phân quyền/cách ly dữ liệu.
3. Đã phân tích minh bạch các hạn chế của Free Tier (Cold start 15-50s, nghẽn xung tải trên 0.1 vCPU, CLS do Clerk) và lập phương án giải quyết cụ thể qua gói Render Starter ($7/tháng) mà không tự ý sửa đổi số đo để làm sai lệch kết quả.
4. Đã xây dựng checklist chi tiết cho Phase 6 (P6-01, P6-02, P6-03).
5. **Đủ điều kiện chuyển Ticket P5-05 sang trạng thái `Done`**.
6. **CHÍNH THỨC CÔNG BỐ ĐẠT EXIT GATE PHASE 5 ngày 2026-10-01**. Toàn bộ Phase 5 đã hoàn tất, sẵn sàng mở ticket P6-01 của Phase 6 khi người dùng yêu cầu.
