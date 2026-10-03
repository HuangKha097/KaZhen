# Báo Cáo Nghiệm Thu Ticket V2-P1-04

**Ngày thực hiện:** 2026-10-03  
**Phiên bản:** V2 Phase 1 — Weekly Challenge & Leaderboard  
**Ticket:** `V2-P1-04` — Nộp, chấm bộ cuối và thưởng trong transaction  
**Trạng thái nghiệm thu:** **Hoàn thành (Done)**

---

## 1. Mục Tiêu & Phạm Vi Triển Khai

Thực hiện trọn vẹn yêu cầu của ticket `V2-P1-04` theo `docs/kanban-v2.md`, `docs/prd.md` (BR-01, BR-02, BR-03, BR-06, BR-07, BR-08, AC-05, AC-06, AC-07, AC-10) và `docs/plan.md` (§10.4, §10.5, §10.6):
- **Kiểm tra tính hoàn chỉnh & điều kiện nộp bài (Validation & Authorization):**
  - Bắt buộc trả lời đủ 100% câu hỏi trong đề thi (`CHALLENGE_INCOMPLETE_SUBMISSION`, HTTP 400).
  - Kiểm tra câu hỏi thuộc đề thi (`CHALLENGE_INVALID_QUESTION_ID`, HTTP 400) và lựa chọn hợp lệ (`CHALLENGE_INVALID_SELECTED_INDEX`, HTTP 400).
  - Kiểm tra quyền truy cập: Thành viên phải có trạng thái `approved` trong lớp tại thời điểm nộp (`lockApprovedForSubmit` đảm bảo không bị revoke đồng thời); giáo viên của lớp không thể nộp bài (`TEACHER_CANNOT_ATTEMPT`, HTTP 403); người ngoài lớp bị từ chối (`FORBIDDEN_CLASS_ACCESS`, HTTP 403).
  - Kiểm tra trạng thái lượt thi: Phải có attempt hợp lệ đang ở trạng thái `in_progress` (`CHALLENGE_ATTEMPT_NOT_FOUND`, HTTP 404; `CHALLENGE_ATTEMPT_EXPIRED`, HTTP 400).
- **Ranh giới thời gian server-authoritative (Clock & Deadline Enforcement):**
  - Mọi mốc thời gian đều căn cứ vào đồng hồ máy chủ (server UTC / Asia/Ho_Chi_Minh).
  - Nộp trước giờ mở đề: Từ chối với `CHALLENGE_NOT_STARTED` (HTTP 400).
  - Nộp trước deadline (`deadline - 1ms`): Hợp lệ, chấm điểm và thưởng 10 XP.
  - Đúng thời điểm deadline (`now === deadline`) hoặc sau deadline (`now === deadline + 1ms`): Từ chối với `CHALLENGE_DEADLINE_PASSED` (HTTP 400) theo đúng BR-07 ("Đúng thời điểm hết hạn đã không còn nhận nộp").
  - Hết hạn mà chưa nộp hợp lệ: Không có điểm/hạng/XP, không mở lượt thứ hai và không tự động nộp.
- **Chấm điểm bộ câu trả lời cuối cùng (Final Answers & Scoring):**
  - Hợp nhất lựa chọn đã lưu tạm trước đó với danh sách nộp bổ sung để tạo bộ câu trả lời hoàn chỉnh cuối cùng.
  - Chấm điểm chuẩn xác theo tỷ lệ: $\text{score} = 100 \times \text{correctCount} / \text{totalQuestions}$.
  - Xác minh trường hợp kiểm thử tiêu chuẩn: 17/20 câu đúng cho ra điểm số chính xác $85.00$.
- **Giao dịch nguyên tử MongoDB Atlas Session (`withTransaction`):**
  - Cập nhật bản ghi `challengeAttempts`: Ghi nhận `status: 'submitted'`, `submittedAt`, `durationSeconds` (tính từ `startedAt` đến `submittedAt`, bao gồm cả thời gian mất mạng theo BR-07), `score`, `correctCount`, `answers`, `operationKey`, `clientFingerprint`.
  - Ghi nhận `xpEvents`: Tạo bản ghi thưởng 10 XP với `type: 'challenge_completion'` (BR-02).
  - Ghi nhận `dailyActivities`: Kích hoạt streak theo múi giờ `Asia/Ho_Chi_Minh` (UTC+7) (BR-03).
  - Nếu bất kỳ thao tác nào gặp sự cố (ví dụ lỗi mạng hoặc ghi streak lỗi), toàn bộ giao dịch bị rollback hoàn toàn, không để lại bản ghi dở dang hay cộng thưởng sai.
- **Bảo vệ chống gửi lại trùng lặp (Idempotent Submit Replay Protection):**
  - Hỗ trợ client retry an toàn qua `operationKey`.
  - Khi gửi lại với cùng `operationKey`: Server trả về ngay kết quả đã nộp trước đó với HTTP 200, mốc `submittedAt` cũ được bảo toàn, delta XP = 0 (không cộng trùng thưởng) kể cả khi retry diễn ra sau hạn deadline.
  - Khi gửi lại với `operationKey` khác: Server từ chối với HTTP 409 `CHALLENGE_ALREADY_SUBMITTED`.
- **Bảo mật dữ liệu tuyệt đối trước hạn công bố (Strict Response Secrecy):**
  - DTO trả về cho học sinh (`SubmitChallengeResponseDto`) chỉ chứa: `status: 'submitted'`, `attemptId`, `challengeId`, `submittedAt`, `publishAt` (thời điểm hết hạn công bố), và `reward` (`xpAwarded`, `isNewReward`, `streakActive`).
  - Tuyệt đối không để lộ `score`, `rank`, `correctCount`, `correctIndex`, `answers` hay `explanation` trước hạn deadline dưới bất kỳ hình thức nào.

---

## 2. Các File Đã Xây Dựng & Cập Nhật

1. **[`apps/api/src/challenges/challenges.service.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.service.ts)**:
   - Triển khai phương thức `submitChallenge`: Xử lý nộp bài trong MongoDB Transaction session (`withTransaction`), kiểm tra quyền thành viên, kiểm tra hạn chót server, chấm bộ câu trả lời cuối, ghi nhận attempt, XP ledger và streak activity.
2. **[`apps/api/src/challenges/challenge-attempts.controller.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenge-attempts.controller.ts)**:
   - Đăng ký route học sinh nộp bài: `POST /challenges/:id/submit`.
3. **[`apps/api/src/challenges/challenges.controller.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.controller.ts)**:
   - Đăng ký alias route: `POST /classes/:classId/challenges/:id/submit`.
4. **[`apps/api/src/challenges/challenges.dto.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.dto.ts)**:
   - Định nghĩa `SubmitChallengeDto`, `SubmitChallengeRewardDto`, `SubmitChallengeResponseDto`.
5. **[`apps/web/app/challenges-api.ts`](file:///C:/Projects/KaZhen/apps/web/app/challenges-api.ts)**:
   - Cung cấp hàm `submitChallengeAttempt` cho client web; dịch đa ngữ VI/EN toàn bộ mã lỗi nộp bài.
6. **[`apps/web/test/challenges-api.test.mjs`](file:///C:/Projects/KaZhen/apps/web/test/challenges-api.test.mjs)**:
   - Bổ sung kiểm thử cho `submitChallengeAttempt` và ma trận dịch mã lỗi nộp bài.
7. **[`apps/api/test/submission-contract.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/submission-contract.test.mjs)**:
   - Suite kiểm thử HTTP contract cho quy trình phân quyền, kiểm tra đầy đủ câu hỏi, chấm điểm 17/20 = 85.00, bảo mật DTO, replay delta XP = 0, ranh giới deadline `-1ms`, đúng hạn, `+1ms`.
8. **[`apps/api/test/submission-db.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/submission-db.test.mjs)**:
   - Suite kiểm thử tích hợp trên cụm MongoDB Atlas replica set thực tế: Giao dịch nộp bài, replay sau hạn, rollback khi streak lỗi, race condition submit đồng thời, revoke quyền trước submit, và từ chối sau hạn.
9. **[`apps/api/package.json`](file:///C:/Projects/KaZhen/apps/api/package.json)**:
   - Thêm npm scripts `test:attempts`, `test:attempts-db`, `test:submission`, `test:submission-db`.

---

## 3. Bằng Chứng Kiểm Thử & Xác Minh (Test Evidence)

### 3.1. Kiểm thử HTTP Contract Nộp Bài (`pnpm --filter @kazhen/api test:submission`)
```text
$ node --test test/submission-contract.test.mjs
▶ V2-P1-04 Challenge Submissions: Grading, Transaction Rewards, Clock Boundaries & Secrecy
  ✔ 1. Role & membership authorization on submission (75.3192ms)
  ✔ 2. Completeness validation: 100% of questions must be answered (28.5944ms)
  ✔ 3. Grading 17/20 = 85.00, sửa trước nộp tính bộ cuối & response secrecy (20.3525ms)
  ✔ 4. Idempotent replay: delta XP = 10 then 0, same operationKey succeeds (14.6869ms)
  ✔ 5. save/submit and sửa đề/submit protections (17.1797ms)
  ✔ 6. Deadline boundaries: deadline - 1ms, đúng hạn, deadline + 1ms (3.4474ms)
✔ V2-P1-04 Challenge Submissions: Grading, Transaction Rewards, Clock Boundaries & Secrecy (533.6753ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
```

### 3.2. Kiểm thử Tích hợp Live Atlas Replica Set (`pnpm --filter @kazhen/api test:submission-db`)
Chạy trực tiếp trên cụm MongoDB Atlas replica set thực tế:
```text
$ node --test test/submission-db.test.mjs
✔ V2-P1-04 Atlas transaction: submit, replay, rollback and races (9146.8054ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
```
**Nội dung xác minh thực tế trên Atlas:**
- **Atomic Submit & Grading:** Học sinh nộp bài với 17/20 câu đúng -> Điểm số lưu trên Atlas chính xác là `85` (`85.00`); XP event tạo với 10 XP; Daily activity ghi nhận ngày hiện tại. Phản hồi DTO tuyệt đối không chứa `score`.
- **Replay Protection:** Gửi lại lượt nộp với cùng `operationKey` sau hạn deadline -> Trả về kết quả đã nộp với HTTP 200, `xpAwarded = 0`, thời điểm `submittedAt` không thay đổi. Gửi lại với `operationKey` khác -> Bị Atlas từ chối với HTTP 409 `CHALLENGE_ALREADY_SUBMITTED`.
- **Transaction Rollback:** Cố ý tiêm lỗi ở bước ghi daily activity -> Giao dịch bị hủy hoàn toàn; trạng thái attempt trên Atlas vẫn giữ nguyên `in_progress`, số bản ghi XP = 0, số bản ghi Activity = 0; học sinh có thể nộp lại thành công sau đó.
- **Race Condition Submit/Submit:** Hai request nộp cùng lúc với cùng `operationKey` -> Atlas xử lý an toàn: một request hoàn tất nộp (nhận 10 XP), request còn lại được trả về trạng thái replay (nhận 0 XP); tổng XP ghi nhận trên DB chỉ là 10.
- **Revoke/Submit:** Thành viên bị giáo viên thu hồi quyền (`revoked`) trong khi đang làm bài -> Request nộp bài bị chặn ngay tại transaction với HTTP 403 `FORBIDDEN_CLASS_ACCESS`.
- **Deadline Enforcement:** Thí sinh chưa nộp gửi bài vào đúng thời điểm deadline (`deadline`) hoặc sau deadline (`deadline + 1ms`) -> Bị từ chối với HTTP 400 `CHALLENGE_DEADLINE_PASSED`; attempt vẫn ở trạng thái `in_progress`, không được nhận điểm hay XP.

### 3.3. Kiểm thử Hồi quy Các Hợp Đồng V2 & V1
1. **Kiểm thử Start/Resume/OCC V2-P1-03 (`pnpm --filter @kazhen/api test:attempts`):**
   `pass 6, fail 0`
2. **Kiểm thử Atlas Cluster V2-P1-03 (`pnpm --filter @kazhen/api test:attempts-db`):**
   `pass 1, fail 0`
3. **Kiểm thử Soạn & Xuất bản Đề V2-P1-01 (`pnpm --filter @kazhen/api test:challenges`):**
   `pass 11, fail 0`
4. **Kiểm thử Atlas Cluster V2-P1-01 (`pnpm --filter @kazhen/api test:challenges-db`):**
   `pass 1, fail 0`
5. **Kiểm thử Web Client (`node --test apps/web/test/challenges-api.test.mjs`):**
   `pass 3, fail 0`
6. **Kiểm thử Hồi quy Vòng học V1 (`test:practice` & `test:scoring`):**
   - Practice contract: `pass 24, fail 0`
   - Scoring contract: `pass 10, fail 0`

### 3.4. Kiểm tra Toàn Vẹn Workspace
- **TypeScript Typecheck (`pnpm -r typecheck`):** 0 lỗi trên toàn bộ workspace (`apps/api` và `apps/web`).
- **Production Build (`pnpm -r build`):** Biên dịch thành công 100% cả API server và Web Next.js Turbopack.

---

## 4. Ma Trận Đối Chiếu Tiêu Chí Nghiệm Thu (Acceptance Criteria)

| Tiêu chí từ Kanban & PRD | Hiện trạng triển khai | Bằng chứng |
| :--- | :--- | :--- |
| **BR-01: Chấm điểm 100% chuẩn xác** | 17/20 câu đúng ghi nhận điểm số chính xác $85.00$ trên database. | Test `submission-contract` #3, Test `submission-db` |
| **BR-02, AC-05, AC-07: Thưởng 10 XP đúng 1 lần** | Nộp hợp lệ nhận 10 XP; replay với cùng `operationKey` trả về delta XP = 0. | Test `submission-contract` #3/#4, Test `submission-db` |
| **BR-03, AC-06: Kích hoạt streak ngày Việt Nam** | `streakService.recordDailyActivity` ghi nhận theo múi giờ `Asia/Ho_Chi_Minh` trong cùng transaction. | Test `submission-contract` #3, Test `submission-db` |
| **BR-06, AC-10: Rollback không để thưởng dở dang** | Giao dịch MongoDB Session bảo đảm atomic commit/rollback: lỗi streak không tạo XP hay đổi status. | Test `submission-db` (rollback scenario) |
| **BR-07: Bắt buộc trả lời 100% câu hỏi** | Thiếu câu trả lời bị từ chối HTTP 400 `CHALLENGE_INCOMPLETE_SUBMISSION`. | Test `submission-contract` #2 |
| **BR-07: Ranh giới deadline máy chủ** | Deadline - 1ms nộp thành công; đúng deadline và deadline + 1ms bị từ chối HTTP 400 `CHALLENGE_DEADLINE_PASSED`. | Test `submission-contract` #6, Test `submission-db` |
| **BR-08, AC-07: Tuyệt đối không lộ đáp án/điểm** | DTO phản hồi nộp bài không chứa `score`, `rank`, `correctCount`, `explanation`. | Test `submission-contract` #3 |
| **BR-04: Quyền thành viên lớp** | Bị revoke quyền trong khi làm bị chặn nộp HTTP 403 `FORBIDDEN_CLASS_ACCESS`. | Test `submission-contract` #1, Test `submission-db` |

---

## 5. Kết Luận & Đánh Giá Exit Gate Phase 1

- Ticket `V2-P1-04` đã hoàn thành 100% các tiêu chí yêu cầu.
- **Đánh giá Exit Gate Phase 1:**
  - 4/4 ticket của Phase 1 (`V2-P1-01`, `V2-P1-02`, `V2-P1-03`, `V2-P1-04`) đã **Done**.
  - Kiểm thử trên cụm MongoDB Atlas replica set thực tế đã chứng minh đầy đủ: Khóa đề nguyên tử, đúng 1 lượt thi duy nhất, sửa trước nộp tính bộ cuối, ranh giới deadline chặt chẽ, bảo mật kết quả trước hạn công bố, và thưởng 10 XP đúng 1 lần trong transaction.
  - **Exit Gate Phase 1 ĐẠT.**
- Ticket tiếp theo sẵn sàng triển khai khi được giao: `V2-P2-01` ("API công bố kết quả và xếp hạng lớp").
