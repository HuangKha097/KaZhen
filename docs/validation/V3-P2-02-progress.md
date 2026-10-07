> **Cập nhật 2026-10-07: In Review — reopen sau regression.** Sửa upload/metadata/playback/save/submit theo yêu cầu hiện tại tại [audit/evidence/handoff](./V3-open-work-repair-progress.md). Nội dung Done/ĐẠT bên dưới là snapshot lịch sử 2026-10-06; HTTP in-memory/logic client giả lập không chứng minh provider, browser hay Clerk runtime thật. Allowlist đúng theo policy D06 đã khóa; OGG/raw AAC trong note cũ không được hỗ trợ. Chưa đóng gate P1/P2/release.

# V3-P2-02 — Draft, resume, OCC backend và synchronization guarantees

## 1. Thông tin nghiệm thu
- **Ticket ID**: `V3-P2-02`
- **Tên ticket**: Draft/resume/OCC backend và UI chung
- **Ngày thực thi**: 2026-10-06
- **Trạng thái**: **Done**
- **Nguồn yêu cầu**: `V3-AC-04`, `BR-06`, `D02`, `D03`, `D05`
- **Bằng chứng kiểm thử**: [V3-P2-02-evidence.json](./V3-P2-02-evidence.json)
- **Suite tự động**: `apps/api/test/v3-p2-02-draft-occ.test.mjs` (12/12 PASS)

---

## 2. Tiêu chí hoàn thành theo Kanban và kết quả thực tế

| Tiêu chí bắt buộc trong Kanban | Kết quả thực tế | Chứng minh |
|---|---|---|
| **Hai tab 409 có merge giữ edits** (không ghi đè âm thầm, không mất local edits) | **ĐẠT** | Khi Tab 1 lưu trước (revision tăng từ 2 lên 3), Tab 2 gửi stale `expectedRevision: 2` bị từ chối với HTTP 409 `OPEN_REVISION_CONFLICT` kèm `currentRevision: 3`. UI và state engine giữ nguyên bản gõ của Tab 2, cung cấp hành động "Giữ bản của tôi & lưu đè" (cập nhật expectedRevision lên 3 và lưu đè) hoặc "Nạp bản máy chủ". Bản gõ của Tab 2 không bị mất. |
| **Save reload nội dung/assets đúng** | **ĐẠT** | Cập nhật draft lưu đúng văn bản Unicode NFC, liên kết asset references (audio/ảnh), tăng revision và cập nhật `savedAt`. Reload qua `GET /open-submission-drafts/:id` trả về chính xác 100% nội dung đã lưu. |
| **Stale response không hạ revision** | **ĐẠT** | Client state engine (`OpenDraftEngine`) kiểm tra `response.revision <= currentRevision`. Các phản hồi HTTP đến muộn hoặc bị trễ mạng tuyệt đối không hạ revision cục bộ. |
| **Quyền hiện tại fail** (học sinh bị revoked/leave mất quyền draft) | **ĐẠT** | Học sinh pending hoặc bị revoked/leave bị từ chối tạo draft (HTTP 403 `FORBIDDEN_CLASS_ACCESS`) và bị chặn truy cập draft hiện có (HTTP 404 `OPEN_RESOURCE_NOT_FOUND` che giấu tài nguyên nháp riêng tư theo Group C). |
| **Không hiển thị "saved" khi server chưa lưu** | **ĐẠT** | Tuân thủ tuyệt đối `BR-06`. Giao diện phân biệt rõ các trạng thái: `editing` ("Chưa lưu"), `saving` ("Đang lưu..."), `saved` ("Đã lưu lúc HH:mm"), `error` ("Chưa thể lưu (lỗi kết nối)"), `conflict` ("Xung đột phiên bản"), `revoked` ("Mất quyền truy cập"). Chỉ hiển thị "Đã lưu" khi nhận được HTTP 200 xác nhận từ server kèm `savedAt`. |

---

## 3. Các thay đổi và file đã tạo/sửa

### Backend (`apps/api`)
1. `apps/api/src/open-work/open-work.service.ts`:
   - Bổ sung kiểm tra độ dài text chuẩn Unicode NFC code points (<= 5000) ném `OPEN_CONTENT_INVALID`.
   - Bọc atomic save draft trong try/catch để xử lý Mongoose `VersionError` và chuyển đổi thành HTTP 409 `OPEN_REVISION_CONFLICT` kèm `currentRevision`.
   - Bổ sung kiểm tra hoạt động đã lưu trữ (`archived`) trong `unlinkDraftAsset` chặn sửa bài với HTTP 400 `OPEN_ACTIVITY_ARCHIVED`.
2. `apps/api/test/v3-p2-02-draft-occ.test.mjs`:
   - 12 test cases tự động bao phủ trọn vẹn toàn bộ các kịch bản: draft creation/resume, permission guards (guest/pending/revoked/classmate/teacher), save & reload, 409 two tabs conflict & merge, VersionError mapping, unlink asset OCC, archived blocking, asset deletion fence/readiness, text length limit, stale response guard.

### Frontend (`apps/web`)
1. `apps/web/app/open-activities-api.ts`:
   - Bổ sung các DTO types: `OpenDraftContent`, `OpenSubmissionDraft`, `CreateOpenDraftPayload`, `UpdateOpenDraftPayload`, `UnlinkDraftAssetPayload`.
   - Bổ sung `currentRevision` vào lỗi HTTP 409 `ApiError`.
   - Bổ sung các phương thức API: `fetchStudentOpenActivities`, `createOrResumeStudentDraft`, `fetchStudentDraft`, `updateStudentDraft`, `unlinkStudentDraftAsset`.
   - Cập nhật hàm `formatOpenActivityError` hỗ trợ các mã lỗi `FORBIDDEN_CLASS_ACCESS`, `OPEN_STATE_CONFLICT`, `OPEN_FILE_TOO_LARGE`.
2. `apps/web/app/open-draft-engine.ts`:
   - State engine quản lý nháp cho học sinh: hàng đợi serialized saves (`savePromiseChain`), phân biệt rõ `localContent` vs `serverContent`, debounce 1.5s, cơ chế xử lý xung đột 409 (`keepLocalAndOverwrite` và `discardAndLoadServer`), bảo vệ chống hạ revision từ stale response.
3. `apps/web/app/student-open-activities.tsx`:
   - Giao diện học sinh chọn lớp học đồng bộ chuẩn UI: container `section rounded-2xl bg-white p-6 shadow-card`, select lớp học `Lớp học:` nằm ngang.
   - Danh sách bài tập mở đã xuất bản kèm KindBadge (icon `micro` cho bài nói, `writing` cho bài viết), tiêu đề, hạn nộp và nút "Làm bài".
   - Workspace modal chuẩn: hiển thị nháp, hướng dẫn của giáo viên, rubric accordion, ô soạn thảo bài làm kèm bộ đếm ký tự (tối đa 5000 ký tự), thanh trạng thái lưu động (Đang sửa / Đang lưu... / Đã lưu lúc HH:mm / Lỗi kết nối / Xung đột phiên bản / Mất quyền), banner xung đột 409 hai tab với 2 nút xử lý an toàn.
4. `apps/web/app/learning-shell.tsx`:
   - Tích hợp `StudentOpenActivitiesSection` vào `ClassesHome` cho học sinh.

---

## 4. Kiểm chứng chất lượng & Hồi quy

- **Backend tests**: 54/54 automated tests PASS across all V3 suites (`v3-p1-02`, `v3-p1-03`, `v3-p1-04`, `v3-p2-01`, `v3-p2-02`).
- **Backend build**: `pnpm --filter @kazhen/api run build` sạch lỗi biên dịch TypeScript (0 errors).
- **Web build**: `pnpm --filter web run build` sạch lỗi biên dịch Next.js 16.3.6 Turbopack (0 errors, 9 static/dynamic pages).
- **Phạm vi kỷ luật**: Chỉ thực hiện đúng phạm vi ticket `V3-P2-02`, không làm trước recorder UI (`V3-P2-03`), writing Hanzi IME UI chi tiết (`V3-P2-04`), hay submit streak/XP nguyên tử (`V3-P2-05`).
