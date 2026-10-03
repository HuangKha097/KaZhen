# Báo cáo Nâng cấp UI/UX Hiện đại, Bố cục Gọn và Menu Mobile Fullscreen (2026-10-03)

## 1. Tổng quan
Theo yêu cầu nâng cấp giao diện toàn diện chuẩn **Taste-Skill**:
1. **Khắc phục bố cục kéo dài quá mức:** Thêm phân trang (Client-side Pagination) và giới hạn độ cao kèm thanh cuộn mềm mại (Bounded Scroll) ở tất cả các danh sách bài học, thành viên lớp, thử thách và audio.
2. **Khắc phục vị trí Quản lý học sinh của giáo viên:** Chuyển khối quản lý từ vị trí tách rời ở đáy trang thành **Inline Expansion Drawer** nằm ngay bên trong thẻ của chính lớp học được chọn.
3. **Mở Game & Quiz trong cùng tab:** Xóa bỏ toàn bộ thuộc tính `target="_blank"` ở các nút luyện tập trắc nghiệm và game ghép cặp thẻ, giúp học sinh trải nghiệm liền mạch trong cùng một tab trình duyệt, dễ dàng quay lại bài học.
4. **Menu Mobile Fullscreen trượt từ phải sang:** Thay thế dropdown/sheet dạng hộp nổi cũ bằng ngăn kéo toàn màn hình (`fixed inset-0 w-screen h-[100dvh] bg-white`), hiệu ứng trượt mượt mà từ phải qua trái (`initial={{ x: "100%" }} animate={{ x: 0 }}`), tích hợp thẻ cá nhân, huy hiệu vai trò, danh mục điều hướng dạng thẻ lớn, bộ đổi ngôn ngữ và nút đăng xuất cố định ở đáy.

---

## 2. Chi tiết các tệp đã cập nhật

### 2.1. `apps/web/app/learning-shell.tsx`
- **Menu Mobile Toàn màn hình:**
  - Tích hợp `@radix-ui/react-dialog` và `motion/react` (`AnimatePresence`, `motion.div`).
  - Khi người dùng bấm vào nút menu hoặc avatar trên mobile, menu mở toàn màn hình với hiệu ứng trượt từ phải sang trái.
  - Header menu hiển thị logo KaZhen và nút đóng bo tròn dễ bấm.
  - Thẻ người dùng hiển thị ảnh đại diện, tên, email, huy hiệu Giáo viên/Học viên.
  - Danh mục điều hướng dạng thẻ bo tròn squircle với biểu tượng trực quan, phản hồi xúc giác `active:scale-[0.98]`.
  - Bộ chuyển đổi ngôn ngữ (Tiếng Việt / English) đặt ở vị trí thuận tiện.
  - Nút "Đăng xuất" (hoặc "Đăng nhập") full-width cố định ở đáy menu.

### 2.2. `apps/web/app/student-lessons.tsx`
- **Mở cùng tab (Same-tab Navigation):**
  - Chuyển tất cả các thẻ `<a>` có `target="_blank"` sang Next.js `<Link>` mở trực tiếp trong cùng tab cho:
    - Nút "Tiếp tục" / "Xem kết quả" trong modal Lịch sử luyện tập.
    - Nút "Luyện tập trắc nghiệm" trong danh sách hoạt động bài học.
    - Nút "Chơi game ghép cặp" trong danh sách hoạt động bài học.
    - Hai nút lớn ở chân bài đọc "Luyện tập trắc nghiệm" và "Chơi game ghép cặp".
- **Phân trang bài học học sinh:**
  - `LESSONS_PER_PAGE = 6`.
  - Tự động reset về trang 1 khi thay đổi bộ lọc kỹ năng, phạm vi hoặc từ khóa tìm kiếm.
  - Bổ sung thanh phân trang Taste-Skill với thông tin số lượng và các nút chuyển trang chuẩn responsive.
- **Giới hạn độ cao modal lịch sử:**
  - Bọc danh sách các lượt luyện tập với `max-h-[50vh] overflow-y-auto pr-1` tránh tràn viewport màn hình.

### 2.3. `apps/web/app/teacher-classes.tsx`
- **Inline Drawer Quản lý học sinh:**
  - Di chuyển khối quản lý học sinh từ đáy trang vào trực tiếp thẻ của lớp học đang chọn (`cls.id === selectedClassId`).
  - Bổ sung nút "✕ Đóng" tinh tế ở đầu panel quản lý.
  - Bọc danh sách học sinh bằng `max-h-[380px] overflow-y-auto pr-1`, đảm bảo lớp có nhiều học sinh vẫn cuộn mượt nội bộ, không làm trang bị kéo dài.

### 2.4. `apps/web/app/teacher-lessons.tsx`
- **Phân trang bài học giáo viên:**
  - `PAGE_SIZE = 6`.
  - Reset về trang 1 khi đổi bộ lọc trạng thái bài học (Bản nháp / Đã xuất bản / Lưu trữ).
  - Bổ sung thanh điều hướng phân trang đồng bộ với giao diện học sinh.

### 2.5. Các danh sách khác được kiểm soát độ cao
- `apps/web/app/teacher-challenges.tsx`: Danh sách thử thách tuần có `max-h-[500px] overflow-y-auto pr-1`.
- `apps/web/app/teacher-audio.tsx`: Danh sách audio tải lên có `max-h-[460px] overflow-y-auto pr-1`.
- `apps/web/app/student-classes.tsx`: Danh sách lớp học sinh tham gia có `max-h-[420px] overflow-y-auto pr-1`.

---

## 3. Bằng chứng kiểm thử & Xác thực chất lượng

### 3.1. TypeScript Compilation
```powershell
$ pnpm -r typecheck
apps/web typecheck: Icon assets verified: 35
apps/web typecheck: Generating route types...
apps/web typecheck: ✓ Types generated successfully
apps/api typecheck: Done
apps/web typecheck: Done
Exit code: 0
```

### 3.2. Unit & Integration Tests
```powershell
$ node --test apps/web/test/practice-api.test.mjs apps/web/test/challenges-api.test.mjs
✔ Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules
✔ formatChallengeError translates all domain error codes for VI and EN
✔ challenges API client sends proper headers, envelope unwrapping, and methods
✔ student UI client preserves history pagination and reads saved completion/progress
ℹ pass 4, fail 0
Exit code: 0
```

```powershell
$ pnpm --filter @kazhen/api run test:leaderboard
✔ 1. Access control: 403 for stranger, pending member, other teacher
✔ 2. Secrecy before deadline: returns pending_deadline with zero data leaked
✔ 3. Publication after deadline: 1, 1, 3 ranking, duration tie-break, raw score precedence
✔ 4. Privacy: no emails, clerkUserIds, or other students answers exposed
✔ 5. Pagination: rank is computed over entire dataset before page slice
✔ 6. Dynamic membership: revoked student excluded, re-approved student restored
✔ 7. Teacher view: can view leaderboard, myResult is null; alias route works
ℹ pass 8, fail 0
Exit code: 0
```

### 3.3. Production Build
```powershell
$ pnpm -r build
apps/web build: Icon assets synced: 35
apps/web build: ▲ Next.js 16.3.6 (Turbopack)
apps/web build: ✓ Compiled successfully in 8.2s
apps/web build: ✓ Generating static pages using 3 workers (5/5) in 457ms
apps/web build: Finalizing page optimization ...
apps/api build: Done
apps/web build: Done
Exit code: 0
```
