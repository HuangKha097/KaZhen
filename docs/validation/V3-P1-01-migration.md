# V3-P1-01 — Model, migration và cách xác minh

Ngày 2026-10-05. Phạm vi: tầng dữ liệu V3 và migration additive; chưa có API/UI bài mở. Nguồn sản phẩm: PRD V3-AC-01/04/05/07, quyết định A/B/C và [D06/D07 được ủy quyền](./V3-P1-01-policy-decision.md). [Progress](./V3-P1-01-progress.md) ghi kết quả và giới hạn; [Atlas](./V3-P1-01-atlas-evidence.json) và [Nest/rollback](./V3-P1-01-bootstrap-evidence.json) là bằng chứng thực.

## Model và khóa

`OpenWorkModule` đăng ký 10 model; `autoCreate=false`, `autoIndex=false`. Bootstrap không tự migrate V3. Schema chính tại [schemas.ts](../../apps/api/src/open-work/schemas.ts), policy tại [policy.ts](../../apps/api/src/open-work/policy.ts).

| Collection | Khóa/ràng buộc và truy vấn |
| --- | --- |
| openActivities | class/teacher cố định; `editingRevision`; index class/status/updatedAt/id |
| openActivityVersions | unique activity/version; snapshot đề/rubric/method/lịch/policy và checksum bất biến |
| openSubmissionHeads | unique activity/user; pinned version/draft; `headRevision`, submission/publication pointer, reopen permit |
| openSubmissionDrafts | unique slot; full content/NFC/policy snapshot; `revision`; lookup user/version |
| openSubmissions | unique slot/submissionRevision; content/version/media snapshot và checksum bất biến; user history/class queue |
| openAssessments | unique submission/assessmentRevision; rubric/formula/checksum, scores/raw/display/feedback; draft có total null, publication giữ lịch sử |
| openOperationReceipts | unique actor/operation/resource/key; fingerprint và typed committed receipt bất biến |
| openMediaIntents | unique private provider identity; policy/reservation/owner/version/expiry; revision và bounded expiry scan, không TTL |
| openSubmissionAssets | unique private provider identity; metadata, refs/backup holds/fence/refRevision; bounded orphan scan, không TTL |
| openRewardEvents | unique activity/user; source open_submission_completion, amount10; tách ledger V1/V2 |

Có 15 index khai báo, trong đó 9 unique; Atlas có thêm 10 `_id_`, tổng25 trước fixture extra index. Compound field order được so sánh có thứ tự. Không dùng `syncIndexes`, drop/rebuild/rename hoặc migration down xóa dữ liệu.

## Quy tắc ghi dữ liệu

- Version/submission/receipt/reward dùng `create()` từng document; model chặn save sửa lịch sử, query modifiers, replacement, pipeline, delete và bulk/insertMany bypass hook. Checksum được tính từ snapshot đã cast/normalize.
- Mutable identity/policy đã pin không được đổi. Query update cần expected counter trong filter; counter và `__v` cùng tăng1. Document save dùng optimistic concurrency và tăng counter khi sửa. Race query/query và query/save đều có oracle loser, không chỉ kiểm status thành công.
- Assessment dùng document save, whole-document validation và `__v` CAS; published record bị khóa. Regrade là assessmentRevision mới có lý do, không sửa bản đã công bố. Công thức chấm điểm và endpoint thuộc các ticket sau.
- Asset dùng document save để kiểm refs/holds/status và CAS; metadata từ null được điền một lần, sau đó bất biến. Provider type/kind phải khớp purpose. Intent reservation không vượt policy snapshot. Việc lấy trusted metadata/confirm từ provider thuộc P1-03.
- Embedded snapshot không có version key riêng; root `__v` được khai báo trước model compilation. Vì vậy validator của CLI standalone và Nest giống nhau, và Mongoose9.10.2 khôi phục transaction abort đúng.

Model middleware bảo vệ đường ghi bằng Mongoose. MongoDB validator kiểm shape/BSON/required/enum; **không tuyên bố tài khoản DB có quyền raw writes/admin cũng bị model hooks chặn**. Các service sau phải dùng model writes, DTO/authorization, association validation và transaction đúng contract; không dùng native collection để bypass invariants. Schema chưa thay thế privacy/provider/deadline/XP API acceptance.

## Migration và lệnh chạy

Chạy từ root repository, dùng Node24 hiện có và dependencies đã cài; không cần thêm package:

```powershell
pnpm --filter @kazhen/api build
node apps/api/scripts/v3-p1-01-migrate.mjs --db=kazhen_dev --dry-run
node --test apps/api/test/v3-p1-01-schema.test.mjs
node --test apps/api/test/v3-p1-01-db.test.mjs
```

CLI bắt buộc đúng một `--db`, mặc định dry-run, từ chối `--apply` kết hợp `--dry-run`. URI được đọc trong process từ cấu hình hiện có; output không có URI/secret. [Dry-run preview](./V3-P1-01-preview-dry-run.json) chỉ là kế hoạch cần thêm, chưa apply preview/production.

Apply CLI chỉ được phép với `ENABLE_DB_FIXTURES=true`, non-production và namespace `kazhen_test_*`; suite tạo namespace ngẫu nhiên riêng, kiểm namespace trống, marker sở hữu và collection allowlist trước cleanup. Migration preflight tất cả10 collections, từ chối options/validator/index không tương thích hoặc TTL, chỉ thêm phần thiếu và giữ extra compatible indexes. Apply lặp không đổi catalog/data. Không nới guard để rollout production trong ticket này.

Để tái kiểm build baseline và rollback, dùng ref đã ghi trong evidence:

```powershell
node apps/api/scripts/v3-p1-01-baseline.mjs --ref=04d07b8a34d63365307e1d6262d5d9647edd55d9
node apps/api/test/v3-p1-01-bootstrap.test.mjs --baseline-module=C:/Projects/KaZhen/tmp/V3-P1-01-baseline/dist/app.module.js
```

Helper compile đúng92 source files của ref qua compiler host, output ở `tmp`, không thay file app hiện tại. Đường baseline module phải là absolute path của checkout đang dùng. Test khởi động app cũ → migration → app mới → app cũ trên Atlas QA, giữ catalog/document checksums/rewards legacy và ledger V3. Rollback tương thích code/data đã chứng minh ở fixture; chưa thực hiện production rollback/deploy.

## Hồi quy và giới hạn

Legacy challenge contract seed cố định tuần40/2026 nhưng endpoint chọn tuần hiện tại. Với đồng hồ thật ngày2026-10-05, case8 trả data=null trên cả main gốc và code mới; không có privacy leak và không phải khác biệt do V3. Test clock [regression-clock.mjs](../../apps/api/test/v3-p1-01-regression-clock.mjs) cố định2026-10-01 chỉ cho contract fixtures. Không import helper này vào app hoặc phép đo provider thật. Source/test V2 được giữ nguyên.

Quota thực, AAC binary, các QA P0 đã miễn, API/recorder/upload/gateway/orphan jobs, XP/streak integration, backup binary và release/device/30 người vẫn thuộc gates đã ghi. Cấu hình50MiB/500MiB là policy ceiling, không chứng nhận dung lượng tài khoản hoặc recovery đã đạt. Done P1-01 không phải Exit P1 hay full V3 acceptance.
