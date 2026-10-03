# Nghiệm thu V2-P1-01 — Schema/Index và API Soạn/Xuất Bản Thử Thách

Ngày: 2026-10-02.  
Trạng thái: **Done**.  
Ticket: **V2-P1-01** — Schema/index và API soạn/xuất bản thử thách.  
Tham chiếu yêu cầu: [kanban-v2.md](../kanban-v2.md) Mục 4 & Mục 8; [prd.md](../prd.md) (BR-04/05/07, FR-11, AC-07); [plan.md](../plan.md) (§10.1, §10.2, §10.3); [AGENTS.md](../../AGENTS.md).  
Dependency: Exit Gate Phase V2-P0 (đã đạt tại [V2-P0-03-progress.md](./V2-P0-03-progress.md)).  

---

## 1. Mục tiêu và Tiêu chí Hoàn thành Ticket V2-P1-01

- **Mục tiêu:** Xây dựng schema Mongoose, repository, compound unique index trên MongoDB Atlas và bộ API dành cho giáo viên soạn, chỉnh sửa, xem trước và xuất bản Weekly Challenge cho từng lớp học theo tuần lịch Việt Nam.
- **Điều kiện hoàn thành bắt buộc (Kanban V2):**
  1. **Atlas index thật:** Khởi tạo và kiểm chứng compound unique index `{ classId: 1, weekNumber: 1, year: 1 }` trên collection `weeklychallenges` để chặn triệt để race condition khi tạo 2 kỳ thi cùng lớp/tuần.
  2. **Schema ChallengeAttempt:** Khởi tạo schema và indexes cho `challengeattempts` (compound unique `{ challengeId: 1, userId: 1 }`, leaderboard index `{ challengeId: 1, status: 1, score: -1, durationSeconds: 1 }`, history index `{ classId: 1, userId: 1, status: 1 }`) theo Plan §10.1 sẵn sàng cho V2-P1-03.
  3. **Ràng buộc lịch tuần Việt Nam (Asia/Ho_Chi_Minh):** Bắt buộc `startAt >= Thứ Hai 00:00:00 UTC+7` và `deadline <= Chủ nhật 23:59:59.999 UTC+7` của tuần đó; `startAt < deadline`.
  4. **Kiểm tra xuất bản chặt chẽ (BR-05 / BR-07):** Chặn xuất bản đề rỗng (0 câu hỏi), thiếu đáp án, thiếu giải thích chi tiết, hoặc có lịch sai.
  5. **Ngăn chặn sao chép câu hỏi đã công khai (BR-07):** Không cho phép câu hỏi trong thử thách lấy nguyên nội dung prompt từ câu luyện tập V1 đã xuất bản kèm lời giải.
  6. **Phân quyền và bảo mật danh tính (BR-04):** Chỉ giáo viên sở hữu lớp mới có quyền tạo, xem chi tiết đáp án, sửa hoặc xuất bản. Học sinh được duyệt chỉ xem thử thách hiện tại khi đã xuất bản và projection tuyệt đối không chứa `correctIndex` hay `explanation`. Học sinh không thể xem bản nháp (draft).
  7. **Cơ chế khóa đề bất biến (Plan §10.3):** Khi `isLocked === true` (sau khi có attempt đầu tiên ở V2-P1-03), mọi yêu cầu `PATCH` hoặc xuất bản lại đều bị từ chối với HTTP 409 Conflict `CHALLENGE_LOCKED_ATTEMPTS_EXIST`.

---

## 2. Chi tiết Thành phần và Tệp Thay đổi

| STT | Tệp tin | Trách nhiệm và Nghiệp vụ hiện thực |
| :---: | :--- | :--- |
| 1 | [`apps/api/src/challenges/schemas/weekly-challenge.schema.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/schemas/weekly-challenge.schema.ts) | Schema Mongoose cho `weeklychallenges`. Khai báo compound unique index `{ classId: 1, weekNumber: 1, year: 1 }` và query index `{ classId: 1, status: 1, startAt: 1, deadline: 1 }`. |
| 2 | [`apps/api/src/challenges/schemas/challenge-attempt.schema.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/schemas/challenge-attempt.schema.ts) | Schema Mongoose cho `challengeattempts`. Khai báo compound unique index `{ challengeId: 1, userId: 1 }`, leaderboard index `{ challengeId: 1, status: 1, score: -1, durationSeconds: 1 }`, và history index. |
| 3 | [`apps/api/src/challenges/challenges.dto.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.dto.ts) | Các DTOs: `CreateChallengeDto`, `UpdateChallengeDto`, `ChallengeQuestionDto`, `StudentChallengeDto`, `StudentQuestionDto` (loại bỏ trường nhạy cảm). |
| 4 | [`apps/api/src/challenges/weekly-challenges.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/weekly-challenges.repository.ts) | Repository truy xuất `weeklychallenges`, bao gồm phương thức atomic update `lockChallenge(id, attemptTime)` phục vụ khóa đề bất biến. |
| 5 | [`apps/api/src/challenges/challenges.service.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.service.ts) | Service layer xử lý toàn bộ logic nghiệp vụ: kiểm tra quyền chủ lớp, kiểm tra lịch tuần VN, chống trùng tuần, đối chiếu chống tái sử dụng câu luyện tập, kiểm tra đầy đủ trước publish, và bảo mật projection học sinh. |
| 6 | [`apps/api/src/challenges/challenges.controller.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.controller.ts) | Controller REST endpoints dưới prefix `/api/v1/classes/:classId/challenges`: `POST /`, `GET /`, `GET /current`, `GET /:id`, `PATCH /:id`, `POST /:id/publish`. |
| 7 | [`apps/api/src/challenges/challenges.module.ts`](file:///C:/Projects/KaZhen/apps/api/src/challenges/challenges.module.ts) | Module NestJS kết nối Mongoose schemas, repositories, service và controller. |
| 8 | [`apps/api/src/app.module.ts`](file:///C:/Projects/KaZhen/apps/api/src/app.module.ts) | Đăng ký `ChallengesModule` vào module gốc ứng dụng. |
| 9 | [`apps/api/src/progress/vietnam-time.ts`](file:///C:/Projects/KaZhen/apps/api/src/progress/vietnam-time.ts) | Bổ sung các tiện ích tính tuần ISO-8601 theo giờ Việt Nam: `getVietnamIsoWeekAndYear`, `getVietnamWeekDateRange`, `isDateWithinVietnamWeek`. |
| 10 | [`apps/api/src/lessons/activities.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/lessons/activities.repository.ts) | Bổ sung phương thức `getPracticePrompts()` truy xuất toàn bộ prompt câu luyện tập để đối soát trùng lặp đề thi. |
| 11 | [`apps/api/src/contract/http-contract.ts`](file:///C:/Projects/KaZhen/apps/api/src/contract/http-contract.ts) | Cập nhật `ContractExceptionFilter` hỗ trợ mã lỗi V2 (`CHALLENGE_*`, `DUPLICATE_QUESTION_ID`, `FORBIDDEN_CLASS_ACCESS`) đồng thời giữ nguyên 100% tương thích mã lỗi V1. |
| 12 | [`apps/api/package.json`](file:///C:/Projects/KaZhen/apps/api/package.json) | Bổ sung scripts kiểm thử: `"test:challenges"` và `"test:challenges-db"`. |
| 13 | [`apps/api/test/challenges-contract.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/challenges-contract.test.mjs) | Test suite hợp đồng HTTP, phân quyền, ranh giới lịch tuần, projection bảo mật, khóa đề bất biến. |
| 14 | [`apps/api/test/challenges-db.test.mjs`](file:///C:/Projects/KaZhen/apps/api/test/challenges-db.test.mjs) | Test suite tích hợp trực tiếp trên cụm replica set MongoDB Atlas: xác minh index, unique race condition và atomic lock. |

---

## 3. Kết Quả Kiểm Thử Thực Tế

### 3.1. Kiểm thử Hợp đồng HTTP và Logic Nghiệp vụ (`test:challenges`)
Chạy: `pnpm --filter @kazhen/api test:challenges`
Kết quả: **11/11 tests PASS** (thời gian: 4.081s):
1. `Authentication and role-based access control`: Từ chối khách không có token (401), học sinh gọi API giáo viên (403), giáo viên không sở hữu lớp (403), lớp không hoạt động (400), lớp không tồn tại (404).
2. `Vietnam calendar week & schedule boundaries validation`: Chặn thời điểm mở đề sau hạn nộp (`CHALLENGE_INVALID_SCHEDULE`), chặn -1 ms trước ranh giới tuần (`CHALLENGE_START_BEFORE_WEEK_START`), chặn +1 ms sau ranh giới tuần (`CHALLENGE_DEADLINE_AFTER_WEEK_END`), chặn số tuần ngoài 1..53.
3. `Question validation and public practice question reuse prevention`: Chặn câu hỏi lấy nguyên từ bài luyện tập (`CHALLENGE_QUESTION_ALREADY_PUBLIC`), chặn trùng lặp questionId (`DUPLICATE_QUESTION_ID`), chặn số lựa chọn < 2, chặn correctIndex ngoài phạm vi (`CHALLENGE_INVALID_CORRECT_INDEX`).
4. `Successful creation of draft challenge & week uniqueness enforcement`: Tạo đề nháp thành công, tự động gán `version: 1`, `isLocked: false`. Chặn tạo đề thứ hai trong cùng tuần/lớp với HTTP 409 (`CHALLENGE_ALREADY_EXISTS_FOR_WEEK`).
5. `Teacher list, get and update challenge`: Giáo viên xem danh sách, chi tiết câu hỏi (kèm đáp án/giải thích); sửa đề làm tăng `version` đơn điệu.
6. `Student privacy: student cannot view draft challenge`: Học sinh đã duyệt gọi `GET /current` khi đề đang draft nhận `null` (không lộ đề nháp); học sinh chờ duyệt/bị loại/ngoài lớp bị từ chối 403 (`FORBIDDEN_CLASS_ACCESS`).
7. `Publishing challenge & publishing validation (BR-05/BR-07)`: Chặn xuất bản đề rỗng (`CHALLENGE_NO_QUESTIONS`); xuất bản thành công chuyển status sang `published` và tăng `version`.
8. `Student privacy: published view projection strictly hides answers and explanations`: Học sinh gọi `GET /current` chỉ nhận nội dung câu hỏi và các lựa chọn; tuyệt đối **không tồn tại** `correctIndex` hoặc `explanation` trong payload JSON.
9. `Immutability and Atomic Locking (Plan 10.3 / BR-07)`: Sau khi atomic lock được kích hoạt (mô phỏng học sinh đầu tiên bắt đầu), mọi thao tác `PATCH` hoặc `publish` đều bị chặn tức thì với HTTP 409 Conflict (`CHALLENGE_LOCKED_ATTEMPTS_EXIST`) kèm thông báo: *"Không thể chỉnh sửa đề thi vì đã có học sinh bắt đầu làm bài."*
10. `Projection isolation: weekly challenges never leak through public routes`: Thử thách tuần không bị lộ qua API bài học công khai (`GET /lessons/:id` trả 404).

### 3.2. Kiểm thử Tích hợp Trực tiếp Cụm MongoDB Atlas Replica Set (`test:challenges-db`)
Chạy: `pnpm --filter @kazhen/api test:challenges-db`
Môi trường: Cụm MongoDB Atlas AWS Singapore (3-node replica set), namespace thử nghiệm cách ly an toàn `kazhen_test_v2p101_*`.
Kết quả: **1/1 test PASS** (thời gian: 3.546s):
1. **Xác nhận indexes vật lý trên Atlas:**
   - `weeklychallenges`: Compound Unique Index `{ classId: 1, weekNumber: 1, year: 1 }` (unique: true) và Query Index `{ classId: 1, status: 1, startAt: 1, deadline: 1 }` được tạo thành công trên Atlas.
   - `challengeattempts`: Compound Unique Index `{ challengeId: 1, userId: 1 }` (unique: true), Leaderboard Index `{ challengeId: 1, status: 1, score: -1, durationSeconds: 1 }`, và History Index được tạo thành công trên Atlas.
2. **Kiểm chứng Unique Race Condition trên Atlas:**
   - Thực thi 2 yêu cầu tạo thử thách đồng thời (`Promise.allSettled`) với cùng `classId`, `weekNumber: 40`, `year: 2026`.
   - Kết quả: Cụm Atlas replica set ném lỗi `E11000 duplicate key error` chặn đứng việc tạo trùng lặp; service bắt lỗi và trả về HTTP 409 Conflict.
3. **Kiểm chứng Khóa Đề Bất Biến (Atomic Locking):**
   - Gọi `lockChallenge(id, time)` lần đầu: Atomic `updateOne` thành công, thiết lập `isLocked = true` và `firstAttemptAt`.
   - Gọi `lockChallenge` lần 2: Trả về `false` (no-op, `modifiedCount === 0`), chứng minh tính atomic idempotency.
4. **Dọn dẹp môi trường:**
   - Drop sạch database `kazhen_test_v2p101_*` sau khi suite hoàn thành, không để lại rác trên cluster.

### 3.3. Kiểm thử Hồi quy V1 (Regression Verification)
- `test:contract`: **10/10 PASS**
- `test:classes`: **15/15 PASS**
- `test:lessons`: **12/12 PASS**
- `test:practice`: **24/24 PASS**
- `test:scoring`: **10/10 PASS**
- `pnpm typecheck`: **0 lỗi** trên cả `apps/web` và `apps/api`.
- `pnpm build`: **Build thành công** cả frontend Next.js 16 và backend NestJS 12.

---

## 4. Kết luận Nghiệm thu Ticket V2-P1-01

- Toàn bộ các yêu cầu của ticket **V2-P1-01** trên board [kanban-v2.md](../kanban-v2.md) đã được hoàn thành đầy đủ, có bằng chứng kiểm thử thực tế trên cụm Atlas và bảo đảm 100% không hồi quy V1.
- Ticket **V2-P1-01** chính thức được chuyển sang trạng thái **Done**.
- Ticket tiếp theo đủ điều kiện dependency chuyển sang **Ready**: **`V2-P1-02`** (UI giáo viên soạn, xem trước và lên lịch). Theo AGENTS.md, chỉ thực hiện khi người dùng giao rõ ràng.
