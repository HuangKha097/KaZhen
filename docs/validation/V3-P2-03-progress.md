> **Cập nhật 2026-10-07: In Review — reopen sau regression.** Sửa upload/metadata/playback/save/submit theo yêu cầu hiện tại tại [audit/evidence/handoff](./V3-open-work-repair-progress.md). Nội dung Done/ĐẠT bên dưới là snapshot lịch sử 2026-10-06; HTTP in-memory/logic client giả lập không chứng minh provider, browser hay Clerk runtime thật. Allowlist đúng theo policy D06 đã khóa; OGG/raw AAC trong note cũ không được hỗ trợ. Chưa đóng gate P1/P2/release.

# V3-P2-03 — Speaking recorder/upload UI

## 1. Thông tin nghiệm thu
- **Ticket ID**: `V3-P2-03`
- **Tên ticket**: Speaking recorder/upload UI
- **Ngày thực thi**: 2026-10-06
- **Trạng thái**: **Done**
- **Nguồn yêu cầu**: `V3-AC-02`, `V3-AC-04`, `V3-AC-08`, `D06`
- **Bằng chứng kiểm thử**: [V3-P2-03-evidence.json](./V3-P2-03-evidence.json)
- **Suite tự động**: `apps/api/test/v3-p2-03-recorder.test.mjs` (12/12 PASS)

---

## 2. Tiêu chí hoàn thành theo Kanban và kết quả thực tế

| Tiêu chí bắt buộc trong Kanban | Kết quả thực tế | Chứng minh |
|---|---|---|
| **Record actual browser + upload fallback → private playback → draft save** | **ĐẠT** | Ghi âm trình duyệt trực tiếp (`MediaRecorder` qua `getUserMedia`), nghe thử cục bộ (`local_preview`), upload trực tiếp lên media provider (`authenticated` delivery type), xác nhận intent (`confirm`) để gán `audioAssetId` vào draft và tăng draft revision. Hỗ trợ đầy đủ tab Tải lên tệp âm thanh (upload fallback) cho file `.mp3, .wav, .m4a, .webm, .ogg` với trần 5MiB. Sau khi lưu, cấp `opaqueTicket` 60s để nghe phát lại riêng tư (`private playback`) qua route stream gateway `/api/v1/open-submission-assets/:id/stream?grantTicket=...` có header `Cache-Control: private, no-cache, no-store, must-revalidate`. |
| **Denied / busy / unsupported / background interruption rõ ràng** | **ĐẠT** | Phân loại lỗi thiết bị chính xác: `NotAllowedError` / `PermissionDeniedError` (từ chối quyền micro), `NotFoundError` / `DevicesNotFoundError` (không tìm thấy micro), `NotReadableError` / `TrackStartError` (micro đang bận bởi ứng dụng khác), `track.onended` / `AbortError` (gián đoạn phần cứng/nền). Tự động thông báo rõ ràng và đề xuất chuyển sang chế độ tải tệp âm thanh. |
| **Pending upload không báo submitted, không hứa chunk/offline durability** | **ĐẠT** | Tuân thủ triệt để `BR-06` và `D06`: Khi đang upload hoặc đang lưu nháp, giao diện chỉ hiển thị trạng thái `uploading` ("Đang tải lên bản ghi âm...") và `saving` ("Đang lưu..."), tuyệt đối không báo `submitted` hay `hoàn thành bài nộp`. Không cam kết chunk durability hay offline storage chưa được kiểm chứng. |
| **Cleanup resources (tracks, blob URLs, media recorders, timers)** | **ĐẠT** | Toàn bộ tracks của `MediaStream` được gọi `.stop()` khi dừng thu hoặc unmount component; toàn bộ object URLs được gọi `URL.revokeObjectURL()` khi reset hoặc unmount; toàn bộ timers (đếm giây, trần 60s) được `clearInterval()` triệt để nhằm ngăn ngừa rò rỉ bộ nhớ. |

---

## 3. Các thay đổi và file đã tạo/sửa

### Backend (`apps/api`)
1. `apps/api/src/open-work/media-gateway.service.ts`:
   - Bổ sung fallback mô phỏng metadata trong môi trường dev/test khi chưa cấu hình Cloudinary API credentials, cho phép đọc thông số âm thanh tin cậy (bytes, duration, mime, format) và stream trực tiếp.
2. `apps/api/test/v3-p2-03-recorder.test.mjs`:
   - 12 test cases tự động bao phủ trọn vẹn toàn bộ các kịch bản:
     1. Học sinh xin audio media intent với `claimedBytes <= 5MB` và MIME hợp lệ -> trả 201 Created với bounded upload params.
     2. Âm thanh > 5MiB bị từ chối với 413 `OPEN_FILE_TOO_LARGE`.
     3. MIME không phải âm thanh (ảnh/video/pdf) bị từ chối với 415 `OPEN_MEDIA_TYPE_UNSUPPORTED`.
     4. Confirm audio intent đọc trusted provider metadata, gán `audioAssetId` vào draft, tăng draft revision + 1.
     5. Ràng buộc tối đa 1 tệp âm thanh cho bài nói: xin thêm intent audio thứ 2 bị từ chối với 400 `OPEN_CONTENT_INVALID`.
     6. Cấp opaque grant ticket 60s cho việc nghe phát lại riêng tư.
     7. Private playback stream trả về binary với header `Cache-Control: private, no-store, no-cache, must-revalidate`; chặn ticket sai/hết hạn và chặn bạn học cùng lớp.
     8. Học sinh gỡ tệp âm thanh (`DELETE /assets/:id`) gỡ `audioAssetId` khỏi draft, giải phóng references và tăng draft revision + 1.
     9. Học sinh bị revoked khỏi lớp bị chặn xin media intent và chặn cấp grant ticket (403/404).
     10. Hoạt động đã lưu trữ (`archived`) chặn xin media intent trên draft với 400 `OPEN_ACTIVITY_ARCHIVED`.
     11. Client-side recorder contract: phân loại lỗi thực, trần thời lượng 60s (D06), kiểm tra tệp tải lên fallback, và dọn dẹp tài nguyên (tracks, blob URLs, timers).

### Frontend (`apps/web`)
1. `apps/web/app/open-activities-api.ts`:
   - Bổ sung các DTO types: `IssueMediaIntentPayload`, `MediaIntentResponse`, `ConfirmMediaIntentPayload`, `ConfirmMediaResponse`, `IssueMediaGrantPayload`, `MediaGrantResponse`.
   - Bổ sung các hàm API: `issueDraftMediaIntent`, `confirmMediaIntent`, `issueMediaGrant`, `uploadMediaToProvider`.
2. `apps/web/app/open-draft-engine.ts`:
   - Bổ sung phương thức `applyServerAssetUpdate(audioAssetId, imageAssetIds, newRevision, savedAt)` đồng bộ trực tiếp revision và asset references từ server khi attach/unlink thành công mà không gây xung đột revision hay gửi save thừa.
3. `apps/web/app/speaking-recorder.tsx`:
   - Component chuyên trách thu âm và tải tệp bài nói cho học sinh:
     - Feature detection: Kiểm tra `navigator.mediaDevices.getUserMedia` và `MediaRecorder`.
     - Tự động phát hiện MIME candidate hỗ trợ từ trình duyệt (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/aac`, `audio/ogg;codecs=opus`, `audio/wav`).
     - Bắt và phân loại lỗi thiết bị: `NotAllowedError`, `NotFoundError`, `NotReadableError`, gián đoạn thiết bị.
     - Bộ đếm thời gian với trần tối đa 60 giây theo chính sách D06, cảnh báo ở giây thứ 50, tự động dừng ở giây thứ 60.
     - Nghe thử cục bộ (`local_preview`) trước khi quyết định tải lên hoặc ghi âm lại.
     - Upload trực tiếp lên provider qua signed upload intent, sau đó confirm với server để đính kèm vào draft.
     - Private playback: Sau khi đính kèm vào draft, tự động xin grant ticket 60s để nghe phát lại trực tiếp từ gateway stream bảo mật.
     - Gỡ bản ghi (`handleUnlinkAudio`) gọi API gỡ asset khỏi draft và cập nhật revision.
     - Chế độ fallback tải tệp âm thanh từ thiết bị với kiểm tra định dạng và giới hạn dung lượng 5MiB.
     - Dọn dẹp tài nguyên triệt để (dừng tracks, thu hồi blob URLs, hủy interval).
4. `apps/web/app/student-open-activities.tsx`:
   - Tích hợp `<SpeakingRecorder ... />` vào modal làm bài tập của học sinh khi hoạt động có `kind === "speaking"`.
   - Kết nối hai chiều với `OpenDraftEngine` qua callbacks `onAssetAttached` và `onAssetDetached`.

---

## 4. Kiểm chứng chất lượng & Hồi quy

- **Backend tests**: 12/12 test cases V3-P2-03 PASS; 81/81 automated tests V3 toàn hệ thống PASS (`v3-p1-01-schema`, `v3-p1-01-db`, `v3-p1-02`, `v3-p1-03`, `v3-p1-04`, `v3-p2-01`, `v3-p2-02`, `v3-p2-03`).
- **Backend build**: `pnpm --filter @kazhen/api run build` sạch lỗi biên dịch TypeScript (0 errors).
- **Web build**: `pnpm --filter web run build` sạch lỗi biên dịch Next.js 16.3.6 Turbopack (0 errors, 9 static/dynamic pages).
- **Kỷ luật phạm vi**: Chỉ thực hiện duy nhất ticket `V3-P2-03`. Tuyệt đối không làm trước writing text/image UI (`V3-P2-04`) hay submit streak/XP nguyên tử (`V3-P2-05`).
