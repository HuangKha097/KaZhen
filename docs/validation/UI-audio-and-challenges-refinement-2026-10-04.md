# Biên bản nghiệm thu kiểm thử: Tinh chỉnh Giao diện, Nhạc nền & Thử thách tuần

Ngày thực hiện: **2026-10-04**.

## 1. Mục tiêu và phạm vi thay đổi

Ghi nhận các điểm điều chỉnh giao diện người dùng và tính năng hỗ trợ học tập theo yêu cầu trực tiếp từ người dùng:
1. **Khối Chuỗi học, EXP & Trình phát Nhạc nền (BGM)**:
   - Dời toàn bộ nhóm tác vụ header (`workspace-header-actions`) neo sát góc trên bên phải (`margin-left: auto`).
   - Khối BGM đặt ngay cạnh Khối Chuỗi học (Streak), chiều cao `h-10` (`40px`), bo góc `rounded-xl` (`12px`) đồng bộ tuyệt đối với Khối Streak.
   - Trạng thái nghỉ là ô nhỏ `40px × 40px` với 4 vạch sóng nhạc chuyển động, click trực tiếp để toggle play/pause.
   - Khi hover: mở rộng sang trái ("xổ sang trái"), giữ nguyên vị trí Khối Streak, EXP và Avatar. Hiển thị tên bài hát, nút lùi `‹`, nút Play/Pause tròn `w-8 h-8`, nút tiến `›` và thanh trượt âm lượng trượt ngang.
   - Tối ưu mobile (`< 640px`): ẩn khỏi header, đưa vào menu dropdown avatar (`.account-dropdown`) dưới dạng thẻ `BgmDropdownCard`.
   - Điều phối âm thanh (`audioCoordinator`): tự động tạm dừng nhạc nền khi nghe audio bài học/luyện tập, tiếp tục khi audio học dừng.
2. **Khung Thử thách tuần học sinh (`student-challenges.tsx`)**:
   - Cố định chiều cao đồng bộ với danh sách bài học (`min-h-[736px]` trên mobile).
   - Thanh phân trang ghim sát đáy (`sticky bottom-0`).
   - Ẩn tag múi giờ `Asia/Ho_Chi_Minh (UTC+7)` và chuỗi `(UTC+7)` để giao diện gọn gàng.
3. **Trang cá nhân (`profile-view.tsx`)**:
   - Tinh gọn nút cài đặt bảo mật, loại bỏ nút cài đặt trùng lặp.
4. **Hiệu ứng số đếm (`CountUp`)**:
   - Tăng tốc thời gian đếm, làm tròn số nguyên không lấy phần thập phân `.00`.

---

## 2. Danh sách file thay đổi & bổ sung

- **Tài liệu**:
  - `docs/design-guidelines.md`: Cập nhật đặc tả Top header bar, BGM player, Thử thách tuần, Trang cá nhân.
  - `docs/kanban-v2.md`: Ghi nhận ghi chú thiết kế ngày 2026-10-04.
- **Mã nguồn**:
  - `apps/web/app/app-shell.tsx`: Bố trí lại BGM player vào `workspace-header-actions` với `ml-auto`.
  - `apps/web/app/globals.css`: Bổ sung `margin-left: auto` cho `.workspace-header-actions`.
  - `apps/web/app/bgm-player.tsx`: Triển khai desktop BGM player mở rộng sang trái và mobile `BgmDropdownCard`.
  - `apps/web/app/bgm-provider.tsx`: Context quản lý audio BGM, autoplay, âm lượng 60%, loop.
  - `apps/web/app/bgm-tracks.ts`: Cấu hình 2 bài nhạc nền.
  - `apps/web/app/audio-coordinator.ts`: Điều phối mutual exclusion giữa BGM và audio bài học.
  - `apps/web/app/audio-player.tsx`: Tích hợp với `audioCoordinator`.
  - `apps/web/app/ui/account-menu.tsx`: Tích hợp thẻ `BgmDropdownCard` cho mobile.
  - `apps/web/app/student-challenges.tsx`: Cố định chiều cao box, ghim phân trang đáy, ẩn UTC+7.
  - `apps/web/app/profile/profile-view.tsx`: Tinh gọn nút Cài đặt bảo mật.
  - `apps/web/app/ui/count-up.tsx`: Tối ưu số nguyên và thời gian đếm.
- **Assets & Kiểm thử**:
  - `apps/web/public/audio/bgm/track-1.mp3`, `track-2.mp3`: 2 file nhạc nền.
  - `apps/web/test/audio-coordinator.test.mjs`: Test unit điều phối âm thanh và cấu hình BGM.

---

## 3. Bằng chứng kiểm thử tự động

- **Typecheck**: `pnpm --filter @kazhen/web typecheck` -> **Pass (0 lỗi)**
- **Unit test**: `node apps/web/test/audio-coordinator.test.mjs` -> **Pass 2/2 tests**
- **Production build**: `pnpm --filter @kazhen/web build` -> **Build thành công 100% (exit code 0)**
