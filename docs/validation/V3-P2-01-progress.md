# V3-P2-01 — Authoring, publish, version backend và UI

Ngày kiểm tra: 2026-10-06, giờ Việt Nam. **Done.**

## 1. Mục tiêu và phạm vi ticket

Triển khai quy trình soạn thảo đề bài (authoring), xuất bản (publish), quản lý phiên bản (versioning & pinning), bảng tiêu chí chấm (rubric snapshot), lịch bài tập (schedule) và lưu trữ (archive semantics) cho giáo viên cả backend API lẫn giao diện web frontend theo [PRD](../prd.md) §3.3, V3-AC-01, BR-05, [plan](../plan.md) §11, [thiết kế V3](../v3-design.md) §4/§5 và các quyết định D01/D02/D05/D06:

1. **Loại bài và chính sách phương thức (Kind & Method Policy)**:
   - `kind: "speaking"`: Bắt buộc `methodPolicy: "audio"`. Bất kỳ phương thức nào khác đều bị từ chối với HTTP 400 `OPEN_RUBRIC_INVALID`.
   - `kind: "writing"`: Cho phép các phương thức `methodPolicy: "text" | "image" | "text_image"`.
2. **Kiểm tra tính hợp lệ của Rubric (Rubric Snapshot Invariants)**:
   - Mã tiêu chí (`id`): Phải khớp định dạng regex `^[A-Za-z0-9_-]{1,64}$`.
   - Tên tiêu chí (`name`): Bắt buộc chuỗi ký tự khác rỗng.
   - Điểm tối đa (`maxScore`): Số hữu hạn dương (`isFinite(n) && n > 0`).
   - Trọng số (`weight`): Số hữu hạn dương (`isFinite(n) && n > 0`).
   - Tính duy nhất: Cấm trùng lặp mã tiêu chí (`id`). Bất kỳ vi phạm nào đều bị chặn với HTTP 400 `OPEN_RUBRIC_INVALID`.
3. **Lịch làm bài (Schedule Validation)**:
   - Nếu cả `opensAt` và `deadline` đều được thiết lập: Bắt buộc `opensAt < deadline`. Nếu `opensAt >= deadline`, trả về HTTP 400 `OPEN_SCHEDULE_INVALID`.
4. **Kiểm soát đồng thời lạc quan (OCC Revision Guard)**:
   - Các thao tác cập nhật (`PATCH /open-activities/:id`), xuất bản (`POST /open-activities/:id/publish`), và lưu trữ (`POST /open-activities/:id/archive`) bắt buộc đối chiếu `expectedRevision`.
   - Nếu `expectedRevision` không khớp revision hiện tại của activity trong DB, trả về HTTP 409 `OPEN_REVISION_CONFLICT`.
5. **Đảm bảo tính bất biến và lưu vết lặp (Idempotency via OperationKey)**:
   - Cung cấp `operationKey` trên các endpoint thay đổi trạng thái (create, publish, archive). Nếu gặp lại cùng operation key, hệ thống trả về kết quả cũ qua `OpenOperationReceipt`, ngăn chặn tạo trùng lặp.
6. **Phiên bản hóa và ghim phiên bản (Versioning & Version Pinning)**:
   - Sau khi bài tập đã xuất bản (`status: "published"`), việc sửa đề bài diễn ra trên `draftSnapshot`.
   - Khi xuất bản lại, hệ thống tạo một bản ghi `OpenActivityVersion` mới bất biến (`v2`, `v3`...) với `snapshotChecksum` (sha256).
   - Học sinh đã bắt đầu làm bài trước đó giữ nguyên phiên bản đã ghim (`pinned version: 1`), không bị ảnh hưởng bởi bản cập nhật đề của giáo viên.
   - Học sinh mới bắt đầu làm bài sau khi xuất bản bản sửa đổi sẽ được ghim phiên bản mới nhất (`pinned version: 2`).
7. **Quy tắc lưu trữ an toàn (Archive Semantics)**:
   - Giáo viên có thể lưu trữ bài tập (`status: "archived"`).
   - Khi đã archived: Chặn toàn bộ hành vi sửa bản nháp của giáo viên, chặn xuất bản lại, chặn học sinh tạo bản nháp mới, chặn sửa bản nháp hiện có, và chặn nộp bài với HTTP 400 `OPEN_ACTIVITY_ARCHIVED`.
   - Tất cả dữ liệu bài nộp cũ, điểm số, bản ghi phiên bản lịch sử được bảo toàn vĩnh viễn không bị xóa.
8. **Giao diện quản lý Web dành cho giáo viên (Teacher Web UI)**:
   - Tạo mới phân hệ "Bài nói & viết" trong Teacher Portal (`apps/web`).
   - Cho phép chọn lớp, xem danh sách bài tập, xem chi tiết từng bài.
   - Form soạn thảo bản nháp trực quan: chọn dạng bài (Nói / Viết), phương thức nộp (Ghi âm, Gõ chữ Hán, Chụp ảnh, Gõ chữ & Ảnh), tiêu đề, hướng dẫn.
   - Rubric builder động: thêm/xóa/sửa tiêu chí chấm, điểm tối đa, trọng số, mô tả chi tiết.
   - Quản lý lịch: ngày mở bài (`opensAt`) và hạn nộp (`deadline`).
   - Nút Xuất bản và Lưu trữ có xác nhận, hiển thị lỗi chuẩn hóa theo mã lỗi contract (`OPEN_REVISION_CONFLICT`, `OPEN_RUBRIC_INVALID`, `OPEN_SCHEDULE_INVALID`, `OPEN_ACTIVITY_ARCHIVED`).

---

## 2. Kiến trúc và các file triển khai

| File | Trách nhiệm |
| --- | --- |
| `apps/api/src/open-work/open-work.service.ts` | Triển khai validation rules (`validateCriterionList`, `validateMethodPolicyForKind`, `validateActivitySchedule`), OCC revision guards, idempotency receipts, version increment & checksum computation, student draft version pinning, và archive lifecycle guards. |
| `apps/api/test/v3-p2-01-authoring.test.mjs` | Test suite 10 test cases tự động kiểm tra toàn bộ 9 nhóm assertions của ticket V3-P2-01. |
| `apps/web/app/open-activities-api.ts` | API client kết nối backend V3 open-activities cho giáo viên: tạo, sửa, xuất bản, lưu trữ, danh sách bài tập. |
| `apps/web/app/teacher-open-activities.tsx` | React UI component quản lý bài tập mở cho giáo viên: chọn lớp, danh sách bài tập, form soạn thảo, dynamic rubric builder, publish, archive. |
| `apps/web/app/ui/navigation-icon.tsx` | Mở rộng icon `edit` vào tập icon hợp lệ của `NavigationIcon`. |
| `apps/web/app/workspace-navigation.ts` | Thêm tab "Bài nói & viết" (`open-activities`) vào danh mục điều hướng của giáo viên (`TEACHER_NAVIGATION`). |
| `apps/web/app/learning-shell.tsx` | Đăng ký lazy component `open-activities` cho Teacher portal. |

---

## 3. Bằng chứng kiểm thử và Assertions

### Kết quả chạy kiểm thử tự động:
```bash
node --test apps/api/test/v3-p2-01-authoring.test.mjs apps/api/test/v3-p1-04-reconciliation.test.mjs apps/api/test/v3-p1-03-media-gateway.test.mjs apps/api/test/v3-p1-02-auth-dto.test.mjs apps/api/test/contract.test.mjs
```
Kết quả: **53/53 tests PASS** (10 tests V3-P2-01, 10 tests V3-P1-04, 8 tests V3-P1-03, 14 tests V3-P1-02, 11 tests contract).

### Kiểm tra biên dịch (Typecheck & Build):
1. **Backend API (`apps/api`)**:
   `pnpm --filter api run build` hoàn thành với mã thoát 0 (0 compilation errors).
2. **Frontend Web (`apps/web`)**:
   `pnpm --filter web run build` (Next.js 16.3.6 Turbopack) hoàn thành với mã thoát 0 (0 errors, 9/9 pages generated).

---

## 4. Chi tiết 10 kiểm chứng tự động của V3-P2-01

1. **Authoring & Validation Invariants (Speaking & Writing)**:
   - Bài nói bắt buộc `methodPolicy: "audio"`; từ chối nếu truyền `text` với 400 `OPEN_RUBRIC_INVALID`.
   - Bài viết chấp nhận `text`, `image`, `text_image`.
2. **Rubric Snapshot Validation**:
   - Chặn tiêu chí có mã trùng lặp (`duplicate id`).
   - Chặn tiêu chí có điểm âm hoặc trọng số không hợp lệ.
   - Chặn tiêu chí có mã không đúng regex.
3. **Schedule Validation**:
   - Chặn cấu hình lịch khi `opensAt >= deadline` với 400 `OPEN_SCHEDULE_INVALID`.
4. **OCC Revision Guard (expectedRevision)**:
   - Sửa bài tập với revision cũ bị từ chối 409 `OPEN_REVISION_CONFLICT`.
   - Xuất bản với revision cũ bị từ chối 409 `OPEN_REVISION_CONFLICT`.
5. **Idempotency via OperationKey**:
   - Replay cùng `operationKey` khi tạo hoặc xuất bản trả về receipt cũ, không duplicate hoạt động.
6. **Versioning và Snapshot Immutability (v1 -> v2)**:
   - Xuất bản bản sửa đổi tạo version mới `v2` với `snapshotChecksum` sha256 độc lập.
7. **Student Draft Version Pinning**:
   - Học sinh đã tạo draft ở `v1` được ghim (`pinnedVersion: 1`), nội dung snapshot không đổi khi giáo viên xuất bản `v2`.
   - Học sinh mới mở draft nhận `v2`.
8. **Archive Semantics & Protection**:
   - Bài tập đã lưu trữ (`archived`) chặn sửa draft với 400 `OPEN_ACTIVITY_ARCHIVED`.
   - Chặn học sinh tạo bản nháp mới hoặc nộp bài trên bài tập đã lưu trữ.
   - Lịch sử bài nộp cũ được bảo toàn vĩnh viễn.
