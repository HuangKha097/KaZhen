# Báo cáo tiến độ & nghiệm thu P2-04

## 1. Thông tin ticket

- **Mã ticket:** P2-04
- **Tên ticket:** Media upload/confirm/playback hoàn chỉnh theo kết quả P0-05; quotas, lỗi và cleanup file chưa liên kết.
- **Trạng thái:** Done
- **Phụ thuộc:** P2-01 (Done), P2-03 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 2), `docs/prd.md` (FR-13, BR-04), `docs/plan.md` (§4 Media & Cloudinary, §14 Streaming audio & Access control), `docs/validation/P0-05-progress.md`.

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` và `plan.md`:
1. **Phân quyền tải lên & sở hữu lớp học:**
   - Chỉ giáo viên (`role: "teacher"`) mới được phép tải lên file âm thanh (`POST /media/upload`). Học sinh hoặc khách vãng lai bị từ chối với HTTP 403 Forbidden.
   - Nếu audio tải lên gắn với một lớp học cụ thể (`classId`), giáo viên bắt buộc phải là người sở hữu lớp học đó (`teacherId === class.teacherId`).
2. **Giới hạn định dạng & kích thước file (FR-13):**
   - Hỗ trợ các định dạng âm thanh tiêu chuẩn: MP3 (`audio/mpeg`), WAV (`audio/wav`, `audio/x-wav`), M4A (`audio/m4a`, `audio/mp4`, `audio/x-m4a`).
   - Kích thước tối đa $\le 20\text{ MB}$.
   - Thời lượng tối đa $\le 300\text{ giây}$ (5 phút).
   - Từ chối mọi định dạng không hợp lệ (video, văn bản, script thực thi) với HTTP 400 Validation Error.
3. **Bảo vệ asset gốc & asset phái sinh trên Cloudinary (BR-04, 14A):**
   - Tải lên với `type: "authenticated"` trên Cloudinary để ngăn chặn truy cập công khai trực tiếp.
   - Các bản phái sinh định dạng MP3 (cho các file WAV/M4A) kế thừa cơ chế bảo vệ `authenticated`, chỉ cho phép truy cập qua signed URL hoặc stream proxy tại backend.
4. **Tích hợp membership thực tế & phân quyền truy cập (BR-04):**
   - Không dùng mock giả định: truy vấn thực thể `Class` và `Membership` thực tế thông qua `ClassesRepository` và `MembershipsRepository`.
   - Đối với tài sản gắn với lớp học:
     - Giáo viên sở hữu lớp được toàn quyền truy cập.
     - Học sinh có bản ghi thành viên với trạng thái `approved` được phép nghe audio bài học.
     - Học sinh ở trạng thái `pending`, `rejected`, `revoked`, `left` hoặc người dùng chưa tham gia lớp bị từ chối với HTTP 403 Forbidden.
   - Đối với tài sản công khai (`isPublic: true` hoặc không gắn `classId`): cho phép mọi người dùng đã đăng nhập hoặc khách nghe bài học.
5. **Cơ chế streaming, Range requests, 300s TTL & thu hồi tức thì (Instant Revocation - BR-04, 14A):**
   - Hỗ trợ đầy đủ HTTP Range requests (HTTP 206 Partial Content) để tua (seek) và probe audio header từ player trình duyệt.
   - Cơ chế vé phát tạm thời (`grant token`) có thời hạn sống TTL 300 giây (5 phút) cho phép phát luồng an toàn.
   - Hỗ trợ gia hạn vé phát (`POST /media/:assetId/renew`) khi vé còn hạn.
   - **Thu hồi quyền tức thì (Instant Revocation):** Trên từng chunk / Range request gửi đến server, backend xác thực lại trạng thái membership trực tiếp trong cơ sở dữ liệu. Nếu học sinh bị giáo viên thu hồi quyền (`revoked`) hoặc tự rời lớp (`left`), request streaming tiếp theo lập tức bị chặn với HTTP 403 Forbidden ngay cả khi vé 300s vẫn còn hiệu lực thời gian.
6. **Dọn dẹp asset mồ côi (Unlinked Media Cleanup - 24h retention rule):**
   - Quét tìm các asset không còn được liên kết với bất kỳ bài học (`LessonVersion.content.audioAssetId`) hoặc câu hỏi/hoạt động nào (`Activity.units.audioAssetId`).
   - Xóa an toàn các asset chưa liên kết có thời gian tồn tại vượt ngưỡng lưu giữ 24 giờ (`olderThanHours >= 24`) khỏi cả Cloudinary và MongoDB Atlas.
   - Bảo toàn tuyệt đối các asset đang được bài học hoặc hoạt động tham chiếu đến.
7. **Quản lý hạn ngạch & xử lý lỗi upstream:**
   - Theo dõi mức sử dụng hạn ngạch Cloudinary (giới hạn 25 credit hàng tháng).
   - Chuẩn hóa mã lỗi khi vượt quota: HTTP 429 (`MEDIA_QUOTA_EXCEEDED` / `RATE_LIMITED`).
   - Xử lý lỗi gián đoạn mạng hoặc Cloudinary gateway: HTTP 502 (`STORAGE_GATEWAY_ERROR`).

---

## 3. Các thành phần đã triển khai

### 3.1. Schemas & Repositories

- [`media-asset.schema.ts`](file:///C:/Projects/KaZhen/apps/api/src/media/schemas/media-asset.schema.ts):
  - Bổ sung thuộc tính `lessonVersionId?: string` và index `{ ownerId: 1, status: 1 }` per `plan.md §4`.
  - Khai báo đầy đủ các trường: `publicId`, `originalFilename`, `mimeType`, `format`, `sizeBytes`, `durationSeconds`, `ownerId`, `classId`, `isPublic`, `status`, `derivedAudioUrl`, `storageProvider`, `createdAt`, `updatedAt`.
- [`lesson-versions.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/lessons/lesson-versions.repository.ts):
  - Bổ sung phương thức `getAllReferencedAudioIds()` quét toàn bộ `content.audioAssetId` của các phiên bản bài học.
- [`activities.repository.ts`](file:///C:/Projects/KaZhen/apps/api/src/lessons/activities.repository.ts):
  - Bổ sung phương thức `getAllReferencedAudioIds()` quét toàn bộ `units.audioAssetId` của các hoạt động quiz và matching.

### 3.2. Media Service & Logic nghiệp vụ (`apps/api/src/media/media.service.ts`)

- **Xác thực vai trò giáo viên:** `verifyTeacherRole(userId)` kiểm tra `role === "teacher"`, từ chối người dùng khác bằng `ForbiddenException`.
- **Xác thực sở hữu lớp:** `verifyClassOwnership(teacherId, classId)` xác minh giáo viên thực sự sở hữu lớp học trước khi liên kết asset.
- **Xác thực quyền truy cập thời gian thực:** `checkUserAccess(asset, userId)` truy vấn trực tiếp `classesRepository` và `membershipsRepository`.
- **Truyền luồng & Thu hồi tức thì:** `streamAudio(assetId, grantTicket, rangeHeader, userId)` kiểm tra vé phát, giải mã Cloudinary public ID, và xác thực lại membership trực tiếp trên từng Range request.
- **Dọn dẹp asset chưa liên kết:** `cleanupUnlinkedAssets(olderThanHours = 24)` kết hợp `LessonVersionsRepository` và `ActivitiesRepository` để lọc danh sách mồ côi, sau đó xóa trên Cloudinary và MongoDB.
- **Kiểm tra hạn ngạch & lỗi upstream:** `getQuotaUsage()` và `handleUpstreamError(err)` ánh xạ chuẩn xác lỗi `MEDIA_QUOTA_EXCEEDED` (429) và `STORAGE_GATEWAY_ERROR` (502).

### 3.3. Media Controller (`apps/api/src/media/media.controller.ts`)

- Giữ nguyên cấu trúc routing khớp tuyệt đối OpenAPI schema (13 route baseline):
  - `POST /media/upload`: Tải lên, kiểm tra kích thước, mimeType, role teacher, và class ownership.
  - `GET /media/:assetId/grant`: Cấp vé phát 300s TTL cho người dùng hợp lệ.
  - `POST /media/:assetId/renew`: Gia hạn vé phát.
  - `GET /media/:assetId/stream`: Phục vụ audio binary với Range 200/206 và kiểm tra thu hồi tức thì.
  - `DELETE /media/unlinked?olderThanHours=24`: Dọn dẹp asset mồ côi theo ngưỡng lưu giữ.
  - `DELETE /media/:assetId`: Xóa asset đơn lẻ thuộc quyền sở hữu của giáo viên.

---

## 4. Kết quả kiểm thử & Bằng chứng thực nghiệm

### 4.1. Kiểm thử Contract & Nghiệp vụ (`apps/api/test/media-contract.test.mjs`)
8/8 nhóm kiểm thử hoàn thành thành công:
1. `Teacher Authorization on Upload`: Cho phép teacher tải lên; từ chối student hoặc unauthenticated với HTTP 403 / 401; chặn teacher tải lên gắn `classId` của giáo viên khác.
2. `File Limits and Format Validation`: Chấp nhận MP3, WAV, M4A; từ chối file vượt 20MB (`LIMIT_FILE_SIZE`); từ chối thời lượng vượt 300s; từ chối định dạng video (`video/mp4`) và text (`text/plain`).
3. `Protection of Original and Derived Assets`: Cấu hình upload với `type: "authenticated"`; asset phái sinh kế thừa chế độ bảo vệ.
4. `Real Membership Integration and Access Enforcement`: Teacher xem được; student `approved` xem được; student `pending`, `revoked`, `left`, hoặc không thuộc lớp bị chặn 403 Forbidden.
5. `Streaming, Range Requests, 300s Expiry, Renewal & Instant Revocation`: Trả về 206 Partial Content kèm header `Content-Range`; kiểm tra hết hạn vé 300s (`GRANT_EXPIRED`); kiểm tra gia hạn thành công; thu hồi quyền học sinh lập tức chặn Range request tiếp theo với 403 Forbidden.
6. `Unlinked Media Cleanup (24h Retention Rule)`: Asset được bài học/activity liên kết được bảo toàn; asset mồ côi < 24h được bảo toàn; asset mồ côi > 24h bị xóa hoàn toàn.
7. `Quotas and Upstream Error Handling`: Vượt quota credit trả về HTTP 429 (`MEDIA_QUOTA_EXCEEDED` / `RATE_LIMITED`); lỗi upstream trả về HTTP 502 (`STORAGE_GATEWAY_ERROR`).

### 4.2. Kiểm thử Tích hợp Live Atlas DB (`apps/api/test/media-db.test.mjs`)
Toàn bộ chuỗi thao tác thực tế trên MongoDB Atlas đã chạy và hoàn thành thành công trong namespace cách ly `kazhen_test_p204_*`:
- Chi tiết evidence được lưu tại: [`docs/validation/P2-04-db-evidence.json`](file:///C:/Projects/KaZhen/docs/validation/P2-04-db-evidence.json).
- Tạo thực thể người dùng, lớp học, thành viên thật trên MongoDB Atlas.
- Lưu trữ asset với index duy nhất và compound index `{ ownerId: 1, status: 1 }`.
- Xác thực membership và thu hồi tức thì trên DB Atlas.
- Dọn dẹp asset mồ côi thành công và dọn sạch namespace kiểm thử sau khi hoàn thành.

### 4.3. Kiểm thử Toàn diện Hệ thống
- `pnpm -r build`: Exit code 0 (Next.js web và NestJS api đều biên dịch thành công).
- `pnpm -r typecheck`: Exit code 0 (Toàn bộ workspace không có lỗi TypeScript).
- Regression test suite: 10/10 contract, 15/15 classes, 12/12 lessons, 8/8 media, 1/1 media DB -> 46/46 tests passed.

---

## 5. Kết luận

Ticket **P2-04** đã hoàn thành đầy đủ tất cả các điều kiện nghiệm thu trong `kanban.md`, tuân thủ triệt để `AGENTS.md`, `prd.md` (FR-13, BR-04) và `plan.md`.
Không tự ý kích hoạt hoặc triển khai các tính năng ngoài phạm vi hoặc các ticket tiếp theo.
