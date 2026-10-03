# V2-P2-02 Progress & Validation: UI Học Sinh Xem Luật, Làm Bài, Resume và Nộp Thử Thách Tuần

## 1. Thông Tin Ticket
- **Ticket ID**: `V2-P2-02`
- **Tên Ticket**: UI học sinh xem luật, làm bài, resume và nộp (Student Weekly Challenge Runner UI)
- **Phase**: `Phase 2 — Công bố, bảng hạng và UI học sinh`
- **Phiên bản**: V2 (Weekly Challenge & Leaderboard trong lớp)
- **Trạng thái**: Completed (Done)
- **Tham chiếu nghiệp vụ**: FR-11, FR-14, BR-06, BR-07, BR-08, AC-07, AC-09, AC-10

---

## 2. Chi Tiết Triển Khai Kỹ Thuật

### 2.1. Tích Hợp Không Gian Học Tập Không Làm Loãng Bài Học Chính (`LearningHome`)
- Thành phần: `<StudentChallengesSection />` trong [apps/web/app/student-challenges.tsx](file:///C:/Projects/KaZhen/apps/web/app/student-challenges.tsx).
- Gắn vào [apps/web/app/learning-shell.tsx](file:///C:/Projects/KaZhen/apps/web/app/learning-shell.tsx) ngay dưới `StudentClassesSection`.
- **Nguyên tắc ưu tiên học tập**:
  - Nếu học sinh chưa đăng nhập hoặc chưa được duyệt (`status !== "approved"`) vào bất kỳ lớp học nào, component trả về `null` (zero visual footprint), không làm ảnh hưởng đến danh mục bài học luyện tập cốt lõi của V1.
  - Khi học sinh đã thuộc một hoặc nhiều lớp học được duyệt, hiển thị khối **Weekly Challenge** với bộ chọn lớp học, thông tin tuần/năm hiện tại theo lịch Việt Nam (UTC+7), số câu hỏi, thời gian mở đề và hạn nộp bài.

### 2.2. Trạng Thái Đề & Quy Chế Thi Độc Quyền Một Lượt (`ChallengeRulesModal`)
- Hiển thị badge trạng thái động:
  - `Chưa mở đề` (Upcoming) nếu chưa tới `startAt`.
  - `Đang mở nộp bài` (Active) trong cửa sổ mở thi.
  - `Đang làm dở` (In progress) nếu học sinh đã bắt đầu nhưng chưa nộp.
  - `Đã nộp bài` (Submitted) nếu đã hoàn thành nộp bài.
  - `Đã hết hạn` (Expired) nếu vượt quá `deadline` server.
- Trước khi bắt đầu thi, học sinh phải mở modal **Quy chế thi Thử thách tuần** (`ChallengeRulesModal`):
  - Nhắc nhở rõ ràng: **1 lượt duy nhất**, không có lượt thứ hai (BR-07).
  - Đồng hồ tính giờ liên tục từ máy chủ: kể cả mất mạng, tắt trình duyệt hay đổi thiết bị (BR-07).
  - Phải trả lời **100% số câu hỏi** mới được nộp bài (BR-07, AC-07).
  - Không phản hồi đúng/sai trước hạn nộp (BR-08, AC-08).
  - Nộp đúng hạn nhận ngay **10 XP** và kích hoạt streak ngày (BR-06).

### 2.3. Giao Diện Làm Bài Trắc Nghiệm Chuyên Nghiệp (`ChallengeRunnerView`)
- Chế độ tập trung (Focus Mode) không bị phân tâm:
  - **Header điều hướng**: Nút tạm dừng quay về trang chính, tiêu đề thử thách, nhãn trạng thái lưu tự động, và đồng hồ đếm thời gian.
  - **Đồng hồ server đồng bộ**: Tính từ thời điểm `startedAt` được ghi nhận trên máy chủ (`Math.max(0, Math.floor((now - startedAt) / 1000))`). Đóng tab, reload hay đăng nhập thiết bị khác đều tiếp tục thời gian chính xác, không bao giờ reset đồng hồ (BR-07).
  - **Ma trận điều hướng câu hỏi (Questions Palette)**: Hiển thị danh sách câu `[1] [2] ... [N]` với 3 trạng thái trực quan: Câu hiện tại, Câu đã trả lời (xanh mint), và Câu chưa trả lời (trắng xám). Cho phép nhảy trực tiếp đến bất kỳ câu hỏi nào.
  - **Hiển thị câu hỏi & Audio bản ngữ**: Hỗ trợ Hanzi kích thước lớn sắc nét cùng trình phát `AudioPlayer` cho các câu nghe (`audioAssetId`).
  - **Lựa chọn đáp án**: Thẻ radio lớn bo góc squircle với chữ cái (A, B, C, D), hiệu ứng nhấn phản hồi tactile (`active:scale-[0.98]`).
  - **Phím tắt tiện lợi (Keyboard Navigation)**:
    - Phím `1` - `6` hoặc `A` - `D` để chọn đáp án tương ứng.
    - Phím mũi tên `←` / `→` để chuyển câu hỏi trước/sau.

### 2.4. Lưu Nháp Tự Động OCC & Chỉ Báo Đã Lưu Trung Thực (BR-06)
- Tự động lưu lựa chọn khi học sinh click chọn đáp án qua `PATCH /api/v1/challenges/:id/attempt`.
- Quản lý phiên bản OCC (`revision`): Chống xung đột giữa các lần lưu hoặc các tab khác nhau.
- **Chỉ báo trạng thái trung thực (Authentic Saved Indicator)**:
  - `Đang lưu…`: Khi request đang gửi tới server.
  - `✓ Đã lưu trên máy chủ`: **CHỈ** hiển thị khi server trả về HTTP 200 thành công.
  - `⚠️ Chưa lưu được (Lỗi mạng)`: Kèm nút **Thử lại** ngay tại chỗ khi kết nối gián đoạn.

### 2.5. Kiểm Soát Nộp Bài 100% & Bảo Mật Biên Nhận (BR-07, BR-08)
- **Cổng kiểm soát nộp bài**: Nút nộp bài bị vô hiệu hóa (disabled) nếu chưa trả lời đủ 100% số câu hỏi, kèm thanh tiến độ hiển thị số câu còn thiếu.
- **Xác nhận nộp bài (`ConfirmSubmitModal`)**: Cảnh báo bài nộp là cuối cùng và không thể hoàn tác.
- **Biên nhận nộp bài an toàn (`SubmissionReceiptModal`)**:
  - Ghi nhận ngay phần thưởng: **+10 XP** và cờ streak đã kích hoạt.
  - Hiển thị thời điểm nộp bài và thời gian công bố kết quả (`publishAt = deadline`).
  - **Tuyệt đối không để lộ**: Không có điểm số (score), thứ hạng (rank), đáp án đúng (correctIndex) hay giải thích (explanation) nào trước thời điểm deadline theo đúng BR-08 và AC-08.

---

## 3. Bằng Chứng Kiểm Thử & Xác Minh (Validation Evidence)

### 3.1. Web Test Suite (`apps/web/test/challenges-api.test.mjs`)
Chạy qua lệnh `node --test apps/web/test/challenges-api.test.mjs apps/web/test/practice-api.test.mjs`:
```text
✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules (32.3877ms)
✔ formatChallengeError translates all domain error codes for VI and EN (0.4942ms)
✔ challenges API client sends proper headers, envelope unwrapping, and methods (40.741ms)
✔ student challenge examination rules: timer continuous from startedAt and 100% completion requirement (0.3251ms)
✔ student UI client preserves history pagination and reads saved completion/progress (37.0601ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 275.3206
```

### 3.2. Kiểm Tra Toàn Bộ TypeScript Monorepo (`pnpm -r typecheck`)
Chạy qua lệnh `pnpm -r typecheck`:
```text
apps/web typecheck$ node scripts/sync-app-icons.mjs --check && next typegen && tsc --noEmit
apps/api typecheck$ tsc -p tsconfig.json --noEmit
apps/web typecheck: Icon assets verified: 35
apps/web typecheck: Generating route types...
apps/web typecheck: ✓ Types generated successfully
apps/web typecheck: Done
apps/api typecheck: Done
```
-> Không có bất kỳ lỗi TypeScript nào trong cả `apps/web` và `apps/api`.

### 3.3. Backend Contract & Logic Tests
1. **Leaderboard Contract (`pnpm --filter @kazhen/api run test:leaderboard`)**:
   ```text
   ✔ V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy (657.0912ms)
   ℹ tests 8, pass 8, fail 0
   ```
2. **Weekly Challenges Contract (`pnpm --filter @kazhen/api run test:challenges`)**:
   ```text
   ✔ V2-P1-01 Weekly Challenges HTTP contract, authoring, schedule & privacy validation (618.6527ms)
   ℹ tests 11, pass 11, fail 0
   ```
3. **Attempts Contract (`pnpm --filter @kazhen/api run test:attempts`)**:
   ```text
   ✔ V2-P1-03 Challenge Attempts: Start/Resume, OCC Save, Lock Immutability & Secrecy (598.1925ms)
   ℹ tests 6, pass 6, fail 0
   ```
4. **Submission Contract (`pnpm --filter @kazhen/api run test:submission`)**:
   ```text
   ✔ V2-P1-04 Challenge Submissions: Grading, Transaction Rewards, Clock Boundaries & Secrecy (554.599ms)
   ℹ tests 7, pass 7, fail 0
   ```

### 3.4. Production Build (`pnpm -r build`)
Chạy qua lệnh `pnpm -r build`:
```text
apps/web build$ node scripts/sync-app-icons.mjs && next build
apps/api build$ tsc -p tsconfig.json
apps/web build: Icon assets synced: 35
apps/web build: ▲ Next.js 16.3.6 (Turbopack)
apps/web build: ✓ Compiled successfully in 5.3s
apps/web build: Finished TypeScript in 10.0s ...
apps/api build: Done
apps/web build: ✓ Generating static pages using 3 workers (5/5) in 396ms
apps/web build: Route (app)
apps/web build: ┌ ƒ /
apps/web build: ├ ƒ /_not-found
apps/web build: ├ ƒ /practice
apps/web build: ├ ƒ /profile/[[...profile]]
apps/web build: ├ ƒ /sign-in/[[...sign-in]]
apps/web build: ├ ƒ /sign-up/[[...sign-up]]
apps/web build: └ ƒ /teacher
apps/web build: Done
```
-> Build thành công sạch sẽ 100%.

---

## 4. Kết Luận Nghiệm Thu
- Ticket `V2-P2-02` đã hoàn thành đầy đủ tất cả các yêu cầu và điều kiện hoàn thành trong `docs/kanban-v2.md`:
  - UI học sinh hiển thị thông tin thử thách theo lớp học.
  - Quy chế thi một lượt, đồng hồ tính giờ liên tục từ `startedAt` server.
  - Lưu nháp tự động OCC với chỉ báo trung thực.
  - Kiểm soát nộp bài 100% câu hỏi.
  - Biên nhận nộp bài trao thưởng 10 XP & streak, không để lộ điểm số hay đáp án trước hạn.
- Đủ điều kiện chuyển trạng thái sang **Done**.
- Bước tiếp theo theo board Kanban V2: `V2-P2-03` (UI kết quả, đáp án và bảng hạng lớp).
