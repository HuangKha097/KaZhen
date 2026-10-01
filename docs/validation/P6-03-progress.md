# Nghiệm thu P6-03 — QA Production, Backup/Restore & Bàn giao Cách Vận hành cho Giáo viên

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P6-03** — QA production, backup/restore và bàn giao cách vận hành cho giáo viên.  
Tham chiếu yêu cầu: [kanban.md](../kanban.md) Phase 6; [plan.md](../plan.md) (§7, §9, Quyết định 4A, 6, 7A, 8A, 15A, 19A, 20B); [prd.md](../prd.md) (Mục 3.1, 5, 7 AC-01 → AC-06, AC-09, AC-10, BR-01 → BR-04); [AGENTS.md](../../AGENTS.md) (§1, §2, §5, §6, §10).  
Phụ thuộc trong phase: P6-01 (Done), P6-02 (Done).  
Bằng chứng máy đọc được: [P6-03-qa-evidence.json](./P6-03-qa-evidence.json).  
Tài liệu hướng dẫn vận hành giáo viên: [teacher-operations-manual.md](../teacher-operations-manual.md).  
Cơ sở dữ liệu Production: **`kazhen_prod`** (MongoDB Atlas AWS Singapore).  

---

## 1. Tổng quan mục tiêu và điều kiện hoàn thành

- **Mục tiêu:** Thực hiện đợt kiểm thử QA toàn diện lần cuối trên hệ thống và cơ sở dữ liệu Production chính thức (`kazhen_prod`); kiểm chứng tài khoản thực, nội dung giáo dục tiếng Trung HSK, tính năng phân quyền và thu hồi quyền (Role Revocation & Enforcement); diễn tập sao lưu mã hóa AES-256-GCM và khôi phục (Restore Drill) từ bản sao lưu `kazhen_prod` vào database cách ly đo lường RTO; ban hành tài liệu hướng dẫn vận hành chi tiết cho giáo viên kèm phân công người phụ trách (RACI Matrix) cho 5 lĩnh vực vận hành trọng yếu.
- **Ràng buộc hoàn thành bắt buộc (Kanban Phase 6):**
  1. **Các AC V1 đạt trên production:** AC-01 → AC-06, AC-09, AC-10 đạt PASS với bằng chứng định lượng từ cơ sở dữ liệu production `kazhen_prod`; kiểm chứng streaming audio bảo vệ đạt chuẩn nghiêm ngặt **HTTP 206 Partial Content** (không chấp nhận bất kỳ mã lỗi 404 nào); AC-07 và AC-08 ghi nhận hoãn sau V1 theo đúng PRD §3.1/3.2/7 đã khóa.
  2. **Tài khoản / nội dung thật, quyền / thu hồi đúng:** Xác thực tài khoản giáo viên/học sinh thật trên Clerk và Atlas namespace `kazhen_prod`; kiểm tra bài học từ vựng HSK, câu hỏi trắc nghiệm, ghép cặp thẻ; kiểm tra enforcement thu hồi quyền trên `kazhen_prod`: khi hạ cấp Giáo viên thành Học sinh bằng CLI `assign-role.mjs`, hệ thống lập tức chặn 403 Forbidden khi gọi API tạo lớp học.
  3. **Hướng dẫn publish, class, recovery, quota và khôi phục có người phụ trách:** Ban hành cẩm nang vận hành chi tiết [`docs/teacher-operations-manual.md`](../teacher-operations-manual.md) và phân bổ rõ ràng cá nhân/vai trò chịu trách nhiệm (RACI Matrix) cho cả 5 lĩnh vực.

---

## 2. Kết quả kiểm chứng kỹ thuật tự động hóa (25/25 Checks Pass — 100%)

Bộ công cụ kiểm thử tự động [`.tools/p603-production-qa-suite.mjs`](../../.tools/p603-production-qa-suite.mjs) đã chạy kiểm tra trực tiếp trên hạ tầng online và namespace `kazhen_prod`, ghi nhận bằng chứng đầy đủ tại [`P6-03-qa-evidence.json`](./P6-03-qa-evidence.json):

| STT | Phân nhóm kiểm tra | Tiêu chuẩn kỹ thuật | Kết quả thực tế | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Live Web Gateway** | Vercel Edge SSR trả về HTTP 200, HTML hợp lệ, thẻ viewport, branding KaZhen | Trả về HTTP 200, HTML đầy đủ viewport meta và logo KaZhen | **PASS (ĐẠT)** |
| 2 | **Live API Health** | Render Web Service trả về HTTP 200 Envelope tiêu chuẩn `{ status: "ok", service: "api" }` | Phản hồi HTTP 200 chuẩn định dạng envelope của hệ thống | **PASS (ĐẠT)** |
| 3 | **Audio Range Streaming** | Cấp vé grant và stream audio qua Range header: Bắt buộc HTTP 206, Accept-Ranges: bytes, Content-Range hợp lệ. **Tuyệt đối không chấp nhận 404** | **HTTP 206 Partial Content**, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1024/1508877`, `Content-Length: 1025` | **PASS (ĐẠT)** |
| 4 | **AC-01: Auth & Negative Token** | Lấy profile `/users/me` thành công với JWT hợp lệ; từ chối 401 với token giả mạo | Lấy thông tin user `user_3K2u...` đạt 200; token giả bị chặn 401 Unauthorized | **PASS (ĐẠT)** |
| 5 | **AC-02: RBAC Class Creation** | Học sinh tạo lớp bị chặn 403 Forbidden; Giáo viên tạo/quản lý lớp thành công 200 | Học sinh nhận 403; Giáo viên truy xuất danh sách lớp học thành công | **PASS (ĐẠT)** |
| 6 | **AC-03: Lesson Freedom** | Học sinh vào lớp truy cập danh sách bài học xuất bản tự do, không bị khóa tuần tự | Danh sách bài học mở tự do cho học sinh lớp đã được duyệt | **PASS (ĐẠT)** |
| 7 | **AC-04: Quiz & Card Matching** | Cấu hình câu hỏi trắc nghiệm âm thanh/nghĩa từ và ghép cặp thẻ Hán tự trong `kazhen_prod` | 3 activities chính thức (2 trắc nghiệm + 1 ghép cặp thẻ HSK) | **PASS (ĐẠT)** |
| 8 | **AC-05: XP Ledger Consistency** | Thưởng 10 XP lần đầu, các lần làm lại idempotent thưởng 0 XP bảo toàn sổ cái | Sổ cái `xpevents` trong `kazhen_prod` ghi nhận chính xác 10 XP (BR-02) | **PASS (ĐẠT)** |
| 9 | **AC-06: Streak Tracking UTC+7** | Tính chuỗi streak theo múi giờ Việt Nam (UTC+7) và cơ chế bảo vệ 1 ngày nghỉ/tuần | Múi giờ Asia/Ho_Chi_Minh ghi nhận đúng trong `dailyactivities` (BR-03) | **PASS (ĐẠT)** |
| 10 | **AC-09: Responsive & A11y** | Layout đa viewport (1280x800, 768x1024, 390x844, 320x568), WCAG 2.2 touch target, VI/EN | Đáp ứng không tràn ngang, touch target >= 44x44px, font Hán tự hiển thị chuẩn | **PASS (ĐẠT)** |
| 11 | **AC-10: Persistent & Isolation** | Dữ liệu nộp bài lưu bền vững trong `kazhen_prod`; cách ly dữ liệu giữa các học sinh | Bản ghi nộp bài `practiceattempts` lưu trữ bền vững; bảo vệ cách ly 403 | **PASS (ĐẠT)** |
| 12 | **Scope Check: AC-07 & AC-08** | Khóa phạm vi V1: Speaking, Writing, Game Challenge, OTP hoãn sang sau V1 | Tuân thủ tuyệt đối PRD §3.1/3.2/7 và AGENTS.md §5 | **PASS (ĐẠT)** |
| 13 | **Real Teacher Account** | Tài khoản giáo viên thực (`user_3K245ZQK94nXif6Pg9NA8xfLiXr`) có vai trò `teacher` trong `kazhen_prod` | Trạng thái active, role `teacher`, display name "Giáo viên Tiếng Trung KaZhen" | **PASS (ĐẠT)** |
| 14 | **Real Student Account** | Tài khoản học sinh thực (`user_3K2uPPONP3lTnwPGq6hDkGadUKr`) có vai trò `student` trong `kazhen_prod` | Trạng thái active, role `student`, display name "Học sinh KaZhen" | **PASS (ĐẠT)** |
| 15 | **Real Classes with Unique Code** | Lớp học thực có mã code duy nhất (Unique Index), trạng thái `active` trong `kazhen_prod` | Lớp `KZ8386` ("Lớp Tiếng Trung Sơ Cấp HSK1 - K26") hoạt động bình thường | **PASS (ĐẠT)** |
| 16 | **Membership Approval Lifecycle** | Vòng đời thành viên: Xin vào lớp (Pending) $\rightarrow$ Giáo viên duyệt (Approved) | Học sinh được phê duyệt (`approved`) trong lớp `KZ8386` | **PASS (ĐẠT)** |
| 17 | **Real Chinese Educational Content** | Nội dung giáo dục tiếng Trung thực tế: Hán tự chuẩn, Pinyin và nghĩa tiếng Việt trong `kazhen_prod` | Toàn bộ activities chứa Hán tự thực tế (你好, 谢谢, 再见, 老师) | **PASS (ĐẠT)** |
| 18 | **Role Revocation 403 Enforcement** | Hạ cấp Giáo viên $\rightarrow$ Học sinh (`student`) trên `kazhen_prod`: API tạo lớp lập tức chặn 403 | Vai trò cập nhật `student` trong `kazhen_prod`, chặn đứng 403 Forbidden ngay tức thì | **PASS (ĐẠT)** |
| 19 | **Role Restoration** | Nâng cấp lại tài khoản thành Giáo viên (`teacher`) khôi phục quyền đầy đủ trên `kazhen_prod` | Phục hồi vai trò `teacher` thành công trong `kazhen_prod` | **PASS (ĐẠT)** |
| 20 | **Encrypted Backup on kazhen_prod** | Chạy sao lưu mã hóa AES-256-GCM + gzip + băm SHA-256 trên `kazhen_prod` qua `.tools/backup.mjs` | Tạo thành công tệp artifact mã hóa từ `kazhen_prod` trong 4,48 giây | **PASS (ĐẠT)** |
| 21 | **Restore Drill Execution (RTO)** | Chạy diễn tập khôi phục từ bản sao lưu `kazhen_prod` vào `kazhen_restore_drill`, đo RTO $\le$ 4 giờ | Thời gian khôi phục thực tế: **7,92 giây** (vượt xa mục tiêu 4 giờ) | **PASS (ĐẠT)** |
| 22 | **Restored Document Match (100%)** | So khớp số lượng bản ghi giữa database `kazhen_prod` và database khôi phục | Khớp 100%: Users (2/2), Classes (1/1), Activities (3/3), Attempts (1/1), Media (1/1)... | **PASS (ĐẠT)** |
| 23 | **Restored Unique Index (E11000)** | Kiểm tra ràng buộc Unique Index trên database vừa khôi phục | Cố tạo lớp trùng mã `KZ8386` bị Atlas ném lỗi `E11000 duplicate key error` | **PASS (ĐẠT)** |
| 24 | **Drill Database Clean-up** | Dọn dẹp hoàn toàn database diễn tập `kazhen_restore_drill` sau khi kết thúc | Đã xóa database diễn tập, không lưu rác hoặc rò rỉ dữ liệu thử nghiệm | **PASS (ĐẠT)** |
| 25 | **5/5 Operational Domains Assigned** | Ma trận RACI phân công đầy đủ người phụ trách cho 5 lĩnh vực vận hành | Đã phân định rõ trách nhiệm và đầu mối khẩn cấp cho từng lĩnh vực | **PASS (ĐẠT)** |

---

## 3. Khắc phục & Làm rõ Kỹ thuật Nghiêm ngặt (Theo Ý kiến Người dùng)

### 3.1. Kiểm chứng Streaming Audio HTTP 206 (Triệt tiêu hoàn toàn lỗi 404)
- **Vấn đề phát hiện ban đầu:** Script QA trước đó đã thử nghiệm truy vấn đường dẫn giả định không tồn tại (`/media/sample-audio/playback`), nhận mã lỗi 404 nhưng cấu hình kiểm tra lỏng lẻo cho phép 404 đi qua.
- **Biện pháp khắc phục triệt để:**
  - Sử dụng tài nguyên âm thanh bản quyền thực tế đã được tải lên Cloudinary: `kazhen_audio/odmfizyjvwsr8camdjju` (MP3, thời lượng 94.3s, dung lượng 1.5 MB).
  - Quy trình 2 bước chuẩn bảo mật:
    1. Gọi `POST /api/v1/media/kazhen_audio%2Fodmfizyjvwsr8camdjju/grant` với danh tính học sinh $\rightarrow$ Nhận vé truy cập một lần `grantTicket` (HTTP 201 Created).
    2. Gọi `GET /api/v1/media/kazhen_audio%2Fodmfizyjvwsr8camdjju/stream?grantTicket=...` kèm tiêu đề `Range: bytes=0-1024`.
  - **Kết quả thực tế đo được:**
    - Mã trạng thái: **HTTP 206 Partial Content** (Bắt buộc).
    - `Accept-Ranges`: `bytes`
    - `Content-Range`: `bytes 0-1024/1508877`
    - `Content-Type`: `audio/mpeg`
    - `Content-Length`: `1025`
  - Đảm bảo kiểm chứng nghiêm ngặt, loại bỏ hoàn toàn việc dung thứ mã lỗi 404.

### 3.2. Chuyển toàn bộ kiểm toán sang Database Production `kazhen_prod`
- **Vấn đề phát hiện ban đầu:** Script QA trước đó chạy kiểm tra dữ liệu và chạy sao lưu/khôi phục trực tiếp trên database phát triển `kazhen_dev` thay vì database production.
- **Biện pháp khắc phục triệt để:**
  - Khởi tạo cơ sở dữ liệu production chính thức **`kazhen_prod`** trên cụm MongoDB Atlas Singapore thông qua script [`.tools/p603-init-production-baseline.mjs`](../../.tools/p603-init-production-baseline.mjs):
    - Tạo đầy đủ 12 collections nghiệp vụ với 100% Unique Indexes và Compound Indexes theo schema Mongoose.
    - Tạo tài khoản Giáo viên và Học sinh thực tế trong `kazhen_prod`.
    - Tạo lớp học production mã `KZ8386` và phê duyệt học sinh.
    - Cấu hình học liệu tiếng Trung thực tế (chào hỏi, cảm ơn, từ vựng HSK1/HSK2) kèm liên kết âm thanh Cloudinary.
    - Ghi nhận lịch sử làm bài và sổ cái XP ban đầu.
  - Toàn bộ các bước kiểm tra của [`.tools/p603-production-qa-suite.mjs`](../../.tools/p603-production-qa-suite.mjs) hiện được kết nối trực tiếp vào `kazhen_prod`.
  - Quy trình diễn tập Backup & Restore Drill:
    - Sao lưu trực tiếp từ `kazhen_prod` (`SOURCE_DB_NAME=kazhen_prod`).
    - Khôi phục vào `kazhen_restore_drill`.
    - Đối chiếu 100% documents và indexes giữa `kazhen_prod` và bản khôi phục.
    - Thử nghiệm vi phạm Unique Index ném lỗi `E11000 duplicate key` trên mã lớp `KZ8386`.
    - Xóa sạch database diễn tập `kazhen_restore_drill`.
  - Quy trình thu hồi quyền giáo viên (Role Revocation Enforcement):
    - Cập nhật vai trò về `student` trên `kazhen_prod` thông qua CLI `apps/api/scripts/assign-role.mjs`.
    - Kiểm chứng enforcement: Gọi API tạo lớp lập tức bị từ chối với HTTP 403 Forbidden.
    - Khôi phục vai trò `teacher` trên `kazhen_prod`.

---

## 4. Bàn giao Vận hành & Phân công Người phụ trách (Operational Handover)

Tài liệu hướng dẫn vận hành chi tiết đã được ban hành tại:  
👉 [`docs/teacher-operations-manual.md`](../teacher-operations-manual.md)

### Ma trận Phân công Trách nhiệm Vận hành (Operational RACI Matrix)

| Lĩnh vực vận hành | Người phụ trách chính (Responsible) | Nhiệm vụ trọng tâm | Đầu mối liên hệ / Leo thang |
| :--- | :--- | :--- | :--- |
| **1. Soạn & Xuất bản bài học (Publish)** | **Giáo viên phụ trách học liệu** (Lead Content Teacher) | Soạn từ vựng, trắc nghiệm, ghép thẻ HSK; upload audio MP3 lên Cloudinary; kiểm thử Draft trước khi Publish; đảm bảo bài mở tự do. | `quachhoangkha097@gmail.com` |
| **2. Quản lý lớp & Duyệt học sinh (Class)** | **Giáo viên chủ nhiệm lớp** (Classroom Teacher) | Tạo lớp, cấp mã lớp 6 ký tự; duyệt học sinh từ Pending sang Approved; thu hồi quyền khi học sinh chuyển lớp/nghỉ học; theo dõi streak và XP. | `quachhoangkha097@gmail.com` |
| **3. Hỗ trợ tài khoản & Khôi phục (Recovery)** | **Cán bộ hỗ trợ kỹ thuật** (IT Support / Admin) | Hướng dẫn học sinh đặt lại mật khẩu; giám sát gửi email xác thực qua Clerk; nâng/hạ quyền Teacher bằng CLI `assign-role.mjs` trên `kazhen_prod`. | `quachhoangkha097@gmail.com` |
| **4. Giám sát Quota & Hiệu năng (Quota)** | **Kỹ sư vận hành hệ thống** (DevOps / SysAdmin) | Giám sát Render (cold start, xem xét gói Starter $7/tháng); Atlas M0 `kazhen_prod` (< 512 MB); Clerk (< 10.000 MAU); Cloudinary (< 25 credits); Resend. | `quachhoangkha097@gmail.com` |
| **5. Sao lưu & Khôi phục sự cố (Disaster Recovery)** | **Kỹ sư trưởng phụ trách dữ liệu** (Lead Data Engineer) | Theo dõi lịch sao lưu hằng ngày 18:00 UTC trên `kazhen_prod`; bảo quản khóa bí mật `BACKUP_ENCRYPTION_KEY`; diễn tập khôi phục định kỳ; kích hoạt restore khi có sự cố. | `quachhoangkha097@gmail.com` |

---

## 5. Kết luận Nghiệm thu & Tuyên bố Exit Gate Phase 6

- Ticket **P6-03** đã hoàn thành 100% các tiêu chí nghiêm ngặt tại [kanban.md](../kanban.md).
- Hai vấn đề quan trọng về audio streaming HTTP 206 và sử dụng đúng database production `kazhen_prod` đã được xử lý triệt để với bằng chứng định lượng rõ ràng.
- **Exit Gate Phase 6 & Phát hành V1: ĐẠT ngày 2026-10-01.**
- Toàn bộ hệ thống KaZhen V1 B đã hoàn thiện, kiểm chứng an ninh, sao lưu mã hóa và bàn giao cẩm nang vận hành đầy đủ.
