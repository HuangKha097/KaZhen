# V3-P1-02 — API DTO, auth và quyền owner/teacher

Ngày cập nhật: 2026-10-05, giờ Việt Nam. **Done — đã đạt đủ điều kiện hoàn thành ticket theo kanban-v3.md.**

Phạm vi duy nhất được giao: **V3-P1-02**. Không thực hiện ticket khác.

## 1. Nguồn và dependency

- [AGENTS](../../AGENTS.md) §2/4/5: Chỉ triển khai ticket được giao; tuân thủ thứ tự dependency.
- [Board V3](../kanban-v3.md) §4: V3-P1-02 phụ thuộc **V3-P1-01** (đã **Done** tại [V3-P1-01-progress.md](./V3-P1-01-progress.md)).
- [PRD](../prd.md) §3.3/BR-04/V3-AC-06: Quyền sở hữu lớp, thành viên hiện tại được duyệt, bài nộp cá nhân và quyền lịch sử own submission sau khi rời/bị thu hồi lớp (Group C).
- [v3-contract](../v3-contract.md) §2/4/5: 25 routes đề xuất, cấu trúc DTOs, no-store headers, domain error mapping `OPEN_*`, và quy tắc projection ẩn bài nháp/pending assessment.

## 2. Phần triển khai

### A. DTO và validation (`apps/api/src/open-work/dto.ts`)
- Định nghĩa đầy đủ DTOs cho 25 tuyến V3 với `class-validator` và `class-transformer`:
  - Shared: `OpenObjectIdParamDto`, `OpenClassIdParamDto`, `OpenAssetDraftParamDto`, `OpenPaginationQueryDto`.
  - Activity authoring: `CreateOpenActivityDto`, `UpdateOpenActivityDto`, `PublishOpenActivityDto`, `ArchiveOpenActivityDto`, `ListOpenActivitiesQueryDto`, `GetOpenActivityQueryDto`.
  - Drafts & Working: `CreateOpenDraftDto`, `OpenDraftContentDto`, `UpdateOpenDraftDto`, `IssueMediaIntentDto`, `ConfirmMediaIntentDto`, `UnlinkDraftAssetDto`, `SubmitOpenDraftDto`.
  - Submissions & Assessments: `ReopenSubmissionDto`, `ListMySubmissionsQueryDto`, `TeacherQueueQueryDto`, `CriterionScoreDto`, `CreateOpenAssessmentDto`, `UpdateOpenAssessmentDto`, `PublishOpenAssessmentDto`.
  - Grants: `IssueMediaGrantDto`, `RenewMediaGrantDto`.
  - Projections: `OpenActivitySummaryResponseDto`, `OpenActivityDetailResponseDto`, `OpenDraftResponseDto`, `OpenSubmissionDetailResponseDto`, `TeacherQueueItemResponseDto`, `MediaGrantTicketResponseDto`.
- Bật `whitelist: true`, `forbidNonWhitelisted: true`, regex ObjectId 24 hex, regex operationKey 1-128 chars.

### B. Auth và phân quyền (`apps/api/src/open-work/auth.service.ts`)
- `verifyTeacherOfClass`: Kiểm tra vai trò teacher và chỉ giáo viên sở hữu lớp (`class.teacherId === actor.clerkUserId`) mới được quản lý học liệu và chấm bài.
- `verifyApprovedStudentOfClass`: Chỉ học sinh có vai trò student và membership `status === 'approved'` mới được thao tác trong lớp; học sinh `pending`, `rejected`, `left`, `revoked` bị chặn (403 `FORBIDDEN_CLASS_ACCESS`).
- `verifyDraftAccess`: Bài nháp học sinh là **Owner-Only**. Giáo viên của lớp, bạn cùng lớp, giáo viên khác đều bị từ chối với 404 `OPEN_RESOURCE_NOT_FOUND` (che giấu sự tồn tại).
- `verifySubmissionAccess`: Chủ bài nộp (kể cả sau khi đã rời lớp/bị revoked theo Group C) và giáo viên quản lý lớp được truy cập. Bạn cùng lớp và giáo viên khác nhận 404 `OPEN_RESOURCE_NOT_FOUND`.
- `verifyAssetAssociation`: Chống cross-owner asset (chỉ được gắn asset do chính mình sở hữu) và cross-class asset (asset phải thuộc cùng lớp).
- `preventImpersonation`: Ngăn chặn việc gửi `userId` hoặc `ownerUserId` mạo danh trong body/query.

### C. Controller và Service (`apps/api/src/open-work/open-work.{controller,service}.ts`)
- Triển khai 25 routes V3 có gán `@UseGuards(AuthGuard)`, `@Header("Cache-Control", "no-store, no-cache, must-revalidate, private")`, Swagger annotations đầy đủ.
- Xử lý OCC: `editingRevision`, `draft.revision`, `headRevision`, `assessmentRevision` phát hiện xung đột và trả 409 `OPEN_REVISION_CONFLICT`.
- Phân trang chuẩn với `pageResult`.
- Projections an toàn:
  - Học sinh chỉ thấy activities `status === 'published'`.
  - Khi assessment đang ở trạng thái draft/pending, `publishedAssessment` trả về `null` cho học sinh (hoàn toàn che giấu điểm/nhận xét tạm thời).
  - Teacher queue chỉ hiển thị `displayName` và `studentInternalRef` (ObjectId), tuyệt đối không chứa `email` hay `clerkUserId`.

### D. Http Contract Filter & OpenAPI (`apps/api/src/contract/http-contract.ts`, `openapi.ts`)
- Bổ sung HTTP 415 `OPEN_MEDIA_TYPE_UNSUPPORTED` và mở rộng allowlist filter cho các domain code `OPEN_*`.
- Xuất hàm `createV3OpenApiDocument` tạo OpenAPI spec 3.0 với đầy đủ các tuyến V3, DTO schemas và error schemas.
- Giữ nguyên tương thích với artifact V1 `docs/api/openapi.json`.

## 3. Điều kiện Done và kết quả kiểm chứng

| Điều kiện ticket trong kanban | Kết quả đạt được | Bằng chứng |
| --- | --- | --- |
| Contract/OpenAPI khớp code | Đạt. 25/25 routes V3, các schemas DTOs và ApiError xuất hiện đầy đủ trong OpenAPI spec | Test `OpenAPI contract verification for V3` PASS |
| Guest fail | Đạt. Không có Authorization header trả 401 `UNAUTHENTICATED` | Test `Unauthenticated guest is rejected with 401` PASS |
| Classmate fail | Đạt. Classmate đọc draft hoặc submission của học sinh khác nhận 404 `OPEN_RESOURCE_NOT_FOUND` | Tests `Draft Isolation`, `Submission isolation` PASS |
| Other teacher fail | Đạt. Giáo viên lớp khác thao tác lớp nhận 403 `FORBIDDEN_CLASS_ACCESS`, đọc submission nhận 404 `OPEN_RESOURCE_NOT_FOUND` | Tests `Teacher authoring`, `Submission isolation` PASS |
| Pending student fail | Đạt. Học sinh pending cố tạo draft nhận 403 `FORBIDDEN_CLASS_ACCESS` | Test `Pending and Revoked students fail` PASS |
| Revoked student fail | Đạt. Học sinh bị revoked cố tạo draft nhận 403 `FORBIDDEN_CLASS_ACCESS` | Test `Pending and Revoked students fail` PASS |
| Own submitted history sau revoke | Đạt. Học sinh bị revoked vẫn đọc được own submitted history và bài đã nộp trước đó theo Group C | Test `Revoked student CAN STILL read their own submitted history (Group C)` PASS |
| Chống client owner ID | Đạt. Gửi body unwhitelisted `userId` bị chặn 400 `VALIDATION_ERROR`, query spoofed bị chặn 403 `FORBIDDEN` | Test `Client sending different userId/ownerUserId is blocked` PASS |
| Chống cross-class & cross-owner asset | Đạt. Gắn asset người khác bị 403 `FORBIDDEN`, gắn asset lớp khác bị 400 `OPEN_CONTENT_INVALID` | Test `Cross-Class and Cross-Owner asset associations are rejected` PASS |
| Hide private drafts & pending assessments | Đạt. Draft của học sinh hoàn toàn ẩn với giáo viên/bạn cùng lớp; pending assessment trả `publishedAssessment: null` cho học sinh | Tests `Draft Isolation`, `Submission isolation` PASS |
| Audit DTO/log không PII/secret/grant | Đạt. Teacher queue không chứa email hay clerkUserId; response headers có `Cache-Control: no-store` | Tests `Teacher queue contains only displayName`, `Media Grant no-store` PASS |
| V1 contract regression | Đạt. 11/11 tests trong `contract.test.mjs` PASS, artifact `docs/api/openapi.json` không drift | Suite `contract.test.mjs` PASS |

## 4. Danh sách tệp tin liên quan

- Mã nguồn API:
  - `apps/api/src/open-work/dto.ts` (mới)
  - `apps/api/src/open-work/auth.service.ts` (mới)
  - `apps/api/src/open-work/open-work.service.ts` (mới)
  - `apps/api/src/open-work/open-work.controller.ts` (mới)
  - `apps/api/src/open-work/open-work.module.ts` (cập nhật)
  - `apps/api/src/contract/http-contract.ts` (cập nhật)
  - `apps/api/src/contract/openapi.ts` (cập nhật)
- Kiểm thử tự động:
  - `apps/api/test/v3-p1-02-auth-dto.test.mjs` (mới, 14/14 tests PASS)
- Tài liệu và bằng chứng:
  - `docs/kanban-v3.md` (cập nhật trạng thái)
  - `docs/validation/V3-P1-02-progress.md` (tài liệu này)
  - `docs/validation/V3-P1-02-evidence.json` (manifest kiểm chứng máy đọc)

## 5. Handoff và bước tiếp theo

- Ticket **V3-P1-02** đã hoàn thành nghiệm thu đầy đủ và chuyển sang **Done**.
- Phase 1 hiện có 2 ticket Done (`V3-P1-01`, `V3-P1-02`) và 2 ticket chưa triển khai (`V3-P1-03`, `V3-P1-04`). Exit gate P1 chưa đạt (cần 4 ticket Done).
- Tuyệt đối không tự động bắt đầu ticket tiếp theo (`V3-P1-03`) khi chưa có chỉ thị từ người dùng.
