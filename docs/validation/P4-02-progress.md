# Báo cáo Nghiệm thu Ticket P4-02

- **Ticket:** P4-02
- **Phạm vi:** Completion transaction: đủ đơn vị → score/completed → một XP event 10 → daily activity/protection.
- **Trạng thái:** **Done**
- **Quy tắc nghiệp vụ đối chiếu:** BR-01, BR-02, BR-06, AC-05, FR-09.
- **Bằng chứng DB Atlas:** [P4-02-db-evidence.json](./P4-02-db-evidence.json)

---

## 1. Mục tiêu và Điều kiện Hoàn thành

Theo [kanban.md](../kanban.md), [prd.md](../prd.md) và [plan.md](../plan.md):
- **Completion Transaction (Nguyên tử đa tài liệu):**
  - Kiểm tra quyền sở hữu (`attempt.userId === requestingUserId`).
  - Kiểm tra đủ câu/đơn vị (`answeredUnits.length >= totalUnits`, `totalUnits > 0`). Nếu chưa đủ, trả về 400 Bad Request, không đánh dấu completed và không thưởng XP.
  - Chấm điểm từ đáp án đầu tiên (`firstAnswer`) của từng đơn vị theo BR-01 trên thang điểm 100.
  - Thực thi trong MongoDB Multi-Document Transaction:
    1. Cập nhật `PracticeAttempt`: `status = "completed"`, `score`, `completedAt`, `completionOperationKey`, `completionFingerprint`.
    2. Ghi một bản ghi vào `xpEvents`: `{ userId, attemptId, eventType: "practice_completion", amount: 10, createdAt }`.
    3. Ghi nhận `dailyActivity` qua `StreakService` theo ngày Việt Nam (Asia/Ho_Chi_Minh).
- **Quy tắc XP & Idempotency (BR-02, BR-06, AC-05):**
  - Mỗi lượt luyện hoàn thành hợp lệ nhận 10 XP.
  - Lượt mới nhận 10 XP kể cả lượt lặp lại cùng bài học/game; không giới hạn số lượt trong ngày.
  - Gọi lại/mở lại cùng lượt đã hoàn thành: không nhận XP lần hai (`xpAwarded: 0`).
  - Replay với cùng `operationKey` + cùng attempt: trả về kết quả cũ đã lưu.
  - Replay với cùng `operationKey` nhưng khác attempt: trả về 409 Conflict (`OPERATION_KEY_CONFLICT`).
  - Lỗi / Rollback: toàn bộ transaction bị hủy bỏ, không đánh dấu completed và không thưởng một phần.
  - Race condition: các request đồng thời trên cùng attempt không bao giờ tạo trùng lặp XP event nhờ unique compound index `{ userId: 1, attemptId: 1, eventType: 1 }`.

---

## 2. Các thành phần đã triển khai

### 2.1. Schemas & Unique Compound Indexes
- File: [`apps/api/src/progress/schemas/xp-event.schema.ts`](../../apps/api/src/progress/schemas/xp-event.schema.ts)
  - Collection: `xpEvents`
  - Fields: `userId`, `attemptId`, `eventType` ("practice_completion"), `amount` (10), `createdAt`.
  - Unique compound index: `{ userId: 1, attemptId: 1, eventType: 1 }` (ngăn chặn duplicate XP ở tầng DB).
- File: [`apps/api/src/practice/schemas/practice-attempt.schema.ts`](../../apps/api/src/practice/schemas/practice-attempt.schema.ts)
  - Bổ sung fields: `completionOperationKey` (string | null), `completionFingerprint` (string | null).
  - Partial unique index: `{ userId: 1, completionOperationKey: 1 }` (với partialFilterExpression kiểm tra string).

### 2.2. Repositories
- File: [`apps/api/src/progress/xp-events.repository.ts`](../../apps/api/src/progress/xp-events.repository.ts)
  - `recordEvent(userId, attemptId, eventType, amount, session)`: Idempotent với session transaction, xử lý lỗi E11000.
  - `getUserTotalXp(userId, session)`: Tính tổng XP tích lũy từ ledger bất biến bằng aggregation.
  - `findByUserAndAttempt`, `findByUser`, `deleteByUser`.
- File: [`apps/api/src/practice/practice-attempts.repository.ts`](../../apps/api/src/practice/practice-attempts.repository.ts)
  - Bổ sung: `findByCompletionOperationKey(userId, completionOperationKey, session)`.

### 2.3. Completion Transaction trong PracticeService
- File: [`apps/api/src/practice/practice.service.ts`](../../apps/api/src/practice/practice.service.ts)
  - Triển khai `completeAttempt(userId, attemptId, dto: CompleteAttemptDto)`:
    - Xác thực quyền sở hữu và kiểm tra trạng thái chưa đủ câu (`INCOMPLETE_ATTEMPT` -> 400).
    - Kiểm tra replay theo `completionOperationKey` (xử lý 409 khi conflict attempt).
    - Chạy MongoDB multi-document transaction với `connection.startSession()` và `session.withTransaction(...)`.
    - Cập nhật attempt -> tạo XP event 10 XP -> ghi nhận daily activity.
    - Trả về payload hoàn thành gồm: `attempt`, `score`, `scoreFormatted`, `xpAwarded`, `totalXp`, `isNewCompletion`, `isReplay`, `progress`.

### 2.4. REST Controller & DTO
- File: [`apps/api/src/practice/practice.dto.ts`](../../apps/api/src/practice/practice.dto.ts): Bổ sung `CompleteAttemptDto` (`operationKey: string`).
- File: [`apps/api/src/practice/practice.controller.ts`](../../apps/api/src/practice/practice.controller.ts):
  - Endpoint: `POST /api/v1/practice-attempts/:attemptId/complete`.
  - Bảo vệ bởi `AuthGuard`, `RolesGuard`, gắn tag Swagger và OpenAPI types.
- File: [`apps/api/src/practice/practice.module.ts`](../../apps/api/src/practice/practice.module.ts): Import `ProgressModule`.

### 2.5. Web Client Helper
- File: [`apps/web/app/practice-api.ts`](../../apps/web/app/practice-api.ts):
  - Định nghĩa interface `CompleteAttemptResponse`.
  - Cung cấp hàm `completePracticeAttempt(token, attemptId, operationKey?)`.

---

## 3. Bằng chứng Kiểm thử & Xác minh

### 3.1. Unit & Contract Tests (`completion-contract.test.mjs`)
Chạy lệnh: `node --test apps/api/test/completion-contract.test.mjs`
- **Kết quả:** 9/9 test cases PASS 100%.
  1. `POST /complete` từ chối unauthenticated (401).
  2. `POST /complete` từ chối non-owner student (403).
  3. `POST /complete` từ chối attempt chưa trả lời đủ câu (400 Bad Request, không đổi status, không cấp XP).
  4. `POST /complete` hoàn thành attempt đủ câu, tính điểm chuẩn xác (100.00), cấp đúng 10 XP (`totalXp = 10`).
  5. Replay với cùng `operationKey` trả về kết quả cũ, `xpAwarded: 0`.
  6. Replay với cùng `operationKey` cho attempt khác trả về 409 Conflict (`OPERATION_KEY_CONFLICT`).
  7. Gọi complete trên attempt đã hoàn thành với key mới không cấp XP lần 2 (`xpAwarded: 0`).
  8. Lượt luyện mới (thử lại bài học) nhận thêm 10 XP (`totalXp = 20`, BR-02).

### 3.2. MongoDB Atlas Live Cluster Probe (`completion-db.test.mjs`)
Chạy lệnh: `node --test apps/api/test/completion-db.test.mjs`
- **Kết quả:** 1/1 test suite PASS 100% trên cluster MongoDB Atlas live.
- **File bằng chứng:** [`docs/validation/P4-02-db-evidence.json`](./P4-02-db-evidence.json)
  - *Index verification:* Sync và xác nhận unique compound index `{ userId: 1, attemptId: 1, eventType: 1 }` trên `xpEvents`.
  - *Atomic completion transaction:* Hoàn thành attempt 1 -> lưu điểm 50.00, ghi 10 XP vào `xpEvents`, ghi `dailyActivities`, tổng XP = 10.
  - *Repeat practice:* Hoàn thành attempt 2 trên cùng bài học -> lưu điểm 100.00, ghi thêm 10 XP vào `xpEvents`, tổng XP = 20.
  - *Replay & idempotency:* Replay attempt 1 -> `xpAwarded: 0`, tổng XP vẫn là 20; gọi lại với key mới trên attempt đã xong -> `xpAwarded: 0`.
  - *Rollback integrity:* Ép lỗi/abort trong transaction -> attempt 3 vẫn giữ `status: "in_progress"`, `completedAt: null`, và `xpEvents` hoàn toàn không có bản ghi nào (không completed hoặc thưởng một phần).
  - *Race condition:* Hai request complete đồng thời trên cùng 1 attempt -> chỉ duy nhất 1 XP event được ghi vào database.

### 3.3. Hồi quy & Biên dịch toàn workspace
- `pnpm --filter @kazhen/api build` -> `tsc` exit code 0.
- `pnpm --filter @kazhen/web build` -> Next.js 16 build thành công 100%.
- Full regression tests Phase 3 & Phase 4 (P3-01, P3-02, P3-04, P4-01): **53/53 tests PASS**.

---

## 4. Bàn giao cho Ticket Tiếp theo (P4-03)

Ticket **P4-03** ("Kết quả, lịch sử, XP/streak và hành động luyện lại trong UI học sinh"):
- Endpoint `POST /api/v1/practice-attempts/:attemptId/complete` và hàm client `completePracticeAttempt` đã sẵn sàng để tích hợp vào giao diện hoàn thành bài luyện/game của học sinh.
- Điểm số thang 100, số XP nhận được (`xpAwarded: 10`), tổng XP lũy kế (`totalXp`), và streak metrics từ `GET /api/v1/me/progress` đã sẵn sàng hiển thị trên UI.
