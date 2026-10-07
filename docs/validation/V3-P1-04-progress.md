# V3-P1-04 — Quota, orphan safety và reconciliation

Ngày kiểm tra: 2026-10-06, giờ Việt Nam. **Done.**

## 1. Mục tiêu và phạm vi ticket

Triển khai quy trình an toàn hạn mức dung lượng (quota safety), thu hồi tài nguyên mồ côi (orphan reconciliation), bảo vệ bản sao lưu (backup holds) và phòng chống xung đột đồng thời (concurrency race safety) theo [PRD](../prd.md) §3.3, V3-AC-06/08, [plan](../plan.md) §11, [thiết kế V3](../v3-design.md) §8 và [cấu hình D06/D07](./V3-P1-01-policy-decision.md):
1. **Reserve Release & Intent Expiry Reconciliation**: Quét các upload intent ở trạng thái `reserved` có `expiresAt <= now` để chuyển sang `expired`, giải phóng ngay dung lượng `reservedBytes` khỏi tổng quota lớp/dataset.
2. **Orphan Grace Period (24h theo Policy D07)**: Tài sản bị tách khỏi bản nháp (`refs: []`, `backupHolds: []`) được gắn mốc `orphanedAt = now`. Trong thời gian ân hạn 24 giờ (`< 24h`), tài sản được giữ nguyên trạng thái `ready` và dữ liệu trên provider không bị xóa. Sau 24 giờ (`>= 24h`), tài sản đủ điều kiện thu hồi và giải phóng dung lượng.
3. **Reference Protection**: Tài sản đang được liên kết bởi bản nháp (`draft`) hoặc bài đã nộp (`submission`) tuyệt đối không bị đánh dấu xóa hay xóa khỏi provider. Tài sản thuộc bài nộp là bất biến vĩnh viễn; phương thức `verifyAssetIntegrity` xác nhận trạng thái `ready` và tính toàn vẹn của mã băm `metadata.checksum`.
4. **Backup Hold Protection**: Tài sản có nhãn bảo vệ trong mảng `backupHolds` (ví dụ `gh-actions-backup-...`) tuyệt đối không bị xóa kể cả khi không còn bản nháp nào tham chiếu và đã mồ côi > 24 giờ. Chỉ khi nhãn hold được gỡ bỏ mới đủ điều kiện thu hồi.
5. **Cleanup Race & Deletion Fence (`deletionFence`)**:
   - Trước khi gọi xóa trên provider, worker thu hồi xác lập khóa nguyên tử `deletionFence: ObjectId` và chuyển trạng thái sang `deleting` bằng atomic CAS (`findOneAndUpdate`).
   - Mọi nỗ lực đồng thời từ phía học sinh nhằm liên kết (`PATCH draft`) hoặc nộp (`POST submit`) tài sản đang có `deletionFence` hoặc trạng thái không phải `ready` đều bị chặn đứng với mã lỗi HTTP 409 (`OPEN_STATE_CONFLICT`).
   - Nếu học sinh liên kết tài sản vào bản nháp ngay trước khi worker xác lập fence, điều kiện `refs: { $size: 0 }` không còn thỏa mãn, lệnh xác lập fence thất bại và tài sản được bảo toàn tuyệt đối.
6. **Failure Retry**: Nếu quá trình xóa trên provider gặp lỗi gián đoạn hoặc lỗi mạng tạm thời, tài sản chuyển trạng thái sang `failed` và giải phóng `deletionFence`. Chu kỳ reconciliation tiếp theo sẽ quét lại các tài sản `failed` để thực hiện xóa lại khi provider hồi phục.
7. **No Blanket Prefix Delete**: Quá trình xóa trên provider luôn nhắm đúng mục tiêu cụ thể (`exact publicId`, `resourceType: "video" | "image"`, `type: "authenticated"`). Tuyệt đối không gọi xóa theo tiền tố thư mục (`prefix delete`) hoặc ký tự đại diện (`wildcard`).
8. **Bounded Scan & Redacted Logging**:
   - Mọi câu lệnh truy vấn reconciliation đều giới hạn kích thước theo lô (`batchSize`, ví dụ mặc định 50).
   - Nhật ký hệ thống được làm sạch (redacted): không chứa thông tin định danh cá nhân (PII), email, Clerk ID, token, bí mật hay URL ký.
9. **Quota Accounting with Real Numbers**: Đo lường dung lượng thực tế (`reservedBytes` của active intents + `metadata.bytes` của ready assets) đối chiếu với trần chính sách 50MiB (`52,428,800` bytes) mà không cần nâng cấp gói tài khoản.

---

## 2. Kiến trúc và các file triển khai

| File | Trách nhiệm |
| --- | --- |
| `apps/api/src/open-work/media-gateway.service.ts` | Bổ sung phương thức `destroyAsset(publicId, resourceType)` thực hiện hủy tài sản chính xác theo `publicId` trên Cloudinary hoặc fixture store; tuyệt đối không dùng prefix delete. |
| `apps/api/src/open-work/reconciliation.service.ts` | Tạo mới `OpenWorkReconciliationService` cung cấp: `releaseExpiredIntents`, `reconcileOrphans` (với orphan grace 24h và deletion fence CAS), `addBackupHold`, `releaseBackupHold`, `verifyAssetIntegrity`, `runReconciliationCycle`, và `logRedacted`. |
| `apps/api/src/open-work/open-work.service.ts` | Tích hợp kiểm tra `deletionFence` và quản lý vòng đời `refs` / `orphanedAt` trong `updateDraft`, `unlinkDraftAsset`, và `submitDraft`; tích hợp `OpenWorkReconciliationService` vào constructor. |
| `apps/api/src/open-work/open-work.module.ts` | Đăng ký và xuất khẩu `OpenWorkReconciliationService`. |
| `apps/api/test/v3-p1-04-reconciliation.test.mjs` | Bộ 9 suites kiểm thử tự động toàn diện kiểm chứng toàn bộ các assertions của ticket. |

---

## 3. Bằng chứng kiểm thử và Assertions

Lệnh chạy kiểm thử:
```bash
node --test apps/api/test/v3-p1-04-reconciliation.test.mjs apps/api/test/v3-p1-03-media-gateway.test.mjs apps/api/test/v3-p1-02-auth-dto.test.mjs apps/api/test/contract.test.mjs
```
Kết quả kiểm thử: **43/43 tests PASS** (10 tests V3-P1-04, 8 tests V3-P1-03, 14 tests V3-P1-02, 11 tests V1 contract).
Biên dịch: `pnpm --filter api run build` hoàn thành với mã thoát 0 (0 errors).

### Chi tiết 9 kiểm chứng của V3-P1-04:
1. **Reserve Release & Intent Expiry Reconciliation**:
   - Intent hết hạn chuyển từ `reserved` sang `expired`.
   - `getTotalMediaUsageBytes()` giảm chính xác bằng lượng byte của intent hết hạn.
2. **Orphan Grace Period (24h)**:
   - Tài sản bị unlink < 24h giữ nguyên trạng thái `ready`, không bị xóa trên provider.
   - Tài sản bị unlink >= 24h chuyển trạng thái `deleted`, bị xóa trên provider và giải phóng byte.
3. **Reference Protection**:
   - Tài sản có draft ref hoặc submission ref không bị xóa dù đã tồn tại > 48h.
   - `verifyAssetIntegrity` xác nhận toàn vẹn checksum và trạng thái `ready` của bài nộp.
4. **Backup Hold Protection**:
   - Tài sản có `backupHolds` không bị xóa kể cả khi mồ côi > 72h.
   - Gỡ bỏ hold cho phép xóa sạch trong chu kỳ tiếp theo.
5. **Cleanup Race & Deletion Fence**:
   - Client cố gắng attach tài sản đang có `deletionFence` bị từ chối với 409 `OPEN_STATE_CONFLICT`.
   - Client cố gắng nộp bài chứa tài sản có `deletionFence` bị từ chối với 409 `OPEN_STATE_CONFLICT`.
   - Client attach tài sản trước khi fence CAS khiến CAS thất bại, bảo vệ tài sản an toàn.
6. **Failure Retry**:
   - Giả lập provider ném ngoại lệ: tài sản chuyển sang `failed`, xóa bỏ `deletionFence`.
   - Chu kỳ sau khi provider hồi phục: tài sản được xóa thành công và chuyển sang `deleted`.
7. **No Blanket Prefix Delete**:
   - `destroyAsset` nhận chính xác `publicId` và `resourceType`. Không chứa ký tự đại diện hay tiền tố thư mục.
8. **Bounded Scan & Redacted Logging**:
   - Bounded scan với `batchSize = 3` xử lý đúng 3 tài sản trong đợt quét.
   - Log sự kiện chỉ chứa `event`, `assetId`, `bytesReclaimed`, không rò rỉ bất kỳ thông tin nhạy cảm nào.
9. **Quota Accounting with Real Numbers**:
   - Tính toán quota thực tế khớp chính xác dung lượng byte đối chiếu trần 50MiB (`52,428,800` bytes).

---

## 4. Trạng thái và Phase 1 Exit Gate

- **Trạng thái ticket V3-P1-04**: **Done**.
- **Exit Gate Phase 1 (Model/index/contract và media riêng)**:
  - V3-P1-01: **Done** (Schema/version/index và migration additive).
  - V3-P1-02: **Done** (API DTO, auth và quyền owner/teacher).
  - V3-P1-03: **Done** (Private upload intent/confirm và gateway).
  - V3-P1-04: **Done** (Quota/orphan safety/reconciliation).
  $\rightarrow$ **Toàn bộ 4/4 ticket của Phase 1 đã hoàn thành nghiệm thu (Done)**.
  Exit gate Phase 1 đã đạt: auth/media owner/current teacher, intent/confirm và orphan safety đã được chứng minh đầy đủ.

Theo [AGENTS.md](../AGENTS.md), quá trình thực thi dừng tại đây và chờ lệnh tiếp theo từ người dùng. Không tự ý thực hiện các ticket của Phase 2.
