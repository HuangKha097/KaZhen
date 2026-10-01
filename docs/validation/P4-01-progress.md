# Báo cáo Nghiệm thu Ticket P4-01

- **Ticket:** P4-01
- **Phạm vi:** `DailyActivity` / `streakProtection` schemas và dịch vụ tính ngày/tuần Việt Nam, một ngày bảo vệ/tuần.
- **Trạng thái:** **Done**
- **Quy tắc nghiệp vụ đối chiếu:** BR-03, AC-06, FR-10.
- **Bằng chứng DB Atlas:** [P4-01-db-evidence.json](./P4-01-db-evidence.json)

---

## 1. Mục tiêu và Điều kiện Hoàn thành

Theo [kanban.md](../kanban.md) và [prd.md](../prd.md):
- **Schemas:**
  - `DailyActivity`: lưu vết ngày hoàn thành luyện tập hợp lệ của người dùng (`userId`, `localDate`, `firstCompletedAt`), unique compound index `{ userId: 1, localDate: 1 }`.
  - `StreakProtection`: lưu vết ngày nghỉ được bảo vệ tự động theo tuần lịch (`userId`, `weekStartLocalDate`, `protectedDate`, `createdAt`), unique compound index `{ userId: 1, weekStartLocalDate: 1 }`.
- **Múi giờ & Lịch Việt Nam (BR-03):**
  - Múi giờ chuẩn: `Asia/Ho_Chi_Minh` (UTC+7).
  - Đổi ngày mới lúc 00:00 Việt Nam (tương đương 17:00:00 UTC).
  - Tuần lịch chuẩn ISO: thứ Hai (1) đến Chủ nhật (7).
- **Thuật toán Streak & Bảo vệ:**
  - Ngày đầu hoàn thành hợp lệ: streak = 1. Các lượt khác cùng ngày không tăng thêm streak.
  - Một ngày đã kết thúc không có hoạt động: nếu chuỗi còn hiệu lực và tuần chưa dùng bảo vệ, tự động bảo vệ (giữ nguyên streak, không tăng).
  - Ngày nghỉ tiếp theo trong cùng tuần: làm đứt chuỗi (streak = 0); lần hoạt động tiếp theo bắt đầu lại từ 1.
  - Ngày hiện tại chưa kết thúc: hiển thị trạng thái `pending`, giữ nguyên chuỗi ngày hôm qua, chưa coi là bỏ lỡ và không tiêu tốn hạn ngạch bảo vệ tuần hôm nay.
  - Ranh giới Chủ nhật / thứ Hai: Nghỉ Chủ nhật (thuộc tuần W1) dùng bảo vệ của W1, nghỉ thứ Hai (thuộc tuần W2) dùng bảo vệ của W2, thứ Ba luyện tiếp tục chuỗi thành công.
  - **Không cần cron midnight:** tính toán đúng đắn tại bất kỳ thời điểm nào dựa trên lịch sử hoạt động và trạng thái bảo vệ.

---

## 2. Các thành phần đã triển khai

### 2.1. Utility thời gian Việt Nam
- File: [`apps/api/src/progress/vietnam-time.ts`](../../apps/api/src/progress/vietnam-time.ts)
  - `toVietnamLocalDate(date)`: Chuyển đổi timestamp/Date sang format `YYYY-MM-DD` theo múi giờ `Asia/Ho_Chi_Minh`. Kiểm tra biên 16:59:59.999 UTC (ngày cũ) và 17:00:00.000 UTC (ngày mới).
  - `getVietnamDayOfWeek(localDate)`: Trả về thứ trong tuần theo chuẩn ISO (thứ Hai = 1 ... Chủ nhật = 7).
  - `getVietnamWeekStart(localDate)`: Lấy ngày thứ Hai đầu tuần chứa `localDate`.
  - `getVietnamWeekEnd(localDate)`: Lấy ngày Chủ nhật cuối tuần chứa `localDate`.
  - `addDays(localDate, days)` & `daysBetween(d1, d2)`: Thao tác ngày an toàn không lệch múi giờ.

### 2.2. Schemas & Unique Compound Indexes
- File: [`apps/api/src/progress/schemas/daily-activity.schema.ts`](../../apps/api/src/progress/schemas/daily-activity.schema.ts)
  - Collection: `dailyActivities`
  - Index: `{ userId: 1, localDate: 1 }` (unique: true)
- File: [`apps/api/src/progress/schemas/streak-protection.schema.ts`](../../apps/api/src/progress/schemas/streak-protection.schema.ts)
  - Collection: `streakProtections`
  - Index: `{ userId: 1, weekStartLocalDate: 1 }` (unique: true, cưỡng chế tối đa 1 ngày bảo vệ/tuần tại tầng DB)

### 2.3. Repositories
- File: [`apps/api/src/progress/daily-activities.repository.ts`](../../apps/api/src/progress/daily-activities.repository.ts)
  - `recordActivity(userId, localDate, completedAt, session)`: Idempotent với MongoDB transaction session và xử lý duplicate key E11000.
  - `findByUserAndDate`, `findByUser`, `countByUser`, `deleteByUser`.
- File: [`apps/api/src/progress/streak-protections.repository.ts`](../../apps/api/src/progress/streak-protections.repository.ts)
  - `recordProtection(userId, weekStartLocalDate, protectedDate, createdAt, session)`: Đảm bảo idempotency và an toàn trước race condition.
  - `findByUserAndWeek`, `findByUser`, `countByUser`, `deleteByUser`.

### 2.4. Streak Service & Calculation Engine
- File: [`apps/api/src/progress/streak.service.ts`](../../apps/api/src/progress/streak.service.ts)
  - `computeStreakTimeline(activeDates, storedProtectionsMap, asOfLocalDate)`: Pure function mô phỏng toàn bộ lịch sử theo dòng thời gian từ ngày đầu tiên đến ngày khảo sát `asOfLocalDate`.
  - `recordDailyActivity(userId, completedAt, session)`: Ghi nhận hoạt động theo ngày Việt Nam và xác định ngày mới.
  - `getStreakSummary(userId, asOfDateInput, session)`: Tính toán streak và tự động lưu vết các ngày nghỉ quá khứ được bảo vệ vào MongoDB Atlas mà không cần cron midnight.

### 2.5. DTO & REST Controller
- File: [`apps/api/src/progress/progress.dto.ts`](../../apps/api/src/progress/progress.dto.ts): `StreakSummaryDto`
- File: [`apps/api/src/progress/progress.controller.ts`](../../apps/api/src/progress/progress.controller.ts):
  - `GET /api/v1/me/progress` & `GET /api/v1/progress`
  - Bảo vệ bởi `AuthGuard` và `RolesGuard`, trả về `StreakSummaryDto` cho học sinh đang đăng nhập.
- File: [`apps/api/src/progress/progress.module.ts`](../../apps/api/src/progress/progress.module.ts): Đăng ký Mongoose schemas, controllers, providers và exports. Đã được liên kết vào [`apps/api/src/app.module.ts`](../../apps/api/src/app.module.ts).

---

## 3. Bằng chứng Kiểm thử & Xác minh

### 3.1. Unit & HTTP Contract Tests (`streak-contract.test.mjs`)
Chạy qua lệnh: `node --test apps/api/test/streak-contract.test.mjs`
- **Kết quả:** 10/10 test cases PASS.
  1. `Vietnam Timezone: 00:00 midnight shift (17:00 UTC boundary)`: PASS.
  2. `ISO Week calculation: Monday to Sunday`: PASS.
  3. `BR-03 Standard Example: Mon act -> Tue rest (protect) -> Wed act -> Thu rest (broken) -> Fri act`: PASS (Thứ Năm đứt chuỗi về 0, Thứ Sáu reset về 1, Longest streak = 2).
  4. `BR-03 Sunday / Monday Boundary`: PASS (Nghỉ Chủ nhật tuần 1 dùng bảo vệ W1, nghỉ Thứ Hai tuần 2 dùng bảo vệ W2, Thứ Ba luyện streak tiếp tục chuỗi đạt 7).
  5. `Sunday missed when W1 protection was already used earlier in W1 breaks streak`: PASS.
  6. `Today pending behavior`: PASS (Chuỗi hôm qua được bảo lưu, chưa coi là bỏ lỡ, chưa trừ quota bảo vệ tuần).
  7. `Multiple activities on same day do not increase streak`: PASS.
  8. `Multi-week inactivity does not waste protection quotas while broken`: PASS.
  9. `HTTP Contract`: PASS (`GET /api/v1/me/progress` và `/progress` yêu cầu token Bearer, trả về đúng DTO, reject 401 khi unauthenticated).

### 3.2. MongoDB Atlas Live Cluster Probe (`streak-db.test.mjs`)
Chạy qua lệnh: `node --test apps/api/test/streak-db.test.mjs`
- **Kết quả:** 1/1 test suite PASS (100% trên cluster MongoDB Atlas thực tế).
- **File bằng chứng:** [`docs/validation/P4-01-db-evidence.json`](./P4-01-db-evidence.json)
  - Sync và xác minh unique index `{ userId: 1, localDate: 1 }` trên `dailyActivities`.
  - Sync và xác minh unique index `{ userId: 1, weekStartLocalDate: 1 }` trên `streakProtections`.
  - Thử nghiệm 3 lần hoàn thành trong cùng một ngày: chỉ tạo duy nhất 1 document, các lần sau trả về `isNewDay: false`, streak = 1.
  - Walkthrough BR-03 trên live DB: Thứ Tư luyện phát hiện Thứ Ba là ngày nghỉ hợp lệ -> tự động ghi `StreakProtection` vào Atlas.
  - Sunday/Monday boundary test: Ghi nhận 2 bản ghi bảo vệ riêng biệt cho 2 tuần lịch khác nhau.
  - Thử nghiệm insert trùng lặp 2 ngày bảo vệ trong cùng tuần: Database quăng lỗi duplicate key code 11000 và chặn triệt để.

### 3.3. Kiểm tra Biên dịch & Hồi quy
- Backend: `pnpm --filter @kazhen/api build` -> `tsc -p tsconfig.json` exit code 0.
- Frontend: `pnpm --filter @kazhen/web build` -> Next.js 16 build thành công, không có lỗi type.
- Regression tests Phase 3: `node --test apps/api/test/scoring-contract.test.mjs apps/api/test/matching-practice.test.mjs apps/api/test/practice-contract.test.mjs` -> 43/43 tests PASS.

---

## 4. Bàn giao cho Ticket Tiếp theo (P4-02)

Ticket **P4-02** ("Completion transaction: đủ đơn vị -> score/completed -> một XP event 10 -> daily activity/protection"):
- `StreakService.recordDailyActivity(userId, completedAt, session)` đã sẵn sàng nhận `ClientSession` để tham gia vào MongoDB Multi-Document Transaction của P4-02.
- `DailyActivitiesRepository.recordActivity` và `StreakProtectionsRepository.recordProtection` đã được thiết kế hỗ trợ `session` và xử lý idempotent E11000.
