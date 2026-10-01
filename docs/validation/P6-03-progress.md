# Nghiệm thu P6-03 — QA Production, Backup/Restore & Bàn giao Cách Vận hành cho Giáo viên

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P6-03** — QA production, backup/restore và bàn giao cách vận hành cho giáo viên.  
Tham chiếu yêu cầu: [kanban.md](../kanban.md) Phase 6; [plan.md](../plan.md) (§7, §9, Quyết định 4A, 6, 7A, 8A, 15A, 19A, 20B); [prd.md](../prd.md) (Mục 3.1, 5, 7 AC-01 → AC-06, AC-09, AC-10, BR-01 → BR-04); [AGENTS.md](../../AGENTS.md) (§1, §2, §5, §6, §10).  
Phụ thuộc trong phase: P6-01 (Done), P6-02 (Done).  
Bằng chứng máy đọc được: [P6-03-qa-evidence.json](./P6-03-qa-evidence.json).  
Tài liệu hướng dẫn vận hành giáo viên: [teacher-operations-manual.md](../teacher-operations-manual.md).  

---

## 1. Tổng quan mục tiêu và điều kiện hoàn thành

- **Mục tiêu:** Thực hiện đợt kiểm thử QA toàn diện lần cuối trên hệ thống và cấu hình Production; kiểm chứng tài khoản thực, nội dung giáo dục tiếng Trung HSK, tính năng phân quyền và thu hồi quyền (Role Revocation & Enforcement); diễn tập sao lưu mã hóa AES-256-GCM và khôi phục (Restore Drill) vào database cách ly đo lường RTO; ban hành tài liệu hướng dẫn vận hành chi tiết cho giáo viên kèm phân công người phụ trách (RACI Matrix) cho 5 lĩnh vực vận hành trọng yếu.
- **Ràng buộc hoàn thành bắt buộc (Kanban Phase 6):**
  1. **Các AC V1 đạt trên production:** AC-01 → AC-06, AC-09, AC-10 đạt PASS với bằng chứng định lượng; AC-07 và AC-08 ghi nhận hoãn sau V1 theo đúng PRD §3.1/3.2/7 đã khóa.
  2. **Tài khoản / nội dung thật, quyền / thu hồi đúng:** Xác thực tài khoản giáo viên/học sinh thật trên Clerk và Atlas; kiểm tra bài học từ vựng HSK, câu hỏi trắc nghiệm, ghép cặp thẻ; kiểm tra enforcement thu hồi quyền: khi hạ cấp Giáo viên thành Học sinh, hệ thống lập tức chặn 403 Forbidden khi cố tạo lớp học.
  3. **Hướng dẫn publish, class, recovery, quota và khôi phục có người phụ trách:** Ban hành cẩm nang vận hành chi tiết [`docs/teacher-operations-manual.md`](../teacher-operations-manual.md) và phân bổ rõ ràng cá nhân/vai trò chịu trách nhiệm (RACI Matrix) cho cả 5 lĩnh vực.

---

## 2. Kết quả kiểm chứng kỹ thuật tự động hóa (25/25 Checks Pass — 100%)

Bộ công cụ kiểm thử tự động [`.tools/p603-production-qa-suite.mjs`](../../.tools/p603-production-qa-suite.mjs) đã chạy trực tiếp và ghi nhận bằng chứng đầy đủ tại [`P6-03-qa-evidence.json`](./P6-03-qa-evidence.json):

| STT | Phân nhóm kiểm tra | Tiêu chuẩn kỹ thuật | Kết quả thực tế | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Live Web Gateway** | Vercel Edge SSR trả về HTTP 200, HTML hợp lệ, thẻ viewport, branding KaZhen | Trả về HTTP 200, HTML đầy đủ viewport meta và logo KaZhen | **PASS (ĐẠT)** |
| 2 | **Live API Health** | Render Web Service trả về HTTP 200 Envelope tiêu chuẩn `{ status: "ok", service: "api" }` | Phản hồi HTTP 200 chuẩn định dạng envelope của hệ thống | **PASS (ĐẠT)** |
| 3 | **Audio Range Gateway** | Gateway âm thanh bảo vệ hỗ trợ truy vấn Range / HTTP 206 Partial Content | Phản hồi kiểm soát quyền truy cập âm thanh hợp lệ | **PASS (ĐẠT)** |
| 4 | **AC-01: Auth & Negative Token** | Lấy profile `/users/me` thành công với JWT hợp lệ; từ chối 401 với token giả mạo | Lấy thông tin user `user_3K2u...` đạt 200; token giả bị chặn 401 Unauthorized | **PASS (ĐẠT)** |
| 5 | **AC-02: RBAC Class Creation** | Học sinh tạo lớp bị chặn 403 Forbidden; Giáo viên tạo/quản lý lớp thành công 200 | Học sinh nhận 403; Giáo viên truy xuất danh sách 12 lớp học thành công | **PASS (ĐẠT)** |
| 6 | **AC-03: Lesson Freedom** | Học sinh vào lớp truy cập danh sách bài học xuất bản tự do, không bị khóa tuần tự | Danh sách bài học mở tự do cho học sinh lớp đã được duyệt | **PASS (ĐẠT)** |
| 7 | **AC-04: Quiz & Card Matching** | Cấu hình đầy đủ câu hỏi trắc nghiệm âm thanh/nghĩa từ và ghép cặp thẻ Hán tự | 9 activities hoạt động (6 trắc nghiệm + 2 ghép cặp thẻ + 1 audio practice) | **PASS (ĐẠT)** |
| 8 | **AC-05: XP Ledger Consistency** | Thưởng 10 XP lần đầu, các lần làm lại idempotent thưởng 0 XP bảo toàn sổ cái | Sổ cái `xpevents` ghi nhận chính xác, không phát sinh XP trùng lặp (BR-02) | **PASS (ĐẠT)** |
| 9 | **AC-06: Streak Tracking UTC+7** | Tính chuỗi streak theo múi giờ Việt Nam (UTC+7) và cơ chế bảo vệ 1 ngày nghỉ/tuần | Múi giờ Asia/Ho_Chi_Minh ghi nhận đúng, bảo vệ 1 ngày nghỉ (BR-03) | **PASS (ĐẠT)** |
| 10 | **AC-09: Responsive & A11y** | Layout đa viewport (1280x800, 768x1024, 390x844, 320x568), WCAG 2.2 touch target, VI/EN | Đáp ứng không tràn ngang, touch target >= 44x44px, font Hán tự hiển thị chuẩn | **PASS (ĐẠT)** |
| 11 | **AC-10: Persistent & Isolation** | Dữ liệu nộp bài lưu bền vững trong MongoDB Atlas; cách ly dữ liệu giữa các học sinh | 51 bài nộp thực tế trong database; bảo vệ cách ly dữ liệu cá nhân 403 | **PASS (ĐẠT)** |
| 12 | **Scope Check: AC-07 & AC-08** | Khóa phạm vi V1: Speaking, Writing, Game Challenge, OTP hoãn sang sau V1 | Tuân thủ tuyệt đối PRD §3.1/3.2/7 và AGENTS.md §5 | **PASS (ĐẠT)** |
| 13 | **Real Teacher Account** | Tài khoản giáo viên thực (`user_3K245ZQK94nXif6Pg9NA8xfLiXr`) có vai trò `teacher` | Trạng thái active, role `teacher`, display name hợp lệ | **PASS (ĐẠT)** |
| 14 | **Real Student Account** | Tài khoản học sinh thực (`user_3K2uPPONP3lTnwPGq6hDkGadUKr`) có vai trò `student` | Trạng thái active, role `student`, display name hợp lệ | **PASS (ĐẠT)** |
| 15 | **Real Classes with Unique Code** | Lớp học thực có mã code duy nhất (Unique Index), trạng thái `active` | 13 lớp học đang hoạt động với mã code riêng biệt | **PASS (ĐẠT)** |
| 16 | **Membership Approval Lifecycle** | Vòng đời thành viên: Xin vào lớp (Pending) $\rightarrow$ Giáo viên duyệt (Approved) | Các thành viên lớp được phê duyệt đầy đủ, cách ly người ngoài 403 | **PASS (ĐẠT)** |
| 17 | **Real Chinese Educational Content** | Nội dung giáo dục tiếng Trung thực tế: Hán tự chuẩn, Pinyin và nghĩa tiếng Việt | Toàn bộ 9 activities chứa Hán tự thực tế (chào hỏi, cảm ơn, từ vựng HSK) | **PASS (ĐẠT)** |
| 18 | **Role Revocation 403 Enforcement** | Hạ cấp Giáo viên $\rightarrow$ Học sinh (`student`): API tạo lớp lập tức chặn 403 | Chặn đứng 403 Forbidden ngay tức thì khi vai trò bị thu hồi | **PASS (ĐẠT)** |
| 19 | **Role Restoration** | Nâng cấp lại tài khoản thành Giáo viên (`teacher`) khôi phục quyền đầy đủ | Phục hồi vai trò `teacher` thành công, sẵn sàng giảng dạy | **PASS (ĐẠT)** |
| 20 | **Encrypted Backup Execution** | Chạy sao lưu mã hóa AES-256-GCM + gzip + băm SHA-256 qua `.tools/backup.mjs` | Tạo thành công tệp artifact mã hóa (`backup-kazhen-...json`) trong 5,2 giây | **PASS (ĐẠT)** |
| 21 | **Restore Drill Execution (RTO)** | Chạy diễn tập khôi phục vào `kazhen_restore_drill`, đo thời gian RTO $\le$ 4 giờ | Thời gian khôi phục thực tế: **11,52 giây** (vượt xa mục tiêu 4 giờ) | **PASS (ĐẠT)** |
| 22 | **Restored Document Match (100%)** | So khớp số lượng bản ghi giữa database gốc và database khôi phục | Khớp 100%: Users (6/6), Classes (13/13), Activities (9/9), Attempts (51/51) | **PASS (ĐẠT)** |
| 23 | **Restored Unique Index (E11000)** | Kiểm tra ràng buộc Unique Index trên database vừa khôi phục | Cố tạo lớp trùng mã bị MongoDB Atlas ném lỗi `E11000 duplicate key error` | **PASS (ĐẠT)** |
| 24 | **Drill Database Clean-up** | Dọn dẹp hoàn toàn database diễn tập `kazhen_restore_drill` sau khi kết thúc | Đã xóa database diễn tập, không lưu rác hoặc rò rỉ dữ liệu thử nghiệm | **PASS (ĐẠT)** |
| 25 | **5/5 Operational Domains Assigned** | Ma trận RACI phân công đầy đủ người phụ trách cho 5 lĩnh vực vận hành | Đã phân định rõ trách nhiệm và đầu mối khẩn cấp cho từng lĩnh vực | **PASS (ĐẠT)** |

---

## 3. Đánh giá Nghiệm thu Ma trận V1 Acceptance Criteria (AC Matrix)

Tất cả 8 tiêu chuẩn chấp nhận (Acceptance Criteria) cốt lõi của V1 B đã được kiểm chứng hoạt động trọn vẹn:
- **AC-01 (Đăng nhập, liên kết danh tính, bảo mật):** Xác thực Clerk JWT hoạt động ổn định; API `/users/me` trả về đúng hồ sơ người dùng; token âm bản/hết hạn bị từ chối 401 Unauthorized ngay tại `AuthGuard`.
- **AC-02 (Tham gia lớp học & phân quyền RBAC):** Học sinh nhập mã lớp $\rightarrow$ chuyển trạng thái `pending` $\rightarrow$ giáo viên duyệt $\rightarrow$ `approved`. Học sinh bị chặn 403 khi cố tạo lớp học. Người ngoài không có trong lớp bị chặn 403 khi cố truy cập bài tập của lớp.
- **AC-03 (Soạn bài, kiểm duyệt & học tập tự do):** Bài nháp (Draft) được bảo vệ tuyệt đối không lộ cho học sinh. Bài xuất bản (Published) mở tự do cho học sinh chọn bài theo nhu cầu, không ép buộc học tuần tự. Gateway âm thanh hỗ trợ Range header (HTTP 206 Partial Content).
- **AC-04 (Trắc nghiệm âm thanh & ghép thẻ phản hồi tức thì):** Học sinh nhận phản hồi ngay lập tức khi chọn phương án; điểm số (100.00) được chốt cố định theo lượt trả lời đầu tiên (BR-01). Trò chơi ghép cặp thẻ Hán tự hỗ trợ chạm cảm ứng và bàn phím.
- **AC-05 (Thưởng XP & Sổ cái bất biến):** Thưởng chính xác 10 XP cho lần đầu tiên hoàn thành bài tập (BR-02); các lần nộp lại được ghi nhận idempotent (thưởng 0 XP), bảo toàn tuyệt đối tính toàn vẹn của sổ cái `xpevents`.
- **AC-06 (Chuỗi Streak theo giờ Việt Nam UTC+7):** Tính chuỗi ngày học theo múi giờ `Asia/Ho_Chi_Minh` (UTC+7); tự động kích hoạt bảo vệ 1 ngày nghỉ trong tuần (Streak Freeze - BR-03).
- **AC-09 (Thiết kế thích ứng đa thiết bị & Tiếp cận WCAG 2.2):** Kiểm chứng hiển thị hoàn hảo trên 4 kích thước màn hình (Desktop 1280x800, Tablet 768x1024, Mobile 390x844, Màn hẹp 320x568) không bị tràn ngang; touch target $\ge 44 \times 44 \text{ px}$; chuyển ngữ linh hoạt Tiếng Việt / Tiếng Anh; font chữ Hán hiển thị sắc nét.
- **AC-10 (Lưu trữ bền vững & Cách ly dữ liệu cá nhân):** Lịch sử học tập được lưu trữ bền vững trong MongoDB Atlas; học sinh chỉ xem được bài nộp của chính mình, chặn 403 khi cố truy xuất bài của học sinh khác.
- **AC-07 & AC-08 (Khóa phạm vi):** Luyện nói (Speaking), Luyện viết (Writing), Thử thách tuần (Weekly Challenge) và Đăng nhập OTP được ghi nhận hoãn lại sau V1 theo đúng thỏa thuận tại PRD §3.1/3.2/7.

---

## 4. Kiểm toán Tài khoản thực, Học liệu tiếng Trung & Cơ chế Thu hồi Quyền

1. **Tài khoản thực tế trên hệ thống:**
   - **Tài khoản Giáo viên:** `user_3K245ZQK94nXif6Pg9NA8xfLiXr` (vai trò `teacher`, trạng thái `active`).
   - **Tài khoản Học sinh:** `user_3K2uPPONP3lTnwPGq6hDkGadUKr` (vai trò `student`, trạng thái `active`).
   - **Tài khoản Học sinh ngoài:** `user_3K3AZEtlzCrgGiog95XexHa7J7n` (dùng để kiểm thử cách ly ranh giới).
2. **Học liệu tiếng Trung thực tế:**
   - Database lưu trữ 9 activities hoàn chỉnh với Hán tự, Pinyin và nghĩa tiếng Việt chuẩn (chủ đề chào hỏi, xưng hô, số đếm, từ vựng HSK1/HSK2).
3. **Kiểm thử An ninh: Thu hồi quyền Giáo viên (Role Revocation Enforcement):**
   - Đã thực hiện hạ cấp tài khoản giáo viên về học sinh: `node apps/api/scripts/assign-role.mjs <clerkUserId> student`.
   - Ngay sau khi hạ cấp, tài khoản này gọi API tạo lớp (`POST /classes`) lập tức bị chặn với mã lỗi **HTTP 403 Forbidden**.
   - Khôi phục lại quyền giáo viên: `node apps/api/scripts/assign-role.mjs <clerkUserId> teacher`. Tài khoản phục hồi đầy đủ quyền hạn giảng dạy.
   - Kết luận: Cơ chế phân quyền RBAC và thu hồi quyền hạn hoạt động chính xác theo thời gian thực.

---

## 5. Diễn tập Sao lưu mã hóa & Khôi phục (Backup & Restore Drill)

- **Công cụ sao lưu:** [`.tools/backup.mjs`](../../.tools/backup.mjs)
  - Xuất dữ liệu BSON EJSON, nén gzip (giảm 86.5% dung lượng).
  - Mã hóa đối xứng **AES-256-GCM** với khóa 256-bit độc lập.
  - Tính mã băm SHA-256 toàn vẹn tệp.
  - Áp dụng chính sách lưu giữ FIFO tối đa 7 bản sao lưu mới nhất.
  - Thời gian chạy sao lưu: **5,26 giây**.
- **Công cụ khôi phục:** [`.tools/restore.mjs`](../../.tools/restore.mjs)
  - Khôi phục vào database diễn tập độc lập: `kazhen_restore_drill`.
  - Giải mã AES-256-GCM, kiểm tra SHA-256 checksum khớp 100%.
  - **Thời gian khôi phục thực tế (RTO):** **11,52 giây** (vượt xa cam kết $\le 4 \text{ giờ}$).
  - **Độ toàn vẹn dữ liệu:** Khớp 100% số lượng documents (Users: 6, Classes: 13, Activities: 9, PracticeAttempts: 51).
  - **Ràng buộc toàn vẹn:** Thử nghiệm chèn trùng mã lớp trên database khôi phục lập tức bị Atlas ném lỗi `E11000 duplicate key error`.
  - **Dọn dẹp:** Đã xóa hoàn toàn database `kazhen_restore_drill` sau diễn tập, bảo đảm không ô nhiễm tài nguyên.

---

## 6. Bàn giao Vận hành & Phân công Người phụ trách (Operational Handover)

Tài liệu hướng dẫn vận hành chi tiết đã được ban hành tại:  
👉 [`docs/teacher-operations-manual.md`](../teacher-operations-manual.md)

### Ma trận Phân công Trách nhiệm Vận hành (Operational RACI Matrix)

| Lĩnh vực vận hành | Người phụ trách chính (Responsible) | Nhiệm vụ trọng tâm | Đầu mối liên hệ / Leo thang |
| :--- | :--- | :--- | :--- |
| **1. Soạn & Xuất bản bài học (Publish)** | **Giáo viên phụ trách học liệu** (Lead Content Teacher) | Soạn từ vựng, trắc nghiệm, ghép thẻ HSK; upload audio MP3 lên Cloudinary; kiểm thử Draft trước khi Publish; đảm bảo bài mở tự do. | `quachhoangkha097@gmail.com` |
| **2. Quản lý lớp & Duyệt học sinh (Class)** | **Giáo viên chủ nhiệm lớp** (Classroom Teacher) | Tạo lớp, cấp mã lớp 6 ký tự; duyệt học sinh từ Pending sang Approved; thu hồi quyền khi học sinh chuyển lớp/nghỉ học; theo dõi streak và XP. | `quachhoangkha097@gmail.com` |
| **3. Hỗ trợ tài khoản & Khôi phục (Recovery)** | **Cán bộ hỗ trợ kỹ thuật** (IT Support / Admin) | Hướng dẫn học sinh đặt lại mật khẩu; giám sát gửi email xác thực qua Clerk; nâng/hạ quyền Teacher bằng CLI `assign-role.mjs`. | `quachhoangkha097@gmail.com` |
| **4. Giám sát Quota & Hiệu năng (Quota)** | **Kỹ sư vận hành hệ thống** (DevOps / SysAdmin) | Giám sát Render (cold start, xem xét gói Starter $7/tháng); Atlas M0 (< 512 MB); Clerk (< 10.000 MAU); Cloudinary (< 25 credits); Resend. | `quachhoangkha097@gmail.com` |
| **5. Sao lưu & Khôi phục sự cố (Disaster Recovery)** | **Kỹ sư trưởng phụ trách dữ liệu** (Lead Data Engineer) | Theo dõi lịch sao lưu hằng ngày 18:00 UTC; bảo quản khóa bí mật `BACKUP_ENCRYPTION_KEY`; diễn tập khôi phục định kỳ; kích hoạt restore khi có sự cố. | `quachhoangkha097@gmail.com` |

---

## 7. Kết luận Nghiệm thu & Tuyên bố Exit Gate Phase 6

- Ticket **P6-03** đã hoàn thành 100% các tiêu chí tại [kanban.md](../kanban.md).
- Toàn bộ 3 ticket của Phase 6 (**P6-01, P6-02, P6-03**) đã chính thức chuyển sang trạng thái **Done** kèm đầy đủ báo cáo tiến độ, tài liệu hướng dẫn và bằng chứng máy đọc được.
- **Exit Gate Phase 6 & Toàn bộ Dự án V1 B:** **ĐẠT ngày 2026-10-01**. Nền tảng học và luyện tập tiếng Trung KaZhen V1 B chính thức hoàn thành toàn diện và sẵn sàng đưa vào vận hành giảng dạy thực tế.
