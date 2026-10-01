# Báo cáo tiến độ & nghiệm thu P3-02

## 1. Thông tin ticket

- **Mã ticket:** P3-02
- **Tên ticket:** Chấm từng đơn vị và feedback từ đáp án tin cậy; điểm thang 100.
- **Trạng thái:** Done
- **Phụ thuộc:** P3-01 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 3), `docs/prd.md` (FR-04, FR-09, BR-01, AC-04), `docs/plan.md` (§2 REST API, §4 Schemas, §9 Lộ trình).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md` và `prd.md` (BR-01, FR-04, FR-09, AC-04):
1. **Chấm từng đơn vị (Atomic Unit Grading):**
   - Một câu chọn đáp án hoặc một cặp ghép là một đơn vị chấm độc lập.
   - Đúng nhận một đơn vị (`scoreUnits: 1`, `isCorrect: true`).
   - Sai nhận 0 (`scoreUnits: 0`, `isCorrect: false`).
   - **Không có điểm từng phần (`sai = 0, không partial`)**: Không có điểm thập phân 0.5 hay một phần cho câu trả lời chưa hoàn chỉnh.
2. **Điểm thang 100 (100-Point Scale):**
   - Điểm số được tính theo công thức chuẩn: $\text{Điểm} = 100 \times \frac{\text{Số đơn vị đúng}}{\text{Tổng số đơn vị}}$ (với $\text{Tổng số đơn vị} > 0$).
   - Ví dụ chuẩn theo BR-01: Hoạt động 20 câu, trả lời đúng 17 câu $\rightarrow 100 \times \frac{17}{20} = 85$ điểm.
3. **Hiển thị 2 số thập phân (2-Decimal Display):**
   - Điểm số định dạng hiển thị luôn có đúng 2 chữ số thập phân (`scoreFormatted`): ví dụ `"85.00"`, `"100.00"`, `"0.00"`, `"33.33"` (với tỷ lệ 1/3).
   - Điểm chưa làm tròn (`rawScore`) được giữ nguyên cho mục đích xếp hạng sau V1 theo BR-01.
4. **Sửa sau feedback không đổi điểm (BR-01 First-Answer Locking):**
   - Điểm của lượt luyện tập được tính cố định dựa trên câu trả lời đầu tiên (`firstAnswer`) của từng đơn vị.
   - Học sinh sửa lại hoặc nộp lại câu trả lời sau khi nhận feedback giúp nâng cao kiến thức học tập nhưng **hoàn toàn không làm thay đổi điểm số** đã ghi nhận của lượt luyện hiện tại.
5. **Feedback từ đáp án tin cậy (Trusted Feedback):**
   - Đáp án đúng (`correctAnswer`) và giải thích (`explanation`) được trích xuất an toàn từ snapshot của phiên bản bài học/hoạt động lưu trữ trên backend.
   - Phản hồi tức thì ngay sau mỗi câu nộp (`POST /practice-attempts/:attemptId/answers`): Cho biết đúng/sai, đáp án chính xác, lời giải thích chi tiết và tiến độ điểm số hiện tại.
   - Màn hình tải lại/khôi phục (`GET /practice-attempts/:attemptId`): Chỉ hiển thị đáp án và lời giải thích cho các đơn vị đã trả lời, ẩn đáp án các đơn vị chưa làm để bảo toàn tính nghiêm túc.

---

## 3. Các thành phần đã triển khai

### 3.1. Module chấm điểm & đánh giá (`apps/api/src/practice/scoring.ts`)
- [`calculateScore(correctUnits, totalUnits)`](file:///C:/Projects/KaZhen/apps/api/src/practice/scoring.ts):
  - Áp dụng công thức BR-01: $\text{Điểm} = 100 \times \frac{\text{correctUnits}}{\text{totalUnits}}$.
  - Xử lý biên an toàn khi $\text{totalUnits} \le 0$ trả về điểm 0 (`scoreFormatted: "0.00"`).
  - Trả về đối tượng `ScoreResult`:
    - `score`: Điểm số làm tròn 2 chữ số thập phân (`number`).
    - `scoreFormatted`: Chuỗi định dạng chuẩn 2 chữ số thập phân (`string`, ví dụ `"85.00"`, `"33.33"`).
    - `rawScore`: Điểm số chính xác chưa làm tròn (`number`).
    - `correctUnits`, `totalUnits`, `incorrectUnits`.
- [`evaluateUnitAnswer(submittedAnswer, trustedCorrectAnswer)`](file:///C:/Projects/KaZhen/apps/api/src/practice/scoring.ts):
  - So khớp chính xác sau khi chuẩn hóa (trimming và lowercase).
  - Sai nhận 0, không tính điểm từng phần.

### 3.2. Nâng cấp Dịch vụ Luyện tập (`apps/api/src/practice/practice.service.ts`)
- `submitAnswer`:
  - Đánh giá câu trả lời đối chiếu với `unit.correctAnswer` tin cậy.
  - Trường hợp nộp lần đầu (`isFirstAnswer: true`): Ghi nhận `firstAnswer`, `isCorrect`, tính toán điểm số lượt học qua `calculateScore`, cập nhật trực tiếp `score` vào document `practiceattempts` trong MongoDB Atlas.
  - Trường hợp sửa sau feedback (`isFirstAnswer: false`): Giữ nguyên bản ghi `firstAnswer` ban đầu, giữ nguyên điểm số của lượt học (không tăng nếu sửa đúng và không giảm nếu sửa sai), trả về `feedback.isCorrect` theo kết quả của lần nộp mới để hỗ trợ học sinh học tập.
  - Phản hồi bao gồm: `isCorrect`, `scoreUnits` (1 hoặc 0), `correctAnswer`, `explanation`, khối `feedback`, `score`, `scoreFormatted`, `rawScore`, và đối tượng `progress`.
- `getAttempt`:
  - Tập hợp toàn bộ câu trả lời, tính toán số đơn vị đúng và cập nhật đồng bộ điểm số vào database.
  - Trả về `progress` đầy đủ gồm `score`, `scoreFormatted`, `rawScore`, `correctUnits`, `incorrectUnits`, `totalUnits`, `answeredUnits`, `isComplete`.
  - Giữ bảo mật: Chỉ hiển thị `correctAnswer` và `explanation` cho các câu đã trả lời.
- `formatAttempt`:
  - Bổ sung định dạng `scoreFormatted` (2 chữ số thập phân) và `rawScore`.

### 3.3. Cập nhật Repository (`apps/api/src/practice/practice-attempts.repository.ts`)
- Nâng cấp `findOneAndUpdate` trong phương thức `update` sử dụng tùy chọn hiện đại `{ returnDocument: "after", session, runValidators: true }` theo khuyến nghị của Mongoose 9.

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Bộ kiểm thử Contract Tests (`apps/api/test/scoring-contract.test.mjs`)
Bộ kiểm thử gồm 10 kịch bản kiểm tra toàn diện, 100% pass:

```text
▶ P3-02 Scoring on 100-point scale, trusted feedback, unit grading & 2-decimal display (BR-01, FR-04, FR-09)
  ✔ 1. calculateScore edge cases and exact formula (17/20 = 85, 1/3 = 33.33, 2/3 = 66.67, 0/20 = 0.00) (2.4734ms)
  ✔ 2. evaluateUnitAnswer normalization and no partial credit (sai = 0) (0.5691ms)
  ✔ 3. Start attempt: initial score is null and progress is empty (225.9372ms)
  ✔ 4. Correct answer gives scoreUnits=1, trusted feedback and 2 decimal display (5.00) (33.9869ms)
  ✔ 5. Incorrect answer gives scoreUnits=0 (no partial points), score remains 5.00 (1/20) (32.2402ms)
  ✔ 6. Sửa sau feedback không đổi điểm: Re-submitting q1 with wrong answer does NOT decrease score (19.6475ms)
  ✔ 7. Sửa sau feedback không đổi điểm: Re-submitting q2 with correct answer does NOT increase score (21.7318ms)
  ✔ 8. Complete 20 units with exactly 17 correct -> score = 85 (85/100, scoreFormatted = "85.00") (160.9619ms)
  ✔ 9. Non-integer ratio (1/3) displays 2 decimal places (33.33) and preserves rawScore (42.8506ms)
✔ P3-02 Scoring on 100-point scale, trusted feedback, unit grading & 2-decimal display (BR-01, FR-04, FR-09) (1373.4997ms)
ℹ tests 10, pass 10, fail 0
```

### 4.2. Bộ kiểm thử Live Database trên MongoDB Atlas Replica Set (`apps/api/test/scoring-db.test.mjs`)
- Kết nối thực tế đến cụm MongoDB Atlas replica set theo biến môi trường `MONGODB_URI`.
- Tự động tạo cơ sở dữ liệu kiểm thử cách ly, khởi tạo collections và indexes.
- Đã xác thực thực tế trên Atlas:
  1. Tạo hoạt động kiểm tra 20 đơn vị câu hỏi trên Atlas.
  2. Bắt đầu lượt luyện tập: `score` khởi tạo là `null`.
  3. Học sinh nộp 17 câu đúng và 3 câu sai:
     - Kiểm tra trường `score` được cập nhật và lưu thật vào MongoDB Atlas: Giá trị chính xác là `85` ($100 \times 17/20$).
     - Chuỗi định dạng hiển thị là `"85.00"` (2 chữ số thập phân).
  4. Sửa sau feedback không đổi điểm trên Atlas (BR-01):
     - Học sinh nộp lại câu sai cho câu hỏi vốn đã trả lời đúng trước đó: `firstAnswer` trong Atlas không bị ghi đè, điểm số trong DB Atlas vẫn giữ nguyên là `85`.
     - Học sinh nộp lại câu đúng cho câu hỏi vốn đã trả lời sai trước đó: `firstAnswer` trong Atlas không bị ghi đè, điểm số trong DB Atlas không tăng, vẫn giữ nguyên là `85`.
  5. Kiểm tra tỷ lệ không nguyên trên Atlas (1/3 đơn vị đúng):
     - Điểm số lưu trong Atlas là `33.33`.
     - Chuỗi định dạng hiển thị là `"33.33"`.
     - `rawScore` lưu giữ giá trị chính xác $33.333333333333336$.
  6. Tải lại/khôi phục tiến trình (`getAttempt`): Toàn bộ 20 đơn vị đã trả lời hiển thị đầy đủ đáp án đúng và lời giải thích.
  7. Dọn dẹp (`dropDatabase`) hoàn toàn cơ sở dữ liệu kiểm thử.
- Bằng chứng JSON được xuất tại: [`docs/validation/P3-02-db-evidence.json`](file:///C:/Projects/KaZhen/docs/validation/P3-02-db-evidence.json).

### 4.3. Kiểm tra Toàn diện Không gian Dự án
- `pnpm typecheck`: Đạt 100% không lỗi (cả `apps/api` và `apps/web`).
- `pnpm build`: Đạt 100% không lỗi (cả `apps/api` và `apps/web`).
- Toàn bộ các test suites trước đó (`test:practice`, `test:practice-db`, `test:lessons`, `test:media`, `test:teacher-authoring`, `test:student-lessons`) đều pass 100%.

---

## 5. Kết luận & Trạng thái chuyển giao

Ticket **P3-02** đã hoàn thành đầy đủ toàn bộ các điều kiện nghiệm thu:
- [x] Chấm từng đơn vị: đúng nhận 1 đơn vị, sai nhận 0 đơn vị, không điểm từng phần (`sai = 0, không partial`).
- [x] Điểm số thang 100 theo công thức BR-01: $17/20 = 85$.
- [x] Sửa sau feedback không đổi điểm của lượt luyện hiện tại.
- [x] Hiển thị 2 chữ số thập phân (`scoreFormatted`).
- [x] Phản hồi feedback tức thì từ đáp án tin cậy (FR-04).
- [x] Lưu trữ điểm số thật trên cụm cơ sở dữ liệu MongoDB Atlas.

Theo bảng phân công `kanban.md`, **P3-02** chuyển sang trạng thái **Done**. Ticket kế tiếp **P3-03** đủ điều kiện chuyển từ Backlog sang **Ready**.
