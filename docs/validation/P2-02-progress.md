# P2-02 Validation Report: Classes UI & Management Flow

## 1. Ticket Overview
- **Ticket ID:** `P2-02`
- **Tên ticket:** UI nhập mã/trạng thái của học sinh; tạo lớp/duyệt của giáo viên.
- **Phạm vi:**
  - UI học sinh: Form nhập mã lớp học, huy hiệu trạng thái (`pending`, `approved`, `rejected`, `revoked`, `left`), luồng xác nhận rời lớp, nút tham gia lại sau khi rời/từ chối, thông báo mời đăng nhập cho khách (guest prompt).
  - UI giáo viên: Form tạo lớp học (tên lớp, mã tùy chọn 4-16 ký tự hoặc tự sinh 6 ký tự ngẫu nhiên), danh sách thẻ lớp với nút sao chép mã và số lượng thành viên, bảng điều khiển quản lý học sinh theo lớp, bộ lọc trạng thái (`all`, `pending`, `approved`), nút hành động duyệt (`✓ Phê duyệt`), từ chối (`✕ Từ chối`), thu hồi (`Thu hồi quyền`), phê duyệt lại (`Phê duyệt lại`).
  - Giao diện đáp ứng: 1280px (desktop), 768px (tablet), 390px (mobile), 320px (small mobile) không tràn ngang (`scrollWidth <= innerWidth`), mục tiêu chạm tối thiểu 44px, song ngữ hoàn chỉnh VI / EN.
- **Điều kiện hoàn thành:** Luồng mã → chờ → duyệt chạy thật trên trình duyệt live, lỗi và trạng thái rõ ràng trên phone/desktop.
- **Thời gian nghiệm thu:** 2026-09-30

---

## 2. File thay đổi & Chức năng thực hiện

### 2.1. Frontend Web App
1. [`apps/web/app/classes-api.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/web/app/classes-api.ts):
   - TypeScript interfaces: `StudentMembership`, `TeacherClass`, `ClassMember`, `StatusHistoryEntry`, `MembershipStatus`.
   - API client helpers: `fetchStudentMemberships`, `joinClass`, `leaveClass`, `fetchTeacherClasses`, `createClass`, `fetchClassMembers`, `decideMembership`.
   - `formatClassError`: Chuyển đổi mã lỗi API (`CLASS_NOT_FOUND`, `NOT_FOUND`, `CLASS_CODE_EXISTS`, `CONFLICT`, `ALREADY_MEMBER`, `JOIN_REQUEST_PENDING`, `CANNOT_JOIN_OWN_CLASS`, `FORBIDDEN`, v.v.) sang thông báo song ngữ VI / EN rõ ràng, thân thiện với người dùng.

2. [`apps/web/app/student-classes.tsx`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/web/app/student-classes.tsx):
   - Component `<StudentClassesSection />` cho học sinh và khách vãng lai.
   - Form nhập mã lớp tự động chuẩn hóa chữ hoa (`toUpperCase()`), cắt khoảng trắng thừa.
   - Thông báo lỗi và thành công rõ ràng qua `role="alert"` và `role="status"`.
   - Huy hiệu trạng thái trực quan với màu sắc chuẩn nhận diện: Mint (`approved`), Amber (`pending`), Red (`rejected`), Orange (`revoked`), Gray (`left`).
   - Luồng xác nhận 2 bước trước khi rời lớp ("Rời lớp?" -> "Xác nhận" / "Hủy").
   - Nút "Tham gia lại" cho học sinh đã rời lớp hoặc bị từ chối.
   - Hộp thông báo "Tham gia lớp học cùng giáo viên" kèm nút "Đăng nhập ngay" dành cho khách.

3. [`apps/web/app/teacher-classes.tsx`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/web/app/teacher-classes.tsx):
   - Component `<TeacherClassesSection />` cho không gian giáo viên (`/teacher`).
   - Form tạo lớp học hỗ trợ nhập tên lớp và mã tùy chọn (4-16 ký tự) hoặc để trống để hệ thống tự tạo mã ngẫu nhiên.
   - Danh sách thẻ lớp học hiển thị mã lớp, nút sao chép mã (có phản hồi "Đã sao chép! ✓"), số lượng học sinh đã duyệt và số lượng học sinh đang chờ duyệt.
   - Bảng quản lý học sinh theo lớp: Bộ lọc trạng thái thành viên (`Tất cả`, `Chờ duyệt`, `Đã duyệt`), thông tin hiển thị tên / ngôn ngữ / ID / ngày cập nhật cuối.
   - Các nút hành động xử lý đơn phê duyệt ngay lập tức: "✓ Phê duyệt", "✕ Từ chối", "Thu hồi quyền", "Phê duyệt lại".

4. [`apps/web/app/learning-shell.tsx`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/web/app/learning-shell.tsx):
   - Nhúng `<StudentClassesSection />` vào `LearningHome` (`/`).
   - Tích hợp `<TeacherClassesSection />` vào Tab 1 ("Lớp học") của `TeacherHome` (`/teacher`).

### 2.2. Backend API
1. [`apps/api/src/classes/classes.service.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/classes/classes.service.ts):
   - Thêm phương thức `listForUser(userId: string)` tự động phân loại vai trò giáo viên qua MongoDB record để trả về danh sách lớp học giảng dạy kèm bộ đếm thành viên (`approvedCount`, `pendingCount`) hoặc danh sách lớp học tham gia của học sinh.
2. [`apps/api/src/classes/classes.controller.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/classes/classes.controller.ts):
   - Cập nhật handler `GET /api/v1/classes` gọi `listForUser(req.user!.clerkUserId)`.

---

## 3. Bằng chứng kiểm thử tự động E2E Browser

Kịch bản kiểm thử tự động toàn diện được thực thi trực tiếp trên Google Chrome qua Chrome DevTools Protocol (CDP) tại [`.tools/p202-classes-ui.mjs`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/.tools/p202-classes-ui.mjs) với **31/31 kiểm tra đạt 100%**:

```text
[P2-02] Starting End-to-End Browser Validation using test code: KZB5AS
Launching headless Chrome on port 9226 ...
Connected to CDP at ws://127.0.0.1:9226/devtools/browser/9d8bd216-bf66-41a7-abad-8fdb782a0460

--- Phase 1: Guest Browser Checks ---
  ✓ Guest sees classes section prompt on home page
  ✓ Guest sees sign in button to join classes
  ✓ Guest no horizontal overflow at 1280px
  ✓ Guest no horizontal overflow at 768px
  ✓ Guest no horizontal overflow at 390px
  ✓ Guest no horizontal overflow at 320px
  ✓ Guest UI switches to English
  ✓ Guest UI switches back to Vietnamese
  ✓ Guest on /teacher shows access restriction

--- Phase 2: Teacher Workspace & Class Creation ---
  Teacher signed in.
  ✓ Teacher classes tab renders create class form
  ✓ Created class appears in teacher list with code and 0 members
  ✓ Duplicate class code rejected with clear error alert
  ✓ Teacher classes view no horizontal overflow at 1280px
  ✓ Teacher classes view no horizontal overflow at 768px
  ✓ Teacher classes view no horizontal overflow at 390px
  ✓ Teacher classes view no horizontal overflow at 320px
  Teacher signed out.

--- Phase 3: Student Join Class UI Flow ---
  Student signed in.
  ✓ Authenticated student sees join class input and classes section
  ✓ Invalid class code shows localized error alert
  ✓ Student join request shows success and displays pending status badge
  ✓ Duplicate join request while pending rejected with warning
  ✓ Student pending view no horizontal overflow at 1280px
  ✓ Student pending view no horizontal overflow at 768px
  ✓ Student pending view no horizontal overflow at 390px
  ✓ Student pending view no horizontal overflow at 320px
  Student signed out.

--- Phase 4: Teacher Approval UI Flow ---
  ✓ Teacher class card shows pending request count badge
  ✓ Class member list displays pending student with Approve and Reject buttons
  ✓ Teacher approval transitions student status to Đã duyệt and exposes Thu hồi quyền
  Teacher signed out after approval.

--- Phase 5: Student Approved State, Leave & Re-apply ---
  ✓ Student sees approved status badge (Đã duyệt · Thành viên) and Rời lớp button
  ✓ Confirmation prompt appears before leaving class
  ✓ Student successfully leaves class; status transitions to Đã rời lớp with Tham gia lại button
  ✓ Student re-applies successfully; status transitions back to Đang chờ duyệt
  Student signed out after re-apply.

--- Phase 6: Saving Evidence ---
All 31 browser validation checks passed successfully!
```

### Các tệp bằng chứng sinh ra:
- Dữ liệu kết quả: [`docs/validation/P2-02-browser-evidence.json`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-browser-evidence.json)
- Ảnh chụp màn hình:
  - Khách vãng lai: [`P2-02-guest-desktop.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-guest-desktop.png), [`P2-02-guest-mobile.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-guest-mobile.png)
  - Giáo viên tạo lớp: [`P2-02-teacher-desktop.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-teacher-desktop.png), [`P2-02-teacher-mobile.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-teacher-mobile.png)
  - Học sinh gửi yêu cầu (Pending): [`P2-02-student-pending-desktop.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-student-pending-desktop.png), [`P2-02-student-pending-mobile.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-student-pending-mobile.png)
  - Giáo viên phê duyệt thành công: [`P2-02-teacher-approved.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-teacher-approved.png)
  - Học sinh rời lớp & tham gia lại: [`P2-02-student-reapplied.png`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-02-student-reapplied.png)

---

## 4. Kiểm tra Build & Unit / Contract Tests
- `pnpm -r run build`: Exit code 0 (`@kazhen/api` tsc compiled, `@kazhen/web` Next.js 16.3.6 Turbopack compiled).
- `pnpm --filter @kazhen/api run test:classes`: 15/15 tests pass.
- `pnpm --filter @kazhen/api run test:classes-db`: MongoDB Atlas replica set live test pass.

---

## 5. Kết luận
Ticket `P2-02` đã hoàn thành đầy đủ toàn bộ yêu cầu trong `kanban.md`, `prd.md` và `plan.md`. Luồng mã → chờ duyệt → phê duyệt → rời lớp → xin gia nhập lại đã được kiểm chứng hoạt động thực tế trên cả giao diện desktop và mobile.
