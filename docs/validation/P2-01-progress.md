# Nghiệm thu P2-01 — Class & Membership API

Ngày: 2026-09-30.  
Trạng thái: **Done**.  
Ticket: **P2-01** — Class/membership API: tạo mã, join, pending/approve/reject, rời/loại thành viên và quyền nội dung.  
Tham chiếu yêu cầu: PRD FR-02, BR-04, AC-02; plan.md mục 2.3, 4.1, 5.2; kanban.md Phase 2.

---

## 1. Phạm vi đã hoàn thành

1. **Class API (`/api/v1/classes`):**
   - `POST /classes`: Chỉ giáo viên (`RolesGuard`, `role === 'teacher'`) được tạo lớp. Hỗ trợ đặt mã lớp tùy chỉnh (`code` 4-16 ký tự chữ/số) hoặc tự động sinh mã ngẫu nhiên 6 ký tự viết hoa duy nhất. Trả về `201 Created` kèm thông tin lớp và `status: 'active'`. Từ chối trùng mã với `409 Conflict` (`CLASS_CODE_EXISTS`). Từ chối tên trống với `400 Validation Error`.
   - `GET /classes`: Giáo viên xem danh sách các lớp do mình tạo kèm số lượng thành viên `approvedCount` và `pendingCount`. Học sinh xem danh sách các lớp đã tham gia kèm trạng thái duyệt.
   - `GET /classes/:classId`: Xem chi tiết thông tin lớp học và trạng thái thành viên của người gọi.
   - `GET /classes/:classId/members`: Chỉ giáo viên sở hữu lớp mới có quyền xem danh sách thành viên (`status`, `statusHistory`, `displayName`, `locale`). Người dùng khác bị chặn `403 Forbidden`.

2. **Join Class API (`POST /api/v1/classes/join`):**
   - Học sinh nhập mã mời tham gia lớp (không phân biệt chữ hoa/thường).
   - Mã không tồn tại: Trả về `404 Not Found` (`CLASS_NOT_FOUND`).
   - Lớp không hoạt động (`status !== 'active'`): Trả về `400 Bad Request` (`CLASS_NOT_ACTIVE`).
   - Giáo viên tham gia lớp của chính mình: Trả về `400 Bad Request` (`CANNOT_JOIN_OWN_CLASS`).
   - Đã là thành viên được duyệt (`status === 'approved'`): Trả về `409 Conflict` (`ALREADY_MEMBER`).
   - Đang có yêu cầu chờ duyệt (`status === 'pending'`): Trả về `409 Conflict` (`JOIN_REQUEST_PENDING`).
   - Tham gia lần đầu: Tạo bản ghi `ClassMembership` với `status: 'pending'` và bản ghi lịch sử `statusHistory` đầu tiên (`changedBy: userId`).
   - Tái đăng ký (Re-application): Học sinh từng bị từ chối (`rejected`), bị thu hồi quyền (`revoked`) hoặc đã rời lớp (`left`) khi nhập lại mã sẽ được cập nhật trạng thái trở lại `'pending'` và ghi nối tiếp vào `statusHistory`.

3. **Quyết định thành viên của giáo viên (`PATCH /api/v1/classes/:classId/members/:memberId`):**
   - Chỉ giáo viên sở hữu lớp được thực hiện (`RolesGuard`, `teacherId === clerkUserId`), người khác bị chặn `403 Forbidden`.
   - Chấp nhận các quyết định: `'approved'` (duyệt), `'rejected'` (từ chối), `'revoked'` (thu hồi/loại khỏi lớp).
   - `:memberId` hỗ trợ cả `userId` (clerkUserId) lẫn `_id` của membership.
   - Cập nhật nguyên tử trạng thái `status` và ghi nhận nhật ký kiểm toán `statusHistory` gồm `status`, `changedAt`, `changedBy` (giáo viên).

4. **Học sinh rời lớp (`POST /api/v1/classes/:classId/leave`):**
   - Thành viên lớp gọi rời lớp: Trả về `200 OK`, chuyển trạng thái thành `'left'`, ghi nhận `statusHistory` (`changedBy: userId`).
   - Người không thuộc lớp hoặc trạng thái không hợp lệ bị từ chối `404 / 400`.
   - **Tuân thủ triệt để BR-04:** Học sinh rời lớp chỉ bị mất quyền truy cập bài học riêng của lớp; toàn bộ tiến trình học tập, lịch sử câu trả lời (`practiceAnswers`) và điểm kinh nghiệm (`xpEvents`) cá nhân được bảo toàn nguyên vẹn trên database, không bị xóa.

5. **Quyền nội dung và lớp (Content Access Authorization):**
   - Cung cấp hàm dịch vụ dùng chung `ClassesService.canAccessClassContent(userId, classId)`:
     - Lớp không tồn tại hoặc đã lưu trữ (`archived`): trả về `false`.
     - Giáo viên sở hữu lớp: trả về `true`.
     - Thành viên có `status === 'approved'`: trả về `true`.
     - Thành viên có `status === 'pending'`: trả về `false` (BR-04, AC-02).
     - Thành viên có `status` là `'rejected'`, `'left'`, `'revoked'`: trả về `false`.
     - Người dùng thuộc lớp khác hoặc chưa từng tham gia: trả về `false`.
   - Endpoint `GET /api/v1/classes/:classId/access` trả về chi tiết `{ classId, hasAccess, role, status }`.
   - Endpoint `GET /api/v1/classes/memberships/me` trả về danh sách toàn bộ các lớp mà người dùng hiện tại đã tham gia.

---

## 2. File và thành phần thay đổi

| File | Trách nhiệm |
| --- | --- |
| `apps/api/src/classes/schemas/class.schema.ts` | Schema lớp học `LearningClass` với unique index trên `code`, trường `status` mặc định `active`. |
| `apps/api/src/classes/schemas/membership.schema.ts` | Schema `ClassMembership` với unique compound index `(classId, userId)` và mảng kiểm toán `statusHistory`. |
| `apps/api/src/classes/classes.repository.ts` | Repository `ClassesRepository` hỗ trợ `create`, `findByCode`, `findById`, `findByTeacherId`, `updateStatus` (`returnDocument: 'after'`). |
| `apps/api/src/classes/memberships.repository.ts` | Repository `MembershipsRepository` hỗ trợ `create`, `find`, `findByClassId`, `findByUserId`, `findByClassAndMember`, `updateStatus`. |
| `apps/api/src/classes/classes.dto.ts` | `CreateClassDto`, `JoinClassDto`, `MembershipDecisionDto` với class-validator và Swagger metadata. |
| `apps/api/src/classes/classes.service.ts` | Logic nghiệp vụ lớp học, sinh mã tự động, join, duyệt thành viên, rời lớp, và kiểm tra quyền nội dung `canAccessClassContent`. |
| `apps/api/src/classes/classes.controller.ts` | REST Controller dưới `/api/v1/classes` với đầy đủ guards `AuthGuard`, `RolesGuard('teacher')`, headers `no-store` và DTO validation. |
| `apps/api/src/classes/classes.module.ts` | Module đăng ký controller và service, export `ClassesService` cho các module bài học/media tiếp theo. |
| `apps/api/src/app.module.ts` | Khai báo `ClassesModule` vào ứng dụng chính. |
| `apps/api/package.json` | Bổ sung scripts `test:classes` và `test:classes-db`. |
| `apps/api/test/classes-contract.test.mjs` | Test suite 15 kịch bản HTTP contract & authorization. |
| `apps/api/test/classes-db.test.mjs` | Test suite tích hợp MongoDB Atlas thực tế trong namespace cách ly `kazhen_test_p201_*`. |
| `docs/validation/P2-01-db-evidence.json` | Bằng chứng runtime probe ghi nhận trực tiếp từ MongoDB Atlas replica set. |

---

## 3. Bằng chứng kiểm tra và kết quả thực tế

### 3.1. Build và Typecheck
- **Workspace Build (`pnpm -r run build`):** Exit code 0 (cả `apps/api` và `apps/web` Turbopack biên dịch thành công).
- **Web Typecheck (`pnpm --filter @kazhen/web typecheck`):** Exit code 0 (`next typegen && tsc --noEmit`).
- **API Typecheck (`pnpm --filter @kazhen/api typecheck`):** Exit code 0 (`tsc -p tsconfig.json --noEmit`).

### 3.2. Kiểm thử hợp đồng HTTP (`apps/api/test/classes-contract.test.mjs`)
Toàn bộ **15/15 tests PASS**:
1. `Teacher creates class with valid name and code; rejects non-teacher with 403`: PASS.
2. `Reject duplicate class code with 409 Conflict`: PASS.
3. `Validation: reject empty name with 400 Validation Error`: PASS.
4. `Auto-generates unique 6-character uppercase code when code is omitted`: PASS.
5. `Student joins class by code -> status pending; reject non-existent code with 404`: PASS.
6. `Duplicate join request when already pending rejected with 409 Conflict`: PASS.
7. `Content access check: pending student has no access (false); teacher has access (true)`: PASS.
8. `Teacher lists class members; other teacher or student rejected with 403`: PASS.
9. `Teacher approves student; status updates to approved with statusHistory audit`: PASS.
10. `Approved student calling join again rejected with 409 Conflict`: PASS.
11. `Student leaves class; status transitions to left and loses content access`: PASS.
12. `Student re-applies after leaving; status transitions back to pending`: PASS.
13. `Teacher re-approves then revokes member; revoked member loses content access`: PASS.
14. `Student views joined memberships via GET /classes/memberships/me`: PASS.

### 3.3. Kiểm thử trên MongoDB Atlas Replica Set thật (`apps/api/test/classes-db.test.mjs`)
Chạy trực tiếp trên cụm MongoDB Atlas Singapore trong database cách ly `kazhen_test_p201_muo0gqn2_71b86d`. Kết quả ghi nhận tại [`P2-01-db-evidence.json`](./P2-01-db-evidence.json):
- **Class Code Unique Race:** 5 request tạo lớp đồng thời cùng mã `RACE88` $\rightarrow$ đúng 1 request thành công, 4 request bị chặn bởi lỗi MongoDB E11000 duplicate key error.
- **Membership Unique Compound Index Race:** 5 request tham gia lớp đồng thời của cùng 1 học sinh $\rightarrow$ đúng 1 request thành công, 4 request bị chặn bởi lỗi E11000.
- **Audit History & Status Lifecycle:** Kiểm chứng chuỗi chuyển trạng thái `pending` $\rightarrow$ `approved` $\rightarrow$ `left` $\rightarrow$ `pending` (tái đăng ký) $\rightarrow$ `approved` $\rightarrow$ `revoked` với đầy đủ lịch sử `statusHistory` và `changedBy`.
- **Content Access Enforcement:** Quyền truy cập nội dung lớp học (`hasAccess`) được bảo vệ chính xác: Giáo viên (`true`), Học sinh đã duyệt (`true`), Học sinh chờ duyệt (`false`), Học sinh đã rời lớp (`false`), Học sinh bị thu hồi (`false`), Học sinh lớp khác (`false`).
- **Teardown:** Database test đã được dọn sạch và drop hoàn toàn sau khi chạy xong.

### 3.4. Kiểm thử toàn bộ hệ thống API Backend
`node --test apps/api/test/*.test.mjs`: **67/67 tests PASS** (0 fail, 0 skipped, thời gian 14.0s).

---

## 4. Hạn chế và phạm vi tiếp theo

1. Ticket P2-01 hoàn thiện tầng Backend REST API và phân quyền cho Class/Membership. Giao diện người dùng cho học sinh nhập mã lớp và giáo viên duyệt học sinh sẽ được xây dựng ở ticket **P2-02**.
2. Schemas bài học (`lessonVersions`, `activities`) và kiểm tra xuất bản thuộc ticket **P2-03**.

---

## 5. Kết luận

- Ticket **P2-01** đã hoàn thành 100% tiêu chí nghiệm thu của [kanban.md](../../docs/kanban.md), đáp ứng đầy đủ FR-02, BR-04 và AC-02.
- Trạng thái ticket: **Done**.
- Ticket tiếp theo đủ điều kiện chuyển sang Ready: **P2-02** (UI nhập mã/trạng thái của học sinh; tạo lớp/duyệt của giáo viên).
