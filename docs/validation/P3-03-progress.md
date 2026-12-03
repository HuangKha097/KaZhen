# Báo cáo tiến độ & nghiệm thu P3-03

## 1. Thông tin ticket

- **Mã ticket:** P3-03
- **Tên ticket:** UI câu chọn một đáp án cho từ vựng/đọc/nghe.
- **Trạng thái:** Done
- **Phụ thuộc:** P3-01 (Done), P3-02 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 3), `docs/prd.md` (FR-04, FR-09, BR-01, BR-06, AC-04, AC-09, AC-10), `docs/plan.md` (§2 REST API, §4 Schemas, §9 Lộ trình).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md` và `prd.md` (FR-04, FR-09, BR-01, BR-06, AC-04, AC-09, AC-10):
1. **Câu chọn một đáp án cho từ vựng, đọc hiểu, và nghe (Single-choice Quiz):**
   - Hỗ trợ câu hỏi từ vựng (chữ Hán, pinyin, dịch nghĩa, lựa chọn).
   - Hỗ trợ câu hỏi đọc hiểu (đoạn văn / câu ngữ cảnh).
   - Hỗ trợ câu hỏi nghe phát âm (nếu câu hỏi đánh dấu `requiresAudio: true` hoặc có `audioAssetId`, tích hợp trình phát bảo mật kết nối với Backend Streaming Proxy HTTP 206 Partial Content).
   - Lựa chọn đáp án đáp ứng chuẩn kích thước chạm (touch target $\ge 44\text{px}$) và hỗ trợ phím tắt số [1, 2, 3, 4] và phím [Enter].
2. **Phản hồi tức thì sau mỗi câu (Immediate Feedback):**
   - Đúng / Sai phân biệt bằng chữ, biểu tượng và màu sắc (AC-09/FR-14: "Đúng/sai không chỉ dùng màu").
   - Hiển thị đáp án đúng chính xác (`correctAnswer`) và lời giải thích chi tiết (`explanation`) từ dữ liệu tin cậy của bài học.
   - Cập nhật điểm số thang 100 hiển thị đúng 2 chữ số thập phân (`scoreFormatted`) ngay sau mỗi câu nộp.
3. **Trạng thái lưu đúng & Phục hồi khi tải lại (Accurate Persistence & Reload/Resume):**
   - Mỗi câu nộp sử dụng một `operationKey` duy nhất, chống xung đột và đảm bảo idempotency replay (BR-06).
   - Tải lại trang (`GET /api/v1/practice-attempts/:attemptId`) khôi phục nguyên vẹn trạng thái: các câu đã làm giữ nguyên đáp án đầu tiên và điểm số; câu chưa làm ẩn đáp án để đảm bảo tính nghiêm túc (AC-10).
4. **Retry giữ câu trả lời đầu tiên (BR-01 First-Answer Locking):**
   - Cho phép học sinh chọn lại câu hỏi sau khi có feedback để rà soát và củng cố kiến thức.
   - Giao diện hiển thị thông báo rõ ràng: câu trả lời đầu tiên đã được khóa vĩnh viễn để tính điểm bài luyện; lần làm lại chỉ nhằm ôn tập và không làm thay đổi điểm số bài luyện (BR-01).
   - Khi nộp lại, gửi `operationKey` mới; hệ thống trả về kết quả kiểm tra lần làm lại (`feedback.isCorrect`) cho học sinh nhưng bảo toàn điểm số của lượt học.
5. **Màn hình hoàn thành (Completion Summary):**
   - Điểm số chính thức thang 100 hiển thị 2 chữ số thập phân (`scoreFormatted`).
   - Thống kê số câu đúng / tổng số câu (tính theo câu trả lời đầu tiên).
   - Bảng tổng kết chi tiết từng câu (câu hỏi, câu trả lời đầu tiên của bạn, đáp án đúng, giải thích).
   - Nút "Luyện tập lại" (bắt đầu lượt mới với attempt mới theo BR-01) và nút "Quay lại bài học".

---

## 3. Các thành phần đã triển khai

### 3.1. API Client Luyện tập (`apps/web/app/practice-api.ts`)
- Định nghĩa kiểu dữ liệu đồng bộ: `PracticeAttempt`, `PracticeUnit`, `PracticeProgress`, `RecordedAnswer`, `SubmitAnswerResponse`, `GetAttemptResponse`.
- Helper `generateOperationKey(prefix)`: sinh khóa thao tác idempotent an toàn theo regex `^[A-Za-z0-9_-]{1,128}$`.
- Helper `formatPracticeError(code, message, locale)`: định dạng thông báo lỗi song ngữ Việt/Anh rõ ràng.
- Các hàm gọi API backend:
  - `startPracticeAttempt(token, activityId, version?, operationKey?)`
  - `submitPracticeAnswer(token, attemptId, unitId, answer, operationKey?)`
  - `getPracticeAttempt(token, attemptId)`

### 3.2. Giao diện Trắc nghiệm (`apps/web/app/quiz-practice.tsx`)
- Component `QuizPracticeView`:
  - **Khởi tạo và Resume:** Tự động khôi phục attempt đang dở dang hoặc khởi tạo lượt luyện mới.
  - **Header tiến độ & điểm số:** Hiển thị điểm thang 100 đúng 2 chữ số thập phân (`scoreFormatted`), thanh tiến độ trực quan (%) và số câu đã làm.
  - **Thẻ câu hỏi:** Hiển thị prompt chữ Hán lớn, pinyin, bản dịch tiếng Việt, và tích hợp `AudioPlayer` bảo mật khi câu hỏi yêu cầu nghe phát âm.
  - **Lựa chọn đáp án:** Touch target $\ge 48\text{px}$, phím tắt 1-4, Enter để kiểm tra hoặc chuyển tiếp. Phân biệt trực quan phương án đúng (xanh ngọc + icon `✓`), phương án đã chọn sai (đỏ gạch + icon `✕` + gạch ngang).
  - **Khối feedback tức thì:** Badge đúng/sai kèm icon, hiển thị đáp án đúng và phần giải thích chi tiết `💡 Giải thích: ...`.
  - **Chế độ ôn tập (Retry Review):** Nút "Thử chọn lại câu này", banner giải thích quy tắc BR-01, cho phép thử lại phương án khác và nhận feedback mà không thay đổi điểm số bài luyện.
  - **Badge trạng thái lưu:** Hiển thị trạng thái đang lưu, đã lưu trên server, hoặc lỗi mạng.
  - **Màn hình hoàn thành:** Cúp chúc mừng, bảng điểm chính thức thang 100, số câu đúng/tổng câu, danh sách review chi tiết từng câu hỏi, nút "Luyện tập lại (Lượt mới)" và "Quay lại bài học".

### 3.3. Tích hợp vào Trình đọc bài học học sinh (`apps/web/app/student-lessons.tsx`)
- Thêm state `activeQuizActivityId` và điều hướng mượt mà sang `QuizPracticeView`.
- Thêm nút "Luyện tập trắc nghiệm" trên từng thẻ hoạt động quiz đã xuất bản.
- Cập nhật nút hành động tổng thể ở chân trang bài học: mở trực tiếp hoạt động trắc nghiệm đầu tiên cho học sinh đã đăng nhập, hoặc nhắc đăng nhập nếu là khách vãng lai.
- Giữ nguyên trạng thái khóa với bài học đã lưu trữ (`isArchived` theo BR-05).

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Kiểm thử Contract & Tích hợp (`apps/api/test/quiz-practice.test.mjs`)
Toàn bộ **8/8 kịch bản** kiểm thử tích hợp tự động đã PASS 100%:
1. **Start attempt:** Khởi tạo lượt làm bài trắc nghiệm với các câu hỏi từ vựng, đọc hiểu và nghe audio thành công.
2. **Submit answer 1 (Vocabulary - Đúng):** Nhận 1 đơn vị, điểm số đạt $1/3 \rightarrow 33.33$ (`scoreFormatted: "33.33"`), feedback tức thì có đáp án và giải thích.
3. **Submit answer 2 (Reading - Sai):** Nhận 0 đơn vị (không partial credit), điểm số giữ nguyên $33.33$, feedback chỉ ra đáp án đúng và lời giải thích.
4. **Retry answer 2 (Reading - Làm lại để học):** Nộp lại đáp án đúng, nhận phản hồi `feedback.isCorrect: true`, nhưng `firstAnswer` được giữ nguyên và điểm số không đổi ($33.33$) theo BR-01.
5. **Submit answer 3 (Listening - Đúng):** Nhận 1 đơn vị, điểm số đạt $2/3 \rightarrow 66.67$ (`scoreFormatted: "66.67"`), trạng thái hoàn thành bài `isComplete: true`.
6. **Reload / Resume:** Đọc lại qua `GET /practice-attempts/:attemptId`, bảo toàn nguyên vẹn 3 câu trả lời đầu tiên, điểm số $66.67$ và thông tin tiến độ.
7. **Idempotency:** Nộp lại cùng `operationKey` kích hoạt replay kết quả mà không tạo bản ghi trùng.

### 4.2. Probe thực tế trên Replica Set MongoDB Atlas (`apps/api/test/quiz-db.test.mjs`)
Probe thực tế trên cụm live Atlas đã kiểm chứng thành công và lưu kết quả tại `docs/validation/P3-03-db-evidence.json`:
- Cơ sở dữ liệu fixture: `kazhen_test_p303_muoy3l66_96935b`
- Kết quả: **passed = true**
- Điểm số lượt luyện trên Atlas: **66.67**
- Câu trả lời đầu tiên của câu 2 trên Atlas được khóa vĩnh viễn: `"Mua sắm sách"` (`isCorrect: false`), không bị ghi đè khi học sinh retry.

### 4.3. Kiểm thử hồi quy toàn bộ (Regression Suite)
- Toàn bộ **42/42 tests** của các ticket P3-01, P3-02, P3-03 đã chạy và PASS 100%:
  - `apps/api/test/scoring-contract.test.mjs`
  - `apps/api/test/practice-contract.test.mjs`
  - `apps/api/test/quiz-practice.test.mjs`
  - `apps/api/test/quiz-db.test.mjs`

### 4.4. Kiểm tra Typecheck & Build
- `pnpm typecheck`: Exit code 0 (cả `apps/api` và `apps/web` thành công).
- `pnpm build`: Exit code 0 (Next.js 16.3.6 Turbopack và NestJS 12.1.1 build production thành công).

---

## 5. Kết luận nghiệm thu

Ticket **P3-03** đã thỏa mãn 100% các điều kiện hoàn thành trong `kanban.md`:
- Giao diện câu chọn một đáp án cho từ vựng, đọc hiểu và nghe đã hoàn chỉnh.
- Phản hồi tức thì sau mỗi câu đầy đủ: đúng/sai (chữ + icon + màu), đáp án đúng tin cậy, giải thích chi tiết.
- Trạng thái lưu trữ chính xác trên MongoDB Atlas với `operationKey` duy nhất.
- Tính năng retry phục vụ học tập hoạt động chuẩn xác theo BR-01 (bảo toàn câu trả lời đầu tiên và điểm số).
- Ticket P3-03 chính thức chuyển sang trạng thái **Done**.
- Ticket tiếp theo P3-04 chuyển sang trạng thái **Ready**; chưa thực thi P3-04.

## Cập nhật giao diện `/practice` 2026-12-03

- `quiz-practice.tsx` và `globals.css` áp dụng bố cục thẻ câu hỏi và cột phản hồi theo mẫu mới. Ảnh nền `kazhen-app-background.png` dùng ở khung ứng dụng, với ShapeGrid ở đăng nhập và đăng ký.
- Build web, typecheck và 20 test web đạt. Edge headless kiểm tra JSX và CSS đã build ở 320, 390, 768 và 1280 px. Kiểm tra gồm vùng bấm, bố cục, tiến độ và phản hồi với dữ liệu mẫu.
- Kiểm tra mô phỏng đạt đối với phím chọn, Enter, hộp thoại, gửi đáp án và thử lại giữ lựa chọn đầu tiên. Chưa chạy lại luồng chấm điểm với API thật cho giao diện này.
