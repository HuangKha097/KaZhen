# V2-P2-01 Progress & Validation: API Công Bố Kết Quả & Xếp Hạng Lớp

## 1. Thông Tin Ticket
- **Ticket ID**: `V2-P2-01`
- **Tên Ticket**: API công bố kết quả và xếp hạng lớp (Leaderboard & Results Publication)
- **Phase**: `Phase 2 - Leaderboard & Tra cứu kết quả`
- **Phiên bản**: V2 (Weekly Challenge & Leaderboard trong lớp)
- **Trạng thái**: Completed (Done)
- **Tham chiếu nghiệp vụ**: FR-06, BR-01, BR-04, BR-07, BR-08, AC-08

---

## 2. Chi Tiết Thực Thi Kỹ Thuật

### 2.1. Dynamic Deadline Status & Tuyệt Đối Bảo Mật Trước Hạn
- Endpoint chính: `GET /api/v1/challenges/:id/leaderboard`
- Endpoint alias theo lớp: `GET /api/v1/classes/:classId/challenges/:id/leaderboard`
- Trạng thái được tính toán động theo đồng hồ server (`now >= challenge.deadline`), không phụ thuộc cron hay background worker:
  - **Trước deadline (`now < challenge.deadline`)**:
    - Trả về `status: "pending_deadline"`, `isPublished: false`.
    - `items: []`, `totalSubmissions: 0`, `myResult: null`, `questions: undefined`.
    - Tuyệt đối không để lộ điểm số, thứ hạng, đáp án của bất kỳ ai, hay đáp án đúng và lời giải chi tiết của câu hỏi.
    - Phương thức `getAttempt` (`GET /challenges/:id/attempt`) cũng che giấu `score` và `correctCount` trước deadline.
  - **Sau deadline (`now >= challenge.deadline`)**:
    - Trả về `status: "published"`, `isPublished: true`.
    - Công bố bảng xếp hạng của lớp cùng lời giải chi tiết (`questions` gồm `correctIndex` và `explanation`).

### 2.2. Standard Competition Ranking ("1224") & Quy Tắc Tie-Breaker
- Tiêu chí sắp xếp:
  1. **Ưu tiên 1**: Điểm số thi đua thô (unrounded float, e.g. `100 * correctCount / totalQuestions`) giảm dần.
  2. **Ưu tiên 2**: Tổng thời gian làm bài `durationSeconds` tăng dần.
  3. **Ưu tiên 3**: Mã học sinh `userId.localeCompare` để ổn định thứ tự phân trang.
- Quy tắc gán thứ hạng:
  - Nếu hai học sinh có cùng điểm số thô VÀ cùng thời gian làm bài `durationSeconds`, hai học sinh nhận **cùng thứ hạng** (đồng hạng, ví dụ cùng hạng 1).
  - Học sinh tiếp theo nhận thứ hạng theo **vị trí tuyệt đối** (`i + 1`), ví dụ: `1, 1, 3` (hoặc `1, 1, 1, 4`).
  - Điểm số thô quyết định thứ hạng trước: nếu hai học sinh có điểm làm tròn bằng nhau (ví dụ `66.67`), học sinh có điểm float cao hơn (`66.66666666666667`) xếp trên học sinh có điểm float thấp hơn (`66.66666666666666`) và **không** bị tính là đồng hạng.

### 2.3. Tính Toán Xếp Hạng Toàn Bộ Dataset & Phân Trang
- Thuật toán tính toán thứ hạng trên toàn bộ danh sách bài nộp hợp lệ trước khi cắt mảng theo phân trang (`(page - 1) * limit` đến `page * limit`).
- Đảm bảo ranh giới phân trang xuyên qua nhóm đồng hạng (tied group boundary) vẫn giữ nguyên thứ hạng chuẩn:
  - Ví dụ Page 1 (limit 1) trả về Học sinh A (hạng 1).
  - Page 2 (limit 1) trả về Học sinh B (hạng 1).

### 2.4. Lọc Động Tư Cách Thành Viên (Dynamic Membership Filtering)
- Chỉ các bài làm của học sinh hiện đang có tư cách thành viên `status: "approved"` trong lớp mới xuất hiện trên bảng xếp hạng.
- Nếu học sinh đã nộp bài nhưng sau đó bị giáo viên thu hồi tư cách (`status !== "approved"`):
  - Học sinh đó lập tức bị loại khỏi bảng xếp hạng, không chiếm thứ hạng của các bạn khác.
  - Thứ hạng của các học sinh phía sau tự động đôn lên.
- Nếu giáo viên phê duyệt lại học sinh (`status: "approved"`):
  - Bài làm hợp lệ tự động xuất hiện trở lại trên bảng xếp hạng với đúng thứ hạng theo điểm số và thời gian.
  - Học sinh bị thu hồi quyền truy cập sẽ nhận mã lỗi `403 FORBIDDEN_CLASS_ACCESS` khi cố xem bảng xếp hạng.

### 2.5. Bảo Mật Danh Tính Học Sinh & Quyền Giáo Viên
- Trong mảng `items`:
  - Tuyệt đối không để lộ `email`, `clerkUserId`, hay bài làm/câu trả lời của học sinh khác.
  - Chỉ công khai: `rank`, `displayName`, `score`, `durationSeconds`, `submittedAt`, `isMe`.
- `myResult`:
  - Dành riêng cho học sinh đang đăng nhập nếu đã nộp bài hợp lệ: hiển thị thứ hạng của chính mình, điểm số, danh sách câu trả lời cùng cờ `isCorrect`.
- Quyền giáo viên:
  - Giáo viên sở hữu lớp được phép xem toàn bộ bảng xếp hạng sau khi công bố (`myResult` trả về `null` vì giáo viên không làm bài).

---

## 3. Bằng Chứng Kiểm Thử (Validation Evidence)

### 3.1. Contract Tests (`apps/api/test/leaderboard-contract.test.mjs`)
Chạy qua lệnh `pnpm --filter @kazhen/api test:leaderboard`:
```text
$ node --test test/leaderboard-contract.test.mjs
▶ V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy
  ✔ 1. Access control: 403 for stranger, pending member, other teacher (75.7867ms)
  ✔ 2. Secrecy before deadline: returns pending_deadline with zero data leaked (15.8038ms)
  ✔ 3. Publication after deadline: 1, 1, 3 ranking, duration tie-break, raw score precedence (9.4007ms)
  ✔ 4. Privacy: no emails, clerkUserIds, or other students answers exposed (7.2763ms)
  ✔ 5. Pagination: rank is computed over entire dataset before page slice (25.2244ms)
  ✔ 6. Dynamic membership: revoked student excluded, re-approved student restored (12.7053ms)
  ✔ 7. Teacher view: can view leaderboard, myResult is null; alias route works (8.1845ms)
✔ V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy (437.0156ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
```

### 3.2. Live MongoDB Atlas Tests (`apps/api/test/leaderboard-db.test.mjs`)
Chạy qua lệnh `pnpm --filter @kazhen/api test:leaderboard-db`:
```text
$ node --test test/leaderboard-db.test.mjs
✔ V2-P2-01 Live Atlas: leaderboard calculation, 1-1-3 ranking, dynamic membership & pagination (5291.2147ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
```

### 3.3. Web Client Tests (`apps/web/test/challenges-api.test.mjs`)
Chạy qua lệnh `node --test apps/web/test/challenges-api.test.mjs`:
```text
✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules (39.4737ms)
✔ formatChallengeError translates all domain error codes for VI and EN (0.6971ms)
✔ challenges API client sends proper headers, envelope unwrapping, and methods (52.19ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
```

### 3.4. Kiểm Tra Tương Thích & Không Thoái Lùi
- `test:submission` (V2-P1-04): 7/7 tests passed.
- `test:attempts` (V2-P1-03): 6/6 tests passed.
- `test:challenges` (V2-P1-01): 11/11 tests passed.
- `pnpm -r typecheck`: Exit code 0 (cả `apps/api` và `apps/web`).
- `pnpm -r build`: Exit code 0 (cả `apps/api` và `apps/web`).

---

## 4. Danh Sách Files Thay Đổi / Tạo Mới
- `apps/api/src/users/users.repository.ts`: Thêm `findByClerkIds`.
- `apps/api/src/challenges/challenge-attempts.repository.ts`: Thêm `findSubmittedByChallenge`.
- `apps/api/src/classes/memberships.repository.ts`: Thêm `findApprovedByClassId`.
- `apps/api/src/challenges/challenges.dto.ts`:
  - Thêm `score` và `correctCount` vào `StudentAttemptDto`.
  - Định nghĩa DTOs: `LeaderboardItemDto`, `MyLeaderboardAnswerDto`, `MyLeaderboardResultDto`, `LeaderboardQuestionDto`, `LeaderboardPaginationDto`, `LeaderboardResponseDto`, `LeaderboardQueryDto`.
- `apps/api/src/challenges/challenges.service.ts`:
  - Bổ sung `@Optional() usersRepository?: UsersRepository`.
  - Cập nhật `getAttempt` hỗ trợ kiểm tra mốc deadline để công bố điểm bài làm sau hạn.
  - Triển khai phương thức `getLeaderboard` đầy đủ logic xếp hạng Standard Competition Ranking, tie-break, dynamic membership filter, và pagination.
- `apps/api/src/challenges/challenge-attempts.controller.ts`:
  - Thêm `@Get("leaderboard")`.
  - Hỗ trợ `x-test-as-of-date` cho môi trường kiểm thử.
- `apps/api/src/challenges/challenges.controller.ts`:
  - Thêm alias `@Get(":id/leaderboard")`.
- `apps/api/package.json`:
  - Bổ sung scripts `test:leaderboard` và `test:leaderboard-db`.
- `apps/api/test/leaderboard-contract.test.mjs`: Test hợp đồng HTTP API bảng xếp hạng.
- `apps/api/test/leaderboard-db.test.mjs`: Test tích hợp MongoDB Atlas.
- `apps/web/app/challenges-api.ts`:
  - Thêm interfaces cho Leaderboard và hàm client `fetchChallengeLeaderboard`.
- `apps/web/test/challenges-api.test.mjs`:
  - Thêm test case cho `fetchChallengeLeaderboard`.
- `docs/validation/V2-P2-01-progress.md`: Báo cáo nghiệm thu hoàn tất ticket `V2-P2-01`.
