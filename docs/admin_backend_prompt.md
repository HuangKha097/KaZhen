# KaZhen Admin Console (`/admin`) — Phân tích & Prompt xây Backend

> [!IMPORTANT]
> **Mâu thuẫn với quyết định hiện hành:** [ADR-014](file:///c:/Users/quach/Desktop/Project/KaZhen/docs/ADR.md) đã **từ chối** phương án "tạo role `admin` có toàn quyền đọc/sửa mọi lớp học". Thiết kế dưới đây vẫn giữ nguyên tinh thần đó (least privilege, admin **không** được đọc bài nộp riêng tư theo mặc định), nhưng vẫn phải có một **ADR mới** trước khi viết code. `users.role` vẫn giữ `student | teacher`; quyền admin là một capability riêng.

---

## Phần A — Phân tích

### A1. Hiện trạng liên quan (đã đọc từ code)

| Thành phần | Hiện trạng |
| --- | --- |
| Xác thực | `AuthGuard` xác minh Clerk JWT (`@clerk/backend` `verifyToken`), kiểm tra `azp`, chặn `users.status = "deleted"`. |
| Vai trò | `users.role ∈ {student, teacher}`, `users.status ∈ {active, deleted}`. Không lưu mật khẩu. |
| Quyền "admin" duy nhất | `canReviewTeachers()` đọc env `TEACHER_REVIEWER_CLERK_IDS` (danh sách tĩnh, không audit, không step-up). |
| Hạ tầng sẵn có | `TransactionService.run`, `operationKey` + `operationFingerprint`, error envelope, mail outbox (`teacher_application_mail`), `webhookreceipts`. |

**Kết luận:** chưa có mô hình quyền quản trị, chưa có audit log, chưa có xác thực lại (step-up). Đây là 3 nền móng phải xây trước mọi màn hình.

### A2. Nên quản lý những gì (Sidebar)

| # | Mục sidebar | Nội dung quản lý | Ghi chú phạm vi |
| --- | --- | --- | --- |
| 1 | **Tổng quan** | KPI: người dùng (tổng/hoạt động 7 ngày), lớp, bài nộp, hàng đợi AI, mail outbox lỗi, webhook lỗi | Chỉ số tổng hợp, không có PII. |
| 2 | **Người dùng** | Tìm/lọc, xem hồ sơ tối thiểu, **tạm khóa/mở khóa**, buộc đăng xuất (thu hồi session Clerk), đổi `student ↔ teacher`, xem tổng XP (chỉ đọc) | Email được che mặc định; xem đầy đủ phải step-up + ghi audit. |
| 3 | **Hồ sơ giảng viên** | Chuyển luồng `teacher-applications` review hiện tại vào đây | Thay env `TEACHER_REVIEWER_CLERK_IDS` bằng permission (có giai đoạn chuyển tiếp). |
| 4 | **Lớp học** | Danh sách, metadata, số thành viên, lưu trữ/khóa lớp khi vi phạm | **Không** đọc nội dung bài nộp/rubric. |
| 5 | **Nội dung công khai** | Bài học `public`: ẩn/gỡ xuất bản khi vi phạm | Chưa có hệ thống báo cáo vi phạm → ngoài phạm vi, ghi nhận riêng. |
| 6 | **Media & lưu trữ** | Thống kê dung lượng, asset mồ côi, `backupHolds`, dọn dẹp | Không trả URL Cloudinary. |
| 7 | **AI Tutor** | Tài khoản gói/hạn mức (`ai_chat_accounts`), điều chỉnh entitlement, phản hồi người dùng, sức khỏe `ai-service`, kho tri thức RAG | Điều chỉnh hạn mức = thao tác nhạy cảm. |
| 8 | **Vận hành** | Mail outbox (thử lại / dead-letter), webhook receipts lỗi | — |
| 9 | **Cấu hình hệ thống** | Chế độ bảo trì, feature flags | Chỉ `super_admin`, mức step-up cao nhất. |
| 9b | **An ninh & Lạm dụng** | Hàng đợi cảnh báo, điểm rủi ro từng tài khoản, hạn chế tạm thời, ngưỡng luật phát hiện, đánh dấu báo nhầm | Xem chi tiết mục A6. |
| 10 | **Nhật ký kiểm toán** | Xem/lọc/xuất audit log | Chỉ đọc, không ai sửa/xóa được. |
| 11 | **Quản trị viên** | Mời/thu hồi admin, gán vai trò, xem phiên console đang mở | Áp dụng 4 mắt (two-person rule) cho vai trò cao. |

> [!NOTE]
> Trạng thái backup GitHub Actions: backend hiện không có nguồn dữ liệu nào cho mục này → không hiển thị (hoặc ghi `Chưa kiểm chứng`), tuyệt đối không giả lập.

### A3. Mô hình quyền (RBAC + Permission)

Collection riêng `admin_principals` (không thêm `admin` vào `users.role`):

| Vai trò admin | Quyền chính |
| --- | --- |
| `super_admin` | Toàn bộ, kể cả quản lý admin & cấu hình hệ thống |
| `ops_admin` | Người dùng (khóa/mở, buộc đăng xuất), lớp, media, mail, webhook, AI ops |
| `teacher_reviewer` | `teacher_applications.*` (thay thế env hiện tại) |
| `content_moderator` | Nội dung công khai, lưu trữ lớp |
| `support` | Đọc người dùng/lớp (đã che PII), không đột biến |
| `auditor` | Chỉ đọc audit log |

Code kiểm tra **permission**, không kiểm tra tên vai trò: ví dụ `admin.users.read`, `admin.users.suspend`, `admin.users.pii.reveal`, `admin.admins.manage`, `admin.system.config`, `admin.audit.read`... Bảng role → permission là hằng số trong code (có test), không lưu DB để tránh leo thang quyền qua dữ liệu.

**Quy tắc chống lạm dụng bắt buộc:**
- Không tự sửa vai trò/khóa chính mình; không xóa `super_admin` cuối cùng.
- Không review hồ sơ giảng viên của chính mình (giữ luật hiện tại).
- **Đã chốt — luật 4 mắt chỉ áp dụng khi cấp quyền admin:** mọi thao tác cấp/nâng vai trò admin (bất kỳ role nào trong `admin_principals`) cần **2 admin khác nhau** (người tạo yêu cầu ≠ người phê duyệt). Các thao tác L3 khác chỉ cần step-up + Action Intent của chính người thực hiện. Thu hồi quyền admin **không** cần người thứ hai, để có thể phản ứng nhanh khi bị xâm nhập.
- Bootstrap `super_admin` đầu tiên **chỉ** qua script CLI chạy tay (giống cách nâng quyền giảng viên cũ), không qua API.

### A4. Bảo mật nhiều lớp

```mermaid
flowchart LR
  R["Request /api/v1/admin/*"] --> A["AuthGuard (Clerk JWT)"]
  A --> P["AdminPrincipalGuard (DB, status active, MFA bật)"]
  P --> C["AdminConsoleSessionGuard (idle 15p, tối đa 8h)"]
  C --> M["PermissionGuard (@RequirePermission)"]
  M --> S["StepUpGuard (@RequireStepUp level)"]
  S --> RL["Rate limit theo admin"]
  RL --> H["Handler + Audit trong cùng transaction"]
```

**Ba mức xác thực lại (step-up)** — dùng Clerk Reverification qua claim `fva` (factor verification age, `[phút từ factor 1, phút từ factor 2]`, `-1` = chưa xác minh) trong session token v2. Clerk tự hiển thị hộp nhập mật khẩu / mã OTP email / TOTP / passkey; người đăng nhập bằng Google cũng xác minh lại được. **Backend không tự lưu mật khẩu hay tự gửi OTP**, đúng với [ADR về Clerk](file:///c:/Users/quach/Desktop/Project/KaZhen/docs/ADR.md).

| Mức | Khi nào | Điều kiện |
| --- | --- | --- |
| `L1 — Vào console` | Mọi route admin | Admin bắt buộc bật MFA (`fva[1] !== -1`), factor 2 xác minh ≤ 12 giờ |
| `L2 — Thao tác nhạy cảm` | Khóa/mở người dùng, đổi role, điều chỉnh hạn mức AI, xem PII, retry mail hàng loạt | Factor 2 ≤ 10 phút |
| `L3 — Thao tác nguy hiểm` | Quản lý admin, cấu hình hệ thống, xuất audit, xóa dữ liệu | Factor 2 ≤ 5 phút **+** Action Intent (2 bước); riêng cấp quyền admin cần thêm admin thứ hai phê duyệt |

**Action Intent (L3):** `POST /admin/action-intents` lưu payload đã chuẩn hóa + hash (TTL 5 phút, dùng 1 lần, gắn cứng actor + session `sid`) → hiển thị tóm tắt cho admin → `POST /admin/action-intents/:id/confirm` (step-up mới) mới thực thi. Chống CSRF/replay và chống "bấm nhầm".

**Các biện pháp khác:**
- Người không phải admin gọi `/api/v1/admin/*` nhận `404 NOT_FOUND` (không lộ sự tồn tại của console).
- Mọi đột biến bắt buộc `reason` (10–500 ký tự) và `operationKey`.
- Audit log **hash-chain** (`prevHash`), ghi **trong cùng transaction** với thay đổi; không lưu PII thô (IP/UA lưu dạng HMAC). Không ai sửa/xóa được qua API; **lưu 1 năm** rồi MongoDB tự xóa bằng TTL (đã chốt). Admin có quyền xuất **file Excel (.xlsx) về máy** để lưu trữ lâu hơn.
- Tạm khóa người dùng → thêm `users.status = "suspended"` (AuthGuard chặn) + thu hồi session Clerk qua outbox (không gọi HTTP trong transaction).
- PII che mặc định; `reveal` là thao tác L2 có audit.
- **Đã chốt — không có break-glass:** admin không xem được bài nộp, rubric, chat hay PDF riêng tư dưới bất kỳ hình thức nào. Không tạo endpoint hay permission cho việc này.
- `Cache-Control: no-store` cho mọi response admin; rate limit chặt (ví dụ 60 req/phút đọc, 10 req/phút đột biến).
- **Đã chốt — giới hạn IP:** `ADMIN_IP_ALLOWLIST` (danh sách IP/CIDR) áp dụng cho mọi route `/api/v1/admin/*`. Trên production, nếu danh sách rỗng thì **chặn toàn bộ** (fail closed). IP ngoài danh sách nhận `404` và hệ thống ghi signal `admin_ip_denied`. IP thật chỉ lấy theo cấu hình `trust proxy` đúng số hop của Render. Lưu ý: nếu IP nhà mạng của bạn thay đổi, bạn phải cập nhật env trên Render (hoặc dùng IP tĩnh/VPN).
/b
### A5. Collections mới đề xuất

| Collection | Mục đích | Chỉ mục chính |
| --- | --- | --- |
| `admin_principals` | `_id` = Clerk User ID, `roles[]`, `status` (`active`/`revoked`), `grantedBy`, `revision` | `status` |
| `admin_console_sessions` | Gắn với Clerk `sid`: `lastSeenAt`, `expiresAt`, `revokedAt` | Unique `sid`, TTL `expiresAt` |
| `admin_action_intents` | Intent L3: `payloadHash`, `approvals[]`, `status`, `expiresAt` | `(actorId, status)`, TTL `expiresAt` |
| `admin_audit_events` | `seq`, `prevHash`, `hash`, `actorId`, `action`, `target`, `reason`, `stepUpLevel`, `requestId`, diff không PII | Unique `seq`, `(actorId, at)`, `(target.type, target.id, at)`, **TTL `at` = 365 ngày** |
| `admin_audit_checkpoints` | Mốc hash theo ngày (`day`, `lastSeq`, `lastHash`); giúp vẫn kiểm chứng được chuỗi sau khi TTL đã xóa bản ghi cũ | Unique `day`, không TTL (rất nhỏ, không PII) |
| `security_signals` *(Phase 5)* | Tín hiệu bất thường, chỉ metadata | `(userId, at)`, `(type, at)`, TTL 30 ngày |
| `security_counters` *(Phase 5)* | Bộ đếm hành vi theo bucket phút | Unique `(key, bucket)`, TTL 2 ngày |
| `abuse_cases` *(Phase 5)* | Cảnh báo cho admin xử lý | `(status, severity, updatedAt)`, `(userId, status)` |
| `user_restrictions` *(Phase 5)* | Hạn chế tạm thời/thủ công | `(userId, type)`, TTL `expiresAt` cho hạn chế tự động |

Cộng thêm `system_settings` (Phase 4), tổng số collection sẽ là 29 → 39.

### A6. Phát hiện spam & hành vi bất thường

**Hiện trạng đã kiểm tra trong code:**
- Chỉ có rate limit riêng cho chat (`chat.service.ts` → `429 RATE_LIMITED`, `CHAT_ERROR_COOLDOWN_SECONDS`). **Chưa có rate limit chung** cho các route `/api/v1` khác.
- `AuthGuard` chỉ kiểm tra `azp` **khi token có claim này**; token không có `azp` vẫn được chấp nhận → đây là một tín hiệu nên theo dõi.
- Chưa có nơi nào ghi nhận tín hiệu bất thường hay cảnh báo.

> [!WARNING]
> **Giới hạn kỹ thuật cần hiểu đúng:** không có cách nào chặn **tuyệt đối** việc gọi API trực tiếp. Người dùng có thể copy Bearer token hợp lệ từ trình duyệt rồi dùng `curl`; CORS chỉ có tác dụng với trình duyệt, không có tác dụng với `curl`. Vì vậy chiến lược đúng là **phát hiện theo hành vi + giới hạn tần suất + hạn chế tài khoản**. Phân xử không nên dựa vào việc "client có phải web app hay không".

**Nhóm tín hiệu (signal) cần thu thập:**

| Nhóm | Tín hiệu | Ví dụ ngưỡng ban đầu (cấu hình được) |
| --- | --- | --- |
| **Spam AI Tutor** | Số request chat/giờ, số lần chạm `RATE_LIMITED`, prompt gần trùng lặp (hash sau khi chuẩn hóa, **không lưu nội dung**), tỉ lệ hủy/lỗi cao, độ dài prompt bất thường, gửi liên tục 24/7 không nghỉ | > 40 req/giờ; ≥ 5 lần 429/giờ; ≥ 10 prompt trùng hash/giờ |
| **Gọi API trực tiếp / script** | Token không có `azp`; `Origin` thiếu hoặc không nằm trong allowlist; User-Agent không phải trình duyệt; nhịp request đều như máy (độ lệch thời gian giữa các request rất nhỏ); gọi endpoint không theo luồng UI (ví dụ `submit` mà không có `start`/autosave) | Ghi nhận theo mức độ nặng, cộng dồn |
| **Thử giả mạo dữ liệu** | `400 VALIDATION_ERROR` do gửi trường cấm (`role`, `score`, `xp`, `userId`) — UI thật không bao giờ gửi các trường này | Chỉ 1 lần là cảnh báo mức cao |
| **Dò quét / enumeration** | Nhiều `404 NOT_FOUND`/`OPEN_RESOURCE_NOT_FOUND`/`403` trên các ID khác nhau; thử mã tham gia lớp sai liên tục (mã 6 ký tự có thể bị brute-force) | ≥ 20 ID khác nhau/10 phút; ≥ 10 mã lớp sai/giờ |
| **Lạm dụng tài nguyên** | Xin vé media liên tục, dùng vé từ IP khác, chạm hạn mức upload, tạo nhiều lớp/hồ sơ giảng viên, `OPERATION_KEY_CONFLICT` dồn dập | Theo từng hạn mức hiện có |
| **Tài khoản** | Một tài khoản dùng nhiều IP/thiết bị cùng lúc; tài khoản mới tạo nhưng hoạt động cường độ cao | ≥ 5 IP khác nhau/giờ |

**Mô hình xử lý — 4 bậc, ưu tiên các biện pháp đảo ngược được:**

```mermaid
flowchart LR
  S["Signals"] --> R["Risk score (giảm dần theo thời gian)"]
  R -->|"Thấp"| O["Theo dõi"]
  R -->|"Trung bình"| W["Tạo cảnh báo cho admin"]
  R -->|"Cao"| T["Tự động hạn chế tạm thời (có hạn)"]
  T --> A["Admin xem xét: gỡ / gia hạn / tạm khóa"]
  W --> A
```

- **Hệ thống chỉ được tự động áp dụng hạn chế có thời hạn và đảo ngược được:** cooldown chat, giảm hạn mức chat, chặn tham gia lớp, chặn upload, bắt buộc chờ giữa các request. **Tạm khóa tài khoản (`suspended`) chỉ do con người quyết định** (L2 + lý do), để tránh khóa nhầm học sinh thật.
- Mỗi cảnh báo (`abuse_case`) có trạng thái `open → acknowledged → resolved | false_positive`, người phụ trách, các signal liên quan và lịch sử xử lý. Báo nhầm (`false_positive`) sẽ hạ điểm rủi ro và là dữ liệu để chỉnh ngưỡng.
- Cảnh báo mức cao gửi email cho admin qua outbox (gom theo lô, không gửi từng sự kiện).
- **Quyền riêng tư:** signal chỉ lưu metadata (route template, mã lỗi, hash prompt, IP dạng HMAC). Admin **không** xem được nội dung chat (không có break-glass — đã chốt).

**Rate limit chung (thiếu hiện nay):** thêm limiter theo `userId` (đã đăng nhập) và theo IP (khách) cho toàn bộ `/api/v1`, có hạn mức riêng cho từng nhóm route nhạy cảm (join lớp, grant media, upload). Cần cấu hình `trust proxy` đúng cho Render để lấy IP thật từ `X-Forwarded-For`; nếu cấu hình sai, người dùng có thể giả mạo IP.

> [!NOTE]
> Nếu Render chạy nhiều instance, bộ đếm trong bộ nhớ sẽ tách riêng theo từng instance. Phương án đề xuất: bộ đếm cửa sổ ngắn giữ trong bộ nhớ, còn bộ đếm cho phát hiện bất thường thì gộp và flush định kỳ (khoảng 30 giây) vào MongoDB bằng `$inc` theo bucket phút có TTL. Như vậy không phải ghi DB trên mỗi request.

---

## Phần B — Các quyết định đã chốt

1. ✅ **Có** — admin tách thành collection `admin_principals`; `users.role` giữ 2 giá trị.
2. ✅ **Luật 4 mắt chỉ áp dụng khi cấp quyền admin.**
3. ✅ **Không có break-glass** — admin không xem nội dung riêng tư.
4. ✅ **Audit log lưu 1 năm** (TTL), có chức năng xuất Excel về máy.
5. ✅ **Có giới hạn IP** cho console (`ADMIN_IP_ALLOWLIST`, fail closed trên production).
6. ✅ **Đã chốt — Có:** hệ thống được tự động hạn chế tạm thời khi rủi ro cao; tạm khóa tài khoản vẫn do người quyết định.
7. ✅ **Đã chốt — Có:** thông báo cho người dùng khi bị hạn chế (thông điệp chung, không nêu luật phát hiện).
8. ✅ **Đã chốt — Giai đoạn 1 chỉ ghi nhận** token thiếu `azp` làm tín hiệu; siết bắt buộc sau khi có số liệu thực.

---

## Phần C — Prompt xây Backend (dán cho agent)

> Chạy từng phase một; xong mỗi phase mới chuyển phase tiếp theo.

### C0. Prompt nền (luôn dán kèm)

```text
Bạn đang làm việc trong monorepo KaZhen. Đọc và tuân thủ tuyệt đối AGENTS.md ở root.
Nhiệm vụ: xây backend Admin Console trong apps/api, module mới `AdminModule` tại
apps/api/src/admin/, mọi route dưới /api/v1/admin/*. KHÔNG đụng apps/web, apps/ai-service.

Bối cảnh bắt buộc đọc trước (chỉ phần liên quan):
- apps/api/src/auth/* (AuthGuard, RolesGuard, teacher-review-permission.ts)
- apps/api/src/users/* (user.schema.ts, users.repository.ts)
- apps/api/src/database/transaction.service.ts, foundation-indexes.service.ts
- apps/api/src/contract/http-contract.ts (envelope, error codes)
- apps/api/src/teacher-applications/* (mẫu outbox + transaction)
- docs/DESIGN.md mục 2.1, 3.1, 4; docs/ADR.md ADR-014.

Nguyên tắc không thương lượng:
1. users.role giữ nguyên {student, teacher}. Quyền admin nằm ở collection riêng
   `admin_principals`. Code kiểm tra PERMISSION (vd "admin.users.suspend"), không kiểm tra tên role.
   Bảng role→permission là hằng số readonly trong code, có unit test.
2. Chuỗi guard cho mọi controller admin, theo thứ tự:
   AdminIpAllowlistGuard → AuthGuard → AdminPrincipalGuard → AdminConsoleSessionGuard
   → PermissionGuard → StepUpGuard.
   Người không phải admin (hoặc principal revoked, hoặc IP ngoài allowlist) nhận 404 NOT_FOUND,
   không phải 403.
2b. KHÔNG có break-glass: không tạo endpoint/permission nào cho admin đọc nội dung bài nộp,
   rubric, chat, PDF hay media riêng tư. Mọi response admin phải qua whitelist field.
3. Step-up dùng claim `fva` của Clerk session token v2 (request.user.claims.fva = [f1Age, f2Age],
   -1 = chưa xác minh). Không tự lưu mật khẩu, không tự sinh OTP.
   - L1: fva[1] !== -1 && fva[1] <= 720 phút (admin bắt buộc có MFA).
   - L2: fva[1] <= 10. - L3: fva[1] <= 5 + Action Intent.
   Thiếu claim fva hoặc sai kiểu → coi như không đạt (fail closed).
   Không đạt → 403 với envelope chuẩn: error.code = "STEP_UP_REQUIRED",
   error.reverification = { level: "strict" | "strict_mfa", afterMinutes }, retryable: false,
   để frontend chuyển thành hint cho Clerk useReverification. Kiểm tra lại định dạng hint
   trong tài liệu Clerk hiện hành trước khi chốt; nếu khác, báo lại, không tự đoán.
4. Mọi mutation: DTO class-validator (whitelist + forbidNonWhitelisted), bắt buộc `reason`
   (10..500 ký tự) và `operationKey`, dùng operationFingerprint cho idempotency,
   OCC qua `expectedRevision`. Thay đổi dữ liệu + ghi audit event nằm TRONG CÙNG
   TransactionService.run. Không gọi HTTP (Clerk/Resend/Cloudinary) trong callback;
   dùng outbox.
5. Response admin luôn `Cache-Control: no-store`. Không trả stack trace, token, URL Cloudinary,
   email đầy đủ (che mặc định), giá trị input lỗi.
6. Schema Mongoose strict:"throw", autoIndex:false; chỉ mục khai báo tường minh và đăng ký
   vào cơ chế bootstrap index hiện có.
7. Không thêm dependency nếu không thật cần; nếu thêm phải ghim phiên bản chính xác.
8. Test bằng node --test. Test DB thật chỉ khi ENABLE_DB_FIXTURES=true, NODE_ENV!=="production",
   DB kazhen_test_* (≤38 bytes) và dọn sạch sau khi chạy. Không skip/sửa test cũ cho pass.
9. Cuối mỗi phase: chạy pnpm typecheck, pnpm build, test liên quan,
   pnpm --filter @kazhen/api test:contract; báo kết quả thật trong chat;
   cập nhật trực tiếp docs/DESIGN.md, docs/ADR.md, docs/ARCHITECTURE.md, docs/PRD.md
   (và sơ đồ docs/diagrams/ bằng skill diagram-design) nếu bị ảnh hưởng.
   Không tạo file markdown báo cáo/kế hoạch mới. Phần chưa kiểm chứng ghi "Chưa kiểm chứng".
```

### C1. Phase 0 — ADR & Nền móng bảo mật

```text
Phase 0: Nền móng Admin. Chưa làm màn hình nghiệp vụ nào.

0. Thêm ADR mới (ID kế tiếp) vào docs/ADR.md: "Admin Console với capability tách biệt,
   step-up Clerk reverification và audit hash-chain". Ghi rõ liên hệ với ADR-014
   (không supersede nếu vẫn giữ nguyên tắc admin không đọc nội dung lớp; nếu có thay đổi
   thì đánh dấu đúng quy tắc). Không sửa nội dung ADR cũ.

1. Schemas + indexes:
   - admin_principals: _id (Clerk ID), roles: AdminRole[] (super_admin, ops_admin,
     teacher_reviewer, content_moderator, support, auditor), status (active|revoked),
     grantedBy, revokedBy?, revision, timestamps.
   - admin_console_sessions: sid (unique), adminId, createdAt, lastSeenAt, expiresAt (TTL),
     revokedAt?. Idle timeout 15 phút, tuyệt đối 8 giờ (đọc từ env có giá trị mặc định an toàn).
   - admin_audit_events: seq (unique, tăng đơn điệu qua counter trong transaction),
     at, actorId, action, target {type, id}, reason, stepUpLevel, requestId, sid,
     ipHmac, uaHmac (HMAC-SHA256 với ADMIN_AUDIT_HMAC_KEY), changes (chỉ field không PII),
     outcome (success|denied), prevHash, hash = SHA-256(canonicalJSON(event without hash)).
     TTL index trên `at` = 365 ngày (ĐÃ CHỐT lưu 1 năm; số ngày là hằng số có test,
     không cho env rút ngắn dưới 365). Repository chỉ có insert + find; KHÔNG có update/delete.
   - admin_audit_checkpoints: day (unique, YYYY-MM-DD giờ VN), lastSeq, lastHash, eventCount.
     Job có lease chạy hằng ngày ghi checkpoint của ngày hôm trước. Không TTL.
     Verify chuỗi: bắt đầu từ checkpoint còn lại sớm nhất (vì TTL đã xóa bản ghi cũ hơn),
     phát hiện được việc xóa/sửa ở giữa.
   - admin_action_intents: actorId, sid, action, payload (đã chuẩn hóa), payloadHash,
     requiredApprovals, approvals[{adminId, at}], status (pending|approved|executed|expired|cancelled),
     expiresAt (TTL 5 phút), operationKey.

2. Permission model: admin-permissions.ts với enum Permission và ROLE_PERMISSIONS readonly.
   Decorator @RequirePermission(...perms), @RequireStepUp(level), @AdminAudit(action).

3. Guards:
   - AdminIpAllowlistGuard (chạy ĐẦU TIÊN, trước cả verify JWT):
     ADMIN_IP_ALLOWLIST = danh sách IPv4/IPv6/CIDR, parse và validate khi khởi động (sai cú pháp
     → app không khởi động). NODE_ENV=production và danh sách rỗng → chặn tất cả (fail closed).
     IP lấy từ request.ip sau khi cấu hình trust proxy với số hop cố định (env ADMIN_TRUST_PROXY_HOPS
     hoặc cấu hình chung), KHÔNG tự đọc X-Forwarded-For thô. Ngoài danh sách → 404 NOT_FOUND
     + signal admin_ip_denied (ipHmac, không lưu IP thô). Tự viết so khớp CIDR bằng node:net
     (BlockList) thay vì thêm dependency.
   - AdminPrincipalGuard: đọc admin_principals mỗi request (không cache dài hơn 5s),
     status active, user không deleted/suspended, kiểm tra L1. Không đạt → 404.
   - AdminConsoleSessionGuard: tìm/khởi tạo session theo claim `sid`; hết idle/tuyệt đối
     hoặc bị thu hồi → 401 ADMIN_SESSION_EXPIRED. Cập nhật lastSeenAt có throttle.
   - PermissionGuard: thiếu quyền → 403 ADMIN_FORBIDDEN + ghi audit outcome=denied
     (audit denied ghi ngoài transaction nghiệp vụ).
   - StepUpGuard: như nguyên tắc 3.
   - Rate limit riêng cho /admin (đọc 60/phút, mutation 10/phút mỗi admin) → 429 + Retry-After.

4. Endpoints nền:
   - GET  /admin/me → principal, roles, permissions, session expiry, stepUp status hiện tại.
   - POST /admin/session/heartbeat, POST /admin/session/logout (thu hồi console session).
   - POST /admin/action-intents, GET /admin/action-intents/:id,
     POST /admin/action-intents/:id/approve (admin khác actor, L3) — CHỈ dùng cho action cấp
       quyền admin (requiredApprovals = 1); các action L3 khác có requiredApprovals = 0.
     POST /admin/action-intents/:id/confirm (actor, L3, payloadHash khớp, dùng 1 lần),
     POST /admin/action-intents/:id/cancel.
   - GET /admin/audit-events (phân trang, lọc actor/action/target/thời gian; perm admin.audit.read)
   - GET /admin/audit-events/verify?fromSeq&toSeq → kiểm tra hash-chain (perm admin.audit.read).

5. Script CLI bootstrap super_admin: apps/api/scripts/admin-bootstrap.mjs
   --clerk-user-id <id> --reason "<...>" [--dry-run]; chỉ chạy khi super_admin chưa tồn tại,
   ghi audit event actor="system:cli". Không có API nào làm được việc này.

6. Tests bắt buộc (unit + guard): non-admin → 404; revoked → 404; thiếu MFA (fva[1]=-1) → 404;
   fva thiếu/sai kiểu → fail closed; L2/L3 hết hạn → 403 STEP_UP_REQUIRED đúng payload;
   intent: sai actor, hết hạn, payload đổi, confirm lần 2, tự approve chính mình → bị từ chối;
   audit hash-chain phát hiện bị sửa/xóa giữa chuỗi; TTL index audit đúng 365 ngày;
   IP allowlist: ngoài danh sách → 404, rỗng trên production → chặn, CIDR v4/v6 đúng,
   X-Forwarded-For giả không qua được; ROLE_PERMISSIONS snapshot test (không có quyền
   nào cho nội dung riêng tư).
```

### C2. Phase 1 — Người dùng & Hồ sơ giảng viên

```text
Phase 1: Quản lý người dùng + chuyển review giảng viên vào Admin.

1. Thêm users.status "suspended" (enum active|suspended|deleted). AuthGuard chặn suspended
   bằng 403 ACCOUNT_SUSPENDED (không lộ lý do). Kiểm tra webhook user.updated không ghi đè
   suspended. Cập nhật mọi chỗ đang so sánh status.
2. Endpoints (perm trong ngoặc):
   - GET  /admin/users?query&role&status&page&limit (admin.users.read) — email che dạng a***@d***.com
   - GET  /admin/users/:userId (admin.users.read) — hồ sơ, role, status, tổng XP (chỉ đọc),
     số lớp, ngày tạo. Không có nội dung bài làm.
   - POST /admin/users/:userId/pii/reveal (admin.users.pii.reveal, L2) — trả email đầy đủ, audit.
   - POST /admin/users/:userId/suspend | /unsuspend (admin.users.suspend, L2)
     → transaction: đổi status + audit + outbox "revoke_clerk_sessions".
   - POST /admin/users/:userId/sessions/revoke (admin.users.suspend, L2) → outbox.
   - PATCH /admin/users/:userId/role {role, expectedRevision} (admin.users.role, L2).
   Luật: không thao tác lên chính mình; không thao tác lên principal admin khác trừ khi có
   admin.admins.manage.
3. Outbox `admin_identity_outbox` (lease + exponential backoff tối đa 5 lần, theo mẫu
   teacher_application_mail) gọi Clerk Backend API thu hồi session. Worker idempotent.
4. Teacher applications: thêm route /admin/teacher-applications/* (perm admin.teacher_reviews.*,
   review = L2) dùng lại TeacherApplicationsService. Giai đoạn chuyển tiếp: route cũ vẫn chạy,
   quyền = (env TEACHER_REVIEWER_CLERK_IDS OR principal có perm). Ghi rõ trong ADR/DESIGN
   kế hoạch bỏ env. Giữ luật không tự duyệt hồ sơ của mình.
5. Tests: suspend chặn request kế tiếp; idempotent replay; OCC conflict 409; tự thao tác → 403;
   PII không xuất hiện trong list/log; outbox retry.
```

### C3. Phase 2 — Lớp học, Nội dung, Media

```text
Phase 2:
- GET /admin/classes, GET /admin/classes/:classId (admin.classes.read): metadata, giáo viên,
  số thành viên theo trạng thái, số hoạt động. TUYỆT ĐỐI không trả nội dung bài nộp, rubric, chat.
- POST /admin/classes/:classId/archive | /restore (admin.classes.moderate, L2).
- GET /admin/lessons?scope=public (admin.content.read);
  POST /admin/lessons/:id/unpublish (admin.content.moderate, L2) — dùng lại logic LessonsService,
  ghi audit, không xóa phiên bản.
- GET /admin/media/stats, GET /admin/media/orphans (admin.media.read);
  POST /admin/media/cleanup (admin.media.manage, L3 qua Action Intent) — tôn trọng
  backupHolds và deletionFence; không gọi Cloudinary trong transaction.
- Tests: kiểm tra response không chứa field nhạy cảm (snapshot whitelist field).
```

### C4. Phase 3 — AI Tutor & Vận hành

```text
Phase 3:
- GET /admin/ai/accounts, GET /admin/ai/accounts/:userId (admin.ai.read).
- POST /admin/ai/accounts/:userId/entitlement-adjustments {delta|plan, reason, operationKey}
  (admin.ai.manage, L2) — ghi dạng ledger điều chỉnh, không sửa đè lịch sử hạn mức.
- GET /admin/ai/health — gọi ai-service health (timeout ngắn), trả trạng thái tổng hợp.
- GET /admin/ai/feedback (admin.ai.read) — chỉ metadata + nội dung phản hồi, không lộ PII.
- GET /admin/ops/mail-outbox?status, POST /admin/ops/mail-outbox/:id/retry (admin.ops.manage, L2).
- GET /admin/ops/webhook-receipts?status (admin.ops.read). Không cho replay webhook thủ công.
- GET /admin/overview (admin.overview.read) — KPI tổng hợp bằng aggregation có index,
  cache tối đa 60s trong bộ nhớ, không chứa PII.
```

### C5. Phase 4 — Quản trị viên & Cấu hình hệ thống

```text
Phase 4 (tất cả L3 qua Action Intent):
- GET /admin/admins, GET /admin/admins/:id (admin.admins.read).
- Action grant_admin_role / revoke_admin_role / revoke_admin (admin.admins.manage):
  ĐÃ CHỐT luật 4 mắt CHỈ cho cấp quyền: grant_admin_role (mọi role) có requiredApprovals = 1
  admin khác (người approve ≠ actor, phải có admin.admins.manage, step-up L3 riêng).
  revoke_admin_role / revoke_admin chỉ cần L3 + Action Intent của actor (phản ứng nhanh).
  Chặn: tự sửa mình, gỡ super_admin cuối cùng. Thu hồi admin → revoke mọi console session.
  Nếu chỉ có 1 super_admin thì không cấp quyền được qua API → trả 409 APPROVER_UNAVAILABLE;
  admin thứ hai chỉ tạo được bằng script CLI bootstrap (có audit).
- GET /admin/sessions, POST /admin/sessions/:sid/revoke (admin.admins.manage, L2).
- System config collection `system_settings` (maintenanceMode, featureFlags) có revision;
  đổi qua Action Intent (admin.system.config). Nếu thêm collection này, cập nhật số collection
  trong tài liệu.
- Xuất audit ra Excel (ĐÃ CHỐT):
  POST /admin/audit-events/exports {from, to, filters?, reason} (admin.audit.export, L3 qua
  Action Intent) → confirm trả về stream .xlsx trực tiếp
  (Content-Type application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,
  Content-Disposition attachment; filename="kazhen-audit-<from>_<to>.xlsx", Cache-Control no-store).
  - Không lưu file trên server/Cloudinary; người dùng tải về lưu local.
  - Khoảng thời gian tối đa 366 ngày; trần số dòng (vd 200.000) → vượt thì 413 EXPORT_TOO_LARGE,
    yêu cầu chia nhỏ khoảng thời gian.
  - Thư viện: dùng exceljs ở chế độ streaming WorkbookWriter (không dựng cả workbook trong RAM).
    Kiểm tra phiên bản ổn định mới nhất trên npm tại thời điểm làm, ghim CHÍNH XÁC (không ^/~,
    không beta) trong apps/api/package.json. Nếu không thêm được dependency, báo lại thay vì
    tự chuyển sang CSV.
  - Sheet "Audit": seq, at (ISO + giờ VN), actorId, action, targetType, targetId, reason,
    stepUpLevel, outcome, requestId, prevHash, hash. Sheet "Checkpoints": các mốc trong khoảng.
    Sheet "Meta": exportedBy, exportedAt, khoảng thời gian, số dòng, kết quả verify chuỗi.
    Có cột hash để có thể kiểm chứng tính toàn vẹn offline.
  - Chống CSV/Excel formula injection: ô chuỗi bắt đầu bằng = + - @ TAB CR được thêm tiền tố '.
  - Không xuất ipHmac/uaHmac và không có PII thô.
  - Ghi audit event cho chính lần xuất (khoảng thời gian, số dòng), rate limit 3 lần/giờ/admin.
  - Overview hiển thị số event sẽ hết hạn TTL trong 30 ngày tới để nhắc admin xuất trước.
  - Tests: file mở được (đọc lại bằng exceljs), đúng cột, formula injection bị vô hiệu,
    vượt trần → 413, không có cột PII, stream không giữ toàn bộ dữ liệu trong RAM.
```

### C6. Phase 5 — Chống spam & phát hiện bất thường

> Có thể làm ngay sau Phase 1, vì cần `users.status = "suspended"` và nền audit của Phase 0.

```text
Phase 5: Abuse detection & rate limiting. Đọc thêm apps/api/src/chat/chat.service.ts,
chat-store.ts (rate limit chat hiện có), http-contract.ts (mã 429), main.ts (bootstrap/trust proxy).

Sự thật kỹ thuật phải giữ: không thể phân biệt tuyệt đối web app với curl dùng token thật.
Phát hiện dựa trên hành vi; không coi bất kỳ tín hiệu đơn lẻ nào (UA, Origin) là bằng chứng.

1. Rate limit chung:
   - Cấu hình trust proxy đúng cho Render (số hop cố định từ env, không tin XFF tùy ý).
   - RateLimitGuard toàn cục: key = userId (nếu đã xác thực) hoặc HMAC(IP). Policy theo
     nhóm route qua decorator @RateLimitPolicy("default"|"join_class"|"media_grant"|"upload"|...).
     Vượt → 429 RATE_LIMITED + Retry-After (envelope chuẩn). Trước khi thêm dependency
     (vd @nestjs/throttler) phải đánh giá tự viết; nếu thêm thì ghim phiên bản chính xác.
   - Không phá rate limit chat hiện có; chat tiếp tục dùng cơ chế riêng nhưng phát signal.

2. Thu thập signal (SecuritySignalService):
   - Interceptor/exception filter ghi signal KHI CÓ BẤT THƯỜNG, không ghi mỗi request:
     429, 401/403/404 lặp, VALIDATION_ERROR có trường cấm (role|score|xp|userId|...),
     OPERATION_KEY_CONFLICT, mã lớp sai, token thiếu azp, Origin ngoài allowlist,
     vé media dùng từ IP khác.
   - Chat: phát signal số request, hash prompt đã chuẩn hóa (SHA-256, KHÔNG lưu nội dung),
     số lần chạm RATE_LIMITED/cooldown.
   - Bộ đếm hành vi: gom trong bộ nhớ, flush mỗi 30s bằng $inc vào `security_counters`
     (bucket phút, TTL 2 ngày). Mất dữ liệu khi restart được chấp nhận (ghi rõ trong DESIGN).
   - Collection `security_signals`: userId?, ipHmac, type, severity, routeTemplate (không có ID
     thật/query), code, at, meta tối thiểu. TTL 30 ngày. Không PII, không nội dung.

3. Rule engine (abuse-rules.ts): luật là code thuần, có unit test, ngưỡng đọc từ
   system_settings (Phase 4) với mặc định an toàn. Mỗi luật trả {ruleId, severity, scoreDelta}.
   Risk score theo user với decay theo thời gian (vd giảm một nửa sau 24h), tính lại định kỳ
   bằng job có lease (chỉ 1 instance chạy).

4. Xử lý:
   - `abuse_cases`: userId, status (open|acknowledged|resolved|false_positive), severity,
     ruleIds, signalRefs, assigneeId?, notes[], revision. Gộp case đang mở cùng user
     thay vì tạo trùng.
   - `user_restrictions`: userId, type (chat_cooldown|chat_reduced_quota|chat_disabled|
     join_blocked|upload_blocked|request_slowdown), expiresAt (bắt buộc với hạn chế tự động),
     source (system|admin), caseId?, revision. Thực thi tại guard/service liên quan
     → 429 hoặc 403 ACCOUNT_RESTRICTED với thông điệp chung, không lộ tên luật.
   - Hệ thống CHỈ tự áp hạn chế có thời hạn. Không bao giờ tự đặt suspended.
   - Cảnh báo severity high → outbox email gom lô cho admin có perm admin.security.read.

4b. Thông báo cho người dùng (ĐÃ CHỐT: có):
   - GET /me bổ sung `restrictions: [{ type, expiresAt }]` (chỉ hạn chế đang hiệu lực,
     không có ruleId/caseId/điểm rủi ro/ghi chú admin) để web hiển thị banner.
   - Lỗi ACCOUNT_RESTRICTED / 429 do hạn chế trả thêm `error.restriction = { type, expiresAt }`
     và thông điệp chung theo locale (vi|en).
   - Khi tạo hoặc gia hạn hạn chế: đẩy 1 email thông báo vào outbox (lease + backoff,
     chống gửi trùng bằng unique (restrictionId, event)); gom nhiều hạn chế trong 15 phút
     thành 1 email. Gỡ hạn chế sớm do admin cũng gửi thông báo. Không gọi Resend trong transaction.
   - Không bao giờ nêu tên luật, ngưỡng hay tín hiệu đã kích hoạt.

4c. azp (ĐÃ CHỐT: giai đoạn 1 chỉ ghi nhận):
   - Thêm env AUTH_REQUIRE_AZP mặc định "false". Khi false: token thiếu azp vẫn qua AuthGuard
     nhưng phát signal `token_missing_azp` (severity low, chỉ cộng điểm khi kèm tín hiệu khác).
   - Khi "true": token thiếu azp → 401 UNAUTHENTICATED. Code + test cho cả hai chế độ,
     nhưng KHÔNG bật true trong phase này.
   - GET /admin/security/overview hiển thị tỉ lệ token thiếu azp theo ngày để làm căn cứ siết.
     Ghi trong DESIGN.md: trạng thái siết = "Chưa áp dụng".

5. Admin endpoints:
   - GET /admin/security/overview (admin.security.read): số case mở, top luật, top user rủi ro.
   - GET /admin/security/cases, GET /admin/security/cases/:id (admin.security.read).
   - POST /admin/security/cases/:id/acknowledge | /resolve | /false-positive
     (admin.security.manage, L2, reason).
   - GET /admin/users/:userId/risk (admin.security.read): điểm, signal gần đây (đã ẩn danh),
     hạn chế đang có.
   - POST /admin/users/:userId/restrictions, DELETE /admin/users/:userId/restrictions/:id
     (admin.security.manage, L2). Tạm khóa vẫn dùng endpoint suspend của Phase 1.
   - PATCH /admin/security/rules/:ruleId (thresholds) → L3 qua Action Intent.
   Mọi đột biến ghi audit trong cùng transaction. Thêm perm admin.security.* vào
   ROLE_PERMISSIONS (ops_admin: manage; support: read; super_admin: tất cả).

6. Tests: vượt rate limit → 429 + Retry-After; trường cấm → signal severity high;
   enumeration nhiều ID → case mở; prompt trùng hash → signal (kiểm chắc chắn nội dung prompt
   không có trong DB/log); hạn chế hết hạn tự gỡ; hệ thống không tự đặt suspended;
   false_positive giảm điểm; IP giả qua XFF không vượt được limiter khi trust proxy cấu hình đúng;
   GET /me chỉ lộ {type, expiresAt}; email hạn chế không gửi trùng và không chứa tên luật;
   AUTH_REQUIRE_AZP=false → qua + có signal, =true → 401.
   Không ghi chỉ số hiệu năng nào chưa đo thật.
```

---

## Phần D — Tài liệu sẽ bị ảnh hưởng khi triển khai

| Tài liệu | Cập nhật |
| --- | --- |
| `docs/ADR.md` | ADR mới cho Admin Console |
| `docs/PRD.md` | User stories/FR cho admin, trạng thái tính năng |
| `docs/DESIGN.md` | Endpoint `/admin/*`, collections mới, mục 4 (step-up, admin RBAC), mã lỗi mới |
| `docs/ARCHITECTURE.md` + `docs/diagrams/` | Module `AdminModule`, ERD, chuỗi guard |
| `CHANGELOG.md` | Mục chưa phát hành (không tự tăng version) |
