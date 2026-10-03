# Báo Cáo Nghiệm Thu Ticket V2-P1-03

**Ngày thực hiện:** 2026-10-02  
**Phiên bản:** V2 Phase 1 — Weekly Challenge & Leaderboard  
**Ticket:** `V2-P1-03` — Start/resume một lượt và lưu lựa chọn trước nộp  
**Trạng thái nghiệm thu:** **Hoàn thành (Done)**

---

## 1. Mục Tiêu & Phạm Vi Triển Khai

Thực hiện trọn vẹn yêu cầu của ticket `V2-P1-03` theo `docs/kanban-v2.md`, `docs/prd.md` (BR-04, BR-06, BR-07, AC-07) và `docs/plan.md` (§10.3, §10.4):
- **Đúng một lượt thi duy nhất (Single Attempt):**
  - Học sinh chỉ có đúng một bản ghi thử thách (`ChallengeAttempt`) cho mỗi kỳ thi.
  - Sử dụng MongoDB compound unique index `{ challengeId: 1, userId: 1 }` (unique: true).
  - Xử lý race condition khi nhiều tab hoặc thiết bị cùng gọi `POST /challenges/:id/start`: bắt lỗi trùng index `E11000` và trả về bản ghi attempt đã tồn tại.
- **Bắt đầu & Phục hồi phiên làm bài (Start & Resume):**
  - Khi bắt đầu lần đầu (`POST /start`): Trả về mã HTTP `201 Created` kèm thông tin phiên làm bài (`startedAt`, `revision: 0`, `answers: []`).
  - Khi tải lại trang (reload), mở tab thứ hai, hoặc chuyển thiết bị (`POST /start` hoặc `GET /attempt`): Trả về mã HTTP `200 OK` kèm dữ liệu attempt đã lưu mà **không tạo lượt mới** và **không reset đồng hồ / mốc `startedAt`**.
  - Tính thời gian liên tục từ `startedAt` (tính cả thời gian mất kết nối mạng hoặc gián đoạn thiết bị).
- **Khóa đề thi nguyên tử ngay khi có lượt bắt đầu đầu tiên (Atomic Immutability Lock):**
  - Thao tác start đầu tiên trong lớp kiểm tra và cập nhật nguyên tử `weeklyChallenges.isLocked = true` và `firstAttemptAt = new Date()` (sử dụng `$set` có điều kiện trên MongoDB).
  - Sau khi bị khóa, giáo viên sở hữu lớp không thể sửa đổi câu hỏi, đáp án, hoặc xóa đề thi (`409 CHALLENGE_LOCKED`), đảm bảo tính công bằng tuyệt đối giữa các thí sinh (BR-07).
- **Lưu lựa chọn trước nộp với Optimistic Concurrency Control (OCC):**
  - Học sinh được phép thay đổi, cập nhật lựa chọn trước khi nộp chính thức (`PATCH /challenges/:id/attempt`).
  - Autosave truyền `revision: N`. Repository thực hiện cập nhật có điều kiện `findOneAndUpdate({ _id, status: 'in_progress', revision: clientRevision }, { $set: { answers, revision: clientRevision + 1 } })`.
  - Nếu xảy ra xung đột bản ghi (tab khác lưu trước hoặc retry cũ đến sau), server từ chối và trả về HTTP `409 Conflict` với mã lỗi `CHALLENGE_ATTEMPT_REVISION_CONFLICT` kèm `currentRevision` mới nhất để client đồng bộ lại, tuyệt đối không ghi đè dữ liệu mới bằng request cũ.
  - Kiểm tra tính hợp lệ của câu hỏi (`questionId` thuộc đề thi) và lựa chọn (`selectedIndex` nằm trong khoảng các options hợp lệ `0 <= idx < options.length`).
  - Từ chối lưu bài nếu đã quá hạn chót (`now > deadline`) với mã lỗi `CHALLENGE_DEADLINE_PASSED` (HTTP 400).
- **Bảo mật tuyệt đối bí mật đề thi (Data Secrecy):**
  - Mọi phản hồi trả về cho học sinh (`POST /start`, `GET /attempt`, `PATCH /attempt`) đều sử dụng `StudentAttemptDto`, loại bỏ hoàn toàn các trường bí mật chấm điểm: `correctIndex`, `isCorrect`, `score`, `rank`, `correctCount`, `explanation`.
- **Kiểm soát quyền hạn & Cửa sổ thời gian (Role & Window Authorization):**
  - Chỉ thành viên có trạng thái `approved` trong lớp mới được phép tham gia thử thách.
  - Giáo viên của lớp không được phép bắt đầu làm bài (`403 FORBIDDEN_CLASS_ACCESS`).
  - Người ngoài lớp, thành viên có trạng thái `pending` hoặc `revoked` bị chặn với `403 FORBIDDEN_CLASS_ACCESS`.
  - Bắt đầu trước giờ mở đề (`now < startAt`) hoặc sau hạn chót (`now > deadline`) bị từ chối với `400 CHALLENGE_NOT_STARTED` / `400 CHALLENGE_DEADLINE_PASSED`. Đề thi chưa xuất bản (`status !== 'published'`) bị từ chối với `400 CHALLENGE_NOT_PUBLISHED`.

---

## 2. Các File Đã Xây Dựng & Cập Nhật

1. **[`apps/api/src/challenges/challenge-attempts.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenge-attempts.repository.ts)** (Tạo mới):
   - Quản lý thao tác truy vấn và cập nhật collection `challengeAttempts`.
   - Các phương thức: `create`, `findById`, `findByChallengeAndUser`, `findByClassAndUser`, `countByChallenge`.
   - `saveAnswersWithRevision`: Cập nhật nguyên tử lựa chọn và tăng `revision` theo cơ chế OCC.
2. **[`apps/api/src/challenges/challenge-attempts.controller.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenge-attempts.controller.ts)** (Tạo mới):
   - Đăng ký các endpoints cho học sinh:
     - `POST /challenges/:id/start` (và alias `/classes/:classId/challenges/:id/start`).
     - `GET /challenges/:id/attempt` (và alias `/classes/:classId/challenges/:id/attempt`).
     - `PATCH /challenges/:id/attempt` (và alias `/classes/:classId/challenges/:id/attempt`).
   - Tự động gán HTTP 201 cho lượt bắt đầu mới và HTTP 200 cho lượt phục hồi (resume).
3. **[`apps/api/src/challenges/challenges.dto.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.dto.ts)** (Cập nhật):
   - Định nghĩa `SaveAnswerItemDto`, `SaveAnswersDto`.
   - Định nghĩa `StudentAttemptAnswerDto` và `StudentAttemptDto` với các trường công khai, bảo đảm không chứa dữ liệu đánh giá bí mật.
4. **[`apps/api/src/challenges/challenges.service.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.service.ts)** (Cập nhật):
   - Bổ sung `startChallenge`: Kiểm tra quyền lớp, kiểm tra cửa sổ thời gian, khóa đề thi nguyên tử trên MongoDB, tạo hoặc phục hồi attempt an toàn trước race condition E11000.
   - Bổ sung `getAttempt`: Kiểm tra quyền lớp, ánh xạ dữ liệu DTO an toàn không lộ đáp án.
   - Bổ sung `saveAnswers`: Kiểm tra hạn chót, kiểm tra tính hợp lệ của câu hỏi/lựa chọn, thực thi OCC revision update, ném lỗi 409 khi có conflict.
5. **[`apps/api/src/challenges/weekly-challenges.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/weekly-challenges.repository.ts)** (Cập nhật):
   - Bổ sung phương thức `lockIfFirstAttempt(id, timestamp)` để khóa đề thi nguyên tử khi có học sinh bắt đầu.
6. **[`apps/api/src/contract/http-contract.ts`](file:///C:/Projects/KaZhen/apps/api/src/contract/http-contract.ts)** (Cập nhật):
   - Nâng cấp Exception Filter để chuyển tiếp chuẩn xác các mã lỗi nghiệp vụ `CHALLENGE_*` và kèm theo thuộc tính `currentRevision` đối với lỗi 409 conflict.
7. **[`apps/web/app/challenges-api.ts`](file:///C:/Projects/KaZhen/apps/web/app/challenges-api.ts)** (Cập nhật):
   - Định nghĩa kiểu `StudentAttempt`, `StudentAttemptAnswer`.
   - Thêm bản dịch đa ngữ VI/EN cho các mã lỗi: `CHALLENGE_ATTEMPT_REVISION_CONFLICT`, `CHALLENGE_NOT_STARTED`, `CHALLENGE_DEADLINE_PASSED`, `CHALLENGE_ALREADY_SUBMITTED`, `CHALLENGE_INVALID_ANSWER_OPTION`...
   - Cung cấp các hàm API client: `startChallengeAttempt`, `fetchChallengeAttempt`, `saveChallengeAnswers`.
8. **[`apps/api/test/attempts-contract.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/attempts-contract.test.mjs)** (Tạo mới):
   - Suite kiểm thử HTTP contract cho quy trình start, resume, lock đề, OCC save, và kiểm tra data secrecy.
9. **[`apps/api/test/attempts-db.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/attempts-db.test.mjs)** (Tạo mới):
   - Suite kiểm thử tích hợp trên cụm MongoDB Atlas replica set thực tế: Kiểm chứng race condition start/start, khóa đề nguyên tử, và OCC save/save revision conflict.

---

## 3. Bằng Chứng Kiểm Thử & Xác Minh (Test Evidence)

### 3.1. Kiểm thử HTTP Contract (`attempts-contract.test.mjs`)
Chạy lệnh `node --test apps/api/test/attempts-contract.test.mjs`:
```text
▶ V2-P1-03 Challenge Attempts: Start/Resume, OCC Save, Lock Immutability & Secrecy
  ✔ 1. Membership status & time window validation for starting challenge (66.1112ms)
  ✔ 2. Starting first attempt atomically locks challenge and prevents teacher modifications (36.2295ms)
  ✔ 3. Reload or second device resumes existing attempt without resetting clock (12.5962ms)
  ✔ 4. Autosave choices with revision OCC and payload validation (24.6842ms)
  ✔ 5. Student responses strictly never leak secret evaluation fields before deadline (11.2271ms)
✔ V2-P1-03 Challenge Attempts: Start/Resume, OCC Save, Lock Immutability & Secrecy (414.1792ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2529.767
```
**Kết quả:** 6/6 bài kiểm thử hợp đồng đạt 100%.

### 3.2. Kiểm thử Tích hợp Live Atlas Replica Set (`attempts-db.test.mjs`)
Chạy lệnh `node --test apps/api/test/attempts-db.test.mjs` trực tiếp trên MongoDB Atlas thực tế:
```text
✔ V2-P1-03 Atlas live cluster: Start race, Atomic lock & OCC Save race (2638.9247ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3587.7736
```
**Nội dung xác minh thực tế:**
- **Start Race Condition:** Hai request xuất phát đồng thời từ cùng một học sinh trong cùng kỳ thi -> Compound unique index `{ challengeId: 1, userId: 1 }` chặn việc nhân bản dữ liệu; chỉ duy nhất 1 bản ghi `challengeAttempts` được tạo trên Atlas; cả 2 request đều nhận về cùng một `attemptId`.
- **Atomic Challenge Lock:** Ngay khi attempt được tạo, cờ `isLocked: true` và `firstAttemptAt` được ghi nhận trên Atlas. Thử nghiệm sửa đề từ phía giáo viên ngay sau đó bị Atlas từ chối với lỗi 409 `CHALLENGE_LOCKED`.
- **OCC Save Race Condition:** Hai thao tác lưu cùng xuất phát với `revision: 0` -> Thao tác đầu tiên thành công cập nhật lựa chọn và tăng `revision` lên 1; thao tác thứ hai bị từ chối với mã lỗi `CHALLENGE_ATTEMPT_REVISION_CONFLICT` và trả về `currentRevision: 1`.

### 3.3. Kiểm thử Hồi quy V2-P1-01 & Web Client
1. **Kiểm thử tác giả & xuất bản (`challenges-contract.test.mjs`):**
   ```text
   ✔ V2-P1-01 Weekly Challenges HTTP contract, authoring, schedule & privacy validation (441.5368ms)
   ℹ tests 11, pass 11, fail 0
   ```
2. **Kiểm thử Atlas cluster V2-P1-01 (`challenges-db.test.mjs`):**
   ```text
   ✔ V2-P1-01 Atlas live cluster Weekly Challenges schemas, indexes & concurrency race (2383.6711ms)
   ℹ tests 1, pass 1, fail 0
   ```
3. **Kiểm thử Web Client (`challenges-api.test.mjs`):**
   ```text
   ✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules (21.7104ms)
   ✔ formatChallengeError translates all domain error codes for VI and EN (0.2577ms)
   ✔ challenges API client sends proper headers, envelope unwrapping, and methods (31.1691ms)
   ℹ tests 3, pass 3, fail 0
   ```
4. **Kiểm thử Vòng học V1 (`practice-api.test.mjs`):**
   ```text
   ✔ student UI client preserves history pagination and reads saved completion/progress (33.3557ms)
   ℹ tests 1, pass 1, fail 0
   ```

### 3.4. Kiểm tra Kiểu TypeScript (`pnpm typecheck`)
Chạy lệnh `pnpm typecheck`:
```text
$ pnpm -r typecheck
apps/api typecheck$ tsc -p tsconfig.json --noEmit
apps/web typecheck$ next typegen && tsc --noEmit
apps/web typecheck: Generating route types...
apps/web typecheck: ✓ Types generated successfully
apps/web typecheck: Done
apps/api typecheck: Done
```
**Kết quả:** 0 lỗi TypeScript trên cả hai ứng dụng `apps/api` và `apps/web`.

### 3.5. Kiểm tra Đóng gói Production (`pnpm build`)
Chạy lệnh `pnpm build`:
```text
$ pnpm -r build
apps/api build$ tsc -p tsconfig.json
apps/web build$ next build
apps/web build: ▲ Next.js 16.3.6 (Turbopack)
apps/web build: ✓ Compiled successfully in 2.2s
apps/web build:   Running TypeScript ...
apps/api build: Done
apps/web build:   Finished TypeScript in 5.9s ...
apps/web build:   Collecting page data using 3 workers ...
apps/web build: ✓ Generating static pages using 3 workers (4/4) in 208ms
apps/web build: Done
```
**Kết quả:** Build thành công 100%.

---

## 4. Ma Trận Đối Chiếu Tiêu Chí Nghiệm Thu (Acceptance Criteria)

| Tiêu chí từ Kanban & PRD | Hiện trạng triển khai | Bằng chứng |
| :--- | :--- | :--- |
| **BR-04, BR-07: Đúng 1 lượt thi duy nhất** | Compound unique index `{ challengeId: 1, userId: 1 }` trên Atlas chặn tạo lượt hai; race E11000 được bắt và trả về bản ghi duy nhất. | Test `attempts-contract.test.mjs` #1, test `attempts-db.test.mjs` |
| **BR-07, AC-07: Resume giữ nguyên clock** | Gọi lại `POST /start` hoặc `GET /attempt` trả về `startedAt` ban đầu, không reset đồng hồ, thời gian tính cả mất mạng. | Test `attempts-contract.test.mjs` #3 |
| **BR-07: Khóa đề nguyên tử sau lượt đầu** | Khi start lượt đầu tiên, server ghi `isLocked: true` và `firstAttemptAt`. Giáo viên bị chặn sửa đề (`409 CHALLENGE_LOCKED`). | Test `attempts-contract.test.mjs` #2, test `attempts-db.test.mjs` |
| **AC-07: Sửa lựa chọn với OCC** | Học sinh cập nhật câu trả lời nhiều lần trước nộp; kiểm tra `revision: N` chặn overwrite từ request cũ với HTTP 409 conflict. | Test `attempts-contract.test.mjs` #4, test `attempts-db.test.mjs` |
| **BR-08, AC-07: Tuyệt đối không lộ đáp án** | DTO trả về cho học sinh chỉ gồm thông tin phiên làm bài; các trường chấm bí mật không tồn tại trong payload. | Test `attempts-contract.test.mjs` #5 |
| **BR-04: Phân quyền thành viên lớp** | Chỉ approved student của lớp được start/save/get; stranger/teacher/pending/revoked bị từ chối với 403. | Test `attempts-contract.test.mjs` #1 |

---

## 5. Kết Luận & Bàn Giao

- Ticket `V2-P1-03` đã hoàn thành toàn bộ yêu cầu, vượt qua tất cả các bài test kiểm thử tự động, tích hợp MongoDB Atlas thực tế, kiểm tra kiểu typecheck và đóng gói build.
- Ticket tiếp theo `V2-P1-04` ("Nộp, chấm bộ cuối và thưởng trong transaction") đã có đầy đủ điều kiện để chuyển sang trạng thái **Ready**.
