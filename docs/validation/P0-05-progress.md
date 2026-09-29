# P0-05 — Tiến độ và bàn giao Spike Audio riêng, Expiry, Range & Thu hồi tức thì

Ngày cập nhật: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-05 — Spike audio riêng, expiry, Range và thu hồi**  
Trạng thái: **Done** (đủ điều kiện nghiệm thu 100%)  
Tài liệu kiểm chứng chi tiết: [private-audio-spike.md](./private-audio-spike.md)  
Script probe kiểm thử tự động: [`.tools/private-audio-probe.mjs`](../../.tools/private-audio-probe.mjs)

---

## 1. Phần đã làm

1. **Cài đặt thư viện Cloudinary SDK theo `plan.md`:**
   - Cài đặt exact baseline `cloudinary: 2.11.0` vào `apps/api/package.json`.
   - Cấu hình body parser trong `apps/api/src/main.ts` nâng giới hạn lên 30 MB (`app.useBodyParser('json', { limit: '30mb' })`) để hỗ trợ tải lên các tệp âm thanh bài học theo 11A.

2. **Xây dựng Schemas & Module Quản lý Media:**
   - [`MediaAsset`](../../apps/api/src/media/schemas/media-asset.schema.ts): Lưu trữ metadata file, Cloudinary publicId, ownerId, classId, format (mp3/wav/m4a), duration, bytes, scope (public/class).
   - [`ClassMembership`](../../apps/api/src/classes/schemas/membership.schema.ts): Quản lý trạng thái thành viên lớp (`pending`, `approved`, `revoked`).
   - [`MediaGrant`](../../apps/api/src/media/schemas/media-grant.schema.ts): Quản lý vé nghe tạm thời với TTL 300 giây (`grantTicket`, `assetId`, `userId`, `expiresAt`).
   - [`MediaService`](../../apps/api/src/media/media.service.ts) & [`MediaController`](../../apps/api/src/media/media.controller.ts):
     - Xác thực định dạng MIME allowlist (MP3, WAV, M4A), chặn video và file không phải âm thanh.
     - Kiểm tra kích thước file (tối đa 20 MB = 20.000.000 bytes).
     - Kiểm tra thời lượng (tối đa 300 giây = 5 phút).
     - Tải lên Cloudinary dưới dạng `authenticated video resource`, tự động tạo bản chuyển đổi eager MP3.
     - Cấp quyền tạm thời 300 giây và gia hạn giữ nguyên vị trí nghe cho học sinh hợp lệ.
     - Streaming audio hỗ trợ byte-range (`HTTP 206 Partial Content`), tương thích Chrome và iOS Safari.
     - Kiểm tra trực tiếp quyền thành viên trên từng request Range; chặn tức thì (`HTTP 403 Forbidden`) ngay khi học sinh bị thu hồi quyền.

3. **Script Probe Tự Động Toàn Diện:**
   - Phát triển [`.tools/private-audio-probe.mjs`](../../.tools/private-audio-probe.mjs) thực hiện tự động toàn bộ 18 kịch bản kiểm thử:
     - Tạo fixture WAV/MP3, upload thật lên Cloudinary.
     - Kiểm tra từ chối file >20MB, file video, file text.
     - Kiểm tra 401 Unauthorized từ Cloudinary CDN khi truy cập trực tiếp file gốc và file MP3.
     - Kiểm tra phân quyền lớp (approved, pending, non-member).
     - Kiểm tra streaming Range và tua trên Chrome và iOS Safari (`Range: bytes=0-1` probe và seek).
     - Kiểm tra hết hạn vé 300s và gia hạn giữ vị trí nghe.
     - Kiểm tra thu hồi quyền tức thì khi đang nghe.
     - Kiểm tra đối chứng hạn chế của Cloudinary direct signed URL.
     - Tự động dọn dẹp tài nguyên Cloudinary và dữ liệu test MongoDB Atlas.

---

## 2. Danh sách file đã tạo / thay đổi

| Đường dẫn | Thao tác | Mô tả |
| --- | --- | --- |
| `apps/api/package.json` | Thay đổi | Thêm exact dependency `cloudinary: 2.11.0` |
| `pnpm-lock.yaml` | Thay đổi | Cập nhật lockfile pnpm v12.6.0 |
| `apps/api/src/main.ts` | Thay đổi | Cấu hình body parser limit 30 MB cho JSON & urlencoded |
| `apps/api/src/app.module.ts` | Thay đổi | Nạp `MediaModule` vào root application module |
| `apps/api/src/classes/schemas/membership.schema.ts` | Tạo mới | Schema quản lý thành viên lớp học |
| `apps/api/src/media/schemas/media-asset.schema.ts` | Tạo mới | Schema lưu thông tin media asset và Cloudinary references |
| `apps/api/src/media/schemas/media-grant.schema.ts` | Tạo mới | Schema quản lý vé nghe 300s |
| `apps/api/src/media/media.service.ts` | Tạo mới | Service xử lý upload Cloudinary, validation, grant, renew, Range streaming |
| `apps/api/src/media/media.controller.ts` | Tạo mới | Controller cung cấp upload, grant, renew, stream và membership fixture |
| `apps/api/src/media/media.module.ts` | Tạo mới | Module Media |
| `.tools/private-audio-probe.mjs` | Tạo mới | Script probe tự động 18 kịch bản kiểm thử P0-05 |
| `docs/validation/private-audio-spike.md` | Tạo mới | Báo cáo chi tiết kết quả kiểm chứng P0-05 |
| `docs/validation/P0-05-progress.md` | Tạo mới | Tài liệu tiến độ và bàn giao này |
| `docs/kanban.md` | Thay đổi | Đánh dấu P0-05 sang `Done` |

---

## 3. Bằng chứng kiểm tra đã chạy & Kết quả

Quá trình chạy probe thực tế ghi nhận kết quả:
- **Tổng số kịch bản:** 18 / 18
- **Số kịch bản ĐẠT:** 18 (100%)
- **Số kịch bản THẤT BẠI:** 0 (0%)
- **Typecheck (`pnpm -r typecheck`):** Exit code 0 (toàn bộ workspace sạch lỗi type).
- **Build (`pnpm -r build`):** Exit code 0 (biên dịch production thành công).
- **Port Hygiene:** Cổng 3001 và 3000 được giải phóng hoàn toàn, không có tiến trình nền sót lại.

---

## 4. Kết luận và bước tiếp theo

1. Ticket `P0-05` hoàn thành đầy đủ tất cả các tiêu chí nghiệm thu được quy định trong `kanban.md`. Trạng thái chuyển thành **Done**.
2. Ticket độc lập tiếp theo trong Phase 0 là **P0-06 — Spike backup mã hóa và restore từ artifact** (đã ở trạng thái `Ready` từ sau P0-04).
3. Tuân thủ nghiêm ngặt **AGENTS.md**: Dừng lại, không tự ý thực hiện ticket tiếp theo khi chưa có yêu cầu từ người dùng.
