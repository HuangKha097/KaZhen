# V2-P2-03 Progress & Validation: UI Kết Quả, Đáp Án và Bảng Hạng Lớp

## 1. Thông Tin Ticket
- **Ticket ID**: `V2-P2-03`
- **Tên Ticket**: UI kết quả, đáp án và bảng hạng lớp (Class Leaderboard & Results UI)
- **Phase**: `Phase 2 — Công bố, bảng hạng và UI học sinh`
- **Phiên bản**: V2 (Weekly Challenge & Leaderboard trong lớp)
- **Trạng thái**: Completed (Done)
- **Tham chiếu nghiệp vụ**: FR-11, FR-14, BR-04, BR-08, AC-08, AC-09

---

## 2. Chi Tiết Triển Khai Kỹ Thuật

### 2.1. Thành phần `ChallengeLeaderboardModal` ([`apps/web/app/challenge-leaderboard.tsx`](file:///C:/Projects/KaZhen/apps/web/app/challenge-leaderboard.tsx))
Xây dựng modal hiển thị kết quả và bảng xếp hạng độc lập, tái sử dụng linh hoạt cho cả học sinh và giáo viên (`wide={true}`, max-width 960px).

#### A. Trạng thái trước hạn (`status === "pending_deadline"`)
- Hiển thị thông báo bảo mật đề thi và thi đua (BR-08, AC-08).
- Hiển thị rõ ràng thời điểm dự kiến công bố kết quả (`publishAt` = `deadline`) theo múi giờ Việt Nam (UTC+7).
- Nhắc nhở quy chế thi đua: Nộp bài hợp lệ đúng hạn đã được ghi nhận +10 XP và streak ngày, điểm số và thứ hạng sẽ được mở đồng thời cho toàn lớp ngay khi hết hạn nộp.
- Tuyệt đối không để lộ điểm số, thứ hạng, đáp án của người khác, hay đáp án đúng/giải thích của câu hỏi.

#### B. Trạng thái sau hạn (`status === "published"`)
Cung cấp thanh điều hướng 2 tab trực quan:

1. **Tab 1: Bảng xếp hạng lớp (`Class Leaderboard`)**:
   - **Xếp hạng chuẩn thi đua 1, 1, 3 (Standard Competition Ranking)**:
     - Huy chương nổi bật cho top 3: 🥇 Hạng 1 (vàng), 🥈 Hạng 2 (bạc), 🥉 Hạng 3 (đồng).
     - Xử lý đồng hạng: Học sinh có cùng điểm số thô và thời gian làm bài chia sẻ cùng thứ hạng (ví dụ hai bạn cùng hạng 1). Người tiếp theo nhận thứ hạng 3.
     - Thứ hạng lấy trực tiếp từ tính toán của server, không tự sort lại theo điểm làm tròn trên client.
   - **Tên học sinh an toàn**: Được render qua React JSX, tự động escape chống XSS.
   - **Đánh dấu cá nhân**: Học sinh đang đăng nhập được làm nổi bật với badge `(Bạn)` và nền mint (`bg-mint/30`).
   - **Điểm số chuẩn 2 chữ số thập phân**: Hiển thị chính xác dạng `score.toFixed(2)` (ví dụ `85.00 / 100`, `100.00 / 100`).
   - **Thời gian làm bài**: Định dạng chuẩn `mm:ss` (ví dụ `02:30`).
   - **Thời điểm nộp bài**: Định dạng theo ngày giờ Việt Nam (UTC+7).
   - **Phân trang an toàn**: Hỗ trợ chuyển trang khi danh sách bài nộp dài (`pagination.totalPages > 1`), không làm thay đổi thứ hạng toàn tập đã tính toán.
   - **Ghi chú quy chế & bảo mật (BR-04, BR-08, AC-08)**:
     - Ghi rõ điểm thô và thời gian quyết định thứ hạng, đồng hạng kiểu 1, 1, 3.
     - Khẳng định XP và streak không tính vào thứ hạng bảng lớp (BR-02).
     - Khẳng định danh tính: Email và tài khoản được bảo mật tuyệt đối, không hiển thị trên bảng hạng (BR-04, AC-08).
   - **Empty state**: Khi lớp chưa có bài nộp nào, hiển thị thông báo trung thực "Chưa có bài nộp nào trong lớp cho thử thách này."

2. **Tab 2: Kết quả của tôi & Lời giải chi tiết (`My Result & Explanations`)**:
   - **Thẻ tóm tắt thành tích cá nhân**:
     - Hiển thị thứ hạng chính thức của học sinh (`Hạng #N`).
     - Điểm số: `{score.toFixed(2)} / 100`.
     - Số câu đúng: `{correctCount} / {totalQuestions}`.
     - Thời gian làm bài: `{formatDuration(durationSeconds)}`.
   - **Trường hợp học sinh chưa nộp bài trước hạn (BR-07)**:
     - Hiển thị thông báo thân thiện: Học sinh không nộp bài trước hạn nên không có điểm số và thứ hạng cho tuần này, nhưng vẫn có thể xem đáp án đúng và lời giải chi tiết để ôn tập.
   - **Danh sách câu hỏi & lời giải chi tiết**:
     - Hiển thị đề bài Hanzi chữ lớn, rõ ràng.
     - Tích hợp trình phát phát âm [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx) nếu câu hỏi có audio (`audioAssetId`).
     - Các lựa chọn đáp án A, B, C, D:
       - Đáp án đúng được đóng khung xanh mint và gắn nhãn `✓ Đáp án đúng`.
       - Lựa chọn của học sinh nếu đúng được gắn nhãn `✓ Bạn chọn đúng`.
       - Lựa chọn của học sinh nếu sai được đóng khung đỏ và gắn nhãn `✕ Lựa chọn của bạn`.
       - Phân biệt bằng cả nhãn chữ và icon, không phụ thuộc riêng màu sắc (AC-09).
     - Khung lời giải chi tiết từ giáo viên (`💡 Lời giải chi tiết của giáo viên:`).

### 2.2. Tích hợp phía Học sinh ([`apps/web/app/student-challenges.tsx`](file:///C:/Projects/KaZhen/apps/web/app/student-challenges.tsx))
- Nút bấm thông minh theo trạng thái:
  - Khi đã hết hạn: Hiển thị nút nổi bật `🏆 Bảng xếp hạng & Kết quả`.
  - Khi đã nộp bài nhưng chưa đến hạn: Hiển thị nút `⏳ Trạng thái công bố` (mở modal hiển thị đếm ngược và thông báo bảo mật) kèm nút xem lại `Biên nhận nộp bài`.
  - Khi đề đang mở: Có nút phụ `🏆 Bảng xếp hạng` cho phép học sinh xem trước quy chế công bố và thời hạn.

### 2.3. Tích hợp phía Giáo viên ([`apps/web/app/teacher-challenges.tsx`](file:///C:/Projects/KaZhen/apps/web/app/teacher-challenges.tsx))
- Trong danh sách các thử thách tuần của lớp, đối với các đề đã xuất bản hoặc đã kết thúc, bổ sung nút `🏆 Bảng xếp hạng`.
- Trên thanh công cụ soạn thảo/xem trước (workspace bar), bổ sung nút `🏆 Bảng xếp hạng` khi đề không phải bản nháp.
- Giáo viên xem toàn bộ danh sách xếp hạng của học sinh trong lớp mình phụ trách (`isTeacher={true}`, `myResult` là null).

---

## 3. Bằng Chứng Kiểm Thử & Xác Minh (Validation Evidence)

### 3.1. Web Test Suite (`apps/web/test/challenges-api.test.mjs`)
Chạy qua lệnh `node --test apps/web/test/challenges-api.test.mjs apps/web/test/practice-api.test.mjs`:
```text
✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules (42.1171ms)
✔ formatChallengeError translates all domain error codes for VI and EN (0.5357ms)
✔ challenges API client sends proper headers, envelope unwrapping, and methods (59.3938ms)
✔ student challenge examination rules: timer continuous from startedAt and 100% completion requirement (0.3505ms)
✔ V2-P2-03 Leaderboard & Results rules: 1-1-3 tie ranking, 2-decimal score, duration & privacy (1.1121ms)
✔ student UI client preserves history pagination and reads saved completion/progress (43.6321ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 303.168
```

### 3.2. Monorepo Typecheck (`pnpm -r typecheck`)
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
-> Tuyệt đối không có lỗi TypeScript nào trong toàn bộ dự án (`apps/web` và `apps/api`).

### 3.3. Backend Contract & Logic Tests
1. **Leaderboard Contract (`pnpm --filter @kazhen/api run test:leaderboard`)**:
   ```text
   $ node --test test/leaderboard-contract.test.mjs
   ▶ V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy
     ✔ 1. Access control: 403 for stranger, pending member, other teacher (118.7166ms)
     ✔ 2. Secrecy before deadline: returns pending_deadline with zero data leaked (27.9724ms)
     ✔ 3. Publication after deadline: 1, 1, 3 ranking, duration tie-break, raw score precedence (18.0408ms)
     ✔ 4. Privacy: no emails, clerkUserIds, or other students answers exposed (10.1115ms)
     ✔ 5. Pagination: rank is computed over entire dataset before page slice (38.7421ms)
     ✔ 6. Dynamic membership: revoked student excluded, re-approved student restored (25.0227ms)
     ✔ 7. Teacher view: can view leaderboard, myResult is null; alias route works (14.3943ms)
   ✔ V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy (703.7287ms)
   ℹ tests 8, pass 8, fail 0
   ```

### 3.4. Production Build (`pnpm -r build`)
Chạy qua lệnh `pnpm -r build`:
```text
apps/web build$ node scripts/sync-app-icons.mjs && next build
apps/api build$ tsc -p tsconfig.json
apps/web build: Icon assets synced: 35
apps/web build: ▲ Next.js 16.3.6 (Turbopack)
apps/web build: - Environments: .env.local
apps/web build: ✓ Running next.config.ts took 82ms
apps/web build:   Creating an optimized production build ...
apps/web build: ✓ Compiled successfully in 5.5s
apps/web build:   Finished TypeScript in 10.6s ...
apps/api build: Done
apps/web build: ✓ Generating static pages using 3 workers (5/5) in 339ms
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
- Ticket `V2-P2-03` đã hoàn thành đầy đủ tất cả các yêu cầu và điều kiện hoàn thành trong `docs/kanban-v2.md`:
  - Trước hạn: Hiển thị trạng thái chờ công bố bảo mật (BR-08).
  - Sau hạn: Hiển thị điểm 2 chữ số thập phân, thời gian, thứ hạng chuẩn 1, 1, 3, lời giải chi tiết và bảng xếp hạng lớp theo quyền.
  - Phân trang, empty state và xử lý mất quyền được hiển thị trung thực.
  - Bảo mật tuyệt đối: Không đưa XP, streak, email, hay Clerk ID vào bảng xếp hạng.
- Đủ điều kiện chuyển trạng thái sang **Done**.
- Bước tiếp theo theo board Kanban V2: `V2-P2-04` (Kiểm chứng luồng lớp và quyền xuyên suốt).
