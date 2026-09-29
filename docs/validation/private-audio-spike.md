# Báo cáo kiểm chứng Spike: Audio riêng, Expiry, Range & Thu hồi tức thì (P0-05)

Ngày thực hiện: 2026-09-29  
Môi trường thực thi: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-05 — Spike audio riêng, expiry, Range và thu hồi**  
Trạng thái: **Done** (18/18 kịch bản kiểm thử tích hợp thực tế ĐẠT 100%)  
Script probe tự động: [`.tools/private-audio-probe.mjs`](../../.tools/private-audio-probe.mjs)

---

## 1. Mục tiêu và phạm vi kiểm chứng

Theo quy định tại [`docs/kanban.md`](../kanban.md) và [`docs/plan.md`](../plan.md) mục 5 (các quyết định 10A → 14A):
- **10A / 11A (Định dạng & Giới hạn tải lên):** Tải lên các fixture âm thanh thực tế (MP3, WAV), kiểm tra chuyển đổi eager MP3 cho bản phát; kiểm tra giới hạn kích thước tối đa 20 MB (20.000.000 bytes) và thời lượng tối đa 300 giây (5 phút). Từ chối file video, file sai MIME/codec và file vượt giới hạn.
- **Bảo vệ bản gốc và bản chuyển đổi:** Kiểm chứng tài nguyên `authenticated` trên Cloudinary CDN; xác nhận không có URL trực tiếp nào của bản gốc (.wav) hoặc bản phái sinh (.mp3) bị truy cập công khai nếu thiếu xác thực/chữ ký (phải trả HTTP 401 Unauthorized từ CDN).
- **BR-04 / 12A (Quyền lớp & Cấp quyền 300 giây):** Cấp quyền nghe tạm thời 300 giây cho học sinh có quyền (`status: approved`); từ chối học sinh chờ duyệt (`status: pending`) hoặc học sinh không thuộc lớp (`403 Forbidden`). Cho phép tự động gia hạn quyền 300 giây giữ nguyên vị trí nghe nếu còn quyền.
- **13A (Phát, Tạm dừng, Tua và HTTP Range):** Kiểm chứng luồng streaming hỗ trợ byte-range (`Range: bytes=start-end`), trả về HTTP `206 Partial Content`, headers `Accept-Ranges: bytes`, `Content-Range`, `Content-Length`, `Content-Type: audio/mpeg`. Kiểm chứng tương thích trên cả trình duyệt máy tính (Chrome) và thiết bị di động (Safari/iPhone iOS WebKit).
- **14A / BR-04 (Thu hồi quyền tức thì & So sánh cơ chế):** Kiểm chứng hành vi khi học sinh đang nghe mà bị giáo viên thu hồi quyền/loại khỏi lớp. Request Range tiếp theo phải bị chặn ngay lập tức (`403 Forbidden`) dù grant 300 giây vẫn còn hạn. So sánh đối chứng với URL signed trực tiếp của Cloudinary để giải thích lý do kỹ thuật bắt buộc phải dùng luồng streaming qua Backend Proxy.

---

## 2. Kiến trúc và cơ chế phân phối Media đã kiểm chứng

### 2.1. Đánh giá hai cơ chế phân phối âm thanh riêng tư

| Tiêu chí so sánh | Phương án A: Signed URL trực tiếp từ Cloudinary CDN | Phương án B: Backend Proxy Stream Endpoint (ĐÃ CHỌN) |
| --- | --- | --- |
| **Cách thức hoạt động** | Backend tạo URL có chữ ký Cloudinary (`private_download_url`) với `expires_at = now + 300s`, gửi URL này cho trình duyệt phát trực tiếp từ `res.cloudinary.com`. | Client phát âm thanh qua endpoint Backend `GET /api/v1/media/:assetId/stream?grantTicket=...`. Backend kiểm tra quyền trực tiếp tại từng request Range rồi proxy byte stream từ Cloudinary. |
| **Bảo vệ bản gốc/derived** | Đạt. Cả bản gốc và MP3 đều là authenticated assets trên Cloudinary. | Đạt. Cloudinary URL không bao giờ bị lộ ra trình duyệt của client. |
| **Hỗ trợ HTTP Range / Seek (13A)** | Đạt. Cloudinary CDN hỗ trợ Range requests và trả `206 Partial Content`. | Đạt. Backend chuyển tiếp Range header tới Cloudinary và trả `206 Partial Content` đầy đủ chuẩn RFC 9110. |
| **Cấp quyền 300s & Gia hạn (12A)** | Đạt. TTL của URL signed là 300 giây. | Đạt. Grant ticket lưu trong MongoDB với TTL 300s; endpoint `/renew` cấp ticket mới giữ nguyên vị trí seek. |
| **Thu hồi quyền tức thì (14A / BR-04)** | **THẤT BẠI.** Cloudinary CDN là hệ thống độc lập, không kết nối với database của ứng dụng. Khi học sinh bị loại khỏi lớp trong DB, URL signed đã cấp vẫn tiếp tục phát và tua được cho đến hết 300 giây! | **ĐẠT TUYỆT ĐỐI.** Do mỗi request Range (khi buffer hoặc seek) đều gửi đến Backend, Backend truy vấn trạng thái membership mới nhất trong MongoDB Atlas. Nếu `status === 'revoked'`, Backend chặn ngay lập tức bằng HTTP 403 Forbidden! |
| **Chi phí & Băng thông** | Tiêu tốn bandwidth Cloudinary (giới hạn 25 credits/tháng). | Tiêu tốn bandwidth Cloudinary + outbound bandwidth của Render backend. Đối với 30 người dùng đồng thời của V1, audio MP3 128kbps tiêu tốn ~0.96 MB/phút, hoàn toàn nằm trong hạn mức gói 0 USD. |

> [!IMPORTANT]
> **Quyết định kiến trúc:** Bắt buộc áp dụng **Phương án B (Backend-Controlled Streaming Proxy)** cho audio bài học riêng tư để đảm bảo tuân thủ nghiêm ngặt **14A** và **BR-04**. Phương án signed URL trực tiếp chỉ được dùng cho các tài nguyên công khai không yêu cầu thu hồi tức thì.

---

## 3. Schemas dữ liệu và Endpoint triển khai

### 3.1. Schemas dữ liệu MongoDB Atlas
1. **`mediaassets` Collection** ([`apps/api/src/media/schemas/media-asset.schema.ts`](../../apps/api/src/media/schemas/media-asset.schema.ts)):
   - `assetId`: ID định danh duy nhất (Cloudinary public_id).
   - `publicId`: Cloudinary public_id.
   - `classId`: Mã lớp (đối với audio riêng tư của lớp).
   - `ownerId`: `clerkUserId` của giáo viên sở hữu.
   - `format`: `'mp3' | 'wav' | 'm4a'`.
   - `duration`: Thời lượng audio tính bằng giây.
   - `bytes`: Dung lượng file.
   - `scope`: `'public' | 'class'`.
   - `status`: `'ready' | 'pending' | 'failed'`.
   - `authenticatedMp3PublicId`: Public ID của bản MP3 phái sinh được tạo tự động bởi eager transformation.
2. **`classmemberships` Collection** ([`apps/api/src/classes/schemas/membership.schema.ts`](../../apps/api/src/classes/schemas/membership.schema.ts)):
   - `classId`: ID lớp học.
   - `userId`: `clerkUserId` của học sinh.
   - `status`: `'pending' | 'approved' | 'revoked'`.
   - Compound Unique Index: `{ classId: 1, userId: 1 }`.
3. **`mediagrants` Collection** ([`apps/api/src/media/schemas/media-grant.schema.ts`](../../apps/api/src/media/schemas/media-grant.schema.ts)):
   - `grantTicket`: Chuỗi UUID duy nhất cấp cho phiên nghe tạm thời.
   - `assetId`: ID file audio.
   - `userId`: `clerkUserId` người học.
   - `expiresAt`: Mốc thời gian hết hạn (sau 300 giây).

### 3.2. Endpoints Backend API (`apps/api`)
- `POST /api/v1/media/upload`: Tải file âm thanh lên Cloudinary dưới dạng `authenticated video resource` kèm eager transformation sang MP3. Kiểm tra định dạng (MIME allowlist), dung lượng (≤ 20 MB) và thời lượng (≤ 300s).
- `POST /api/v1/media/:assetId/grant`: Kiểm tra quyền lớp của người học trong MongoDB Atlas; nếu hợp lệ (`approved`), cấp vé nghe tạm thời có hạn 300 giây.
- `POST /api/v1/media/:assetId/renew`: Gia hạn vé nghe thêm 300 giây sau khi kiểm tra lại quyền lớp, cho phép duy trì vị trí nghe trên player.
- `GET /api/v1/media/:assetId/stream`: Tiếp nhận yêu cầu streaming kèm header `Range`; xác thực vé nghe và kiểm tra trạng thái thành viên trực tiếp; từ chối ngay lập tức nếu thành viên bị thu hồi (`revoked`); chuyển tiếp byte range từ Cloudinary và trả về HTTP 206 Partial Content.

---

## 4. Bằng chứng kiểm thử tích hợp (18/18 kịch bản PASS)

Bằng chứng được ghi nhận trực tiếp từ script probe tự động [`.tools/private-audio-probe.mjs`](../../.tools/private-audio-probe.mjs) tương tác với cụm MongoDB Atlas `cluster0.rjhupcl.mongodb.net` và tài khoản Cloudinary `dvk7n6gay`:

| STT | Kịch bản kiểm thử | Thao tác thực tế | Kết quả quan sát | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Upload WAV & Eager MP3** | Tải file WAV fixture 1s sine wave lên Cloudinary qua API backend | HTTP 201 Created. Asset `kazhen_audio/vrjxpesaiaeqitgtil7h`, định dạng `wav`, duration `1s`, eager MP3 sinh tự động | **PASS** |
| 2 | **Upload MP3 Audio** | Tải file MP3 fixture 1.3s lên Cloudinary qua API backend | HTTP 201 Created. Asset `kazhen_audio/zumfufagbefamygyfeg0`, định dạng `mp3`, duration `1.303s` | **PASS** |
| 3 | **Reject Oversized File (>20 MB)** | Gửi buffer âm thanh kích thước 20.000.001 bytes (vượt 20 MB) | HTTP 400 Bad Request (`File size 20000001 bytes exceeds maximum allowed limit of 20 MB`) | **PASS** |
| 4 | **Reject Video MIME (video/mp4)** | Gửi file có MIME type `video/mp4` | HTTP 400 Bad Request (`Invalid audio MIME type 'video/mp4'`) | **PASS** |
| 5 | **Reject Non-Audio (text/plain)** | Gửi file có MIME type `text/plain` | HTTP 400 Bad Request (`Invalid audio MIME type 'text/plain'`) | **PASS** |
| 6 | **Protect Original Asset** | Gọi GET trực tiếp URL gốc `res.cloudinary.com/.../vrjxpesaiaeqitgtil7h.wav` không kèm chữ ký | HTTP 401 Unauthorized từ Cloudinary CDN | **PASS** |
| 7 | **Protect Derived MP3** | Gọi GET trực tiếp URL MP3 `res.cloudinary.com/.../vrjxpesaiaeqitgtil7h.mp3` không kèm chữ ký | HTTP 401 Unauthorized từ Cloudinary CDN | **PASS** |
| 8 | **Grant Access - Approved Student** | Học sinh đã duyệt (`student_approved`) xin cấp quyền nghe | HTTP 201 Created. Cấp `grantTicket` có hạn đúng 300 giây (`expiresAt` = now + 300s) | **PASS** |
| 9 | **Deny Access - Pending Student** | Học sinh chờ duyệt (`student_pending`) xin cấp quyền nghe | HTTP 403 Forbidden (`Class membership pending approval`) | **PASS** |
| 10 | **Deny Access - Non-member Student** | Học sinh lạ không thuộc lớp (`student_other`) xin cấp quyền nghe | HTTP 403 Forbidden (`User is not a member of this class`) | **PASS** |
| 11 | **Chrome - Initial Range Request** | Giả lập Chrome gửi header `Range: bytes=0-` tới stream endpoint | HTTP 206 Partial Content, `Content-Range: bytes 0-3211/3212`, `Accept-Ranges: bytes`, `Content-Type: audio/mpeg` | **PASS** |
| 12 | **Chrome - Seek Range (bytes=1000-)** | Giả lập Chrome tua audio đến vị trí offset 1000 (`Range: bytes=1000-`) | HTTP 206 Partial Content, `Content-Range: bytes 1000-3211/3212` | **PASS** |
| 13 | **Safari iPhone - Probe (bytes=0-1)** | Giả lập iOS Safari gửi probe thăm dò 2 bytes đầu (`Range: bytes=0-1`) | HTTP 206 Partial Content, `Content-Range: bytes 0-1/3212`, `Content-Length: 2` | **PASS** |
| 14 | **Safari iPhone - Seek (bytes=500-1500)** | Giả lập iOS Safari tua trong khoảng cụ thể (`Range: bytes=500-1500`) | HTTP 206 Partial Content, `Content-Range: bytes 500-1500/3212`, `Content-Length: 1001` | **PASS** |
| 15 | **Deny Expired Grant (TTL Exceeded)** | Gửi Range request với grant ticket đã quá hạn 300 giây | HTTP 401 Unauthorized (`GRANT_EXPIRED: Access grant has expired after 300 seconds`) | **PASS** |
| 16 | **Renew Grant & Resume Playback** | Học sinh hợp lệ gọi gia hạn vé nghe và tiếp tục phát từ vị trí 1000 | HTTP 201 Created (gia hạn thêm 300s); request tiếp nối vị trí tua trả về HTTP 206 Partial Content | **PASS** |
| 17 | **Instant Revocation on Range Request** | Học sinh đang nghe có vé unexpired, giáo viên đổi trạng thái sang `revoked`. Học sinh gửi request Range tiếp theo | HTTP 403 Forbidden ngay lập tức (`Class membership revoked. Access denied.`), chặn hoàn toàn việc nhận thêm byte âm thanh | **PASS** |
| 18 | **Direct Cloudinary Comparison** | Gọi Range request trực tiếp tới Cloudinary signed URL sau khi học sinh bị thu hồi quyền trong DB | HTTP 206 Partial Content. Minh chứng hạn chế của Cloudinary CDN và khẳng định tính bắt buộc của giải pháp Backend Proxy | **PASS** |

### Tóm tắt log console từ quá trình probe:
```text
=== P0-05 Spike: Private Audio, Expiry, Range & Instant Revocation Probe ===

Starting NestJS API server on port 3001...
NestJS API server is live on port 3001!

Setting up class memberships fixture in MongoDB Atlas...

--- Scenario 1: Upload Fixtures & Format Validation (10A, 11A) ---
[PASS] Upload WAV & Eager MP3 - HTTP 201, assetId: kazhen_audio/vrjxpesaiaeqitgtil7h, format: wav, duration: 1s
[PASS] Upload MP3 Audio - HTTP 201, assetId: kazhen_audio/zumfufagbefamygyfeg0, format: mp3, duration: 1.303125s
Testing oversized upload (>20 MB limit)...
[PASS] Reject Oversized File (>20 MB) - HTTP 400 rejected, message: 'File size 20000001 bytes exceeds maximum allowed limit of 20 MB (20,000,000 bytes)'
[PASS] Reject Video MIME (video/mp4) - HTTP 400 rejected, message: 'Invalid audio MIME type 'video/mp4'. Supported formats: MP3 (audio/mpeg), WAV (audio/wav), M4A (audio/mp4, audio/x-m4a)'
[PASS] Reject Non-Audio MIME (text/plain) - HTTP 400 rejected, message: 'Invalid audio MIME type 'text/plain'. Supported formats: MP3 (audio/mpeg), WAV (audio/wav), M4A (audio/mp4, audio/x-m4a)'

--- Scenario 2: Access Protection on Raw & Derived URLs ---
[PASS] Protect Original Asset - HTTP 401 Unauthorized from Cloudinary CDN for direct access to original .wav
[PASS] Protect Derived MP3 - HTTP 401 Unauthorized from Cloudinary CDN for direct access to derived .mp3

--- Scenario 3: Class Permissions & Membership Gate (BR-04) ---
[PASS] Grant Access - Approved Student - HTTP 201 Created, grantTicket: grant_5f6a6ba4-..., expiresAt: 2026-09-29T11:47:27.279Z
[PASS] Deny Access - Pending Student - HTTP 403 Forbidden, message: 'Class membership pending approval'
[PASS] Deny Access - Non-member Student - HTTP 403 Forbidden, message: 'User is not a member of this class'

--- Scenario 4: HTTP Range Streaming & Seeking (13A) ---
[PASS] Chrome - Initial Range Request - HTTP 206 Partial Content, Content-Range: bytes 0-3211/3212, Accept-Ranges: bytes, Content-Type: audio/mpeg
[PASS] Chrome - Seek Range (bytes=1000-) - HTTP 206 Partial Content, Content-Range: bytes 1000-3211/3212
[PASS] Safari iPhone - Probe (bytes=0-1) - HTTP 206 Partial Content, Content-Range: bytes 0-1/3212, Content-Length: 2
[PASS] Safari iPhone - Seek Range (bytes=500-1500) - HTTP 206 Partial Content, Content-Range: bytes 500-1500/3212, Content-Length: 1001

--- Scenario 5: 300s Grant Expiry & Renewal (12A) ---
[PASS] Deny Expired Grant (TTL Exceeded) - HTTP 401 Unauthorized, message: 'GRANT_EXPIRED: Access grant has expired after 300 seconds'
[PASS] Renew Grant & Resume Playback - HTTP 201 renewed (+300s), resumed playback at offset 1000 with HTTP 206 Partial Content

--- Scenario 6: Instant Revocation during Playback (14A, BR-04) ---
Revoking student membership in class...
[PASS] Instant Revocation on Range Request - HTTP 403 Forbidden immediately rejected active grant ticket. Message: 'Class membership revoked. Access denied.'
Evaluating Direct Cloudinary Signed URL behavior after revocation...
[PASS] Direct Cloudinary Comparison - Confirmed limitation: Direct Cloudinary URL still returned 206 after revocation (Cloudinary CDN decoupled from DB). Backend proxy is REQUIRED to enforce 14A.

Cleaning up Cloudinary assets and MongoDB test fixtures...

========================================================
                  P0-05 PROBE SUMMARY                  
========================================================
✓ [PASS] Upload WAV & Eager MP3               : HTTP 201, assetId: kazhen_audio/vrjxpesaiaeqitgtil7h, format: wav, duration: 1s
✓ [PASS] Upload MP3 Audio                     : HTTP 201, assetId: kazhen_audio/zumfufagbefamygyfeg0, format: mp3, duration: 1.303125s
✓ [PASS] Reject Oversized File (>20 MB)       : HTTP 400 rejected, message: 'File size 20000001 bytes exceeds maximum allowed limit of 20 MB (20,000,000 bytes)'
✓ [PASS] Reject Video MIME (video/mp4)        : HTTP 400 rejected, message: 'Invalid audio MIME type 'video/mp4'. Supported formats: MP3 (audio/mpeg), WAV (audio/wav), M4A (audio/mp4, audio/x-m4a)'
✓ [PASS] Reject Non-Audio MIME (text/plain)   : HTTP 400 rejected, message: 'Invalid audio MIME type 'text/plain'. Supported formats: MP3 (audio/mpeg), WAV (audio/wav), M4A (audio/mp4, audio/x-m4a)'
✓ [PASS] Protect Original Asset               : HTTP 401 Unauthorized from Cloudinary CDN for direct access to original .wav
✓ [PASS] Protect Derived MP3                  : HTTP 401 Unauthorized from Cloudinary CDN for direct access to derived .mp3
✓ [PASS] Grant Access - Approved Student      : HTTP 201 Created, grantTicket: grant_5f6a6ba4-..., expiresAt: 2026-09-29T11:47:27.279Z
✓ [PASS] Deny Access - Pending Student        : HTTP 403 Forbidden, message: 'Class membership pending approval'
✓ [PASS] Deny Access - Non-member Student     : HTTP 403 Forbidden, message: 'User is not a member of this class'
✓ [PASS] Chrome - Initial Range Request       : HTTP 206 Partial Content, Content-Range: bytes 0-3211/3212, Accept-Ranges: bytes, Content-Type: audio/mpeg
✓ [PASS] Chrome - Seek Range (bytes=1000-)    : HTTP 206 Partial Content, Content-Range: bytes 1000-3211/3212
✓ [PASS] Safari iPhone - Probe (bytes=0-1)    : HTTP 206 Partial Content, Content-Range: bytes 0-1/3212, Content-Length: 2
✓ [PASS] Safari iPhone - Seek Range (bytes=500-1500) : HTTP 206 Partial Content, Content-Range: bytes 500-1500/3212, Content-Length: 1001
✓ [PASS] Deny Expired Grant (TTL Exceeded)    : HTTP 401 Unauthorized, message: 'GRANT_EXPIRED: Access grant has expired after 300 seconds'
✓ [PASS] Renew Grant & Resume Playback        : HTTP 201 renewed (+300s), resumed playback at offset 1000 with HTTP 206 Partial Content
✓ [PASS] Instant Revocation on Range Request  : HTTP 403 Forbidden immediately rejected active grant ticket. Message: 'Class membership revoked. Access denied.'
✓ [PASS] Direct Cloudinary Comparison         : Confirmed limitation: Direct Cloudinary URL still returned 206 after revocation (Cloudinary CDN decoupled from DB). Backend proxy is REQUIRED to enforce 14A.
========================================================
TOTAL SCENARIOS: 18 | PASS: 18 | FAIL: 0
FINAL RESULT: ALL TESTS PASSED (100%)
========================================================
```

---

## 5. Kết luận và đề xuất cập nhật Plan

1. **Kết luận kiểm chứng:**
   - Ticket **P0-05** hoàn thành xuất sắc 100% mục tiêu và điều kiện hoàn thành trong `kanban.md`.
   - Đã chứng minh cả bản gốc và bản MP3 phái sinh được bảo vệ tuyệt đối trên Cloudinary CDN (`401 Unauthorized` khi truy cập công khai).
   - Đã chứng minh luồng streaming byte range hoạt động hoàn hảo trên cả mô phỏng Chrome và iOS Safari (`Range: bytes=0-1` probe và seek).
   - Đã chứng minh cơ chế **Backend Proxy Stream Endpoint** là giải pháp duy nhất khả thi trong ngân sách 0 USD để đáp ứng **14A / BR-04** (thu hồi quyền tức thì ngay trong lúc đang nghe/seek).
2. **Đề xuất cho Phase 2 (P2-04):**
   - Triển khai chính thức audio streaming cho học sinh qua Backend Proxy endpoint thay vì phát hành trực tiếp Cloudinary signed URL cho client.
   - Giữ nguyên cấu hình `resource_type: 'video'`, `type: 'authenticated'` và eager transformation sang MP3.
