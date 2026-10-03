# Báo Cáo Nghiệm Thu Ticket V2-P1-02

**Ngày thực hiện:** 2026-10-02  
**Phiên bản:** V2 Phase 1 — Weekly Challenge & Leaderboard  
**Ticket:** `V2-P1-02` — UI giáo viên soạn, xem trước và lên lịch  
**Trạng thái nghiệm thu:** **Hoàn thành (Done)**

---

## 1. Mục Tiêu & Phạm Vi Triển Khai

Thực hiện trọn vẹn yêu cầu của ticket `V2-P1-02` theo `docs/kanban-v2.md`, `docs/prd.md` (FR-11, FR-14, BR-05, BR-07, AC-09) và `docs/plan.md` (§10):
- **Không gian Giáo viên:** Bổ sung tab **Thử thách tuần / Weekly Challenges** trong `TeacherHome` (`apps/web/app/learning-shell.tsx`).
- **Chọn Lớp & Tuần:** Giáo viên chọn lớp phụ trách, chọn năm và số thứ tự tuần ISO-8601 theo lịch Việt Nam (`Asia/Ho_Chi_Minh` UTC+7).
- **Soạn Đề Riêng:**
  - Tiêu đề thử thách (1..100 ký tự).
  - Khung giờ mở đề (`startAt`) và hạn chót (`deadline`) mặc định hoặc tùy chỉnh theo tuần Việt Nam (Thứ Hai 00:00:00 đến Chủ Nhật 23:59:59.999 UTC+7).
  - Soạn từ 1 đến 50 câu hỏi:
    - Nội dung câu hỏi (`prompt`, chữ Hán / pinyin / nghĩa).
    - Tùy chọn âm thanh Cloudinary (`audioAssetId`) kèm phát thử nghiệm tức thời với `<AudioPlayer />`.
    - Từ 2 đến 6 lựa chọn đáp án (A..F), radio button chọn đáp án đúng (`correctIndex`).
    - Giải thích chi tiết (`explanation`, bắt buộc; công bố cho học sinh sau deadline theo BR-08).
    - Thao tác thêm/xóa/sắp xếp thứ tự câu hỏi (Move up / down).
- **Chế Độ Xem Trước (Preview Mode):**
  - Chuyển đổi mượt mà giữa chế độ "Soạn thảo" và "Xem trước".
  - Hiển thị trực quan cách học sinh nhìn thấy đề thi: tiêu đề, thời gian, câu hỏi, tùy chọn phát âm thanh, các lựa chọn A/B/C/D.
  - Giao diện giáo viên hiển thị nổi bật đáp án đúng (`✓ Đáp án đúng`) và hộp giải thích chi tiết (`💡 Giải thích`).
- **Phản Ánh Trạng Thái Khóa Server (Server Immutability Lock):**
  - Khi thử thách đã có học sinh đầu tiên bắt đầu (`isLocked === true`), UI không chỉ vô hiệu hóa nút bấm mà hiển thị một **Banner Cảnh Báo Khóa Bất Biến Nổi Bật**:
    - Nêu rõ thời điểm học sinh đầu tiên bắt đầu (`firstAttemptAt`).
    - Giải thích rõ theo BR-07: Đề thi và thời gian thi đã được khóa nguyên tử để đảm bảo tính công bằng tuyệt đối giữa các thí sinh.
    - Mọi trường nhập liệu và nút chỉnh sửa/xóa/thêm lựa chọn đều chuyển sang chế độ chỉ đọc (read-only).
- **Thao Tác Lưu Nháp & Xuất Bản Thật:**
  - `Lưu bản nháp`: Gọi `POST /classes/:classId/challenges` (nếu tạo mới) hoặc `PATCH /classes/:classId/challenges/:id` (nếu cập nhật).
  - `Xuất bản thử thách`: Hiển thị hộp thoại xác nhận (Confirm Dialog), lưu thay đổi và gọi `POST /classes/:classId/challenges/:id/publish`.
  - Không tuyên bố thành công khi API chưa ghi nhận.
  - Xử lý lỗi toàn diện qua `formatChallengeError`: Lịch ngoài tuần, trùng tuần trong lớp, câu hỏi trùng bài luyện, đề thiếu giải thích/câu hỏi, đề đã bị khóa...
- **Khả Năng Truy Cập & Đa Ngôn Ngữ (AC-09):**
  - Hỗ trợ đầy đủ song ngữ Tiếng Việt (VI) và Tiếng Anh (EN) thông qua `useUi().t`.
  - Mục tiêu chạm di động tối thiểu 44px (`min-h-11`).
  - Hỗ trợ điều khiển bàn phím (tab order, focus ring, radio group, aria attributes).
  - Đầy đủ các trạng thái loading skeleton, empty state, saving/publishing indicator, error banner.

---

## 2. Các File Đã Xây Dựng & Cập Nhật

1. **[`apps/web/app/challenges-api.ts`](file:///C:/Projects/KaZhen/apps/web/app/challenges-api.ts)** (Tạo mới):
   - Định nghĩa DTOs: `ChallengeQuestion`, `TeacherChallenge`, `CreateChallengePayload`, `UpdateChallengePayload`, `ApiError`.
   - Tiện ích thời gian lịch Việt Nam (`Asia/Ho_Chi_Minh` UTC+7): `toVietnamLocalDate`, `getVietnamIsoWeekAndYear`, `getVietnamWeekDateRange`, `utcToVietnamDateTimeLocal`, `vietnamDateTimeLocalToUtc`, `formatVietnamDateTime`.
   - Error Formatter `formatChallengeError` ánh xạ mọi mã lỗi nghiệp vụ V2 sang ngôn ngữ VI/EN.
   - Các API client methods: `fetchTeacherChallenges`, `fetchTeacherChallenge`, `createChallenge`, `updateChallenge`, `publishChallenge`.
2. **[`apps/web/app/teacher-challenges.tsx`](file:///C:/Projects/KaZhen/apps/web/app/teacher-challenges.tsx)** (Tạo mới):
   - Component quản lý toàn diện thử thách tuần của giáo viên (`TeacherChallengesSection`).
   - Gồm: Bộ chọn lớp học, danh sách thử thách tuần (hiển thị trạng thái nháp/xuất bản/kết thúc/đã khóa), form soạn thảo đề thi, trình phát audio tích hợp, chế độ xem trước đề thi, banner khóa đề bất biến, dialog xác nhận xuất bản.
3. **[`apps/web/app/learning-shell.tsx`](file:///C:/Projects/KaZhen/apps/web/app/learning-shell.tsx)** (Cập nhật):
   - Thêm tab thứ 4 `["Thử thách tuần", "Weekly Challenges"]` vào `TeacherHome`.
   - Kết nối render `<TeacherChallengesSection />` khi tab được kích hoạt.
4. **[`apps/web/test/challenges-api.test.mjs`](file:///C:/Projects/KaZhen/apps/web/test/challenges-api.test.mjs)** (Tạo mới):
   - Bộ kiểm thử đơn vị tự động kiểm tra tính toán lịch Việt Nam, chuyển đổi datetime-local, ánh xạ lỗi đa ngữ VI/EN, và các phương thức gọi API HTTP.

---

## 3. Bằng Chứng Kiểm Thử & Xác Minh (Test Evidence)

### 3.1. Kiểm thử Đơn vị Client & Thời gian Việt Nam (`challenges-api.test.mjs`)
Chạy lệnh `node --test apps/web/test/challenges-api.test.mjs`:
```text
✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules (21.7104ms)
✔ formatChallengeError translates all domain error codes for VI and EN (0.2577ms)
✔ challenges API client sends proper headers, envelope unwrapping, and methods (31.1691ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 201.8145
```
**Kết quả:** 3/3 bài test đạt 100%.

### 3.2. Kiểm thử Không hồi quy V1 (`practice-api.test.mjs`)
Chạy lệnh `node --test apps/web/test/practice-api.test.mjs`:
```text
✔ student UI client preserves history pagination and reads saved completion/progress (33.3557ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 181.6978
```
**Kết quả:** Vòng học và tiến độ luyện tập V1 hoàn toàn không bị ảnh hưởng.

### 3.3. Kiểm tra Kiểu TypeScript (`pnpm typecheck`)
Chạy lệnh `pnpm typecheck` trên toàn bộ workspace:
```text
$ pnpm -r typecheck
apps/api typecheck$ tsc -p tsconfig.json --noEmit
apps/web typecheck$ next typegen && tsc --noEmit
apps/web typecheck: Generating route types...
apps/web typecheck: ✓ Types generated successfully
apps/web typecheck: Done
apps/api typecheck: Done
```
**Kết quả:** 0 lỗi TypeScript trên cả hai ứng dụng `apps/web` và `apps/api`.

### 3.4. Kiểm tra Build Sản Phẩm (`pnpm build`)
Chạy lệnh `pnpm build`:
```text
$ pnpm -r build
apps/api build$ tsc -p tsconfig.json
apps/web build$ next build
apps/web build: ▲ Next.js 16.3.6 (Turbopack)
apps/web build: - Environments: .env.local
apps/web build: ✓ Running next.config took 35ms
apps/web build:   Creating an optimized production build ...
apps/web build: ✓ Compiled successfully in 2.6s
apps/web build:   Finished TypeScript in 5.8s ...
apps/web build: ✓ Generating static pages using 3 workers (4/4) in 204ms
apps/web build:   Finalizing page optimization ...
apps/web build: Route (app)
apps/web build: ┌ ƒ /
apps/web build: ├ ƒ /_not-found
apps/web build: ├ ƒ /profile/[[...profile]]
apps/web build: ├ ƒ /sign-in/[[...sign-in]]
apps/web build: ├ ƒ /sign-up/[[...sign-up]]
apps/web build: └ ƒ /teacher
apps/web build: Done
apps/api build: Done
```
**Kết quả:** Build thành công 100%, không phát sinh cảnh báo đóng gói.

---

## 4. Đối Chiếu Tiêu Chí Hoàn Thành (Kanban Exit Checklist)

| Tiêu chí hoàn thành theo Kanban | Trạng thái | Minh chứng |
| :--- | :---: | :--- |
| **Thao tác lưu/xuất bản thật** | **ĐẠT** | Tích hợp endpoints `POST`, `PATCH`, `POST /publish` vào giao diện giáo viên với token Clerk. |
| **Dữ liệu sai / lịch trùng có lỗi rõ** | **ĐẠT** | `formatChallengeError` phân loại và thông báo chi tiết: trùng tuần trong lớp (`CHALLENGE_ALREADY_EXISTS_FOR_WEEK`), đề rỗng, thiếu giải thích, thời gian ngoài tuần Việt Nam, câu hỏi trùng bài luyện tập. |
| **UI VI/EN** | **ĐẠT** | 100% nhãn, placeholder, hướng dẫn, thông báo lỗi và badge được nội địa hóa qua `useUi().t`. |
| **Loading / Empty / Saving / Error đúng** | **ĐẠT** | Có Skeleton khi tải danh sách, empty state hướng dẫn khi chưa có lớp/thử thách, trạng thái "Đang lưu..." / "Đang xuất bản...", Error alert banner. |
| **Không báo thành công nếu API chưa ghi nhận** | **ĐẠT** | Chỉ hiển thị thông báo thành công sau khi HTTP request trả về mã 200/201 kèm dữ liệu hợp lệ. |
| **Trạng thái khóa server được UI phản ánh** | **ĐẠT** | Hiển thị Banner Immutability Lock cảnh báo nổi bật nêu rõ thời điểm bắt đầu lượt đầu tiên (`firstAttemptAt`), khóa toàn bộ các trường soạn thảo sang read-only. |

---

## 5. Kết Luận & Chuyển Giao Ticket

- Ticket `V2-P1-02` đã hoàn thành toàn bộ yêu cầu kỹ thuật và nghiệp vụ, sẵn sàng chuyển trạng thái sang **Done** trên `docs/kanban-v2.md`.
- Ticket kế tiếp `V2-P1-03` ("Start/resume một lượt và lưu lựa chọn trước nộp") được chuyển sang trạng thái **Ready**.
