> **Cập nhật 2026-10-07: In Review — reopen sau regression.** Sửa upload/metadata/playback/save/submit theo yêu cầu hiện tại tại [audit/evidence/handoff](./V3-open-work-repair-progress.md). Nội dung Done/ĐẠT bên dưới là snapshot lịch sử 2026-10-06; HTTP in-memory/logic client giả lập không chứng minh provider, browser hay Clerk runtime thật. Allowlist đúng theo policy D06 đã khóa; OGG/raw AAC trong note cũ không được hỗ trợ. Chưa đóng gate P1/P2/release.

# V3-P2-05 — Submit immutable, receipt, streak nguyên tử và XP D08

## 1. Thông tin nghiệm thu
- **Ticket ID**: `V3-P2-05`
- **Tên ticket**: Submit immutable, receipt, streak nguyên tử và XP D08
- **Ngày thực thi**: 2026-10-06
- **Trạng thái**: **Done**
- **Nguồn yêu cầu**: `V3-AC-04`, `V3-AC-07`, `BR-03`, `BR-06`, `D02`, `D03`, `D08`
- **Bằng chứng kiểm thử**: [V3-P2-05-evidence.json](./V3-P2-05-evidence.json)
- **Suite tự động**: `apps/api/test/v3-p2-05-submit.test.mjs` (14/14 PASS)
- **Hồi quy hệ thống**: 9/9 suites V3 (98/98 tests PASS), `@kazhen/api` build PASS (tsc), `web` build PASS (Next.js 16.3.6 Turbopack)

---

## 2. Tiêu chí hoàn thành theo Kanban và kết quả thực tế

| Tiêu chí bắt buộc trong Kanban | Kết quả thực tế | Chứng minh |
|---|---|---|
| **Atlas concurrent submit / rollback / lost-response -> đúng receipt và số bài** | **ĐẠT** | Giao dịch nộp bài thực hiện nguyên tử qua `submitDraft`: tạo bản nộp bất biến `OpenSubmission` với `submissionRevision`, chuyển vĩnh viễn các tài sản media sang tham chiếu `kind: 'submission'`, dọn dẹp cờ mồ côi `orphanedAt = null`, cập nhật `OpenSubmissionHead` (`currentSubmissionId`, `nextSubmissionRevision`, xóa `reopenPermit`), và ghi nhận biên nhận `OpenOperationReceipt`. Replay cùng `operationKey` khi mất response trả về đúng biên nhận cũ mà không tạo thêm document nộp trùng lặp; dùng lại key với payload khác bị từ chối với 409 `OPERATION_KEY_CONFLICT`. Đã chặn gửi đúp bằng 409 `OPEN_REOPEN_REQUIRED`. |
| **Valid-submit ghi ngày Việt Nam ngay (`dailyActivities`)** | **ĐẠT** | Ngay khi giao dịch nộp bài thành công, hệ thống tính toán ngày lịch địa phương theo múi giờ `Asia/Ho_Chi_Minh` bằng `toVietnamLocalDate(now)` và ghi nhận ngay vào `dailyActivities` qua `StreakService` / `DailyActivitiesRepository` với `firstCompletedAt = now`. |
| **Draft / invalid không streak** | **ĐẠT** | Các bản nháp chưa nộp, hoặc bản nộp không đạt tính hợp lệ nội dung (ví dụ: bài nói thiếu tệp âm thanh bị từ chối với 400 `OPEN_CONTENT_INVALID`), nộp trước giờ mở cửa (400 `OPEN_NOT_YET_OPEN`), nộp sau hạn chót (400 `OPEN_DEADLINE_PASSED`), hoạt động đã lưu trữ (400 `OPEN_ACTIVITY_ARCHIVED`) đều bị hủy bỏ trước khi ghi streak, tuyệt đối không tạo bản nộp và không ghi nhận streak. |
| **Retry / regrade không reward (D08)** | **ĐẠT** | Áp dụng triệt để quyết định D08: Lần nộp hợp lệ đầu tiên của học sinh cho mỗi bài giao được ghi nhận vào `openRewardEvents` với `amount: 10`, `source: 'open_submission_completion'`. Khi giáo viên mở lại bài (`reopenSubmission`) và học sinh nộp lại lần 2 (`submissionRevision: 2`), hệ thống trả về biên nhận với `xpDelta = 0` và không ghi thêm sự kiện thưởng; bảng `openRewardEvents` đảm bảo duy nhất 1 bản ghi thưởng cho cặp `(activityId, userId)`. |
| **Boundary ngày / tuần / clock và revoke TOCTOU đạt** | **ĐẠT** | Kiểm thử chính xác ranh giới chuyển ngày tại 00:00 Việt Nam (UTC 16:59:59 là ngày N, UTC 17:00:01 là ngày N+1). Kiểm tra hàng rào tư cách thành viên: học sinh bị thu hồi quyền (`revoked`) trong lớp bị chặn ngay lập tức tại bước nộp bài với HTTP 403 `FORBIDDEN` / 404 `OPEN_RESOURCE_NOT_FOUND`. |
| **V1/V2 rewards nguyên vẹn** | **ĐẠT** | Phần thưởng V3 được phân tách hoàn toàn trong sổ cái độc lập `openRewardEvents`, không can thiệp hay làm thay đổi cơ chế tính điểm hoặc sổ cái của V1/V2 và Weekly Challenge. |

---

## 3. Các thay đổi và file đã tạo/sửa

### Backend (`apps/api`)
1. `apps/api/src/open-work/open-work.module.ts`:
   - Import `ProgressModule` (cung cấp `StreakService`, `DailyActivitiesRepository`).
2. `apps/api/src/open-work/open-work.service.ts`:
   - Hoàn thiện phương thức `submitDraft(actorId, role, draftId, dto, nowOverride)`:
     - Chống mạo danh: `this.authService.preventImpersonation`.
     - Kiểm tra quyền truy cập nháp và tư cách thành viên lớp học (`verifyDraftAccess`, `verifyApprovedStudentOfClass`).
     - Idempotency & Operation Key Replay: Tính dấu vân tay yêu cầu `operationFingerprint`, tìm kiếm biên nhận `openOperationReceipts`. Khóa trùng payload trả lại biên nhận cũ; khóa trùng khác payload trả 409 `OPERATION_KEY_CONFLICT`.
     - Kiểm tra OCC revision: `draft.revision !== dto.expectedRevision` trả 409 `OPEN_REVISION_CONFLICT`.
     - Kiểm tra khe nộp bài và Reopen: Nếu đã có `head.currentSubmissionId` mà chưa có `head.reopenPermit` -> trả 409 `OPEN_REOPEN_REQUIRED`.
     - Kiểm tra lịch trình: `now < opensAt` -> 400 `OPEN_NOT_YET_OPEN`; `now >= deadline` -> 400 `OPEN_DEADLINE_PASSED`; `status === 'archived'` -> 400 `OPEN_ACTIVITY_ARCHIVED`.
     - Kiểm tra tính hợp lệ của nội dung theo `methodPolicy`:
       - Speaking: bắt buộc có âm thanh `audioAssetId`.
       - Writing: cấm âm thanh; kiểm tra văn bản và ảnh theo từng phân loại `text`, `image`, `text_image`.
     - Kiểm tra trạng thái tài sản media: trạng thái `ready`, không dính `deletionFence`.
     - Thực thi giao dịch nguyên tử:
       - Tạo `OpenSubmission` bất biến với `submissionRevision`.
       - Chuyển quyền sở hữu media vĩnh viễn sang submission (`refs: [{ kind: 'submission', referenceId: sub._id }]`, `orphanedAt = null`).
       - Cập nhật `OpenSubmissionHead`: gán `currentSubmissionId`, tăng `nextSubmissionRevision`, xóa `reopenPermit`, tăng `headRevision`.
       - Ghi nhận `dailyActivities` cho streak ngay lập tức với ngày Việt Nam `toVietnamLocalDate(now)`.
       - Ghi nhận thưởng D08 vào `openRewardEvents`: lần đầu nhận 10 XP; nộp lại nhận 0 XP.
       - Lưu biên nhận thao tác vào `openOperationReceipts`.
3. `apps/api/test/v3-p2-05-submit.test.mjs` (Mới tạo):
   - Suite kiểm thử tự động gồm 14 test cases độc lập, xác minh toàn bộ các kịch bản: nộp bài hợp lệ, replay idempotency, conflict key, slot protection, teacher reopen & 0 XP resubmit, guard thiếu audio, nộp bài nói kèm audio, boundary opensAt, boundary deadline, archive guard, revoke TOCTOU, múi giờ Việt Nam.

### Frontend (`apps/web`)
1. `apps/web/app/open-activities-api.ts`:
   - Bổ sung interface `SubmitOpenDraftPayload`, `SubmitOpenDraftResponse`.
   - Hàm API `submitOpenDraft(draftId, payload)` gọi `POST /api/v1/open-submission-drafts/:id/submit`.
   - Bổ sung định nghĩa và dịch thông báo lỗi song ngữ Việt - Anh cho các mã lỗi: `OPEN_NOT_YET_OPEN`, `OPEN_DEADLINE_PASSED`, `OPEN_REOPEN_REQUIRED`, `OPERATION_KEY_CONFLICT`, `OPEN_ACTIVITY_ARCHIVED`.
2. `apps/web/app/student-open-activities.tsx`:
   - Tích hợp luồng nộp bài hoàn chỉnh trên giao diện học sinh:
     - Tự động lưu nháp trước khi nộp để đồng bộ revision mới nhất.
     - Kiểm tra tính đầy đủ trước nộp (yêu cầu ghi âm đối với bài nói, yêu cầu chữ/ảnh đối với bài viết).
     - Nút "Nộp bài" với trạng thái đang gửi (`isSubmitting`), chống nhấp đúp và chống trùng lặp qua `operationKey`.
     - Hiển thị biên nhận nộp bài (Receipt Card) mừng hoàn thành xuất sắc, huy hiệu nhận +10 XP (cho lần nộp đầu) và ghi nhận chuỗi học Streak hôm nay.
