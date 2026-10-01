# Báo cáo tiến độ & nghiệm thu P3-04

## 1. Thông tin ticket

- **Mã ticket:** P3-04
- **Tên ticket:** Game ghép Hanzi → nghĩa/pinyin, hướng dẫn và feedback từng cặp.
- **Trạng thái:** Done
- **Phụ thuộc:** P3-01 (Done), P3-02 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 3), `docs/prd.md` (FR-05, AC-04, BR-01, BR-06), `docs/plan.md` (§2 REST API, §4 Schemas, §9 Lộ trình).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md` và `prd.md` (FR-05, AC-04, BR-01, BR-06):
1. **Game ghép cặp Hanzi → Nghĩa / Pinyin (Matching Game):**
   - Hỗ trợ các cặp từ gồm chữ Hán (prompt) bên cột trái và phiên âm (pinyin) cùng bản dịch nghĩa (translation) bên cột phải đã được xáo trộn ngẫu nhiên.
   - Thao tác ghép linh hoạt: người dùng có thể chọn thẻ chữ Hán trước rồi chọn thẻ nghĩa, hoặc chọn thẻ nghĩa trước rồi chọn thẻ chữ Hán.
   - Hỗ trợ đầy đủ điều khiển chạm trên thiết bị di động (kích thước touch target $\ge 56\text{px}$) và điều khiển bằng bàn phím tiện lợi: phím số [1-9] cho các thẻ Hanzi bên trái và phím chữ cái [A-I] cho các thẻ Nghĩa bên phải.
2. **Không có countdown timer và không có giới hạn số lần thử (FR-05):**
   - Trò chơi không áp đặt đồng hồ đếm ngược (countdown timer) hay giới hạn thời gian gây áp lực cho người học.
   - Không giới hạn số lần thử ghép sai; học sinh có thể thử ghép lại nhiều lần cho đến khi tìm đúng cặp để xóa hết các thẻ bài.
3. **Phản hồi tức thì từng cặp (Immediate Pair Feedback):**
   - Khi chọn sai: thẻ rung lắc nhẹ với hiệu ứng màu đỏ gạch và biểu tượng `✕`, sau đó tự động bỏ chọn để học sinh tiếp tục thử.
   - Khi chọn đúng: thẻ chuyển màu xanh ngọc với viền phát sáng và biểu tượng tích xanh `✓`, sau đó khóa lại (disable/cleared) trong giao diện.
4. **Chấm điểm theo lựa chọn đầu tiên (BR-01 First-Choice Locking):**
   - Lựa chọn ghép cặp đầu tiên của mỗi chữ Hán được ghi nhận và khóa vĩnh viễn trên cơ sở dữ liệu làm căn cứ tính điểm ($100 \times \frac{\text{số cặp đúng lần đầu}}{\text{tổng số cặp}}$).
   - Nếu lần đầu ghép sai, điểm số cho cặp đó là 0 đơn vị (không partial credit theo BR-01).
   - Khi học sinh ghép lại đúng để hoàn thành trò chơi, hệ thống trả về phản hồi học tập `feedback.isCorrect: true` để mở khóa/xóa thẻ trên màn hình, nhưng giữ nguyên điểm số chính thức và cờ `isFirstAnswer: false`.
5. **Khôi phục trạng thái khi tải lại (Reload / Resume - BR-06 & AC-10):**
   - Lưu trữ từng thao tác nộp thẻ với `operationKey` duy nhất để đảm bảo idempotency replay.
   - Tải lại trang (`GET /api/v1/practice-attempts/:attemptId`) khôi phục nguyên vẹn các cặp thẻ đã ghép thành công, giữ nguyên điểm số và danh sách đáp án đã khóa.
6. **Màn hình tổng kết hoàn thành trò chơi:**
   - Điểm số chính thức thang 100 hiển thị 2 chữ số thập phân (`scoreFormatted`).
   - Thống kê số cặp từ đúng ở lần chọn đầu tiên.
   - Bảng tổng hợp chi tiết toàn bộ các cặp từ trong bài (chữ Hán, pinyin, bản dịch nghĩa).
   - Nút "Chơi lại (Lượt mới)" (tạo attempt mới theo BR-01) và nút "Quay lại bài học".

---

## 3. Các thành phần đã triển khai

### 3.1. Giao diện Game Ghép thẻ (`apps/web/app/matching-practice.tsx`)
- Component `MatchingPracticeView`:
  - **Khởi tạo và Resume:** Tự động kết nối với API backend qua `startPracticeAttempt` hoặc khôi phục lượt đang dang dở qua `getPracticeAttempt`.
  - **Bố cục 2 cột trực quan:**
    - Cột trái: Danh sách thẻ chữ Hán (Hanzi) kèm phím tắt số [1-9].
    - Cột phải: Danh sách thẻ Nghĩa/Pinyin đã xáo trộn (Fisher-Yates shuffle có deterministic seed) kèm phím tắt chữ cái [A-I].
  - **Điều khiển phím tắt & Chạm:**
    - Phím 1-9: Chọn thẻ Hanzi bên trái.
    - Phím A-I: Chọn thẻ Nghĩa bên phải.
    - Kích thước thẻ lớn $\ge 56\text{px}$, responsive hoàn hảo trên cả điện thoại và máy tính.
  - **Cơ chế phản hồi tức thì (Pair Feedback):**
    - Trạng thái `idle`, `selected`, `matched`, `error`.
    - Khi ghép đúng: viền xanh emerald, icon `✓`, tự động đánh dấu đã giải xong (`clearedPairs`).
    - Khi ghép sai: viền đỏ hồng, icon `✕`, rung nhẹ, thông báo lỗi ghép sai và tự reset lựa chọn sau 750ms.
  - **Cơ chế First-Choice Locking (BR-01):**
    - Ghi nhận `firstChoiceMap` cục bộ và đồng bộ với API `submitPracticeAnswer`.
    - Thử lại nhiều lần không bị giới hạn (FR-05), nhưng điểm số lượt chơi luôn được neo vào lựa chọn đầu.
  - **Màn hình hoàn thành (Victory Summary):**
    - Huy hiệu chiến thắng, điểm số thang 100 với định dạng 2 chữ số thập phân (`scoreFormatted`).
    - Số cặp đúng ở lần ghép đầu tiên / tổng số cặp.
    - Bảng liệt kê toàn bộ thẻ từ vựng với chữ Hán, phiên âm pinyin và dịch nghĩa.
    - Nút "Chơi lại (Lượt mới)" và "Quay lại bài học".

### 3.2. Tích hợp vào Trình đọc bài học học sinh (`apps/web/app/student-lessons.tsx`)
- Tích hợp component `MatchingPracticeView` thông qua state `activeMatchingActivityId`.
- Bổ sung nút hành động "Chơi game ghép cặp" trên từng thẻ hoạt động matching đã xuất bản.
- Cập nhật nút điều hướng chân trang bài học để ưu tiên mở hoạt động phù hợp (quiz hoặc matching) cho học sinh.
- Kiểm tra quyền truy cập và bảo vệ trạng thái lưu trữ của bài học (`isArchived`).

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Kiểm thử Contract & UI Flow (`apps/api/test/matching-practice.test.mjs`)
Toàn bộ **8/8 kịch bản** kiểm thử tích hợp tự động đã PASS 100%:
1. **Start matching attempt:** Khởi tạo lượt chơi game ghép cặp trên activity loại `matching` thành công (`status: in_progress`, `score: null`).
2. **Pair 1 (Đúng ở lựa chọn đầu):** Chữ Hán '你' ghép đúng với 'bạn / anh / chị' $\rightarrow$ `scoreUnits: 1`, điểm số thang 100 đạt $25.00$ (`scoreFormatted: "25.00"`).
3. **Pair 2 (Sai ở lựa chọn đầu):** Chữ Hán '好' ghép nhầm với 'cảm ơn' $\rightarrow$ `scoreUnits: 0`, điểm số giữ nguyên $25.00$, không có điểm thành phần (no partial credit).
4. **Retry Pair 2 (Không timer / không giới hạn thử - FR-05 & BR-01):** Thử ghép lại '好' với 'tốt / khỏe / đẹp' $\rightarrow$ nhận `feedback.isCorrect: true` để xóa thẻ trong giao diện, nhưng cờ `isFirstAnswer: false` và điểm số bảo toàn $25.00$ theo BR-01.
5. **Pair 3 (Đúng ở lựa chọn đầu):** Ghép '谢谢' với 'cảm ơn' $\rightarrow$ điểm số tăng lên $50.00$ ($2/4$).
6. **Pair 4 (Đúng ở lựa chọn đầu):** Ghép '再见' với 'tạm biệt' $\rightarrow$ điểm số tăng lên $75.00$ ($3/4$), đạt trạng thái hoàn thành bài `isComplete: true`.
7. **Reload / Resume:** Truy vấn `GET /practice-attempts/:attemptId` khôi phục đầy đủ tiến trình, điểm số $75.00$ và 4 thẻ đã giải.
8. **Idempotency replay:** Nộp lại cùng `operationKey` trả về bản ghi có sẵn mà không xử lý lại.

### 4.2. Probe thực tế trên MongoDB Atlas Live Cluster (`apps/api/test/matching-db.test.mjs`)
Probe thực tế trên cụm MongoDB Atlas live đã kiểm chứng toàn bộ luồng dữ liệu thật và ghi nhận tại `docs/validation/P3-04-db-evidence.json`:
- Cơ sở dữ liệu fixture: `kazhen_test_p304_muoydzah_5c6f88`
- Kết quả: **passed = true**
- Điểm số lượt luyện trên Atlas: **75.00**
- Xác minh trực tiếp trong MongoDB Collection:
  - `AttemptModel.findById`: `score = 75`
  - `AnswerModel.find`: 4 câu trả lời được lưu trữ.
  - Thẻ '好' (`pair_2_hao`) được khóa vĩnh viễn với `firstAnswer: "cảm ơn"`, `isCorrect: false`, không bị ghi đè khi học sinh thử ghép lại đúng.

### 4.3. Kiểm thử hồi quy toàn bộ (Regression Suite)
Toàn bộ **51/51 tests** của toàn bộ Phase 3 (P3-01, P3-02, P3-03, P3-04) đã chạy đồng thời và PASS 100%:
- `apps/api/test/scoring-contract.test.mjs`
- `apps/api/test/practice-contract.test.mjs`
- `apps/api/test/quiz-practice.test.mjs`
- `apps/api/test/matching-practice.test.mjs`
- `apps/api/test/matching-db.test.mjs`

### 4.4. Kiểm tra Typecheck & Build
- `pnpm typecheck`: Exit code 0 (cả `apps/api` và `apps/web` không có lỗi kiểu dữ liệu).
- `pnpm build`: Exit code 0 (Next.js 16.3.6 Turbopack và NestJS 12.1.1 biên dịch production thành công).

---

## 5. Kết luận nghiệm thu

Ticket **P3-04** đã thỏa mãn 100% các điều kiện hoàn thành trong `kanban.md`:
- Chạm và bàn phím (phím số [1-9] và phím chữ [A-I]) hoạt động trơn tru.
- Chấm điểm chuẩn xác theo lựa chọn đầu tiên (BR-01 first-choice locking).
- Không có đồng hồ đếm ngược và không giới hạn số lần thử sai (FR-05).
- Tải lại trang bảo toàn nguyên vẹn tiến trình và các cặp thẻ đã ghép (BR-06 & AC-10).
- Ticket P3-04 chính thức chuyển sang trạng thái **Done**.
- Ticket tiếp theo P3-05 chuyển sang trạng thái **Ready**; chưa thực thi P3-05.
