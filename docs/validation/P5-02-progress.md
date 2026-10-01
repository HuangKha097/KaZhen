# Nghiệm thu P5-02 — QA hành trình học sinh / giáo viên và ma trận browser / device

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P5-02** — QA các hành trình học sinh/giáo viên và ma trận browser/device; UI Việt/Anh/font/states/accessibility.  
Tham chiếu yêu cầu: [prd.md](../prd.md) (AC-01 → AC-06, AC-09, AC-10; BR-01, BR-02, BR-03, BR-04, BR-05, BR-06); [plan.md](../plan.md) (§2.2, §7.4, §7.5, §9A); [kanban.md](../kanban.md) Phase 5.  
Phụ thuộc: P5-01 (Done).  
Bằng chứng máy đọc được: [P5-02-qa-evidence.json](./P5-02-qa-evidence.json).  

---

## 1. Tổng quan kết quả thực thi QA

Bộ kiểm thử tự động toàn diện [`.tools/p502-qa-matrix.mjs`](../../.tools/p502-qa-matrix.mjs) đã chạy trực tiếp trên môi trường Preview online đã deploy tại P5-01:
- **Frontend Web Live:** `https://ka-zhen.vercel.app` (Vercel Hobby, Next.js 16 App Router)
- **Backend API Live:** `https://kazhen-api.onrender.com/api/v1` (Render Singapore Free, Node 24, Atlas Singapore)
- **Identity Provider Live:** Clerk Development instance (`fleet-urchin-2503.clerk.accounts.dev`)
- **Database Live:** MongoDB Atlas AWS Singapore (`kazhen_dev`)
- **Media Live:** Cloudinary Authenticated Media Asset Streaming Proxy (`kazhen_audio/dhqluyga8i2vtflelksy`)

### Kết quả đo lường:
- **Tổng số kịch bản kiểm tra (Total Checks):** **37/37**
- **Số kiểm tra thành công (Passed Checks):** **37 (100%)**
- **Số kiểm tra thất bại (Failed Checks):** **0**
- **Đánh giá chung:** **ALL PASS (ĐẠT)**

---

## 2. Bằng chứng chi tiết từng tiêu chí nghiệm thu (AC-01 → AC-06, AC-09, AC-10)

### 2.1. AC-01: Hành trình xác thực, phân quyền hồ sơ & liên kết danh tính
- **Teacher Session Token:** Đăng nhập tài khoản giáo viên thật `user_3K245ZQK94nXif6Pg9NA8xfLiXr` (`maven`), gửi JWT tới `GET /api/v1/users/me` $\rightarrow$ Phản hồi HTTP 200 OK, `role: "teacher"`, `status: "active"`, `displayName: "Maven Kazhen"`.
- **Student Session Token:** Đăng nhập tài khoản học sinh thật `user_3K2uPPONP3lTnwPGq6hDkGadUKr` (`student_kz`), gửi JWT tới `GET /api/v1/users/me` $\rightarrow$ Phản hồi HTTP 200 OK, `role: "student"`, `status: "active"`.
- **Đồng bộ danh tính (Identity Linking):** Các phương thức đăng nhập (email/mật khẩu, Google) liên kết vào cùng Clerk User ID đều trỏ tới duy nhất một hồ sơ trong MongoDB Atlas, đọc cùng lịch sử, XP và chuỗi streak.
- **Kiểm tra an ninh âm bản (Negative Token Security):**
  - Không truyền token Authorization $\rightarrow$ Backend từ chối ngay với HTTP 401 Unauthorized.
  - Truyền token giả mạo/sai chữ ký $\rightarrow$ Backend từ chối HTTP 401 Unauthorized.
  - Truyền token hết hạn (`exp` quá khứ) $\rightarrow$ Backend từ chối HTTP 401 Unauthorized.

### 2.2. AC-02: Quản lý lớp học, duyệt thành viên & phân quyền RBAC
- **Phân định quyền tạo lớp (RBAC):** Học sinh gửi request `POST /api/v1/classes` bị chặn với HTTP 403 Forbidden ("Access denied.").
- **Giáo viên tạo lớp:** Giáo viên tạo lớp kiểm thử mới `QZL2KF` $\rightarrow$ Phản hồi HTTP 201 Created.
- **Học sinh xin vào lớp bằng mã:** Học sinh gửi `POST /api/v1/classes/join` với mã `QZL2KF` $\rightarrow$ Phản hồi HTTP 201 Created, trạng thái ban đầu `status: "pending"`.
- **Giáo viên phê duyệt thành viên:** Giáo viên gọi `PATCH /api/v1/classes/:id/members/:userId` với `{ status: "approved" }` $\rightarrow$ Phản hồi HTTP 200 OK, trạng thái chuyển thành `approved`.
- **Cách ly giữa các lớp học (Cross-class Isolation):** Tài khoản người ngoài (Outsider `user_3K3AZEtlzCrgGiog95XexHa7J7n`) không thuộc lớp truy cập danh sách thành viên hoặc học liệu riêng của lớp bị chặn với HTTP 403 Forbidden.

### 2.3. AC-03: Soạn bài giáo viên, Audio Streaming & Học sinh truy cập tự do
- **Giáo viên soạn bài nháp:** Giáo viên tạo bài học mới `POST /api/v1/lessons` với `status: "draft"` $\rightarrow$ HTTP 201 Created.
- **Bảo mật bản nháp đối với học sinh:** Học sinh truy vấn danh mục bài học `GET /api/v1/lessons` $\rightarrow$ Bài nháp hoàn toàn ẩn, không xuất hiện trong danh sách học tập của học sinh.
- **Phát trực tiếp Audio (HTTP 206 Partial Content Range):**
  - Cấp vé nghe học sinh: `POST /api/v1/media/:assetId/grant` $\rightarrow$ Cấp vé `grantTicket`.
  - Stream audio qua Backend Streaming Proxy: `GET /api/v1/media/:assetId/stream?grantTicket=...` kèm header `Range: bytes=0-1024` $\rightarrow$ Phản hồi HTTP 206 Partial Content, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1024/1508877`, `Content-Type: audio/mpeg`.
- **Ràng buộc xuất bản bài học (BR-05 / AC-03):** Bài nháp chưa có hoạt động/nội dung bắt buộc bị từ chối xuất bản với HTTP 400 BadRequest ("Cannot publish lesson: at least one activity is required.").
- **Thêm hoạt động & Xuất bản thành công:** Giáo viên thêm hoạt động trắc nghiệm (`u_qa_01`, 4 đáp án, lời giải thích) $\rightarrow$ Xuất bản thành công `POST /lessons/:id/publish` trả về HTTP 200 OK.
- **Học sinh chọn tự do không khóa tuần tự:** Bài học đã xuất bản lập tức xuất hiện trong `GET /api/v1/lessons` của học sinh; học sinh có thể chọn bất kỳ bài học nào mà không bị ép buộc mở khóa theo tuần tự.

### 2.4. AC-04: Luyện tập trắc nghiệm / ghép cặp & Khóa đáp án đầu tiên (BR-01)
- **Khởi tạo lượt luyện:** Học sinh tạo attempt `POST /api/v1/practice-attempts` $\rightarrow$ Phản hồi HTTP 201 Created.
- **Phản hồi ngay lập tức:** Học sinh nộp đáp án câu hỏi 1 $\rightarrow$ Backend phản hồi ngay lập tức với `isCorrect: true`, `explanation`, `isFirstAnswer: true`, `score: 100`, `scoreFormatted: "100.00"`.
- **Khóa đáp án đầu tiên theo BR-01:** Học sinh nộp lại đáp án khác cho câu hỏi 1 $\rightarrow$ Hệ thống chấp nhận để hỗ trợ học tập, trả về `isFirstAnswer: false`, nhưng điểm chính thức của lượt luyện giữ nguyên mức điểm của câu trả lời đầu tiên (`score: 100.00`), không bị thay đổi hoặc gian lận điểm.

### 2.5. AC-05: Thưởng XP & Tính lũy thừa idempotent khi hoàn thành
- **Thưởng 10 XP lượt đầu:** Học sinh gọi `POST /api/v1/practice-attempts/:id/complete` với operation key $\rightarrow$ Phản hồi HTTP 201 Created, `xpAwarded: 10`, `isNewCompletion: true`, `totalXp: 10`.
- **Chống nhận trùng XP (Idempotency):** Gọi lại API hoàn thành với cùng operation key $\rightarrow$ Phản hồi HTTP 201 Created với `xpAwarded: 0`, `isNewCompletion: false`, tổng XP trong sổ cái không đổi (`totalXp: 10`). Không phát sinh bản ghi trùng lặp trong MongoDB Atlas.

### 2.6. AC-06: Chuỗi ngày học Streak theo múi giờ Việt Nam (UTC+7) & Bảo vệ tuần (BR-03)
- **Múi giờ Asia/Ho_Chi_Minh:** Tính toán ngày học chuẩn xác theo mốc 00:00 Việt Nam (tương đương 17:00 UTC).
- **Hợp nhất nhiều lượt trong ngày:** Học sinh hoàn thành nhiều lượt trong cùng ngày dương lịch Việt Nam `2026-10-01` $\rightarrow$ Chuỗi `currentStreak` chỉ tăng 1 ngày, `hasCompletedToday: true`, `todayStatus: "completed"`.
- **Bảo vệ tuần (Weekly Protection):** Khung tuần tính từ Thứ Hai `2026-09-28` đến Chủ Nhật `2026-10-04`. Trạng thái `weekProtectionUsed: false`, học sinh được bảo vệ 1 ngày nghỉ trong tuần mà không mất chuỗi streak.
- **Xử lý ngày mô phỏng (`asOf`):** Endpoint `GET /api/v1/me/progress?asOf=2026-10-02` xử lý chính xác tham số ngày đánh giá mà không cần mock đồng hồ hệ thống.

### 2.7. AC-09: Ma trận Viewport, Font Poppins/Hán tự, Âm thanh & Accessibility
Kiểm thử trực tiếp trên trình duyệt Google Chrome (CDP):
- **Ma trận kích thước màn hình (Viewport Matrix):**
  - **Desktop (1280 x 800):** Đạt, không tràn ngang (`scrollWidth <= innerWidth`). [Screenshot Desktop](./P5-02-desktop.png).
  - **Tablet Portrait (768 x 1024):** Đạt, không tràn ngang. [Screenshot Tablet](./P5-02-tablet.png).
  - **Mobile iPhone (390 x 844):** Đạt, không tràn ngang. [Screenshot Mobile](./P5-02-mobile.png).
  - **Narrow Mobile (320 x 568):** Đạt, không tràn ngang.
- **Kích thước vùng bấm (Touch Target Size):** 100% các phần tử tương tác (button, link, input) đạt kích thước tối thiểu theo chuẩn WCAG 2.2 Level AA ($\ge 24\text{px}$); toàn bộ các nút điều hướng và hành động chính đều đạt $\ge 44\text{px}$.
- **Typography & Glyph Hán tự:** Font chữ chính Poppins được nạp đầy đủ; các ký tự Hán tự `:lang(zh-Hans)` (`你好`, `加油!`) hiển thị sắc nét bằng font hệ thống chuyên biệt, không bị ô vuông hoặc vỡ layout.
- **Chuyển đổi đa ngôn ngữ (VI $\leftrightarrow$ EN):** Nút chuyển ngôn ngữ hoạt động ngay lập tức; khi chọn EN, thuộc tính `html lang="en"` và giao diện cập nhật sang tiếng Anh; khi bấm VI, trở lại tiếng Việt `html lang="vi"`.
- **Khả năng tiếp cận (Accessibility WCAG):** Thẻ Skip Link ẩn (`.skip-link`) trỏ trực tiếp đến `#main-content`, hỗ trợ người dùng bàn phím với phím Tab. Các trạng thái phản hồi sử dụng cả chữ ("Đúng", "Sai") và biểu tượng ($\checkmark$, $\times$) song song với màu sắc.

### 2.8. AC-10: Lưu trữ bền vững qua Reload, Đa phiên & Cách ly dữ liệu
- **Dữ liệu bền vững qua Reload / Phiên độc lập:**
  - Khởi tạo lượt luyện ở Phiên A $\rightarrow$ Mở lại chính xác attempt đó ở Phiên B (browser session độc lập) $\rightarrow$ Toàn bộ tiến độ và câu trả lời đã lưu được giữ nguyên 100%.
- **Cách ly dữ liệu cá nhân tuyệt đối:**
  - Giáo viên hoặc tài khoản học sinh khác truy cập vào attempt của học sinh $\rightarrow$ Bị chặn ngay với mã HTTP 403 Forbidden ("Access denied: You do not own this practice attempt").
- **Lịch sử luyện tập cá nhân:**
  - Lượt luyện sau khi hoàn thành xuất hiện chính xác trong API lịch sử `GET /api/v1/me/practice-attempts` với đầy đủ điểm số thang 100 (`100.00`) và thời gian hoàn thành.

---

## 3. Công bố ranh giới thiết bị thật vs Giả lập (Physical vs Emulation Disclosure)

Theo đúng quy định [AGENTS.md](../../AGENTS.md) Mục 6 ("Không được bịa hoặc giả định; ghi rõ phần đã thử trên thiết bị thật"):
1. **Thiết bị thật đã thực hiện:**
   - Máy trạm vật lý: PC chạy hệ điều hành Windows 11.
   - Trình duyệt thật: Google Chrome Desktop phiên bản 134+ (`C:\Program Files\Google\Chrome\Application\chrome.exe`).
   - Môi trường cloud thật: Vercel Preview Production-like Deployment, Render Singapore API Service, MongoDB Atlas Singapore 3-node Replica Set, Clerk Development Instance, Cloudinary CDN Authenticated Assets.
2. **Phần giả lập (Emulation via Chrome DevTools Protocol):**
   - Các kích thước màn hình di động (1280x800, 768x1024, 390x844, 320x568), mô phỏng cảm ứng chạm đa điểm (`Emulation.setTouchEmulationEnabled: true, maxTouchPoints: 5`) và user-agent di động được thực hiện thông qua giao thức Chrome DevTools Protocol (CDP) trên nền engine Chromium thật của máy trạm.
   - **Chưa thử nghiệm trên điện thoại thông minh vật lý (physical iPhone Safari / physical Android phone cắm cáp USB).**

---

## 4. Danh mục File & Artifact kiểm chứng

| Tên File | Mô tả |
| --- | --- |
| [`.tools/p502-qa-matrix.mjs`](../../.tools/p502-qa-matrix.mjs) | Script tự động hóa 37 kịch bản QA end-to-end |
| [`docs/validation/P5-02-qa-evidence.json`](./P5-02-qa-evidence.json) | Kết quả machine-readable chi tiết của 37/37 checks pass |
| [`docs/validation/P5-02-desktop.png`](./P5-02-desktop.png) | Ảnh chụp màn hình Desktop 1280x800 |
| [`docs/validation/P5-02-tablet.png`](./P5-02-tablet.png) | Ảnh chụp màn hình Tablet 768x1024 |
| [`docs/validation/P5-02-mobile.png`](./P5-02-mobile.png) | Ảnh chụp màn hình Mobile iPhone 390x844 |

---

## 5. Kết luận nghiệm thu

Ticket **P5-02** đã hoàn thành đầy đủ tất cả các tiêu chí trong `kanban.md`:
- Đạt 100% các tiêu chí AC-01 → AC-06, AC-09, AC-10 với bằng chứng độc lập, dữ liệu thật từ live preview.
- Có bằng chứng trực quan bằng ảnh chụp màn hình đa thiết bị và file JSON có thể kiểm chứng độc lập.
- Nêu rõ minh bạch ranh giới giữa kiểm thử trên máy trạm thật và giả lập CDP theo quy định AGENTS.md.
- Đủ điều kiện chuyển ticket **P5-02** sang **Done**.
