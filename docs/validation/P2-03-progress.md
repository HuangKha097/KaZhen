# Báo cáo tiến độ & nghiệm thu P2-03

## 1. Thông tin ticket

- **Mã ticket:** P2-03
- **Tên ticket:** Lesson/activity schemas, draft/published/archived, version, public/class scope và publish validation.
- **Trạng thái:** Done
- **Phụ thuộc:** P2-01 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 2), `docs/prd.md` (FR-12, BR-04, BR-05), `docs/plan.md` (Kiến trúc học liệu & Versioning).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` và `plan.md`:
1. **Phạm vi bài học & câu hỏi:**
   - Hỗ trợ loại hoạt động: Trắc nghiệm (`quiz`) và Ghép cặp (`matching`).
   - Đơn vị câu hỏi (`units`): đề bài (`prompt`), phiên âm (`pinyin`), dịch nghĩa (`translation`), âm thanh (`audioAssetId`), các lựa chọn (`options`), đáp án đúng (`correctAnswer`), giải thích (`explanation`), cờ bắt buộc có âm thanh (`requiresAudio`).
2. **Quy tắc xuất bản nghiêm ngặt (FR-12 & BR-05):**
   - Bài học phải có ít nhất 1 hoạt động và mỗi hoạt động có ít nhất 1 câu hỏi / cặp ghép.
   - Đối với câu trắc nghiệm: bắt buộc có prompt, ít nhất 2 options không rỗng, `correctAnswer` phải nằm trong options, và **bắt buộc phải có lời giải thích** (`explanation`). Nếu thiếu giải thích -> từ chối xuất bản (HTTP 400 VALIDATION_ERROR).
   - Đối với câu hỏi nghe (`requiresAudio: true`): **bắt buộc phải có `audioAssetId`**. Nếu thiếu audio -> từ chối xuất bản (HTTP 400 VALIDATION_ERROR).
   - Đối với hoạt động ghép cặp: bắt buộc có ít nhất 2 cặp ghép hoàn chỉnh (prompt và match target).
   - Bài học thuộc phạm vi lớp (`scope: "class"`): bắt buộc có `classId` hợp lệ và thuộc sở hữu của giáo viên.
3. **Tính bất biến của phiên bản đã xuất bản (Version Immutability - BR-05):**
   - Khi bài học được xuất bản (`status: "published"`), phiên bản hiện tại chuyển sang `published` kèm thời điểm `publishedAt`.
   - Các phiên bản đã xuất bản là **bất biến**, không được phép sửa đổi trực tiếp (chặn update qua HTTP 400 VALIDATION_ERROR).
   - Khi giáo viên muốn chỉnh sửa bài học đã xuất bản: gọi `POST /lessons/:lessonId/new-version` để tạo phiên bản nháp mới (với version tăng lên $N+1$).
   - Hệ thống tự động nhân bản (clone) toàn bộ hoạt động và câu hỏi từ phiên bản đã xuất bản sang phiên bản nháp mới.
   - Giáo viên chỉnh sửa trên phiên bản nháp mới; học sinh và người học làm bài vẫn tiếp tục nhìn thấy và truy cập phiên bản đã xuất bản cũ nguyên vẹn.
   - Khi phiên bản mới được xuất bản, phiên bản đã xuất bản cũ chuyển sang trạng thái `archived`, giữ nguyên toàn vẹn dữ liệu cho các lượt làm bài trong lịch sử.
4. **Kiểm soát quyền truy cập theo phạm vi (BR-04 & BR-05):**
   - Bài học ở trạng thái `draft`: chỉ giáo viên tạo bài mới có quyền xem và chỉnh sửa; học sinh và khách vãng lai bị ẩn hoàn toàn (HTTP 404).
   - Bài học công khai (`scope: "public"`): cho phép cả khách vãng lai (unauthenticated) và học sinh đăng nhập truy cập.
   - Bài học lớp riêng (`scope: "class"`): chỉ cho phép học sinh đã được phê duyệt (`approved`) trong lớp học đó truy cập (thông qua `canAccessClassContent`). Học sinh chưa duyệt / khác lớp / khách vãng lai bị từ chối với HTTP 403 Forbidden.
   - Bài học lưu trữ (`status: "archived"`): không cho phép xuất bản lại hoặc mở lượt làm bài mới.

---

## 3. Các thành phần đã triển khai

### 3.1. Schemas & Indexes (`apps/api/src/lessons/schemas/`)

- [`lesson.schema.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/schemas/lesson.schema.ts):
  - Định nghĩa thực thể `Lesson` với: `teacherId`, `title`, `slug`, `description`, `scope` (`public` | `class`), `classId`, `status` (`draft` | `published` | `archived`), `currentVersion`, `publishedVersion`.
  - Indexes: `{ teacherId: 1, status: 1 }` và `{ scope: 1, classId: 1, status: 1 }`.
- [`lesson-version.schema.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/schemas/lesson-version.schema.ts):
  - Định nghĩa thực thể `LessonVersion` với: `lessonId`, `version`, `status`, `title`, `description`, `visibility`, `allowedClassIds`, `content` (`text`, `pinyin`, `translation`, `audioAssetId`), `publishedAt`.
  - Unique Index: `{ lessonId: 1, version: 1 }` (unique: true) ngăn chặn tạo trùng phiên bản ở cấp cơ sở dữ liệu.
  - Index: `{ status: 1, lessonId: 1 }`.
- [`activity.schema.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/schemas/activity.schema.ts):
  - Định nghĩa thực thể `Activity` với: `lessonVersionId`, `type` (`quiz` | `matching`), `title`, `instructions`, `order`, và mảng `units` (`id`, `prompt`, `pinyin`, `translation`, `audioAssetId`, `options`, `correctAnswer`, `explanation`, `requiresAudio`).
  - Index: `{ lessonVersionId: 1 }`.

### 3.2. Repositories (`apps/api/src/lessons/`)

- [`lessons.repository.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/lessons.repository.ts):
  - `create`, `findById`, `findBySlug`, `findByTeacherId`, `findPublishedAvailable`, `update`, `countByTeacherId`.
- [`lesson-versions.repository.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/lesson-versions.repository.ts):
  - `create`, `findById`, `findDraft`, `findPublished`, `findByLessonAndVersion`, `update`, `archivePreviousPublished`.
- [`activities.repository.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/lessons/activities.repository.ts):
  - `create`, `findById`, `findByLessonVersionId`, `update`, `delete`.

### 3.3. DTOs & Validation (`apps/api/src/lessons/lessons.dto.ts`)

- `CreateLessonDto`: Tiêu đề, mô tả, phạm vi (public/class), classId, nội dung bài học.
- `UpdateLessonDto`: Cập nhật tiêu đề, mô tả, phạm vi, nội dung bài học.
- `ActivityUnitDto`: ID, prompt, pinyin, translation, audioAssetId, options, correctAnswer, explanation, requiresAudio.
- `CreateActivityDto` & `UpdateActivityDto`: Loại bài (quiz/matching), tiêu đề, hướng dẫn, thứ tự, danh sách units.

### 3.4. Guard Hỗ trợ Khách & Đăng nhập (`apps/api/src/auth/optional-auth.guard.ts`)

- [`optional-auth.guard.ts`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/apps/api/src/auth/optional-auth.guard.ts):
  - Cho phép người dùng chưa đăng nhập (khách vãng lai) truy cập các tài nguyên công khai mà không bị chặn 401.
  - Nếu request có Bearer token hợp lệ, tiến hành xác thực token qua Clerk và nạp thông tin người dùng từ cơ sở dữ liệu (`req.user`, `req.dbUser`) để phân quyền linh hoạt.

### 3.5. Business Logic Service (`apps/api/src/lessons/lessons.service.ts`)

- `createLesson`: Tạo bài học mới cùng phiên bản nháp 1 (v1 draft).
- `updateLesson`: Kiểm tra trạng thái bài; chặn sửa trực tiếp bài đã xuất bản; cho phép sửa bài ở trạng thái nháp.
- `addActivity`, `updateActivity`, `deleteActivity`: Thao tác trên hoạt động gắn với phiên bản nháp hiện tại.
- `publishLesson`: Kiểm tra toàn diện điều kiện xuất bản (FR-12 & BR-05):
  - Có ít nhất 1 hoạt động và các câu hỏi.
  - Quiz: có prompt, $\ge 2$ options, correctAnswer thuộc options, giải thích không rỗng.
  - Listening: nếu `requiresAudio: true` thì bắt buộc phải có `audioAssetId`.
  - Matching: ít nhất 2 cặp ghép hợp lệ.
  - Class-scoped: classId thuộc quyền sở hữu của giáo viên.
  - Đánh dấu phiên bản hiện tại thành `published`, lưu `publishedAt`, và lưu trữ (`archived`) các phiên bản xuất bản cũ.
- `createDraftVersion`: Tạo phiên bản nháp $N+1$ từ phiên bản đã xuất bản, tự động sao chép toàn bộ hoạt động sang phiên bản mới.
- `archiveLesson`: Chuyển trạng thái bài học thành `archived`.
- `getLesson`: Phân quyền xem bài học (giáo viên xem bản nháp/xuất bản của mình; học sinh/khách chỉ xem bản đã xuất bản; kiểm tra quyền lớp riêng qua `canAccessClassContent`).
- `listLessons`: Giáo viên xem toàn bộ bài của mình; học sinh/khách xem các bài public đã xuất bản và các bài của các lớp học mà học sinh đã được phê duyệt.

### 3.6. REST Controller Endpoints (`apps/api/src/lessons/lessons.controller.ts`)

| Phương thức | Đường dẫn API | Quyền | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/lessons` | Teacher | Giáo viên tạo bài học mới (phiên bản nháp 1) |
| `GET` | `/api/v1/lessons` | Public / Optional | Danh sách bài học cho học sinh / khách / giáo viên |
| `GET` | `/api/v1/lessons/:lessonId` | Public / Optional | Chi tiết bài học kèm hoạt động theo phân quyền |
| `PATCH` | `/api/v1/lessons/:lessonId` | Teacher | Cập nhật thông tin bài học và phiên bản nháp hiện tại |
| `POST` | `/api/v1/lessons/:lessonId/activities` | Teacher | Thêm hoạt động vào phiên bản nháp |
| `PATCH` | `/api/v1/lessons/:lessonId/activities/:activityId` | Teacher | Cập nhật hoạt động trong phiên bản nháp |
| `DELETE` | `/api/v1/lessons/:lessonId/activities/:activityId` | Teacher | Xóa hoạt động khỏi phiên bản nháp |
| `POST` | `/api/v1/lessons/:lessonId/publish` | Teacher | Xuất bản bài học (HTTP 200) |
| `POST` | `/api/v1/lessons/:lessonId/new-version` | Teacher | Tạo phiên bản nháp mới (với activities cloned) |
| `POST` | `/api/v1/lessons/:lessonId/archive` | Teacher | Lưu trữ bài học (HTTP 200) |

---

## 4. Bằng chứng kiểm thử tự động

### 4.1. Contract & Authorization Test Suite (`apps/api/test/lessons-contract.test.mjs`)

Chạy bằng `node --test test/lessons-contract.test.mjs`:
```text
▶ P2-03 Lessons contract, version immutability, scope & publish validation
  ✔ 1. Student or guest cannot create lessons; Teacher can create draft lesson (58.1501ms)
  ✔ 2. Class scope requires valid class owned by teacher (32.3154ms)
  ✔ 3. Teacher adds quiz activity to draft lesson (17.5015ms)
  ✔ 4. Publish rejects when quiz explanation is missing (BR-05 / FR-12) (6.8514ms)
  ✔ 5. Publish rejects when requiresAudio=true but audioAssetId is missing (27.2665ms)
  ✔ 6. Publish rejects matching activity with < 2 pairs (58.6304ms)
  ✔ 7. Lesson publishes successfully when all BR-05 & FR-12 checks pass (12.5671ms)
  ✔ 8. Published version cannot be modified directly without creating a new draft version (30.4814ms)
  ✔ 9. New draft version v2 clones activities and allows editing while v1 remains unchanged (60.5239ms)
  ✔ 10. Scope access control: draft hidden, public published visible to all, class-scoped restricted to approved members (109.9355ms)
  ✔ 11. Teacher archives lesson; archived lesson cannot be published (12.8993ms)
✔ P2-03 Lessons contract, version immutability, scope & publish validation (659.531ms)
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
```

### 4.2. MongoDB Atlas Replica Set Live Integration Suite (`apps/api/test/lessons-db.test.mjs`)

Chạy trong namespace cách ly trên MongoDB Atlas thực tế:
```text
✔ P2-03 Atlas lessons, version immutability, scope & publish validation in isolated namespace (7793.5799ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
```

File bằng chứng kiểm thử được ghi nhận tại [`docs/validation/P2-03-db-evidence.json`](file:///C:/Users/quach/OneDrive/Documents/ChatGPT/Kazhen/docs/validation/P2-03-db-evidence.json):
- Xác nhận các indexes thực tế trên Atlas: `{ teacherId: 1, status: 1 }`, `{ scope: 1, classId: 1, status: 1 }`, unique compound index `{ lessonId: 1, version: 1 }`, `{ lessonVersionId: 1 }`.
- Xác nhận MongoDB Atlas replica set thực thi unique index chặn trùng version với mã lỗi E11000.
- Xác nhận từ chối xuất bản bài thiếu giải thích, bài thiếu audio bắt buộc, và bài ghép cặp $< 2$ cặp.
- Xác nhận xuất bản v1 thành công (`publishedVersion: 1`, `publishedAt` được ghi nhận).
- Xác nhận tính bất biến của v1: khi tạo v2 draft và chỉnh sửa v2 trong database, toàn bộ documents của v1 và activities của v1 vẫn nguyên vẹn 100%.
- Xác nhận khi v2 xuất bản thành công, v1 tự động chuyển sang trạng thái `archived`.
- Xác nhận phân quyền theo phạm vi bài học (học sinh ngoài lớp và khách bị chặn 403 đối với bài lớp riêng; học sinh được duyệt truy cập thành công 200).
- Dọn dẹp an toàn cơ sở dữ liệu test `kazhen_test_p203_*` sau khi hoàn thành.

### 4.3. Kiểm thử hồi quy toàn bộ

Toàn bộ test suite liên quan (`classes-contract.test.mjs`, `guards.test.mjs`, `lessons-contract.test.mjs`, `lessons-db.test.mjs`) đều đạt kết quả 100% pass:
- Workspace build: `pnpm -r build` (cả `@kazhen/api` và `@kazhen/web`) exit code 0.
- Không có bất kỳ lỗi biên dịch TypeScript hay vi phạm quy chuẩn HTTP contract nào.

---

## 5. Kết luận & Trạng thái Ticket

Ticket **P2-03** đã hoàn thành đầy đủ tất cả các yêu cầu và điều kiện hoàn thành trong `kanban.md`:
- Đạt chuẩn FR-12, BR-04, BR-05.
- Không có bất kỳ bài học nào được xuất bản thiếu đáp án, thiếu giải thích hoặc thiếu audio bắt buộc.
- Version cũ bất biến và không bị ảnh hưởng bởi phiên bản nháp mới.
- Bằng chứng runtime thực tế đã được kiểm chứng và lưu trữ tại `docs/validation/P2-03-db-evidence.json`.
- Chuyển trạng thái ticket P2-03 thành **Done**; kích hoạt mở ticket **P2-04: Ready**.
