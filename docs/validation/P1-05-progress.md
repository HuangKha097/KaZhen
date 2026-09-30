# P1-05 — Guards, CORS/authorizedParties, Ownership & Teacher Role

Ngày: 2026-09-30. Trạng thái: **Done** (Đã kiểm chứng runtime HTTP contract, CORS allowlist, authorizedParties, backend role guards, ownership protection, và cơ chế gán tài khoản giáo viên trên MongoDB Atlas).

## 1. Phạm vi và nguồn đã đọc

- `AGENTS.md`; `kanban.md` P1-05 & dependencies (`P1-03`, `P1-04`); PRD §3.1, FR-01, FR-12, FR-13, BR-04, AC-02; plan §3.1, §4, §7.3; validation `P1-03`, `P1-04`.
- Tuân thủ nghiêm ngặt kỷ luật phạm vi: không làm trước Phase 2 (P2-01 Class API hay P2-03 Lesson API); không sửa đổi UI P1-06; không nới lỏng wildcard origins.

## 2. Phần đã thực hiện

1. **Guards & Backend Authorization Infrastructure (`apps/api/src/auth/`):**
   - **`AuthGuard` (`auth.guard.ts`):**
     - Bắt buộc header `Authorization: Bearer <token>`. Từ chối yêu cầu thiếu header, sai định dạng hoặc token rỗng với HTTP 401 `UNAUTHENTICATED`.
     - Xác thực chữ ký số và thời hạn qua Clerk SDK `verifyToken`.
     - Kiểm tra claim `azp` (Authorized Party) trong session token dựa trên thứ tự ưu tiên `AUTHORIZED_PARTIES` -> `ALLOWED_ORIGINS` -> `FRONTEND_ORIGIN`. Từ chối ngay token có `azp` không nằm trong danh sách cho phép với HTTP 401.
     - Nghiêm cấm wildcard patterns (như `*.vercel.app`) theo đúng quy định tại plan §7.3.
     - Gắn danh tính xác thực vào `request.user` (`clerkUserId` và `claims`).
   - **`RolesGuard` (`roles.guard.ts`) & `@Roles()` (`roles.decorator.ts`):**
     - Đọc metadata vai trò yêu cầu từ handler/controller.
     - Bắt buộc xác thực người dùng. Trích xuất hồ sơ thực tế từ database (`users` collection trong Atlas replica set) qua `UsersRepository.findByClerkId`.
     - Tuyệt đối không tin cậy claim role hay `userId` từ phía client/request body.
     - Kiểm tra tombstone: tài khoản `status: "deleted"` bị từ chối ngay với HTTP 403 `FORBIDDEN`.
     - So khớp vai trò với dữ liệu database: học sinh (`role: "student"`) truy cập endpoint yêu cầu giáo viên (`role: "teacher"`) bị chặn với HTTP 403 `FORBIDDEN`.
     - Gắn `request.dbUser` để các middleware/guard phía sau không phải query lặp lại.
   - **`OwnershipGuard` (`ownership.guard.ts`) & `@CheckOwnership()`:**
     - Bảo vệ quyền sở hữu tài nguyên: chỉ cho phép chủ sở hữu tài nguyên truy cập/chỉnh sửa dữ liệu cá nhân (`userId === targetId`).
     - Hỗ trợ cờ `allowTeacher: true` cho phép giáo viên quản lý học liệu/học sinh của lớp.
     - Chống mạo danh trong body (Body Impersonation Prevention): từ chối với HTTP 403 nếu body chứa `userId` hoặc `clerkUserId` khác với danh tính trong token.
   - **`CurrentUser` (`current-user.decorator.ts`) & `UserRole` (`user-role.enum.ts`):**
     - Cung cấp decorator chuẩn để controller inject danh tính xác thực hoặc database user an toàn.

2. **CORS Allowlist & Wildcard Prevention (`apps/api/src/main.ts`):**
   - Phân tích danh sách origins từ `AUTHORIZED_PARTIES`, `ALLOWED_ORIGINS`, `FRONTEND_ORIGIN`.
   - Kiểm tra nghiêm ngặt `assertNoWildcard`: ném exception nếu cấu hình chứa wildcard `*`, ngăn chặn hoàn toàn nguy cơ lọt origin `*.vercel.app`.
   - CORS middleware: chỉ phản hồi header `Access-Control-Allow-Origin` cho origins trong allowlist (ví dụ `http://localhost:3000`). Từ chối origin lạ.
   - Whitelist các methods (`GET, POST, PUT, PATCH, DELETE, OPTIONS`) và headers cần thiết (`Authorization, Content-Type, svix-*`, ...).

3. **Cơ chế gán tài khoản giáo viên rõ ràng & Bền vững:**
   - **Quy tắc bảo vệ không leo thang:**
     - Đăng ký mới (`findOrCreateFromClerk`) mặc định 100% là `role: "student"`. Người đăng ký đầu tiên KHÔNG tự động trở thành giáo viên.
     - Payload `PATCH /me` chỉ cho phép `displayName` và `locale`. Client gửi `{ role: "teacher" }` bị chặn ở tầng `ContractValidationPipe` với HTTP 400 `VALIDATION_ERROR`.
     - Webhook `user.updated` chỉ cập nhật tên hiển thị/locale; tuyệt đối không bao giờ ghi đè hoặc hạ quyền tài khoản đã là `teacher`.
   - **Phương thức Repository & Service:**
     - `UsersRepository.setRole(clerkUserId, role)`: kiểm tra role hợp lệ (`student` | `teacher`), từ chối tài khoản deleted (403), cập nhật nguyên tử trên Atlas.
     - `UsersService.assignRole(clerkUserId, role)`: cung cấp service method auditable.
   - **CLI Operation Tool (`apps/api/scripts/assign-role.mjs`):**
     - Script quản trị chuyên dụng: `node scripts/assign-role.mjs <clerkUserId> <student|teacher>` (hoặc `pnpm assign-role <clerkUserId> <role>`).
     - Kết nối trực tiếp Atlas, kiểm tra người dùng, ghi log xác nhận phân quyền chi tiết (previous role, new role, timestamp).

## 3. Kiểm chứng thực tế

| Kiểm tra | Kết quả | Ghi chú bằng chứng |
| --- | --- | --- |
| Typecheck workspace | Exit 0 | `pnpm typecheck` đạt 100% `apps/api` và `apps/web` |
| Build workspace | Exit 0 | `pnpm build` đạt (Next.js 16.3.6 Turbopack & API TypeScript) |
| Guards HTTP Contract (`test:guards`) | 14/14 pass | - Missing/malformed/empty token -> 401 UNAUTHENTICATED<br>- Valid azp allowed, invalid azp -> 401<br>- CORS allowed origin nhận header, disallowed bị chặn<br>- Student gọi teacher endpoint -> 403 FORBIDDEN<br>- Teacher gọi teacher endpoint -> 200 OK<br>- Teacher gọi student endpoint -> 403 FORBIDDEN<br>- Shared endpoint cho phép cả hai -> 200 OK<br>- Deleted user token -> 403 FORBIDDEN<br>- OwnershipGuard cho phép chủ sở hữu -> 200 OK<br>- OwnershipGuard chặn user khác -> 403 FORBIDDEN<br>- Chặn body impersonation -> 403 FORBIDDEN<br>- Cho phép teacher override khi cấu hình -> 201 Created<br>- `setRole` gán/hạ quyền và từ chối deleted/invalid role |
| Live Atlas DB Lifecycle (`test:guards-db`) | 1/1 pass (10 steps) | Chạy trên cụm MongoDB Atlas thực tế trong namespace cô lập (`kazhen_test_p105_*`):<br>1. User mới tạo mặc định `role: "student"`<br>2. Gán quyền giáo viên qua `UsersService.assignRole` -> cập nhật `teacher`<br>3. Gán quyền qua CLI `scripts/assign-role.mjs` -> cập nhật `teacher`<br>4. Webhook `user.updated` đến sau KHÔNG ghi đè quyền teacher<br>5. Hạ quyền về `student` qua service thành công<br>6. Xóa user (`status: "deleted"`) và thử gán quyền -> ném 403 và CLI thoát mã 1<br>7. Thử gán role lạ `superadmin`/`admin` -> bị từ chối ngay<br>8. Database test được drop sạch 100% (`cleanup: true`) |
| Toàn bộ regression suites | 51/51 pass | - Contract suite: 10/10<br>- DB foundations: 9/9<br>- Profile HTTP: 7/7<br>- Profile DB: 1/1<br>- Webhooks HTTP: 8/8<br>- Webhooks DB: 1/1 (12 live assertions)<br>- Guards HTTP: 14/14<br>- Guards DB: 1/1 (10 live assertions) |

## 4. Nghiệm thu theo Kanban

Theo `kanban.md`:
*"Student không thành teacher qua signup/body; thiếu/sai token bị từ chối; quyền kiểm tra tại backend."*
1. **Student không thành teacher qua signup/body:** Đã chứng minh cả qua HTTP contract lẫn DB Atlas: đăng ký mới luôn là student; body `PATCH /me` bị từ chối 400 nếu truyền role; repository không nhận role từ client; webhook không ghi đè role.
2. **Thiếu/sai token bị từ chối:** Token thiếu, token rỗng, token sai format, chữ ký sai, hết hạn hoặc `azp` không thuộc allowlist đều bị từ chối 401 UNAUTHENTICATED.
3. **Quyền kiểm tra tại backend:** `RolesGuard` tra cứu trực tiếp từ MongoDB Atlas; student không thể gọi endpoint của teacher; tài khoản deleted bị chặn 403; quyền sở hữu được kiểm tra chặt chẽ bởi `OwnershipGuard`.
4. **Cách gán tài khoản giáo viên rõ ràng:** Cung cấp method `UsersRepository.setRole`, `UsersService.assignRole` và công cụ CLI vận hành chuẩn hóa `scripts/assign-role.mjs` (`pnpm assign-role <clerkUserId> <role>`).

Ticket **P1-05** hoàn thành toàn bộ yêu cầu và chính thức chuyển trạng thái sang **Done**.
