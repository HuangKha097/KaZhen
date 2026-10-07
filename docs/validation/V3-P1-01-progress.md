# V3-P1-01 — Schema/version/index và migration additive

Ngày cập nhật: 2026-10-05, giờ Việt Nam. **Done — tầng dữ liệu/migration V3-P1-01 đã đạt đủ điều kiện ticket.**

Phần preflight 1–5 và cập nhật chờ ủy quyền phía dưới là lịch sử. Kết quả thực thi mới nhất ở mục nghiệm thu cuối; không dùng trạng thái Blocked cũ để diễn giải board hiện tại.

Người dùng giao duy nhất V3-P1, sau câu hỏi xác định ticket đã trả lời `01`, tức **V3-P1-01**. Phạm vi: data model/version/rubric snapshot/draft/submission/assessment/media intent, OCC/idempotency, indexes và additive migration. Không được thực hiện ticket khác.

## 1. Nguồn và điều kiện Ready

- [AGENTS](../../AGENTS.md) §2/4/5: V3 chỉ triển khai ticket được giao sau khi đạt dependency và chốt quyết định; không tự chọn D01–D08 hoặc bắt đầu ticket kế tiếp.
- [Board V3](../kanban-v3.md) §1/3/4: V3-P1-01 phụ thuộc **exit P0**, gồm ba ticket P0 Done, baseline và quyết định WHAT/HOW được duyệt, spike media có evidence thực.
- [PRD](../prd.md) §3.3/6/7.3: V3-AC-01/04/05/07; BR-03/04/05/06; D01–D08 chưa chốt, AC V3 còn dự thảo. BR/AC V1/V2 không được đổi.
- [Plan](../plan.md) §11 và [v3-design](../v3-design.md) §2/4/8/10: schema/index/API là đề xuất, cần quyết định policy và kiểm chứng Atlas; migration additive, không drop/rename dữ liệu cũ hoặc TTL chưa duyệt.
- [Audit chuẩn bị V3](./v2-audit-v3-preparation-2026-10-05.md): evidence nền có giới hạn; không phải validation hoàn thành P0. Bản app hiện tại là commit `04d07b8a34d63365307e1d6262d5d9647edd55d9` trên `main`; deploy V2 hiện có không chứng minh schema/index V3 hoạt động.

## 2. Blocker đã kiểm tra

| Đầu vào | Evidence hiện tại | Tác động đến V3-P1-01 |
| --- | --- | --- |
| V3-P0-01 | Backlog; chưa có progress/evidence thực thi P0 | Chưa có baseline/freeze cho nhánh thiết kế V3 được xác nhận |
| V3-P0-02 | Backlog; PRD/plan/design đều ghi D01–D08 chưa chốt | Chưa có contract/policy version và quyết định sản phẩm để encode vào schema |
| V3-P0-03 | Backlog; chưa có validation spike V3 | MIME/metadata/private media/quota phục vụ model intent/asset chưa chứng minh thực |

Không tạo evidence P0 thay cho dependency, không chuyển các ticket đó sang Done/Blocked trong lượt này. Thiếu 30 người QA là giới hạn V2/release đã lưu; blocker trực tiếp của ticket này là **exit P0 và policy chưa đạt**, không tự yêu cầu 30 người để viết schema hoặc miễn gate P0.

| Quyết định chưa chốt | Phần schema/index phụ thuộc |
| --- | --- |
| D01 rubric/công thức/làm tròn | Rubric snapshot, criterion types, formula version và assessment total |
| D02 nội dung hợp lệ | Method/content policy và snapshot phục vụ validation/streak |
| D03 nộp lại | Submission revision, draft slot, heads có cần hay không, unique/idempotency keys |
| D04 sửa điểm/công bố | Assessment revision/audit, publication fields và ràng buộc bản chấm |
| D05 lịch/hạn | Version schedule, deadline semantics và policy bất biến |
| D06 media limits | MIME/bytes/duration/dimensions/file-count metadata và policy |
| D07 retention/quota/backup | Intent/asset references, backup hold, cleanup states; không tự thêm TTL |
| D08 XP | Reward source/key và migration compatibility; không mặc định 10 XP |

Placement bài mở và quyền lịch sử sau rời lớp cũng còn chờ quyết định trong P0-02. Không hỏi/chốt thay toàn bộ ticket P0-02 trong phạm vi chỉ được giao P1-01.

## 3. Phần đã làm và kết quả đọc code

Đã đối chiếu các collections đề xuất `openActivities`, `openActivityVersions`, `openSubmissionDrafts`, `openSubmissions`, `openSubmissionHeads` có điều kiện, `openAssessments`, `openMediaIntents`, `openSubmissionAssets` với policy và Done criteria. Tên/keys vẫn là đề xuất; không đăng ký model hoặc tạo collection từ danh sách này.

- [foundation-models.ts](../../apps/api/src/database/foundation-models.ts) chỉ đăng ký bảy model nền; [foundation-indexes.service.ts](../../apps/api/src/database/foundation-indexes.service.ts) dùng createCollection/createIndexes cho danh sách đó. Không thể coi bootstrap hiện có là migration/index verification V3.
- [transaction.service.ts](../../apps/api/src/database/transaction.service.ts) dùng primary/snapshot/majority; callback có thể retry. Việc tái dùng cho V3 còn cần chứng minh session/OCC/idempotency/race trong phạm vi đã chốt.
- [daily-activity.schema.ts](../../apps/api/src/progress/schemas/daily-activity.schema.ts) khai báo unique userId/localDate; [xp-event.schema.ts](../../apps/api/src/progress/schemas/xp-event.schema.ts) chỉ có practice/challenge, attemptId và default 10. Không thêm reward V3 khi D08 chưa chốt.
- [media-asset.schema.ts](../../apps/api/src/media/schemas/media-asset.schema.ts) có format mp3/wav/m4a, scope public/class; không phải model bài nộp cá nhân/ảnh/intent V3. Không tái dùng scope này để giả đã có private submission media.
- Search theo các tên model đề xuất trong `apps/api/src` không có kết quả. Đây là quan sát source local, **không phải** assertion catalog Atlas hiện thời.

## 4. Done criteria và validation còn thiếu

| Điều kiện trong ticket | Kết luận lần này |
| --- | --- |
| Dependency exit P0, D01–D08 được duyệt | Chưa đạt |
| Schema/version/policy bất biến, keys theo D03/D04 | Chưa triển khai; không tự chọn policy |
| Atlas indexes/options/unique/race/EXPLAIN thực | Chưa kiểm chứng; không kết nối/tạo index |
| Migration dry-run và rollback compatibility | Chưa triển khai/chưa chạy |
| V1/V2 collections/rewards không đổi; không TTL/xóa lịch sử | Không sửa app, không thao tác DB trong lượt này; regression runtime chưa chạy |

Validation đã làm: đọc dependency/nguồn đúng phạm vi, tìm evidence P0, kiểm tra source model/index/reward/media, kiểm tra số ticket/trạng thái và liên kết evidence, kiểm tra diff không đổi ticket khác hoặc source app. Kết quả máy đọc tại [preflight-evidence](./V3-P1-01-preflight-evidence.json).

Không chạy build/test app để thay thế gate P0: không có thay đổi code cần kiểm tra. Không báo unit mock, V2 smoke hoặc schema declaration là PASS Atlas/race/EXPLAIN V3.

## 5. File và handoff

File thay đổi của ticket: `docs/kanban-v3.md`, file progress này và `docs/validation/V3-P1-01-preflight-evidence.json`. Chỉ cập nhật row V3-P1-01, aggregate trạng thái và note của ticket; 22 ticket khác vẫn Backlog, V2 giữ nguyên. Bốn file deploy/evidence untracked có từ lượt trước được giữ nguyên, không đưa vào phạm vi ticket hoặc commit chung.

Chưa commit/push/deploy/migrate V3. Không tạo provider resource, collection hoặc index; không đọc/in secret.

Bước tiếp theo: các ticket P0 phải được giao riêng và có evidence đạt exit P0, quyết định D01–D08/placement/history có nguồn xác nhận. Khi đủ đầu vào, tiếp tục **V3-P1-01** theo schema/policy đã duyệt, migration additive có dry-run, rồi xác minh index catalog/options/unique/concurrent race/EXPLAIN và rollback-compatible trên nguồn Atlas được xác nhận. Không tự chuyển ticket Ready/Done chỉ vì người dùng đã giao nó.

## Cập nhật sau user waiver P0 — 2026-10-05

User giao “tới V3-P1-01”. [Ngoại lệ P0](./V3-P0-02-03-waiver.md) đã đóng P0-02/03 Done theo chấp nhận rủi ro; không phải full acceptance và không chọn ngầm D06/D07. D01/02/03/04/05/08, placement/privacy/history đã được duyệt trong các lượt sau preflight ban đầu; các bảng chưa duyệt toàn bộ ở trên là snapshot cũ.

Đã chuẩn bị [đầu vào/kế hoạch schema-migration](./V3-P1-01-start-proposal.md) trong phạm vi P1-01, đối chiếu registry/index bootstrap/transaction và snapshots legacy với contract hiện hành. Không hỏi lại các quyết định A/B/C hoặc yêu cầu user thử lại phần QA đã miễn. Câu hỏi đang chờ: user có giao agent chọn cấu hình D06/D07 ban đầu với stack/provider hiện có hay muốn duyệt từng giới hạn. AGENTS §5 không cho tự chọn quyết định còn mở; board/waiver ghi Exit P0 implementation chưa đạt.

Trạng thái hiện tại **Blocked/chưa Done** trong lúc chờ input. Chưa sửa apps/schema/migration, chạy Atlas/index/race/EXPLAIN hoặc build/test; không PASS P1-01 từ waiver P0. File thay đổi lượt này: proposal, progress này và note P1-01 của board. Bước tiếp theo khi đủ đầu vào là cập nhật nguồn policy cần thiết rồi triển khai riêng P1-01 và chạy đầy đủ checks; không triển khai P1-02/03 hoặc ticket khác.

## Nghiệm thu thực thi sau ủy quyền — 2026-10-05

**V3-P1-01 Done.** User giao “tới V3-P1-01”, “tự chọn” rồi trả lời “Giao bạn chọn cấu hình ban đầu”. [D06/D07](./V3-P1-01-policy-decision.md) được khóa và cập nhật PRD/plan/design/contract trước triển khai. Dependency P0 theo [waiver](./V3-P0-02-03-waiver.md) cộng policy được ủy quyền đã đủ readiness triển khai; không biến phần QA miễn thành PASS.

Runtime: Node24.19.0 bundled, Nest12.1.1, Mongoose9.10.2/driver7.6.0, MongoDB Atlas hiện có. Khoảng cách Node24.21 của plan/Render đã có trong baseline; không nâng runtime/package/provider/tier. HEAD nền `04d07b8a34d63365307e1d6262d5d9647edd55d9`; thay đổi P1-01 hiện nằm trong working tree, chưa commit/push/deploy.

### Phần triển khai

- `OpenWorkModule` đăng ký10 model riêng, không route/service nghiệp vụ và không autoCreate/autoIndex. `AppModule` chỉ thêm module này; source collections/index bootstrap/auth/media/rewards V1/V2 giữ nguyên.
- Immutable version/policy/rubric/content/media/receipt/reward snapshots và SHA256 canonical. Keys theo D03/D04; draft/head/intent/authoring revisions; assessment draft/published/regrade có lịch sử và null trước chấm. Trusted metadata phải khớp owner/ref/kind/method/caps và cặp codec/container của policy snapshot.
- Query CAS cần expected counter, tăng counter cùng `__v`; document save OCC tự tăng counter. Test query/query và query/save giữ winner, stale save/query không overwrite. Assessment/asset dùng whole-document save; published assessment và metadata đã điền bị khóa; refs/backup hold chặn trạng thái xóa.
- Migration additive standalone có dry-run, preflight toàn bộ10 collections/options/validator/indexes, thêm phần thiếu và giữ extra compatible indexes. Incompatible compound order/options/TTL từ chối; không sync/drop/rename/rebuild/TTL/backfill lịch sử.
- [Runbook](./V3-P1-01-migration.md) có field/collection map, commands, model write contract và giới hạn của DB privileged/raw writes.

### Điều kiện Done và evidence thực

| Điều kiện ticket | Kết quả |
| --- | --- |
| Policy/dependency có nguồn | Đạt theo ủy quyền D06/D07 và waiver P0 đã ghi; chưa full product acceptance |
| Schema/version/policy bất biến | Offline6/6, Atlas modifiers/replacement/pipeline/bulk/document save negatives, version2 giữ snapshot version1/pinned policy; metadata once/publication history thực |
| Atlas catalog/options/unique/race | [Atlas evidence](./V3-P1-01-atlas-evidence.json):10collections,15declared indexes/9unique,25actual gồm_id;9races×8writers=72,9committed/63code11000 |
| OCC/idempotency/transaction | Query/query/query-save CAS, assessment stale VersionError; same operation key/different fingerprint bị duplicate; transaction abort xóa0 writes và commit đủ submission/receipt/reward |
| EXPLAIN thực |6unhinted winning indexes: user history, class queue, authoring list, draft lookup, intent expiry, orphan scan; mỗi limit10 trả10, không COLLSCAN/SORT. Đây không phải load benchmark |
| Migration dry-run/idempotent/rollback-compatible | Dry-run không đổi catalog/data; repeated apply giữ nguyên; [CLI preview dry-run](./V3-P1-01-preview-dry-run.json) chỉ đọc. [Nest rollback](./V3-P1-01-bootstrap-evidence.json): old→new→old đều khởi động, giữ DB/index/doc/rewards và V3 ledger |
| V1/V2 collections/rewards không đổi | Legacy catalog/index/count/document checksum trước-sau bằng nhau; cả xpEvents/dailyActivities/dailyactivities case variant giữ nguyên; legacy XP10 vẫn10 khi V3 ledger cùng user thêm10 riêng. kazhen_dev catalog/options/index/count trước-sau bằng nhau, chỉ đọc |
| Không TTL/xóa lịch sử chưa duyệt | Migration và schema indexes không TTL/delete history. Fixture TTL negative test là index riêng có ngày hết hạn xa, được gỡ trong namespace QA; không chạm ứng dụng thật |
| Cleanup | Tất cả namespace QA apply đã dọn, kiểm marker/namespace/allowlist và listCollections rỗng; evidence cleanup=true |

API build/typecheck PASS. Bộ contract V1/V2 đã chọn72/72 với đồng hồ fixture tuần40, production/fixture guard1/1. Với đồng hồ thật2026-10-05, challenge case8 (parent cũng fail) trả data=null:70/72 ở code mới và12/14 ở main gốc. Đã compile đúng92 files HEAD qua compiler host, tái hiện cùng lỗi trên main; khi dùng clock đúng fixture2026-10-01, main và code mới đều14/14 challenge. Không sửa test/service V2 hoặc tuyên bố đồng hồ thật đã PASS; clock helper chỉ dùng contract fixtures.

### Lỗi đã phát hiện và xử lý

1. [Lần Atlas đầu](./V3-P1-01-atlas-initial-failure.json) có transaction abort thất bại: Mongoose9.10.2 cố restore `__v` không có trong embedded schema strict. Embedded snapshot dùng `versionKey=false`; root vẫn có OCC. Chạy lại Atlas transaction abort/commit PASS.
2. Bootstrap thử migration trước compile model phát hiện code121: generated server validator thiếu `__v`. Khai báo root `__v` trực tiếp để standalone/Nest validator ổn định; offline assertion và old/new/old bootstrap thực PASS. Không chỉnh dependencies/provider để né lỗi.
3. Đồng bộ query counter với document OCC để stale save không overwrite query CAS và ngược lại; actual Atlas đã kiểm cả hai chiều.

### File, phạm vi và handoff

Code mới: `apps/api/src/open-work/{policy,schemas,migration,open-work.module}.ts`; `apps/api/scripts/v3-p1-01-{migrate,baseline}.mjs`; `apps/api/test/v3-p1-01-{fixtures,schema.test,db.test,bootstrap.test,regression-clock}.mjs`. File runtime cũ duy nhất đổi là `apps/api/src/app.module.ts` (+import/+module).

Tài liệu cập nhật: `docs/kanban-v3.md`, `docs/prd.md`, `docs/plan.md`, `docs/v3-design.md`, `docs/v3-contract.md`; policy/proposal/progress/runbook và JSON evidence riêng P1-01. [Manifest nghiệm thu](./V3-P1-01-evidence.json) kiểm hash snapshot đầu turn, changed files,22board rows khác nguyên vẹn và HEAD không đổi. Dirty files/preflight/evidence của ticket trước được giữ, không gộp commit hoặc sửa trạng thái chúng.

Không còn validation bắt buộc thiếu cho **P1-01**. Exit P1 chưa đạt; P1-02/03/P3-03 giữ trạng thái row cũ, các ticket khác không triển khai. API/UI/recorder/private gateway/association auth/quota jobs/XP profile-streak/binary backup/production/device/30 người chưa được chứng nhận bằng schema tests. D06/D07 caps là policy, quota và RPO/RTO thực chưa đo. V2/gates/waiver giữ nguyên.

Bước tiếp theo chỉ khi được giao: dùng model/write contract và evidence P1-01 làm dependency; không tự mở ticket tiếp theo hoặc deploy/migrate preview/production. Rollback code giữ V3 collections/media/audit/ledger; build cũ đọc XP legacy, integration XP mới thuộc ticket sau, không xóa ledger để giả compatibility.
