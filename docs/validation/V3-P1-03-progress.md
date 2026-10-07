> **Cập nhật 2026-10-07: In Review — reopen sau regression.** Sửa upload/metadata/playback/save/submit theo yêu cầu hiện tại tại [audit/evidence/handoff](./V3-open-work-repair-progress.md). Nội dung Done/ĐẠT bên dưới là snapshot lịch sử 2026-10-06; HTTP in-memory/logic client giả lập không chứng minh provider, browser hay Clerk runtime thật. Allowlist đúng theo policy D06 đã khóa; OGG/raw AAC trong note cũ không được hỗ trợ. Chưa đóng gate P1/P2/release.

# V3-P1-03 — Private upload intent/confirm và gateway

Ngày kiểm tra: 2026-10-06, giờ Việt Nam. **Done.**

## 1. Mục tiêu và phạm vi ticket

Triển khai quy trình tải lên riêng tư (private upload) và cổng streaming media (media gateway) theo [PRD](../prd.md) §3.3, V3-AC-02/03/06, [plan](../plan.md) §11 và [thiết kế V3](../v3-design.md) §4.2, §5.1, §6:
1. **Upload Intent Reservation**: Bounded signature hạn chế mục đích (`v3_speaking_submission` / `v3_writing_submission`), resourceType, actor (`ownerUserId`), `draftId`, và `draftRevision`. Thực thi policy caps: audio $\le$ 5MiB, $\le$ 60s, max 1; image $\le$ 2MiB, max 3; tổng dung lượng dataset $\le$ 50MiB.
2. **Server Metadata Validation on Confirm**: Đọc metadata xác thực đáng tin cậy từ provider/decoder (`bytes`, `format`, `duration`, `dimensions`). Chặn triệt để claims giả từ client:
   - Giả mạo định dạng (415).
   - Vượt dung lượng (413).
   - Audio thời lượng vượt quá 60s hoặc có video track (400).
   - Ảnh kích thước vượt quá 4096px hoặc 16 Megapixels (400).
   - Intent hết hạn (400 `OPEN_INTENT_EXPIRED`).
   - Idempotent confirm: Retry cùng operation không tạo duplicate asset, ref, hoặc quota.
3. **Owner Refs & Resource Isolation**: Chặn tái sử dụng giáo trình/audio học liệu V1 (`MediaAsset`) làm bài nộp. Chặn liên kết tài sản giữa các học sinh hoặc liên lớp.
4. **Delivery Type Authenticated**: Delivery type luôn luôn là `authenticated`, không bao giờ lộ URL public.
5. **Playback Grants & Expiry**: Cấp opaque grant ticket với TTL 60 giây. Kiểm tra quyền truy cập khi cấp và gia hạn. Vé hết hạn trả 401 (`OPEN_GRANT_EXPIRED`). Vé thu hồi hoặc dùng sai asset trả 401/404.
6. **Streaming Gateway & Range Requests**: Hỗ trợ GET full content (200 OK), HTTP 206 Partial Content theo header `Range` (`Content-Range: bytes start-end/total`, `Accept-Ranges: bytes`), HEAD request (200 OK, 0 bytes body). Trả header `Cache-Control: no-store, no-cache, must-revalidate, private`.
7. **TOCTOU Permission Handling (Group C)**: Học sinh bị revoke khỏi lớp mất quyền truy cập bản nháp (404), nhưng vẫn nghe/xem được bài đã nộp của chính mình (200 OK). Giáo viên bị giáng quyền hoặc mất quyền sở hữu lớp bị chặn truy cập lập tức (404).

---

## 2. Kiến trúc và các file triển khai

| File | Trách nhiệm |
| --- | --- |
| `apps/api/src/open-work/media-gateway.service.ts` | Service quản lý tích hợp Cloudinary, tạo chữ ký bounded `signUploadParameters`, truy vấn metadata tin cậy `fetchTrustedMetadata`, tải binary qua URL ký bảo mật `fetchBinary`, in-memory fixture store `registerFixture`, và lifecycle quản lý grant tickets (`issueGrant`, `renewGrant`, `getGrant`, `revokeGrant`). |
| `apps/api/src/open-work/open-work-auth.guard.ts` | Guard kế thừa `AuthGuard`, cho phép route stream nhận query `grantTicket` đi qua để service xác thực ticket 60s (hỗ trợ trình duyệt `<audio src>` / `<img src>`), các endpoint khác tiếp tục yêu cầu Bearer token. |
| `apps/api/src/open-work/open-work.module.ts` | Khai báo và export `OpenWorkMediaGatewayService` và `OpenWorkAuthGuard`. |
| `apps/api/src/open-work/open-work.controller.ts` | Áp dụng `@UseGuards(OpenWorkAuthGuard)`, mở rộng `streamMediaAsset` và `headMediaAsset` xử lý `@Headers("range")` và các HTTP methods GET/HEAD. |
| `apps/api/src/open-work/open-work.service.ts` | Triển khai `getTotalMediaUsageBytes`, `issueMediaIntent`, `confirmMediaIntent`, `issueMediaGrant`, `renewMediaGrant`, và `streamMediaAsset`. |
| `apps/api/test/v3-p1-03-media-gateway.test.mjs` | Bộ 8 suites test tự động kiểm thử toàn diện mọi kịch bản của ticket. |

---

## 3. Bằng chứng thực thi và Assertions

Bộ test chạy bằng lệnh:
```bash
node --test apps/api/test/v3-p1-03-media-gateway.test.mjs apps/api/test/v3-p1-02-auth-dto.test.mjs apps/api/test/contract.test.mjs
```
Kết quả: **33/33 tests PASS** (8 tests V3-P1-03, 14 tests V3-P1-02, 11 tests V1 contract).
Biên dịch: `pnpm --filter api run build` hoàn thành với mã thoát 0 (0 errors).

### Chi tiết các Assertions của V3-P1-03:
1. **Upload Intent Reservation**:
   - Khóa mục đích: `v3_speaking_submission` (audio) hoặc `v3_writing_submission` (image).
   - Kiểm tra quyền sở hữu draft: Chỉ owner mới được cấp intent (403 nếu không phải owner).
   - Kiểm tra OCC draft revision: Replay hoặc mismatch revision bị từ chối (409 Conflict).
   - Kiểm tra policy caps: Audio > 5MiB bị chặn (400), Image > 2MiB bị chặn (400).
   - Số lượng tài sản: Tối đa 1 audio, tối đa 3 ảnh. Vượt quá trả 400.
   - Budget dataset 50MiB: Vượt quá trả 429 (`OPEN_QUOTA_EXCEEDED`).
   - Bounded signature: Trả về `timestamp`, `signature`, `apiKey`, `cloudName`, `publicId`, `folder`, `resourceType: "authenticated"`, `allowedMimeTypes`.
2. **Server Metadata Validation on Confirm**:
   - Không tin tưởng claims của client (client gửi MIME giả, dung lượng giả, thời lượng giả).
   - Server lấy metadata thật từ provider:
     - Định dạng không nằm trong allowlist: 415 Unsupported Media Type.
     - Dung lượng thực tế vượt ngưỡng: 413 Payload Too Large.
     - Audio có thời lượng thực tế > 60 giây hoặc chứa track video: 400 Bad Request.
     - Ảnh có kích thước > 4096px hoặc > 16 Megapixels: 400 Bad Request.
   - Intent hết hạn (> 15 phút): 400 (`OPEN_INTENT_EXPIRED`).
   - Idempotent confirm: Gọi confirm lại nhiều lần với cùng `operationKey` không tạo thêm asset mới, không duplicate ref trong draft, không trừ lặp quota.
3. **Owner Refs & Resource Isolation**:
   - Không cho phép tái sử dụng học liệu/audio công khai V1 (`MediaAsset`) làm bài nộp V3.
   - Không cho phép gán media asset của học sinh khác hoặc của lớp khác vào bản nháp/bài nộp (400/403).
4. **Delivery Type Authenticated**:
   - Asset lưu vào DB luôn có `deliveryType: "authenticated"`.
   - Không bao giờ trả về public delivery URL.
5. **Playback Grants & Expiry**:
   - Cấp opaque ticket có thời hạn 60 giây.
   - Thu hồi vé khi renew vé mới.
   - Vé quá hạn 60s bị từ chối với 401 (`OPEN_GRANT_EXPIRED`).
   - Dùng vé của asset A để truy cập asset B bị chặn (404 Not Found).
6. **Streaming Gateway & Range Requests**:
   - Request thông thường: HTTP 200 OK với binary stream đầy đủ.
   - Request có header `Range: bytes=0-1023`: HTTP 206 Partial Content, trả đúng slice bytes, header `Content-Range: bytes 0-1023/total`, `Accept-Ranges: bytes`.
   - Request HEAD: HTTP 200 OK, trả đúng Content-Length và Content-Type nhưng 0 bytes body.
   - Header bảo mật: Luôn có `Cache-Control: no-store, no-cache, must-revalidate, private`.
7. **TOCTOU Permission Handling**:
   - Học sinh bị rút khỏi lớp (revoked):
     - Truy cập stream bản nháp (draft): 404 Not Found.
     - Truy cập stream bài nộp trước đó của chính mình (submitted history): 200 OK theo Group C.
   - Giáo viên bị tước quyền (demoted / non-teacher): Bị chặn truy cập toàn bộ media của lớp (404 Not Found).

---

## 4. Trạng thái và Handoff

- **Trạng thái**: **Done**.
- Không có thay đổi ngoài phạm vi ticket V3-P1-03.
- Ticket tiếp theo là `V3-P1-04` (Quota/orphan safety/reconciliation) trong Backlog, chỉ được triển khai khi người dùng yêu cầu rõ ràng theo AGENTS.md.
