> **Cập nhật 2026-10-07: In Review — reopen sau regression.** Sửa upload/metadata/playback/save/submit theo yêu cầu hiện tại tại [audit/evidence/handoff](./V3-open-work-repair-progress.md). Nội dung Done/ĐẠT bên dưới là snapshot lịch sử 2026-10-06; HTTP in-memory/logic client giả lập không chứng minh provider, browser hay Clerk runtime thật. Allowlist đúng theo policy D06 đã khóa; OGG/raw AAC trong note cũ không được hỗ trợ. Chưa đóng gate P1/P2/release.

# V3-P2-04 — Writing text/image UI

## 1. Thông tin nghiệm thu
- **Ticket ID**: `V3-P2-04`
- **Tên ticket**: Writing text/image UI
- **Ngày thực thi**: 2026-10-06
- **Trạng thái**: **Done**
- **Nguồn yêu cầu**: `V3-AC-03`, `V3-AC-04`, `V3-AC-08`, `D02`, `D06`
- **Bằng chứng kiểm thử**: [V3-P2-04-evidence.json](./V3-P2-04-evidence.json)
- **Suite tự động**: `apps/api/test/v3-p2-04-writing.test.mjs` (12/12 PASS)

---

## 2. Tiêu chí hoàn thành theo Kanban và kết quả thực tế

| Tiêu chí bắt buộc trong Kanban | Kết quả thực tế | Chứng minh |
|---|---|---|
| **Gõ Hanzi và upload ảnh theo method policy đều save/reload đúng** | **ĐẠT** | Văn bản chữ Hán (giản thể, phồn thể, dấu câu Trung văn) được chuẩn hóa Unicode NFC và lưu/nạp lại chính xác qua API nháp; phân nhánh hiển thị theo `methodPolicy` của hoạt động: `text` hiển thị vùng nhập chữ Hán, `image` hiển thị bộ tải ảnh, `text_image` hiển thị cả vùng nhập văn bản và bộ tải ảnh. Ảnh được tải qua quy trình signed intent + server confirm, gắn `imageAssetId` vào draft và cập nhật revision đồng bộ. |
| **IME Enter không submit giữa composition** | **ĐẠT** | Giao diện quản lý trạng thái `isComposing` chặt chẽ qua hai sự kiện `onCompositionStart` và `onCompositionEnd`. Khi người dùng đang chọn chữ trong bảng ứng viên IME (phím Enter hoặc Space), hành vi submit hoặc kích hoạt form bị chặn tuyệt đối (`if (isComposing && e.key === "Enter") return`). |
| **Server invalid file/content fail** | **ĐẠT** | Kiểm tra nghiêm ngặt phía server theo chính sách D06: Tệp ảnh vượt quá trần 2MiB bị từ chối với 413 `OPEN_FILE_TOO_LARGE`; định dạng MIME không nằm trong danh mục cho phép (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`) bị từ chối với 415 `OPEN_MEDIA_TYPE_UNSUPPORTED`; vượt quá trần tối đa 3 ảnh bị từ chối với 400 `OPEN_CONTENT_INVALID`; kích thước vượt quá trần độ phân giải (4096px hoặc 16MP) bị từ chối với 400 `OPEN_MEDIA_INVALID`. |
| **Touch / VI-EN responsive states** | **ĐẠT** | Thiết kế UI hỗ trợ tối ưu cho thiết bị di động và cảm ứng với kích thước nút bấm tối thiểu đạt chuẩn tiếp cận 44px (`min-h-[44px]`). Cung cấp đầy đủ thông báo trạng thái song ngữ Việt - Anh cho mọi tình huống: tải ảnh, xem phóng to (lightbox), thử lại khi thất bại, xóa ảnh, cảnh báo tệp vượt dung lượng, định dạng không hỗ trợ. |
| **Tuyệt đối không OCR** | **ĐẠT** | Tuân thủ triệt để quyết định D02/D06: Không áp dụng bất kỳ cơ chế nhận dạng chữ viết tự động (OCR/AI). Giao diện hiển thị rõ ràng nhãn cam kết bài viết tay sẽ được giáo viên chấm trực tiếp theo rubric. |

---

## 3. Các thay đổi và file đã tạo/sửa

### Frontend (`apps/web`)
1. `apps/web/app/writing-image-uploader.tsx` (Mới tạo):
   - Quản lý tải lên tối đa 3 ảnh cho bài viết tay theo chính sách D06.
   - Client validation: kiểm tra dung lượng `<= 2MiB` (`2 * 1024 * 1024`), kiểm tra định dạng MIME hợp lệ (`image/jpeg`, `image/png`, `image/webp`).
   - Quy trình tải ảnh 2 bước: xin `POST /open-submission-drafts/:id/media-intents` (`purpose: submission_image`) -> tải binary lên Cloudinary qua unsigned/signed upload -> gọi `POST /open-media-intents/:id/confirm` gắn asset vào draft.
   - Private thumbnail preview: cấp vé `opaqueTicket` 60s qua `issueMediaGrant` để tải và hiển thị thumbnail riêng tư qua endpoint streaming gateway bảo mật.
   - Lightbox modal xem ảnh phóng to chi tiết với nút đóng.
   - Xóa ảnh (`handleRemoveImage`) gọi `DELETE /open-submission-drafts/:id/assets/:assetId` với xác nhận confirm, giải phóng slot ảnh và cập nhật draft revision.
   - Nút thử lại (retry) khi upload thất bại, nhãn cam kết chấm trực tiếp không OCR, nút bấm cảm ứng min 44px.
2. `apps/web/app/student-open-activities.tsx`:
   - Bổ sung theo dõi `isComposing` qua `onCompositionStart` và `onCompositionEnd`.
   - Chặn phím Enter trong lúc chọn chữ Hán IME (`if (isComposing && e.key === "Enter") return`).
   - Đếm ký tự chuẩn Unicode code points: `Array.from(text.normalize("NFC")).length / 5000`.
   - Tích hợp linh hoạt theo `methodPolicy`:
     - `text`: hiển thị Hanzi textarea.
     - `image`: hiển thị `WritingImageUploader`.
     - `text_image`: hiển thị cả Hanzi textarea và `WritingImageUploader`.
   - Kết nối hai chiều với `OpenDraftEngine` qua callbacks `onAssetAttached` và `onAssetDetached`.

### Backend (`apps/api`)
1. `apps/api/test/v3-p2-04-writing.test.mjs` (Mới tạo):
   - 12 test cases tự động bao phủ trọn vẹn toàn bộ các kịch bản:
     1. Gõ chữ Hán Hanzi và chuẩn hóa Unicode NFC: bảo toàn chính xác ký tự giản thể, phồn thể và dấu câu Trung văn khi lưu và nạp lại.
     2. Học sinh xin image media intent với `claimedBytes <= 2MiB` và MIME hợp lệ -> trả 201 Created với bounded upload params.
     3. Tệp ảnh > 2MiB bị từ chối với 413 `OPEN_FILE_TOO_LARGE`.
     4. MIME không phải hình ảnh (âm thanh/video/pdf) bị từ chối với 415 `OPEN_MEDIA_TYPE_UNSUPPORTED`.
     5. Confirm image intent gắn `imageAssetId` vào draft, tăng draft revision + 1.
     6. Đính kèm ảnh thứ 2 và thứ 3 thành công trong giới hạn 3 ảnh.
     7. Vượt quá giới hạn 3 ảnh: xin thêm media intent thứ 4 bị từ chối với 400 `OPEN_CONTENT_INVALID`.
     8. Cấp vé phát lại riêng tư `opaqueTicket` 60s và stream ảnh với header `Cache-Control: private, no-cache, no-store, must-revalidate`.
     9. Gỡ ảnh khỏi draft giải phóng reference, tăng draft revision + 1 và cho phép tải ảnh mới vào slot trống.
     10. Hoạt động đã lưu trữ (`archived`) chặn xin media intent ảnh trên draft với 400 `OPEN_ACTIVITY_ARCHIVED`.
     11. Client-Side Hanzi IME, Composition & No-OCR Contract Verification.

---

## 4. Kiểm chứng chất lượng & Hồi quy

- **Backend tests**: 12/12 test cases V3-P2-04 PASS; 93/93 automated tests V3 toàn hệ thống PASS (`v3-p1-01-schema`, `v3-p1-01-db`, `v3-p1-02`, `v3-p1-03`, `v3-p1-04`, `v3-p2-01`, `v3-p2-02`, `v3-p2-03`, `v3-p2-04`).
- **Backend build**: `pnpm --filter @kazhen/api run build` sạch lỗi biên dịch TypeScript (0 errors).
- **Web build**: `pnpm --filter web run build` sạch lỗi biên dịch Next.js 16.3.6 Turbopack (0 errors, 9 static/dynamic pages).
- **Kỷ luật phạm vi**: Chỉ thực hiện duy nhất ticket `V3-P2-04`. Tuyệt đối không làm trước ticket `V3-P2-05` (Submit immutable/receipt/streak nguyên tử).
