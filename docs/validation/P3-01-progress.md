# Báo cáo tiến độ & nghiệm thu P3-01

## 1. Thông tin ticket

- **Mã ticket:** P3-01
- **Tên ticket:** Attempt/answer schemas và API start/answer/read; snapshot version, ownership, operation keys.
- **Trạng thái:** Done
- **Phụ thuộc:** Không (P2-01 → P2-06 đã hoàn thành; Exit gate Phase 2 đã ĐẠT)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 3), `docs/prd.md` (FR-04, FR-09, BR-01, BR-04, BR-05, BR-06), `docs/plan.md` (§2 REST API, §4 Schema, §9 Lộ trình).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` (BR-01, BR-06) và `plan.md`:
1. **Attempt/Answer Schemas:**
   - Schema `practiceAttempts`: Lưu trữ `userId`, `activityId`, `lessonId`, `lessonVersionId`, `version`, `creationKey`, `requestFingerprint`, `status`, `score`, `completedAt`.
   - Schema `practiceAnswers`: Lưu trữ `attemptId`, `unitId`, `firstAnswer`, `isCorrect`, `acceptedAt`, `operationKey`, `requestFingerprint`.
   - Thiết lập chỉ mục duy nhất (unique indexes) thực tế trên MongoDB Atlas:
     - `practiceAttempts`: Unique compound `(userId, creationKey)` và query index `(userId, createdAt, _id)`.
     - `practiceAnswers`: Unique compound `(attemptId, unitId)` để khóa cứng câu trả lời đầu tiên ở cấp độ database, và `(attemptId, operationKey)` để chống xử lý lặp.
2. **Snapshot Version & Phân quyền (Ownership & Scope):**
   - Khi bắt đầu lượt luyện tập (`POST /practice-attempts`), gắn chặt lượt luyện với phiên bản xuất bản hiện tại (`lessonVersionId`, `version`) của hoạt động.
   - Ngăn chặn bắt đầu lượt luyện tập trên bài học đã lưu trữ (`status: "archived"`, BR-05).
   - Ngăn chặn bắt đầu lượt luyện tập trên bản nháp đối với học sinh/khách (`status: "draft"`, AC-03).
   - Kiểm tra quyền truy cập lớp học (BR-04): Bài học phạm vi lớp (`scope: "class"`) chỉ cho phép thành viên đã được duyệt (`approved`) bắt đầu luyện tập; từ chối thành viên ngoài lớp/chờ duyệt với HTTP 403 Forbidden.
   - Bảo vệ quyền sở hữu lượt luyện (BR-06): Chỉ người tạo lượt mới được nộp câu trả lời hoặc đọc dữ liệu lượt luyện (HTTP 403 Forbidden đối với người khác).
3. **Khóa câu trả lời đầu tiên (BR-01 First-Answer Locking):**
   - Đơn vị chấm ghi nhận `firstAnswer` từ lần nộp đầu tiên.
   - Thao tác gửi lại câu trả lời hoặc sửa sau feedback (với operation key mới) không bao giờ ghi đè `firstAnswer` trong cơ sở dữ liệu (`isFirstAnswer: false`).
4. **Idempotency & Operation Keys (BR-06):**
   - Thao tác bắt đầu lượt (`startAttempt`) hoặc nộp câu (`submitAnswer`) gửi kèm `operationKey`.
   - Gửi lại cùng `operationKey` và cùng nội dung (payload) trả về kết quả đã lưu mà không tạo bản ghi mới.
   - Gửi lại cùng `operationKey` nhưng khác payload bị từ chối với HTTP 409 Conflict.
   - Concurrency race protection: Các request đồng thời cạnh tranh cùng key hoặc cùng đơn vị câu hỏi được bảo vệ an toàn bởi unique compound index của MongoDB Atlas (chỉ 1 transaction thành công, các transaction trùng lặp bị chặn với mã E11000).
5. **Đọc lại lượt để tải lại/tiếp tục (BR-06 Reload & Resume):**
   - `GET /practice-attempts/:attemptId` trả về thông tin tiến trình thực tế: tổng số đơn vị câu hỏi (`totalUnits`), số đơn vị đã trả lời (`answeredUnits`), trạng thái hoàn thành đơn vị (`isComplete`), và danh sách các câu đã trả lời.
   - Bảo mật đáp án: Chỉ hiển thị đáp án đúng (`correctAnswer`) và giải thích (`explanation`) cho các câu hỏi mà học sinh đã nộp câu trả lời; các câu chưa trả lời được ẩn đáp án để đảm bảo tính khách quan.

---

## 3. Các thành phần đã triển khai

### 3.1. Schemas & Mongoose Models (`apps/api/src/practice/schemas/`)
- [`PracticeAttempt`](file:///C:/Projects/KaZhen/apps/api/src/practice/schemas/practice-attempt.schema.ts):
  - Định nghĩa thực thể Mongoose trong collection `practiceattempts`.
  - Thiết lập unique index `{ userId: 1, creationKey: 1 }`, index `{ userId: 1, createdAt: -1, _id: -1 }`, và `{ activityId: 1, userId: 1 }`.
- [`PracticeAnswer`](file:///C:/Projects/KaZhen/apps/api/src/practice/schemas/practice-answer.schema.ts):
  - Định nghĩa thực thể Mongoose trong collection `practiceanswers`.
  - Thiết lập unique index `{ attemptId: 1, unitId: 1 }` (bảo vệ BR-01), `{ attemptId: 1, operationKey: 1 }`, và `{ attemptId: 1 }`.

### 3.2. Repositories (`apps/api/src/practice/`)
- [`PracticeAttemptsRepository`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice-attempts.repository.ts):
  - `create`, `findById`, `findByCreationKey`, `findByUserId`, `update`.
- [`PracticeAnswersRepository`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice-answers.repository.ts):
  - `create`, `findByAttemptId`, `findByUnit`, `findByOperationKey`.

### 3.3. DTOs & Validation Pipes (`apps/api/src/practice/practice.dto.ts`)
- [`StartAttemptDto`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice.dto.ts): `activityId` (24-char ObjectId), `operationKey` (1-128 ký tự an toàn), `version` (tùy chọn, số nguyên dương $\ge 1$).
- [`SubmitAnswerDto`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice.dto.ts): `unitId` (chuỗi ký tự không rỗng), `answer` (chuỗi ký tự không rỗng), `operationKey`.
- [`AttemptParamDto`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice.dto.ts): `attemptId` (24-char ObjectId).

### 3.4. Dịch vụ Nghiệp vụ (`apps/api/src/practice/practice.service.ts`)
- `startAttempt`:
  - Kiểm tra tính hợp lệ của hoạt động, bài học, và phiên bản bài học.
  - Chặn bài học đã lưu trữ (400 Bad Request, BR-05).
  - Chặn bài nháp đối với học sinh/khách (404 Not Found, AC-03).
  - Kiểm tra phân quyền lớp học qua `ClassesService.canAccessClassContent` (403 Forbidden, BR-04).
  - Chống trùng lặp và xung đột payload thông qua `operationFingerprint` và `replayOperation`.
  - Bắt lỗi E11000 khi xảy ra race condition trên database để replay an toàn.
- `submitAnswer`:
  - Xác thực quyền sở hữu lượt luyện (403 Forbidden nếu không phải chủ sở hữu).
  - Kiểm tra trạng thái lượt luyện (`status === "in_progress"`).
  - Kiểm tra đơn vị câu hỏi thuộc hoạt động (`unitId`).
  - Kiểm tra replay idempotent theo `operationKey`.
  - Khóa câu trả lời đầu tiên: Nếu đơn vị câu hỏi đã được trả lời, trả về bản ghi `firstAnswer` ban đầu với `isFirstAnswer: false` mà không cập nhật cơ sở dữ liệu (BR-01).
  - Nếu chưa trả lời: Chấm điểm đối chiếu với `unit.correctAnswer`, tạo bản ghi câu trả lời đầu tiên với `isFirstAnswer: true`.
  - Bắt lỗi E11000 xử lý xung đột đồng thời an toàn.
- `getAttempt`:
  - Xác thực quyền sở hữu lượt luyện.
  - Tập hợp toàn bộ câu trả lời đã lưu và tính toán tiến độ (`totalUnits`, `answeredUnits`, `isComplete`).
  - Lọc dữ liệu hiển thị (sanitization): Chỉ mở lời giải thích và đáp án đúng cho các đơn vị đã được trả lời.

### 3.5. REST API Controller (`apps/api/src/practice/practice.controller.ts`)
- Được bảo vệ bởi `AuthGuard` và `RolesGuard`, trích xuất thông tin người dùng an toàn qua `@CurrentUser("clerkUserId")`.
- `POST /api/v1/practice-attempts`: Bắt đầu lượt luyện tập hoặc replay.
- `POST /api/v1/practice-attempts/:attemptId/answers`: Nộp câu trả lời đơn vị.
- `GET /api/v1/practice-attempts/:attemptId`: Tải chi tiết và tiến trình lượt luyện tập.

### 3.6. Đăng ký Module Hệ thống
- [`PracticeModule`](file:///C:/Projects/KaZhen/apps/api/src/practice/practice.module.ts): Đăng ký Mongoose models, providers, exports.
- [`AppModule`](file:///C:/Projects/KaZhen/apps/api/src/app.module.ts): Tích hợp `PracticeModule` vào runtime NestJS.
- [`package.json`](file:///C:/Projects/KaZhen/apps/api/package.json): Bổ sung lệnh `test:practice` và `test:practice-db`.

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Bộ kiểm thử Contract Tests (`apps/api/test/practice-contract.test.mjs`)
Bộ kiểm thử gồm 24 kịch bản kiểm tra toàn diện, 100% pass:

```text
▶ P3-01 Practice attempts, answers, version snapshot, ownership, and operation keys (BR-01, BR-06)
  ✔ 1. POST /practice-attempts rejects unauthenticated request (401)
  ✔ 2. POST /practice-attempts rejects unwhitelisted fields (score, xp, role) with 400
  ✔ 3. POST /practice-attempts rejects malformed activityId and operationKey
  ✔ 4. POST /practice-attempts successfully starts an attempt with version snapshot
  ✔ 5. POST /practice-attempts with same operationKey returns cached attempt (idempotent)
  ✔ 6. POST /practice-attempts with same operationKey but different payload returns 409
  ✔ 7. POST /practice-attempts rejects starting attempt on archived lesson (400)
  ✔ 8. POST /practice-attempts rejects starting attempt on draft lesson by student (404)
  ✔ 9. POST /practice-attempts rejects starting class attempt for non-member (403)
  ✔ 10. POST /practice-attempts allows approved class student (201)
  ✔ 11. POST /practice-attempts/:id/answers rejects unauthenticated (401)
  ✔ 12. POST /practice-attempts/:id/answers rejects non-owner student (403)
  ✔ 13. POST /practice-attempts/:id/answers rejects non-existent unitId (400)
  ✔ 14. POST /practice-attempts/:id/answers rejects unwhitelisted fields (isCorrect, score) (400)
  ✔ 15. POST /practice-attempts/:id/answers successfully records first answer
  ✔ 16. POST /practice-attempts/:id/answers replay with same operationKey returns cached result
  ✔ 17. POST /practice-attempts/:id/answers with same operationKey but different answer returns 409
  ✔ 18. BR-01 First-Answer Locking: changing answer with a new key preserves firstAnswer (isFirstAnswer=false)
  ✔ 19. Recording incorrect first answer sets isCorrect=false and locks it
  ✔ 20. GET /practice-attempts/:id rejects unauthenticated (401)
  ✔ 21. GET /practice-attempts/:id rejects non-owner student (403)
  ✔ 22. GET /practice-attempts/:id returns full state, answers, and progress for reload/resume
  ✔ 23. Answering final unit updates progress to isComplete=true across reloads
✔ P3-01 Practice attempts, answers, version snapshot, ownership, and operation keys (BR-01, BR-06)
ℹ tests 24, pass 24, fail 0
```

### 4.2. Bộ kiểm thử Live Database trên MongoDB Atlas Replica Set (`apps/api/test/practice-db.test.mjs`)
- Kết nối thực tế đến cụm MongoDB Atlas replica set theo biến môi trường `MONGODB_URI`.
- Tự động tạo cơ sở dữ liệu kiểm thử cách ly, khởi tạo collections và build unique compound indexes.
- Đã xác thực trên Atlas:
  1. Kiểm tra sự tồn tại và tính hợp lệ của các index duy nhất: `userId_1_creationKey_1`, `attemptId_1_unitId_1`, `attemptId_1_operationKey_1`.
  2. Bắt đầu lượt luyện tập và snapshot phiên bản thành công.
  3. Replay idempotent trên cùng `operationKey` không tạo thêm document (tổng số document = 1).
  4. Ném lỗi 409 khi gửi cùng `operationKey` nhưng thay đổi payload.
  5. Kiểm tra race condition với 5 request bắt đầu lượt song song: Duy nhất 1 request thành công, 4 request bị từ chối với lỗi duplicate key E11000.
  6. Ghi nhận câu trả lời đầu tiên (`firstAnswer`) và xác định `isCorrect` chính xác.
  7. Khóa câu trả lời đầu tiên (BR-01): Nộp lại câu trả lời khác cho cùng đơn vị câu hỏi vẫn giữ nguyên giá trị `firstAnswer` trong MongoDB Atlas.
  8. Kiểm tra race condition nộp câu trả lời với 5 request song song cho cùng một đơn vị câu hỏi: Duy nhất 1 document được tạo, 4 request bị chặn bởi unique index.
  9. Tải lại và khôi phục tiến trình (BR-06): Đọc lại lượt luyện tập thể hiện đầy đủ trạng thái, số câu đã nộp và cờ `isComplete: true`.
  10. Quyền sở hữu và phân quyền phạm vi lớp học (BR-04): Chặn học sinh khác đọc lượt (403) và chặn học sinh ngoài lớp bắt đầu lượt bài riêng của lớp (403).
  11. Dọn dẹp (`dropDatabase`) hoàn toàn cơ sở dữ liệu kiểm thử.
- Bằng chứng JSON được xuất tại: [`docs/validation/P3-01-db-evidence.json`](file:///C:/Projects/KaZhen/docs/validation/P3-01-db-evidence.json).

### 4.3. Kiểm tra Toàn diện Không gian Dự án
- `pnpm typecheck`: Đạt 100% không lỗi (cả `apps/api` và `apps/web`).
- `pnpm build`: Đạt 100% không lỗi (cả `apps/api` và `apps/web`).
- Toàn bộ các test suites phụ thuộc và trước đó đều pass: `test:lessons`, `test:media`, `test:teacher-authoring`, `test:student-lessons`.

---

## 5. Kết luận & Trạng thái chuyển giao

Ticket **P3-01** đã hoàn thành đầy đủ toàn bộ các điều kiện nghiệm thu:
- [x] Schemas `practiceAttempts` và `practiceAnswers` cùng các unique compound indexes trên MongoDB Atlas.
- [x] API `POST /practice-attempts`, `POST /practice-attempts/:attemptId/answers`, `GET /practice-attempts/:attemptId`.
- [x] Snapshot version bài học, kiểm soát quyền sở hữu và phân quyền phạm vi lớp học.
- [x] Khóa câu trả lời đầu tiên (BR-01) chống ghi đè khi sửa câu.
- [x] Chống lặp và chống xung đột bằng `operationKey` (BR-06).
- [x] Hỗ trợ tải lại và khôi phục tiến trình (BR-06).

Theo bảng phân công `kanban.md`, **P3-01** chuyển sang trạng thái **Done**. Ticket kế tiếp **P3-02** đủ điều kiện chuyển từ Backlog sang **Ready**.
