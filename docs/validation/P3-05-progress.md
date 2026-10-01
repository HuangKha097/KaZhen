# Báo cáo tiến độ & nghiệm thu P3-05

## 1. Thông tin ticket

- **Mã ticket:** P3-05
- **Tên ticket:** Resume và API lịch sử cá nhân, bảo vệ dữ liệu snapshot/nội dung riêng.
- **Trạng thái:** Done
- **Phụ thuộc:** P3-01 (Done), P3-02 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 3), `docs/prd.md` (BR-04, BR-05, BR-06, FR-09, FR-10, AC-04, AC-10), `docs/plan.md` (§2 REST API, §4 Schemas, §9 Lộ trình).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` (BR-04, BR-05, BR-06) và `plan.md` (§2.3):
1. **API lịch sử luyện tập cá nhân (Personal Practice Attempts History):**
   - Hỗ trợ endpoint chuẩn REST: `GET /api/v1/practice-attempts` và `GET /api/v1/me/practice-attempts` với phân trang (`page`, `limit`), sắp xếp ổn định (`createdAt: -1, _id: -1`) và bộ lọc (`activityId`, `lessonId`, `status`).
   - Yêu cầu xác thực bắt buộc; từ chối request chưa xác thực với mã HTTP 401 Unauthorized.
   - **Quyền sở hữu nghiêm ngặt (Strict Ownership):** Học sinh chỉ có thể truy vấn và xem lịch sử các lượt làm bài của chính mình (`userId === callerUserId`). Tuyệt đối không thể đọc hay rà quét danh sách lượt của học sinh khác.
2. **Đọc chi tiết và Phục hồi lượt luyện (Resume & Reload State):**
   - Đọc lượt luyện qua `GET /api/v1/practice-attempts/:attemptId`.
   - Ngăn chặn truy cập trái phép: Người dùng không phải chủ sở hữu của attempt bị từ chối với mã HTTP 403 Forbidden ("Access denied: You do not own this practice attempt").
   - Trả về đầy đủ snapshot của bài học, tiến độ, điểm số chính thức và danh sách câu trả lời đã lưu để phục vụ tải lại trang mượt mà hoặc tiếp tục làm tiếp câu chưa hoàn thành.
3. **Bảo vệ học liệu riêng khi rời lớp học (BR-04, BR-05, BR-06):**
   - *Nguyên tắc BR-04:* "Rời/bị loại khỏi lớp mất quyền bài riêng; giữ lịch sử học/XP của chính mình."
   - Khi học sinh đã tham gia một lớp học, bắt đầu làm bài kiểm tra hoặc bài tập thuộc phạm vi lớp học riêng (`scope: 'class'`), và sau đó rời lớp (`status: 'left'`) hoặc bị thu hồi quyền:
     - **Bảo lưu kết quả học tập của cá nhân:** Điểm số (`score`, `scoreFormatted`), ngày làm bài, số đơn vị hoàn thành, trạng thái attempt và danh sách câu trả lời của học sinh được lưu giữ vĩnh viễn trên cơ sở dữ liệu và hiển thị đầy đủ trong lịch sử học tập cá nhân.
     - **Không làm rò rỉ học liệu độc quyền đã mất quyền:**
       - Trong `GET /api/v1/practice-attempts/:attemptId`, trường `hasContentAccess` trả về `false`, `contentRestricted` trả về `true`, kèm thông báo giải thích rõ ràng. Toàn bộ danh sách câu hỏi riêng (`activity.units: []`) bị ẩn và loại bỏ hoàn toàn, không để lộ đề bài, chữ Hán, phiên âm, câu hỏi, bản dịch, file audio hay lời giải thích độc quyền của lớp học.
       - Trong `POST /api/v1/practice-attempts/:attemptId/answers`, nếu học sinh đã rời lớp, hành vi nộp thêm đáp án vào bài học riêng của lớp bị chặn với mã HTTP 403 Forbidden ("You no longer have access to this class lesson").
       - Trong danh sách lịch sử cá nhân `GET /api/v1/practice-attempts`, các lượt làm bài thuộc lớp đã rời được đánh dấu `contentRestricted: true` và `hasContentAccess: false` để giao diện hiển thị huy hiệu bảo lưu phù hợp.
4. **Giao diện Lịch sử luyện tập (Web UI Modal & Resume Action):**
   - Nút "Lịch sử luyện tập" trên thanh lọc của danh sách bài học học sinh.
   - Hộp thoại modal hiển thị danh sách toàn bộ các lượt luyện tập: bài học, hoạt động, loại hoạt động (trắc nghiệm/ghép thẻ), ngày tháng, điểm số thang 100 và trạng thái.
   - Hỗ trợ nút "Tiếp tục" (Resume) để mở trực tiếp hoạt động đang làm dở dang hoặc "Luyện lại" cho lượt đã hoàn tất.
   - Đối với các bài thuộc lớp đã rời, giao diện hiển thị badge `🔒 Lớp đã rời` kèm tooltip giải thích điểm số được bảo lưu an toàn nhưng đề bài riêng không còn hiển thị theo BR-04.

---

## 3. Các thành phần đã triển khai

### 3.1. DTO & Validation Backend (`apps/api/src/practice/practice.dto.ts`)
- Bổ sung `ListAttemptsQueryDto`:
  - `limit`: kiểu số nguyên, từ 1 đến 100 (mặc định 20).
  - `page`: kiểu số nguyên $\ge 1$ (mặc định 1).
  - `activityId`: tùy chọn, định dạng ObjectId 24 ký tự hex.
  - `lessonId`: tùy chọn, định dạng ObjectId 24 ký tự hex.
  - `status`: tùy chọn, enum `"in_progress" | "completed" | "abandoned"`.

### 3.2. Repository Backend (`apps/api/src/practice/practice-attempts.repository.ts`)
- Nâng cấp `findByUserId(userId, filter?, options?, session?)`:
  - Hỗ trợ lọc theo `activityId`, `lessonId`, `status`.
  - Phân trang chuẩn với `skip`, `limit` và sắp xếp ổn định `createdAt: -1, _id: -1`.
- Thêm `countByUserId(userId, filter?, session?)`:
  - Đếm tổng số attempt thỏa mãn điều kiện lọc của người dùng để trả về metadata phân trang `meta: { page, limit, total, totalPages }`.

### 3.3. Dịch vụ Luyện tập Backend (`apps/api/src/practice/practice.service.ts`)
- Triển khai `listUserAttempts(userId, query)`:
  - Lấy danh sách lượt làm bài của đúng user đã xác thực.
  - Kiểm tra quyền truy cập học liệu từng bài thông qua `classesService.canAccessClassContent(userId, lesson.classId)`.
  - Thiết lập cờ `hasContentAccess` và `contentRestricted`.
- Nâng cấp `getAttempt(userId, attemptId)`:
  - Kiểm tra quyền sở hữu tuyệt đối (`attempt.userId !== userId` trả về 403 Forbidden).
  - Kiểm tra bài học thuộc phạm vi lớp: Nếu học sinh không còn là thành viên được duyệt của lớp, bảo lưu kết quả (`attempt`, `progress`, `answers`) nhưng bảo vệ học liệu riêng (`contentRestricted: true`, `activity.units: []`).
- Nâng cấp `submitAnswer(userId, attemptId, dto)`:
  - Kiểm tra quyền truy cập lớp học hiện tại: Nếu học sinh đã rời lớp, chặn ngay thao tác nộp câu trả lời với mã lỗi 403 Forbidden.

### 3.4. Controllers Backend (`apps/api/src/practice/practice.controller.ts` & `practice.module.ts`)
- `PracticeAttemptsController`:
  - `GET /api/v1/practice-attempts`: Trả về danh sách phân trang lịch sử luyện tập cá nhân.
- `MePracticeAttemptsController`:
  - `GET /api/v1/me/practice-attempts`: Cung cấp route danh mục lịch sử cá nhân theo chuẩn thiết kế `plan.md` §2.3.
- Đăng ký cả hai controllers trong `PracticeModule`.

### 3.5. Web Client API & UI Component
- `apps/web/app/practice-api.ts`:
  - Thêm interface `PracticeAttemptSummary`, `ListAttemptsResponse`.
  - Cập nhật `GetAttemptResponse` với `hasContentAccess`, `contentRestricted`, `restrictionNotice`.
  - Triển khai hàm `listPracticeAttempts(token, options)`.
- `apps/web/app/student-lessons.tsx`:
  - Nút "Lịch sử luyện tập" trên thanh lọc bài học.
  - Modal "Lịch sử luyện tập cá nhân" hiển thị danh sách các lượt làm bài, điểm số thang 100, ngày làm, trạng thái và huy hiệu bảo lưu quyền.
  - Nút "Tiếp tục" mở ngay hoạt động trắc nghiệm hoặc ghép thẻ tương ứng để hoàn thành bài tập đang dang dở.

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Kiểm thử Contract & Integration (`apps/api/test/resume-history-contract.test.mjs`)
Toàn bộ **8/8 kịch bản** kiểm thử tích hợp tự động đã PASS 100%:
1. `GET /practice-attempts` và `/me/practice-attempts` từ chối request không có token xác thực với mã HTTP 401.
2. Học sinh A khởi tạo attempt công khai và làm đúng 1 câu $\rightarrow$ điểm số đạt 50.00.
3. Học sinh B truy vấn attempt của Học sinh A qua `GET /practice-attempts/:id` bị chặn với mã HTTP 403 Forbidden (Quyền sở hữu nghiêm ngặt).
4. Phân lập dữ liệu cá nhân: Học sinh B xem lịch sử chỉ thấy lượt của B; Học sinh A xem lịch sử qua `/me/practice-attempts` chỉ thấy lượt của A.
5. Học sinh A là thành viên được duyệt của lớp VIP bắt đầu attempt bài riêng của lớp và nộp câu 1 $\rightarrow$ điểm số đạt 50.00; xem chi tiết bài có đầy đủ units.
6. Học sinh A rời lớp học VIP: Kết quả điểm số 50.00 được bảo lưu nguyên vẹn; toàn bộ câu hỏi riêng bị ẩn (`activity.units.length === 0`); nộp thêm câu trả lời bị từ chối 403 Forbidden.
7. Danh sách lịch sử cá nhân phản ánh đúng trạng thái `hasContentAccess: false` và `contentRestricted: true` đối với bài của lớp đã rời.
8. Lọc lịch sử luyện tập theo `lessonId` và `status` hoạt động chính xác.

### 4.2. Probe thực tế trên MongoDB Atlas Live Cluster (`apps/api/test/resume-history-db.test.mjs`)
Probe thực tế trên replica set MongoDB Atlas đã kiểm chứng thành công và lưu kết quả tại `docs/validation/P3-05-db-evidence.json`:
- Cơ sở dữ liệu fixture: `kazhen_test_p305_muoyxx6c_c96ea7`
- Kết quả: **passed = true**
- Lượt công khai của Alice hoàn thành với điểm số: **100.00**
- Lượt riêng lớp VIP của Alice đang dở dang với điểm số: **50.00**
- Bob truy vấn lượt của Alice bị chặn: `bobBlocked = true` (HTTP 403)
- Alice rời lớp: `membershipStatus = "left"`
- Đọc lại lượt lớp sau khi rời: `scorePreserved = "50.00"`, `contentRestricted = true`, `unitsLeakedCount = 0` (không có câu hỏi riêng nào bị rò rỉ!)
- Thao tác nộp thêm đáp án sau khi rời lớp bị chặn: `submitBlockedAfterLeave = true` (HTTP 403)
- Xác minh trực tiếp trong MongoDB Atlas: Các attempt và câu trả lời vẫn tồn tại toàn vẹn trong collections.

### 4.3. Kiểm thử hồi quy toàn bộ Phase 3
Toàn bộ **60/60 tests** của toàn bộ Phase 3 đã chạy đồng thời và PASS 100%:
- `apps/api/test/scoring-contract.test.mjs`
- `apps/api/test/practice-contract.test.mjs`
- `apps/api/test/quiz-practice.test.mjs`
- `apps/api/test/matching-practice.test.mjs`
- `apps/api/test/resume-history-contract.test.mjs`
- `apps/api/test/resume-history-db.test.mjs`

### 4.4. Kiểm tra Typecheck & Build
- `pnpm typecheck`: Exit code 0 (cả `apps/api` và `apps/web` không có lỗi kiểu dữ liệu).
- `pnpm build`: Exit code 0 (Next.js 16.3.6 Turbopack và NestJS 12.1.1 build production thành công).

---

## 5. Kết luận nghiệm thu

Ticket **P3-05** đã thỏa mãn 100% các điều kiện hoàn thành trong `kanban.md`:
- Chỉ chủ sở hữu đọc lượt làm bài và lịch sử cá nhân (Strict Ownership).
- Giữ nguyên vẹn kết quả của học sinh khi rời lớp, nhưng bảo vệ chặt chẽ và không làm rò rỉ học liệu riêng đã mất quyền (BR-04, BR-05, BR-06).
- Hỗ trợ tải lại, tiếp tục lượt dở dang (Resume) và theo dõi lịch sử luyện tập cá nhân hoàn chỉnh.
- Ticket **P3-05** chính thức chuyển sang trạng thái **Done**.
- **Exit gate Phase 3 ĐẠT**: P3-01 $\rightarrow$ P3-05 hoàn thành toàn bộ với đầy đủ bằng chứng thực tế tại `docs/validation/`.
