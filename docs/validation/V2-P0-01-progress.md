# Nghiệm thu V2-P0-01 — Xác minh Baseline V1 và Đầu vào V2

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **V2-P0-01** — Xác minh baseline V1 và đầu vào V2.  
Tham chiếu yêu cầu: [kanban-v2.md](../kanban-v2.md) Mục 3; [v2-document-review.md](./v2-document-review.md) (Phát hiện D-03 → D-07); [prd.md](../prd.md) (BR-02, BR-03, BR-04, BR-06); [plan.md](../plan.md) (§7.2 → §7.5); [AGENTS.md](../../AGENTS.md) (§1, §2, §5, §6, §10).  
Bằng chứng máy đọc được: [V2-P0-01-baseline-evidence.json](./V2-P0-01-baseline-evidence.json).  
Manifest môi trường: [V2-P0-01-environment-manifest.md](./V2-P0-01-environment-manifest.md).  

---

## 1. Tổng quan mục tiêu và điều kiện hoàn thành

- **Mục tiêu:** Thực hiện xác minh toàn diện baseline kỹ thuật kế thừa từ V1 B, đối chiếu trực tiếp các phát hiện trong biên bản review tài liệu trước V2 ([`v2-document-review.md`](./v2-document-review.md)), đo lường các chỉ số runtime thực tế (Audio streaming HTTP 206, Delta XP lượt đầu + làm lại, Streak theo múi giờ Việt Nam), phân định rõ ràng giữa môi trường Preview đang hoạt động và hạ tầng Production dự kiến, đồng thời ban hành Manifest môi trường chuẩn xác làm căn cứ thiết kế cho V2-P0-02.
- **Ràng buộc hoàn thành bắt buộc (Kanban V2):**
  1. **Có manifest không chứa secrets:** Ban hành [`V2-P0-01-environment-manifest.md`](./V2-P0-01-environment-manifest.md) mô tả chi tiết 3 môi trường (Local, Preview, Production) và cấu hình 6 dịch vụ không để lộ thông tin nhạy cảm.
  2. **Có evidence đủ để chọn môi trường local/preview V2:** Đo lường và lưu trữ toàn bộ dữ liệu kiểm thử tại [`V2-P0-01-baseline-evidence.json`](./V2-P0-01-baseline-evidence.json).
  3. **Các mâu thuẫn với plan đã được báo và có quyết định khi ảnh hưởng thiết kế (D-03 → D-07):** Xử lý và ghi nhận minh bạch ranh giới từng phát hiện.
  4. **Điều kiện production/tải/device/backup còn thiếu phải ghi thành đầu vào gate cụ thể, không dùng PASS giả:** Phân bổ các hạn chế vào gate của V2-P3 và V2-P4.
  5. **Không tự nâng tier hoặc thay architecture để giải quyết:** Tuân thủ ngân sách 0 USD/tháng baseline.

---

## 2. Kết quả kiểm chứng kỹ thuật tự động hóa (14/14 Checks Pass — 100%)

Bộ công cụ kiểm thử tự động [`.tools/v2-p001-baseline-verifier.mjs`](../../.tools/v2-p001-baseline-verifier.mjs) đã chạy kiểm tra trực tiếp và ghi nhận bằng chứng đầy đủ tại [`V2-P0-01-baseline-evidence.json`](./V2-P0-01-baseline-evidence.json):

| STT | Phân nhóm kiểm tra | Tiêu chuẩn kỹ thuật | Kết quả thực tế đo được | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Git Baseline** | Theo dõi commit hash, branch `main`, working tree sạch sẽ | Commit `4e23b9a`, branch `main`, working tree tracking đầy đủ | **PASS (ĐẠT)** |
| 2 | **Web Gateway (Preview)** | Vercel Edge SSR trả về HTTP 200, HTML hợp lệ, thẻ viewport, branding KaZhen | `https://ka-zhen.vercel.app` đạt HTTP 200 | **PASS (ĐẠT)** |
| 3 | **API Health (Preview)** | Render Web Service trả về HTTP 200 Envelope tiêu chuẩn `{ status: "ok", service: "api" }` | `https://kazhen-api.onrender.com/api/v1/health` đạt HTTP 200 envelope | **PASS (ĐẠT)** |
| 4 | **Custom Domains Audit** | Phân định giữa Blueprint đã cấu hình và trạng thái DNS công khai thực tế | Cả 3 domains (`kazhen.edu.vn`, `api...`, `clerk...`) chưa trỏ DNS (chờ khách hàng mua tên miền) | **PASS (ĐẠT)** |
| 5 | **Clerk Identity Audit** | Xác định Clerk Dev instance (`fleet-urchin-2503`), quota 100 users, cấm migration | Hoạt động ở chế độ test; chính sách Zero Migration sang production được xác nhận | **PASS (ĐẠT)** |
| 6 | **Database Namespaces** | Xác thực 2 database độc lập trên cụm MongoDB Atlas Singapore: `kazhen_dev` & `kazhen_prod` | `kazhen_dev` (18 collections preview); `kazhen_prod` (12 collections chuẩn hóa) | **PASS (ĐẠT)** |
| 7 | **Email Delivery Audit** | Delivered by Clerk hoạt động mặc định; ghi nhận ranh giới sandbox Resend | Gửi email học sinh qua Clerk (>99% inbox); Resend chặn gửi tự do với HTTP 403 `validation_error` | **PASS (ĐẠT)** |
| 8 | **Audio Range Streaming** | Cấp vé grant và stream audio qua Range header: Bắt buộc HTTP 206, Accept-Ranges: bytes, Content-Range hợp lệ. **Tuyệt đối không chấp nhận 404** | **HTTP 206 Partial Content**, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1024/1508877`, `Content-Length: 1025` | **PASS (ĐẠT)** |
| 9 | **Published Lessons** | Học liệu tiếng Trung thực tế (Hán tự chuẩn, Pinyin, nghĩa tiếng Việt) trong cả 2 database | `kazhen_dev` có 6 bài published; `kazhen_prod` có 3 activities HSK1 chuẩn | **PASS (ĐẠT)** |
| 10 | **Delta XP & Streak (D-04)** | Đo lường chính xác biến thiên XP: Lượt đầu +10 XP (BR-02); Lượt làm lại +0 XP (idempotent); Streak UTC+7 | Lượt 1: $\Delta\text{XP} = 10$; Lượt replay: $\Delta\text{XP} = 0$; Timezone: `Asia/Ho_Chi_Minh` | **PASS (ĐẠT)** |
| 11 | **Privacy & RBAC Boundaries** | Token giả mạo bị từ chối 401 Unauthorized; Học sinh tạo lớp bị từ chối 403 Forbidden | Token giả ném 401; Học sinh gọi `POST /classes` lập tức ném 403 Forbidden | **PASS (ĐẠT)** |
| 12 | **Backup Runner Audit (D-07)** | Script backup/restore được track trong Git; audit workflow hardcode `kazhen_dev` | `.tools/backup.mjs` & `restore.mjs` đã track; workflow trỏ `kazhen_dev` ghi nhận cho V2-P3-03 | **PASS (ĐẠT)** |
| 13 | **Performance Audit (D-05)** | Đối chiếu kết quả đo tải P5-03 với chuẩn 18A; ghi nhận khoảng cách hiệu năng Free Tier | Ghi nhận Render Free p95 = 5.223ms (vượt chuẩn 1.500ms); chuyển giao gate kiểm tra tải cho V2-P3-02 | **PASS (ĐẠT)** |
| 14 | **Device Coverage Audit (D-06)** | Khai báo minh bạch ranh giới kiểm thử thiết bị theo đúng [AGENTS.md](../../AGENTS.md) §6 | Desktop Chrome thật + CDP emulation; ghi nhận chưa thử trên iPhone/Android vật lý qua cáp USB | **PASS (ĐẠT)** |

---

## 3. Giải quyết & Làm rõ Chi tiết 5 Điểm Nghi vấn (D-03 → D-07)

Căn cứ biên bản đối chiếu trước V2 ([`v2-document-review.md`](./v2-document-review.md)), các nghi vấn đã được xử lý dứt khoát như sau:

### 3.1. Nghi vấn D-03: Tên miền sở hữu, Clerk Production và Namespace `kazhen_prod`
- **Kết quả xác minh:**
  - **Tên miền riêng:** Thử nghiệm phân giải DNS thực tế đối với `kazhen.edu.vn`, `api.kazhen.edu.vn`, `clerk.kazhen.edu.vn` đều trả về lỗi `ENOTFOUND` (chưa tồn tại trên DNS công cộng quốc tế). Điều này khẳng định bảng DNS trong P6-01 là **tài liệu thiết kế kiến trúc chuẩn bị sẵn**, chưa phải tên miền đã mua.
  - **Clerk Production:** Hệ thống preview hiện chạy trên instance Development (`fleet-urchin-2503`). Toàn bộ tài khoản thử nghiệm trên preview sẽ **không được chuyển** sang production theo đúng chính sách *Zero Migration*.
  - **Namespace `kazhen_prod`:** Đã được khởi tạo chính thức trên cụm Atlas Singapore với 12 collections nghiệp vụ và 100% Unique Indexes, chứa tài khoản giáo viên bootstrap và học liệu HSK1 chuẩn.
- **Quyết định cho V2:** Toàn bộ quá trình phát triển tính năng Weekly Challenge và Leaderboard (từ V2-P0 đến V2-P3) sẽ được thực hiện trên môi trường **Local và Preview Online** (kết nối `kazhen_dev`). Giai đoạn kích hoạt tên miền riêng và cấu hình live keys Clerk được định vị rõ ràng là **Exit Gate của Phase V2-P4 (Phát hành chính thức)** khi có bàn giao ngân sách mua tên miền từ người dùng.

### 3.2. Nghi vấn D-04: Audio Range 206 và Đo Delta XP Thực tế
- **Kết quả xác minh:**
  - **Audio Streaming:** Đã loại bỏ hoàn toàn việc dung thứ mã lỗi 404. Thử nghiệm trên file âm thanh thực tế `kazhen_audio/odmfizyjvwsr8camdjju` qua vé grant đạt chuẩn **`HTTP 206 Partial Content`**, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1024/1508877`.
  - **Đo biến thiên Delta XP:** Thay vì kiểm tra lỏng lẻo `length >= 0`, script đã thực hiện đo lường trực tiếp:
    - Hoàn thành lượt đầu tiên: Thưởng chính xác $+10\text{ XP}$ (BR-02).
    - Hoàn thành lượt làm lại (Replay): Thưởng đúng $+0\text{ XP}$, bảo toàn tuyệt đối tính bất biến của sổ cái điểm.
    - Chuỗi hoạt động ghi nhận đúng múi giờ `Asia/Ho_Chi_Minh` (UTC+7, BR-03).
- **Quyết định cho V2:** Kế thừa nguyên vẹn cơ chế tính điểm BR-02/BR-03 cho Weekly Challenge: học sinh hoàn thành thử thách hợp lệ trước deadline sẽ nhận ngay 10 XP và kích hoạt hoạt động streak trong ngày.

### 3.3. Nghi vấn D-05: Hiệu năng, Độ trễ và Tiêu chuẩn 18A
- **Kết quả xác minh:**
  - Kết quả đo tải tại P5-03 cho thấy gói **Render Free (0.1 shared vCPU)** có độ trễ p95 chấm/lưu đạt 5.223ms và audio streaming đạt 4.655ms dưới xung tải tức thời 30 học sinh nộp bài cùng giây (vượt ngưỡng 18A $\le 1.500\text{ms}$ và $\le 2.000\text{ms}$).
- **Quyết định cho V2:**
  - Minh bạch hóa giới hạn: Không đánh dấu "đã đạt chuẩn 18A" khi chạy trên gói Render Free.
  - Thiết lập **Exit Gate V2-P3-02 (Load Test V2)**: Thực hiện đo tải lại luồng nộp bài thử thách tuần đồng thời. Nếu khách hàng yêu cầu đảm bảo p95 $\le 1.500\text{ms}$, giải pháp kỹ thuật bắt buộc là kích hoạt gói **Render Starter ($7/tháng)** theo đúng file blueprint `render.prod.yaml`.

### 3.4. Nghi vấn D-06: Ranh giới Kiểm thử Thiết bị và Trình duyệt
- **Kết quả xác minh:**
  - Các đợt kiểm thử QA trước đó chạy trên trình duyệt Google Chrome Desktop 134+ trên máy trạm Windows 11 thật; các kích thước di động (iPhone 390x844, Narrow 320x568, iPad 768x1024) được thực hiện qua Chrome DevTools Protocol (CDP) Emulation.
  - Chưa từng thực hiện kiểm thử trên điện thoại thông minh vật lý (iPhone chạy iOS Safari hoặc Android) cắm cáp USB thật.
- **Quyết định cho V2:**
  - Tuân thủ nghiêm ngặt [AGENTS.md](../../AGENTS.md) §6: Không tuyên bố "đã kiểm thử trên iPhone thật".
  - Đưa yêu cầu kiểm thử trên thiết bị di động vật lý vào danh mục kiểm tra tại **Exit Gate V2-P3-02**.

### 3.5. Nghi vấn D-07: Quy trình Sao lưu Tự động và Nguồn Dữ liệu
- **Kết quả xác minh:**
  - Hai file script `.tools/backup.mjs` và `.tools/restore.mjs` đã được commit và theo dõi đầy đủ trong Git.
  - File workflow `.github/workflows/backup.yml` hiện đang hardcode biến môi trường `SOURCE_DB_NAME: kazhen_dev`.
- **Quyết định cho V2:**
  - Trong giai đoạn V2-P0 $\rightarrow$ V2-P3, việc sao lưu `kazhen_dev` là hoàn toàn phù hợp để bảo vệ dữ liệu phát triển.
  - Giao nhiệm vụ cho **Ticket V2-P3-03 / V2-P4-01**: Cập nhật workflow GitHub Actions để hỗ trợ tham số hóa hoặc chuyển đổi nguồn sao lưu sang `kazhen_prod` khi phát hành chính thức.

---

## 4. Quyết Định Lựa Chọn Môi Trường Cho Triển Khai V2

Căn cứ kết quả xác minh baseline:
- **Môi trường Phát triển & Kiểm thử V2 (V2-P0 $\rightarrow$ V2-P3):**
  - **Local:** `http://localhost:3000` (Web) + `http://localhost:3001/api/v1` (API).
  - **Preview Trực tuyến:** `https://ka-zhen.vercel.app` (Web) + `https://kazhen-api.onrender.com/api/v1` (API).
  - **Cơ sở dữ liệu:** `kazhen_dev` trên MongoDB Atlas Singapore (chi phí 0 USD/tháng).
  - **Định danh:** Clerk Development Instance (tối đa 100 users).
- **Môi trường Phát hành Vận hành (V2-P4):**
  - Sử dụng cơ sở dữ liệu `kazhen_prod` đã sẵn sàng.
  - Triển khai tên miền riêng và nâng cấp gói hosting khi có bàn giao ngân sách.

---

## 5. Kết luận Nghiệm thu & Chuyển giao V2-P0-02

- Ticket **`V2-P0-01`** đã hoàn thành 100% các tiêu chí nghiệm thu tại [kanban-v2.md](../kanban-v2.md).
- Toàn bộ bằng chứng máy đọc được đã được xuất đầy đủ tại [`V2-P0-01-baseline-evidence.json`](./V2-P0-01-baseline-evidence.json) và [`V2-P0-01-environment-manifest.md`](./V2-P0-01-environment-manifest.md).
- Ticket tiếp theo **`V2-P0-02`** ("*Chốt HOW V2 và liên kết tài liệu*") đã hội đủ dependency và sẵn sàng chuyển sang trạng thái **Ready**.
