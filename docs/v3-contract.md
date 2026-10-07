# V3-P0-02 — Contract và truy vết để duyệt

Ngày 2026-10-05. **Dự thảo HOW 0.2; WHAT A/B/C đã được user duyệt ngày 2026-10-05, chưa có endpoint/schema/runtime V3.** User trả lời “Đồng ý nhóm A”, “Đồng ý nhóm B”, “Đồng ý nhóm C, XP +10” trong [bộ đề xuất](./validation/V3-P0-02-decision-proposal.md). Không dùng tài liệu này để vượt gate P0 hoặc tự viết P1. WHAT đã cập nhật vào [PRD](./prd.md); [biên bản](./validation/V3-P0-02-progress.md) giữ nguồn quyết định. HOW/limits/recovery chưa khóa toàn bộ, còn D06/D07 cuối.

Nguồn nền: [plan §11](./plan.md#11-kỹ-thuật-v3--bài-mở-rubric-và-phản-hồi-đề-xuất), [design](./v3-design.md), [baseline](./validation/V3-P0-01-progress.md). Contract hiện hành [http-contract](../apps/api/src/contract/http-contract.ts) và [operations](../apps/api/src/contract/operations.ts) là code V1/V2; domain errors/receipts V3 dưới đây chưa tồn tại. Cần mở rộng allowlist error filter đúng ticket P1-02, không tuyên bố filter hiện có đã giữ mã V3/415.

## 1. Quyết định, phạm vi và giá trị chưa được chọn

| Input | Trạng thái | Tác động contract |
| --- | --- | --- |
| A: D01/D04 | Đã duyệt nhóm A; rubric tùy đề, normalized weighted score, công bố riêng/regrade có audit | RubricSnapshot, CriterionScore, AssessmentRevision, publication DTO |
| B: D02/D03/D05/placement | Đã duyệt nhóm B; phương thức theo đề, teacher reopen, pinned version/lịch, archive chặn nộp, bài ở lớp | SubmissionSlot, reopen permit, status và boundary |
| C: quyền/history/D07/D08 | Đã duyệt nhóm C; owner/current teacher, own submitted history sau leave, retention, XP +10 lần đầu mỗi activity/user | Projection, media purpose/refs, ledger invariant |
| D06 limits cuối | Chờ P0-03 và user; không số mặc định | limitsVersion, MIME/codec/count/bytes/duration/dimensions/text bounds |
| D07 binary storage/quota | Chờ số đo P0-03 và quyết định cuối | BackupManifest/version/checksum/holds; release readiness |

`limitsVersion` phải tham chiếu chính sách đã duyệt với tất cả trường cần thiết; thiếu allowlist/limits hoặc backup/quota decision liên quan thì publish/intent không Ready. Không có fallback lấy 20 MB/300s của học liệu V1. Nếu user đổi nhóm, sửa state/DTO/index/oracle tương ứng trước khóa contract.

Các trường chưa có giá trị: `allowedAudioFormatsAndCodecs`, `allowedImageFormats`, `audioMaxBytes`, `audioMaxDurationSeconds`, `imageMaxBytes`, `imageMaxWidth/Height/Pixels`, `maxImages`, `maxTextCodePoints`, request-size và upload/grant TTL. Các trần spike QA là input thử nghiệm, không phải giá trị của các trường này.

## 2. Quyền và projection — theo nhóm C

Mọi route kiểm Clerk session/profile còn hiệu lực; actor lấy server, không nhận userId/teacherId/role từ client để cấp quyền. `TeacherOfClass` = role teacher hiện tại + lớp tồn tại + chính actor là teacherId quản lý lớp. `ApprovedStudent` = profile student còn hiệu lực, lớp active, membership approved hiện tại. Owner là userId server đã gắn slot/submission/asset, không phải ID client tự khai.

| Tài nguyên | TeacherOfClass | Chủ bài approved | Chủ bài đã leave/revoked | Classmate/khách/teacher lớp khác |
| --- | --- | --- | --- | --- |
| Đề published/rubric lớp active | Đọc/authoring | Đọc version có quyền | Không đọc | Chỉ classmate approved được đọc đề published; không đọc nháp |
| Nháp + media chỉ gắn nháp | Không đọc bài nháp học sinh | Đọc/sửa/nộp trong lịch | Không đọc/sửa | Không đọc |
| Bài đã nộp + media của nó | Đọc/chấm, kể cả owner đã rời lớp | Đọc own snapshot | Đọc own content/media | Không đọc |
| Assessment nháp | Đọc/sửa đúng submission | Không đọc | Không đọc | Không đọc |
| Assessment đã công bố | Đọc | Đọc own history | Đọc own history | Không đọc |
| Mở lại bài | Trong lớp active và version còn nhận bài | Không tự mở | Không mở | Không mở |

Lớp inactive/archived chặn write học sinh/intent; own submitted history và TeacherOfClass đọc/chấm/công bố bài đã nộp vẫn có thể truy cập theo C/B. Nếu teacher mất role/ownership, mất teacher access ngay. Own history sau rời lớp chỉ chứa nội dung học sinh, rubric/criterion thông tin gắn bản điểm đã công bố và feedback; bỏ instructions/linked lesson/audio/asset của lớp. Không cấp old grant nháp dựa vào quyền history: resolver phải tìm reference đã nộp cụ thể mà người đó có quyền đọc.

Không trả email, Clerk ID, provider publicId/signature/signed URL trong list/history/grading DTO. Queue giáo viên chỉ thêm displayName và internal student reference cần chấm; người học không có grading queue. Ràng buộc quay lại lớp không tự mở lại bài, migrate version hoặc nhận XP mới.

401 cho không có session; 403 cho route class hiện hữu nhưng actor không có quyền thao tác; private object lookup không có quyền/không tồn tại cùng 404 `OPEN_RESOURCE_NOT_FOUND`. Pagination count/page không tiết lộ object của người khác. Grant bound actor/asset/reference/purpose, stream recheck quyền và reference mỗi request/Range; no-store cho private JSON/binary. Log chỉ requestId/route template/code/timing; không nội dung/feedback/email/Clerk ID/token/grant/provider URL.

## 3. State machine — theo A/B/C

| Aggregate | Trạng thái / chuyển tiếp | Điều kiện |
| --- | --- | --- |
| Activity | draft → published; published → version mới; draft/published → archived | TeacherOfClass + expectedRevision; published version bất biến; archive không xóa snapshot/history |
| SubmissionSlot | empty → draft → submitted; submitted → reopened → draft → submitted revision kế tiếp | ApprovedStudent; reopen do teacher; một permit tiêu thụ đúng một lần; cùng activity/user, giữ pinned version |
| AssessmentRevision | draft → published; published → draft revision kế tiếp → published | TeacherOfClass, criterion đầy đủ/feedback tổng; regrade có reason; immutable published, pointer công bố không lùi |
| MediaIntent | issued → confirming → confirmed; issued/confirming → failed hoặc expired | Confirm idempotent; pending không attach/submit; provider metadata thực; không TTL xóa asset referenced |
| Asset | pending → ready → deletion_requested → deleted; delete failure giữ retry state | Delete chỉ orphan đủ grace/không reference/không backup hold; conditional fence chống attach/submit race |

Submission trạng thái chấm là projection riêng của **revision current**; bản cũ vẫn nằm history. Khi mở lại/chưa nộp revision mới, current submitted revision/điểm công bố cũ vẫn còn; sau commit bản mới, current chuyển chờ chấm, không lấy bản chấm cũ làm điểm mới. Concurrent publish/reopen/archive/submit không ghi đè âm thầm.

Activity có `publishedVersionId` và editing draft riêng. Chỉ người chưa có slot pin latest version mới; mỗi activity/user có một slot. Người đã pin không tự chuyển version khi đổi đề/lịch; muốn áp dụng đề/lịch khác cho họ tạo bài giao mới theo B. Không tạo API reset/reassign để đi vòng luật đã chọn.

## 4. DTO và tuyến API dự thảo

Prefix `/api/v1`; Entity ID MongoDB ObjectId 24 hex và opaque media grant do server cấp, revision là integer không âm, date RFC3339 quy về UTC. Unknown fields bị reject, không implicit type coercion. Các mutation nhận `expectedRevision` khi sửa state; mutation tạo/submit/reopen/confirm/assess/publish nhận `operationKey` trong body theo baseline (1–128 ký tự A–Z/a–z/0–9/_/-), “key” trong bảng là viết tắt trường này. Fingerprint canonical gồm actor/operation/resource/payload; receipt lưu cùng transaction, không lấy tổng điểm/content hash client làm authoritative. Successful create hoặc replay trả JSON HTTP 200 trong bản contract này, cùng receipt `data`; stream GET 200/206 và HEAD không JSON envelope.

| Route | Body/input chính | `data` / projection | Gate, quyền |
| --- | --- | --- | --- |
| POST `/classes/:classId/open-activities` | key, title, kind, instructions, optional lessonRef | activityId/editingRevision/status=draft | TeacherOfClass; lessonRef cùng phạm vi được phép |
| PATCH `/open-activities/:id` | expectedRevision, full editing content/rubric/methodPolicy/schedule/limitsVersion | editingRevision/savedAt | TeacherOfClass; không đổi published snapshot |
| POST `/open-activities/:id/publish` | expectedRevision, key | activityId/versionId/policyVersion/publishedAt | Rubric/nội dung/lịch/limits/quota decisions đã duyệt; version immutable |
| POST `/open-activities/:id/archive` | expectedRevision, key | status/revision | TeacherOfClass; không xóa submissions/assessments/media |
| GET `/classes/:classId/open-activities` | page/limit/status filter | student published-only list, teacher own drafts/list + meta | Class permission; PaginationDto nền: page≥1, limit1–100/default20, sort ổn định có _id tie-break; count chỉ trong query quyền |
| GET `/open-activities/:id` | optional versionId | instructions/rubric/methodPolicy/schedule/limits | Version của activity, permission class hiện tại; không private submissions |
| POST `/open-activities/:id/draft` | key | slotId/draftId/pinnedVersionId/revision/content | ApprovedStudent; create/resume slot đúng version, không lùi state |
| GET `/open-submission-drafts/:id` | none | text/asset IDs/status/revision/savedAt | Owner approved; không đọc draft sau leave |
| PATCH `/open-submission-drafts/:id` | expectedRevision, full `{text,assetIds}` | full server draft/revision/savedAt | Owner approved; allow empty partial work; content ready cho submit kiểm riêng |
| POST `/open-submission-drafts/:id/media-intents` | expectedRevision, key, purpose, claimedMime/bytes | intentId/bounded upload parameters/expiry | Owner approved/quota; claims chỉ để reserve, không là trusted metadata |
| POST `/open-media-intents/:id/confirm` | key, opaque provider reference bound intent | assetId/ready/trusted safe metadata/revision/savedAt | Owner approved; signature/type/publicId must match server reservation; atomic attach trả revision thực của draft; no duplicate bytes |
| DELETE `/open-submission-drafts/:id/assets/:assetId` | expectedRevision, key | detached draft/revision | Owner approved; chỉ unlink, không xóa submitted asset/provider trực tiếp |
| POST `/open-submission-drafts/:id/submit` | expectedRevision, key | submissionId/submissionRevision/submittedAt/receipt/activityRecorded/xpDelta | Atomic server snapshot + day + optional reward; không nhận answers/score client |
| POST `/open-submissions/:id/reopen` | expectedSlotRevision, key | slotRevision/reopenPermit/currentSubmittedRevision | TeacherOfClass; latest submission của slot, active/lịch còn hiệu lực, no duplicate permits |
| GET `/me/open-submissions` | page/limit/status | own current summaries + meta | Auth owner; no other student entries |
| GET `/open-submissions/:id` | none | own content/current published assessment, teacher projection | Read rules §2; no pending score/feedback leak |
| GET `/open-submissions/:id/history` | page/limit | own submission revisions + published assessment revisions | Owner/TeacherOfClass; each revision rights, safe projection |
| GET `/classes/:classId/open-submissions` | page/limit/activityId/current status | teacher queue/displayName/current revision | TeacherOfClass; no lesson drafts or student draft text |
| POST `/open-submissions/:id/assessments` | key, expectedSubmissionHeadRevision, criterionScores, feedback, optional regradeReason | assessmentId/assessmentRevision/draft state/server total | TeacherOfClass; exact rubric snapshot; required reason if previous assessment published |
| PATCH `/open-assessments/:id` | expectedRevision, criterionScores/feedback | revision/assessmentRevision/server total/draft | TeacherOfClass; published object không PATCH |
| POST `/open-assessments/:id/publish` | expectedRevision, key | revision/assessmentRevision/status/publishedAt | All criterion + feedback valid; same submission/revision, audit |
| POST `/open-submission-assets/:id/grant` | reference kind/id (draft/submission), purpose | opaqueTicket/expiry/gateway route | Auth actor; reference verified server, no Cloudinary delivery URL |
| POST `/open-submission-assets/:id/grant/renew` | old opaqueTicket/reference | replacement grant/expiry | Recheck current actor/ref rights; expired/old grant không là quyền |
| GET/HEAD `/open-submission-assets/:id/stream` | bound grant, optional Range | authenticated binary/metadata headers | Same actor/reference, ready/private originals/derived, no-store, HEAD không body |

API upload chỉ có reservation được phép; không ký params tùy ý từ client. Upload protocol/TTL/key limits còn chờ P0-03. Submitted assets immutable; tái dùng khi reopened chỉ nếu owner/ref/ready/checksum đúng và không xóa reference cũ. Code OpenAPI generated chỉ làm P1-02 sau contract cuối, không tạo stub route tại P0.

## 5. Mã lỗi, retry và payload

Success `{data: ...}`; list `{data: [...], meta: {page,limit,total,totalPages}}`; error `{error:{code,message,fields?,currentRevision?,retryable},requestId}` theo baseline. Conflict metadata chỉ revision/state đã có quyền đọc, không trả draft của người khác. UI tải lại bằng GET có quyền và giữ edit local để merge; không bỏ local edits khi 409 hoặc hạ revision bởi response cũ.

**Assessment runtime cập nhật 2026-10-07:** `assessmentRevision` là thứ tự lịch sử chấm; `revision` là counter chỉnh sửa của từng assessment (`__v + 1`), dùng cho `expectedRevision` khi PATCH/publish. Nháp có thể thiếu tiêu chí/feedback và trả `totalRaw/displayTotal = null`; công bố yêu cầu đủ tiêu chí và feedback tổng khác whitespace. `GET submission` chỉ cấp trường `assessment` nháp cho giáo viên có quyền hiện tại; học sinh luôn nhận lần chấm đã công bố mới nhất, kể cả khi có nháp chấm lại. History trả `publishedAssessments` cho từng submission revision. Các response media không trả URL provider/Clerk ID. Bằng chứng và giới hạn: [audit/sửa lỗi](./validation/V3-open-work-repair-progress.md).

| HTTP | Code dự thảo | Oracle/UI |
| --- | --- | --- |
| 400 | VALIDATION_ERROR / OPEN_RUBRIC_INVALID / OPEN_CONTENT_INVALID / OPEN_SCHEDULE_INVALID | Safe field identifiers, không echo text/feedback; sửa input rồi gửi key mới nếu payload đổi |
| 401 | UNAUTHENTICATED / OPEN_GRANT_EXPIRED | Login hoặc grant mới bằng quyền hiện tại; không tự lặp cùng grant |
| 403/404 | FORBIDDEN_CLASS_ACCESS / OPEN_RESOURCE_NOT_FOUND | Theo §2; không leak owner/email/object tồn tại |
| 409 | OPEN_REVISION_CONFLICT / OPEN_STATE_CONFLICT / OPERATION_KEY_CONFLICT / OPEN_REOPEN_REQUIRED | Không overwrite; same key different payload fail; reopen permit không tiêu thụ đôi |
| 400 | OPEN_NOT_YET_OPEN / OPEN_DEADLINE_PASSED / OPEN_ACTIVITY_ARCHIVED / OPEN_MEDIA_NOT_READY | Nháp local/server hiện có vẫn rõ; không submit tự động/XP giả |
| 413/415 | OPEN_FILE_TOO_LARGE / OPEN_MEDIA_TYPE_UNSUPPORTED | Limit từ policy snapshot; không đổi extension để vượt validation |
| 416 | RANGE_NOT_SATISFIABLE | No private body/metadata leak; authorized asset mới xét range |
| 429 | OPEN_QUOTA_EXCEEDED / RATE_LIMITED | Đối chiếu reservation và quota; retry sau khi điều kiện thay đổi, không vòng lặp ngay |
| 502/503/504 | UPSTREAM_ERROR / SERVICE_UNAVAILABLE / UPSTREAM_TIMEOUT | Giữ draft; retry cùng key sau lỗi mất response; không báo confirmed/submitted trước commit |

Unexpected 500 INTERNAL_ERROR không lộ provider response/URI/stack hoặc tự chứng minh không commit. Khi response submit mất, GET/history hoặc cùng-key retry xác minh receipt trước key mới. Replays đọc receipt vẫn phải được phép đọc submitted object hiện tại; sau khi submit đã commit có thể trả receipt dù đã hết hạn/archive/owner đã rời lớp theo own history policy. Không chạy lại write/reward. Submit mới phải ApprovedStudent/lịch/state đúng và membership fence trong transaction.

## 6. Data, index và atomic invariants dự thảo

| Collection | Các field phân biệt quan trọng | Index/migration oracle |
| --- | --- | --- |
| openActivities | classId/teacher reference, kind/status, editingRevision, publishedVersionId | `(classId,status,updatedAt,_id)` cho list; verify EXPLAIN, không đổi V2 |
| openActivityVersions | activityId/version, instructions/rubric/method/schedule/limits/reward/history policy snapshots + checksum | unique `(activityId,version)`; immutable snapshot, không pointer-only rubric |
| openSubmissionHeads | activityId/userId/classId, pinnedVersionId, headRevision, draftId/currentSubmissionId, next submission number, permit | unique `(activityId,userId)`; reopen/submit/archiving fence |
| openSubmissionDrafts | slotId/userId, revision/text/ready asset refs/server savedAt | unique active draft `(slotId)`; full snapshot CAS, no destructive TTL |
| openSubmissions | slotId/submissionRevision, version/rubric/policy/content/media snapshots, server submittedAt | unique `(slotId,submissionRevision)`; indexes `(userId,submittedAt,_id)`, `(classId,submittedAt,_id)` plus queue filter explained |
| openAssessments | submissionId/assessmentRevision, rubric checksum, scores/totalRaw/formulaVersion/displayTotal, feedback/teacher/audit/publication | unique `(submissionId,assessmentRevision)`; published pointer CAS, no partial criterion score update of history |
| openOperationReceipts | actor internal ref/operation/resource/key/fingerprint, committed receipt | unique `(actor,operation,resource,key)`; same hash replay/same receipt, different hash conflict |
| openMediaIntents | actor/draft/slot/version/purpose, reserved bytes/provider ref/expiry/status/revision | unique intent/provider reservation; expire reservation without deleting referenced asset |
| openSubmissionAssets | owner/class/purpose/private type/resource type/actual MIME codec bytes duration dimensions/checksum, ref revision/backup holds/deletion fence | unique provider resource identity; orphan `(status,updatedAt,_id)`, query refs before delete; no submitted TTL |
| Reward ledger if C +10 | activityId/userId/source=open_submission_completion/amount/submissionId | **unique `(activityId,userId)`** regardless content/version/reopen; standalone V3 source contract, không nhét submission vào attemptId V1/V2 |

Names/keys là contract đề xuất; P1-01 phải chứng minh catalog/index/unique race trên Atlas và additive migration, không kết luận từ declaration. Numeric policy/page/request caps còn thiếu là input trước khóa cuối. `dailyActivities` dùng collection hiện hữu đúng tên hoa/thường và unique `(userId,localDate)`; không rename/gộp legacy. D08 +10 đã được chọn: lần đầu receipt `xpDelta=10`, các valid resubmission/retry receipt không ghi thưởng mới; receipt retry trả delta của operation gốc, không diễn giải thành delta mới. Ledger V3 không gọi completion V1.

Submit transaction tuần tự, snapshot/majority: authorize current membership/class/version → fence membership + slot/activity revisions → validate ready immutable file refs/content → insert submission + receipt → consume reopen permit/update head → record activity day → optional first reward ledger và XP tổng theo adapter tương thích → commit. Quyền/fence loss, stale revision, quota/file invalid hoặc fault giữa write phải rollback tất cả. Không provider upload/delete/mail trong callback retry. Actual score/delta/receipt/time oracle phải ghi bằng dữ liệu fixture ownership trong P1/P2/P4, chưa chạy tại P0-02.

Đối chiếu code: [XpEventsRepository.getUserTotalXp](../apps/api/src/progress/xp-events.repository.ts) hiện aggregate chỉ ledger V1/V2; [StreakService](../apps/api/src/progress/streak.service.ts) dùng tổng này. Adapter tổng XP V3 phải cộng reward ledger V3 và legacy ledger đúng user, cùng read session khi cần snapshot; không cập nhật một field XP trong User rồi bỏ qua ledger. Oracle migration: tổng legacy giữ nguyên khi chưa có V3; thêm valid first submit tăng đúng10 trong profile/progress, retry/reopen/regrade tăng0; rollback build giữ được ledger mới để phục hồi, không suy build cũ đã hiển thị XP V3. Phải chứng minh regression/API/UI tại P1/P2/P4 trước release.

Formula oracle A: all zero→0, all max→100, max[5,10]/weight[1,3]/score[4,6]→65; thiếu/thừa/trùng ID, max/weight≤0, NaN/Infinity/out-of-range→reject. Half-up hiển thị 15.005→15.01, không làm tròn criterion trước tổng. Assessment snapshot/hash không đổi theo rubric version mới; chưa chấm `score=null/absent`, không 0 giả.

Boundary oracle B: before open fail/at open pass; deadline−1ms pass, at/after deadline fail; successful receipt replay sau hạn trả receipt cũ trong quyền đọc. New version không reset slot/XP. Reopen consumes once; two submit keys/races chỉ một revision commit, stale request không overwrite. Save có thể chưa đủ nội dung cho submit nhưng không được giả media ready.

## 7. Spike inputs, backup và rollback

P0-03 chỉ khi được giao riêng và user duyệt ngân sách fixture/inputs: actual record-stop-listen-upload-confirm-play/seek; denial/no-device/unsupported/resource/background errors; audio/photo metadata; original+derived+thumbnail negative access; quota/credit/current tier; kiểm owner/current teacher đổi quyền và Range. Browser supported MIME chỉ là candidate; `isTypeSupported=true` vẫn có thể recording fail theo [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static), microphone cần secure context/quyền theo [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Audio resource type video và authenticated original/derived là đặc tả [Cloudinary](https://cloudinary.com/documentation/upload_parameters), chưa là proof app/tier V3. Không làm spike trong P0-02.

Spike output required: model/OS/browser major/network/clock; actual MIME+codec/trusted bytes/duration/dimensions và checksum; status/Range/playing/seek nguyên nhân lỗi; provider quota trước/sau và fixture cleanup thuộc ownership; source/file manifest không secret; đề xuất allowlist/numeric caps và binary recovery storage đo thực. D06/D07 cuối phải được user chọn từ kết quả, không dùng 70 MiB QA fixture làm quota sản phẩm.

Backup proposal theo C: submission/version/assessment/receipt/ledger + authenticated binary originals/required derivatives, identity mapping và refs/checksum/retention/backup holds; snapshots nhất quán và grant/read policy khi restore. Chưa chọn storage mechanism cuối hoặc khai RPO/RTO đã đạt. Seven successful/RPO24h/RTO4h là mục tiêu cần user duyệt/kế thừa plan, phải đo đầy đủ ở P4-03 và đúng nguồn production P5.

Migration chỉ additive V3, không drop/syncIndexes/rename data nền; dry-run catalog/unique/race/EXPLAIN và compatibility. Rollback về baseline 04d07b8 cho V1/V2 phải giữ collections/submissions/media/audit V3, ngừng V3 upload/cleanup writes; không tự xóa file unrecognized bởi version cũ. Cần chứng minh build rollback và cron/cleanup isolation trước rollout; không thêm feature flag/provider deployment tại P0-02. Baseline provider quan sát có timestamp và V2 blocks giữ nguyên.

## 8. Truy vết AC → decision → fields/routes/roles → oracle/ticket

| AC | Decision | Field/route/role chính | Oracle + ticket |
| --- | --- | --- | --- |
| V3-AC-01 | A/D01, B/D02/D05/placement, D06 | Version/rubric/schedule/limits; publish/archive; TeacherOfClass | Valid/invalid publish, snapshot unchanged after edit, pin/archive race; P1-01/P2-01/P4-01 |
| V3-AC-02 | B/D02, D06 | Audio asset/intent/MIME metadata; recorder/fallback/grant/stream; owner | Actual record/upload/deny/busy/error/playback/seek, no pending submit; P0-03/P1-03/P2-03/P4-02 |
| V3-AC-03 | B/D02, D06 | text/assets/methodPolicy; full save; owner | Hanzi NFC/IME no submit mid-composition, reload text/image, invalid format/size; P1-03/P2-04/P4-02 |
| V3-AC-04 | B/D03/D05, BR-06 | slot/head/revision/receipt; PATCH/submit/reopen | CAS2 tabs, loss-response, immutable revisions, deadline boundary/rollback; P1-01/P2-02/05/P4-01 |
| V3-AC-05 | A/D01/D04 | criterion/snapshot/raw/display total/audit/publication; assessment/publish; teacher | Independent formula cases, pending hidden, regrade history/old publication preserved; P3-01/02/P4-01 |
| V3-AC-06 | C/history/D07, BR-04 | owner/refs/teacher/membership fence/no-store; every private lookup/grant/Range | Guest/classmate/other teacher/draft denied, leave own history exception vs class content, demotion/revoke/grant race/direct derived; P1-02/03/04/P3-03/P4-03 |
| V3-AC-07 | B/D02/D03, C/D08, BR-03 | committed submit/day/reward source/activityId-userId | Valid submit day immediately, same-day collision/retry/regrade/reopen delta exact, V1/V2 preserved; P2-05/P3-03/P4-01 |
| V3-AC-08 | D06/D07 + plan18A | policy/quota/migration/backup manifests; all roles | Real device/30 browsers/4G/cold/playing/Web Vitals, full binary recovery/production/handoff; P4-02/03/04/P5-01…04 |

## 9. Readiness

Đã có user decision source cho A/B/C, D08 +10 và [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md). Policy bản đầu đã khóa; route/service/runtime contracts chưa nghiệm thu đầy đủ, P0-02/03 Done theo [ngoại lệ user](./validation/V3-P0-02-03-waiver.md), không full acceptance. P0-01 Done audit vẫn không thay V2 13 Done/4 Blocked hoặc production acceptance. PRD đã cập nhật trước plan/design/contract và biên bản quyết định; P0 implementation readiness theo waiver+policy đã đạt cho ticket được giao; P1-01 tầng dữ liệu đạt tại [evidence V3-P1-01](./validation/V3-P1-01-progress.md). Không tự bắt đầu P0-03/P1/P2 hoặc mua tài nguyên.


## Cập nhật đầu vào triển khai V3-P1-01 — 2026-10-05

User đã ủy quyền “tự chọn”/“Giao bạn chọn cấu hình ban đầu”; [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md) là nguồn D06/D07 cuối của bản đầu, ghi giá trị, rationale và phần chưa kiểm chứng. Snapshot policy version `v3-initial-2026-10-05`: audio5MiB/60s/1file; image2MiB/3files/4096px/16MP/JPEG-PNG-WebP; text NFC5.000 code points; JSON128KiB; intent15m/grant60s. Codec/container allowlist chi tiết ở biên bản, không dùng client MIME làm trusted metadata.

D07 chọn encrypted private GitHub Actions artifacts scope V3;7successful/90dexpiry, RPO24h/RTO4h targets; dataset50MiB/retained encrypted500MiB là policy ceilings, effective budget không vượt actual verified allowance, unknown quota chặn intent. Không đổi provider/tier, không nâng gói, chưa full binary workflow/drill. No TTL/history delete, orphan24h/refs/holds/fence giữ nguyên. Các dòng D06/D07 còn mở/readiness chưa đạt ở phần trên là lịch sử trước ủy quyền; nay P0 implementation readiness theo waiver+policy đã đủ cho ticket được giao. P1 checks và full release gates vẫn phải đạt.

**Persistence contract đã kiểm P1-01:** [runbook](./validation/V3-P1-01-migration.md) mô tả field/keys và đường ghi model: append-only version/submission/receipt/reward; mutable query cần expected counter và tăng counter cùng __v; document save OCC; assessment/asset chỉ whole-document save. Metadata điền một lần, published assessment không sửa. Không dùng raw writes để bypass model invariants. [Atlas](./validation/V3-P1-01-atlas-evidence.json) và [old/new/old Nest](./validation/V3-P1-01-bootstrap-evidence.json) là actual persistence/rollback proof, chưa là API/privacy/provider/XP profile acceptance.
