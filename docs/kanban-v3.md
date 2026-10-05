# Phase + Ticket list — V3 bài nói/viết và chấm rubric

Ngày lập: 2026-10-05, giờ Việt Nam. Phiên bản: **đề xuất 0.1**, chưa triển khai.

**Phạm vi được giao lập kế hoạch:** nộp nói bằng ghi âm web hoặc upload; viết gõ chữ Hán/ảnh viết tay theo research 21C; giáo viên chấm rubric, điểm tổng và phản hồi. Nguồn WHAT: [PRD](./prd.md), BR-03/04/05/06 và mục V3; lịch sử: [research](./research.md), 19C/21C/31A. Nguồn HOW: [plan](./plan.md) và [thiết kế V3](./v3-design.md).

**Trạng thái:** 23 ticket **Backlog**, 0 Ready/In Progress/In Review/Done/Blocked. Đây là board kế hoạch; chưa mở ticket triển khai hoặc thay trạng thái V2. [Kanban V2](./kanban-v2.md) vẫn là nguồn gate V2; người dùng chưa có 30 người QA thật, các gate thiếu evidence giữ nguyên.

## 1. Cách thực hiện và điều kiện Ready

- Chỉ thực hiện ticket người dùng giao rõ; không tự bắt đầu ticket sau. Tài liệu này không cấp phép viết code, migration, upload, deploy hoặc đổi tier.
- Backlog → Ready → In Progress → In Review → Done. Blocked khi ticket đã được giao nhưng thiếu đầu vào/gate; ghi progress cụ thể. Không chuyển Done chỉ vì có doc hoặc test giả lập.
- Mỗi phase sau phụ thuộc toàn bộ exit gate phase trước cộng dependency riêng. Dependency có thể làm độc lập về nghiên cứu/tài liệu khi được giao và ghi giới hạn; release cần baseline/runtime thực đã nghiệm thu.
- D01–D08 trong [thiết kế](./v3-design.md#2-quyết-định-phải-chốt-trước-code-phụ-thuộc) **chưa chốt**: rubric; hợp lệ; nộp lại; công bố/regrade; lịch; limits; retention/media backup/quota; XP. Mỗi ticket ghi D liên quan; không chọn ngầm.
- Streak ngay khi valid submit theo BR-03, không chờ giáo viên. XP bài mở chưa xác nhận mức/thời điểm; không kế thừa mặc định 10 XP. Điểm bài mở không đưa vào leaderboard V2.
- Không TTS/OTP/import/game mới/AI/OCR/giám sát/bảng hạng liên lớp/provider mới. Không đổi BR/AC V1/V2 đã khóa.
- Tất cả schema/index/routes/ticket code dưới đây là đề xuất; chưa có kết quả runtime. Stack giữ theo plan hiện tại.
- Evidence tại `docs/validation/V3-Px-yy-progress.md` khi ticket thực thi: nguồn, file/commit, environment/runtime/input thực, assertions, cleanup, giới hạn, blocker và next step. Chưa tạo các file này chỉ để giả ticket đã bắt đầu.

## 2. Phase và exit gate

| Phase | Mục tiêu | Exit gate |
| --- | --- | --- |
| V3-P0 | Baseline, quyết định sản phẩm và spike media | 3 ticket Done; WHAT/HOW khóa phần liên quan, recording/private upload khả thi thực, baseline/gate V2 và chi phí chưa đạt được ghi rõ |
| V3-P1 | Model/index/contract và media riêng | 4 ticket Done; auth/media owner/current teacher, intent/confirm và orphan safety qua Atlas/provider thật |
| V3-P2 | Authoring, speaking/writing, save/submit/streak | 5 ticket Done; một luồng full từ publish/version → draft → media → submit receipt/streak, không tạo reward sai |
| V3-P3 | Rubric, feedback, publication/history và privacy | 3 ticket Done; điểm server đúng snapshot, quyền và regrade theo policy đã duyệt |
| V3-P4 | Regression, device/tải, backup và review preview | 4 ticket Done; V3-AC-01…08 đủ evidence, V1/V2 không regression, performance/media recovery thực |
| V3-P5 | Production và bàn giao giáo viên | 4 ticket Done; nguồn production/domain/identity/quota/backup đúng, rollback và giáo viên thực hành có evidence |

**Tất cả exit gate hiện chưa đạt.** Sẵn sàng thiết kế không đồng nghĩa V2 hoàn thành; P5 bị chặn nếu các điều kiện production/QA nền chưa đạt. Không dùng “chưa có 30 người” để miễn 18A hoặc tuyên bố rollout thành công.

## 3. Phase 0 — baseline, quyết định và spike

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P0-01 | **Baseline V1/V2 và khoảng trống V3.** Đọc AGENTS, PRD/plan/research đúng phần; manifest commit/DB/Clerk/media/current deployment; đối chiếu schema/auth/reward/backup thật. Nguồn V3-AC-06/07/08, BR-03/04/06. | Evidence V2-P3-01/02/03/04, V2-P4-01/02; user giao ticket | Có matrix đã biết/chưa kiểm chứng, giữ nguyên gate V2 và các blocker 30 người/device/production; xác định release baseline/freeze thiết kế với quyết định nếu cần. Không tự sửa ticket V2; không chứa secrets. | **Backlog** |
| V3-P0-02 | **Chốt WHAT/HOW và contract.** D01–D08, placement hoạt động/lịch sử sau rời lớp; liên kết PRD/plan/design/API/errors/state/index/rollback. Nguồn V3-AC-01…08. | V3-P0-01 | Quyết định người dùng có ngày/source; mọi policy chưa chọn không tồn tại như BR; audit truy vết AC/ticket/fields/roles; thuật toán/rubric/version/XP/deadline/resubmit rõ. Input production thiếu giữ gate, không thêm feature. | **Backlog** |
| V3-P0-03 | **Spike recording và private media.** HTTPS/permission, actual MIME/codec/record/stop/upload/playback; image/audio authenticated original+derived; quota/metadata check. Nguồn V3-AC-02/03/06/08, D06/D07. | V3-P0-01; D06/D07 đầu vào spike trong P0-02 | Evidence actual browser/device/provider, denied/unsupported/resource errors, upload fallback, owner/current teacher privacy; không public URL. Kết quả spike là khả thi/giới hạn, không full QA; numeric limits được duyệt trước P1. | **Backlog** |

**Exit gate P0:** baseline và D01–D08 được duyệt cho nhánh triển khai; spike chứng minh đường media khả thi, phần chưa kiểm chứng và việc ảnh hưởng tier/architecture được báo. Không mặc định upgrade/codec/retention/XP.

P0-02 chốt đầu vào và tiêu chí spike D06/D07 trước; P0-03 đo codec/quota thực rồi trả kết quả để P0-02 chốt giới hạn cuối cùng. P0-02 chưa Done khi cần kết quả spike; dependency P0-03 là **đầu vào đã duyệt**, không buộc P0-02 Done trước rồi mới đo, tránh vòng dependency.

## 4. Phase 1 — data, contract và media

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P1-01 | **Schema/version/index và migration additive.** Activities/rubric snapshot/draft/submission/assessment/media intent, keys theo D03/D04; OCC/idempotency, query indexes. Nguồn V3-AC-01/04/05/07, D01…D08. | Exit P0 | Atlas indexes/options/unique/race/EXPLAIN thực; version/policy bất biến, migration dry-run/rollback-compatible; V1/V2 collections/rewards không đổi. Không TTL/xóa lịch sử chưa duyệt. | **Backlog** |
| V3-P1-02 | **API DTO, auth và quyền owner/teacher.** Routes đề xuất được chốt, class ownership/current membership, hide private drafts/history, no-store/errors. Nguồn V3-AC-06, BR-04. | V3-P1-01 | Contract/OpenAPI khớp code, guest/classmate/other teacher/pending/revoked fail; chống client owner ID và cross-class/asset association; audit DTO/log không PII/secret/grant. | **Backlog** |
| V3-P1-03 | **Private upload intent/confirm và gateway.** Reserve/allowed signature, server metadata/mime/bytes/duration/dimensions, owner refs; authenticated audio/image/thumbnail. Nguồn V3-AC-02/03/06, D06/D07. | V3-P1-01/02 | Provider actual original+derived private, playback/Range đúng, confirm retry không duplicate; giả extension/duration/public ID và asset người khác bị chặn; vé hết hạn/thu hồi fail; không tái dùng teacher public/class upload như bài nộp. | **Backlog** |
| V3-P1-04 | **Quota/orphan safety/reconciliation.** Reserve release, grace theo policy, references/backup hold, cleanup race và failure retry. Nguồn V3-AC-06/08, D07. | V3-P1-03 | Fixture orphan bị xử lý đúng, asset submitted/backup vẫn nguyên/checksum; race cleanup-confirm-submit không xóa nhầm; không blanket prefix delete, bounded scan và log redacted; quota số liệu thực, không mua tier. | **Backlog** |

**Exit gate P1:** indexes/private media/auth thực đủ, transaction/media boundaries có rollback và cleanup bằng chứng. Endpoint tồn tại nhưng thiếu provider privacy/race chưa đủ Done.

## 5. Phase 2 — giáo viên giao bài và học sinh nộp

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P2-01 | **Authoring/publish/version backend và UI.** Kind/instructions/method/rubric/schedule đã duyệt, archive semantics; version pin. Nguồn V3-AC-01, BR-05, D01/02/05/06. | Exit P1 | Teacher soạn/publish hợp lệ; invalid rubric/content bị chặn; sửa sau có draft tạo version đúng, history không đổi; local/preview API+UI evidence. | **Backlog** |
| V3-P2-02 | **Draft/resume/OCC backend và UI chung.** Serialized saves, full snapshot revision, lỗi/mất mạng/reload; phân biệt local/server. Nguồn V3-AC-04, D02/D03/D05. | V3-P2-01 | Hai tab 409 có merge giữ edits; save reload nội dung/assets đúng; stale response không hạ revision; quyền hiện tại fail; không hiển thị saved khi server chưa lưu. | **Backlog** |
| V3-P2-03 | **Speaking recorder/upload UI.** Feature/MIME check và actual error, recording/preview/stop/upload, upload fallback, cleanup tracks/blob URLs. Nguồn V3-AC-02/04/08, D06. | V3-P2-02; V3-P1-03 | Record actual browser + upload fallback → private playback → draft save; denied/busy/unsupported/background interruption rõ; pending upload không báo submitted, không hứa chunk/offline durability; cleanup resources. | **Backlog** |
| V3-P2-04 | **Writing text/image UI.** Hanzi IME/composition, Unicode persistence, private preview/image retry/remove theo D02/D06. Nguồn V3-AC-03/04/08. | V3-P2-02; V3-P1-03 | Gõ Hanzi và upload ảnh theo method policy đều save/reload đúng; IME Enter không submit giữa composition; server invalid file/content fail; touch/VI-EN states; không OCR. | **Backlog** |
| V3-P2-05 | **Submit immutable/receipt/streak nguyên tử.** Content/media validity, server deadline nếu có, OCC/request hash/retry, membership fence. XP đúng D08 nếu có. Nguồn V3-AC-04/07, BR-03/06. | V3-P2-03/04 | Atlas concurrent submit/rollback/lost-response → đúng receipt và số bài; valid-submit ghi ngày Việt Nam ngay; draft/invalid không streak; retry/regrade không reward; boundary ngày/tuần/clock và revoke TOCTOU đạt; V1/V2 rewards nguyên vẹn. | **Backlog** |

**Exit gate P2:** một lớp/hoạt động thực chạy publish → record/upload hoặc text/image → save/reload → submit/receipt/streak; các trạng thái lỗi không báo thành công giả. Không cần chấm để valid submission được streak.

## 6. Phase 3 — chấm rubric, feedback và lịch sử

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P3-01 | **Assessment/server scoring và publication backend.** Criterion IDs/range đúng snapshot, formula version/raw total; OCC/key/audit revisions theo D04. Nguồn V3-AC-05/07, D01/D03/D04. | Exit P2 | Ground truth rubric đầy đủ; client total bị bỏ/deny; unknown/duplicate criterion/range/rounding xử lý đúng; concurrent assess không overwrite; retry/regrade không thưởng trùng; XP lần chấm đầu chỉ theo D08; version cũ giữ rubric; publication đúng policy. | **Backlog** |
| V3-P3-02 | **Teacher queue/grading và student feedback/history UI.** Pending không score=0, chọn đúng submission revision, rubric/feedback/publication. Nguồn V3-AC-05/06/08. | V3-P3-01 | Giáo viên nghe/xem riêng và chấm đúng; học sinh thấy đúng feedback được công bố, không lộ nháp hoặc bài khác; safe rendering, VI/EN/touch, concurrent conflict states; không hứa SLA/email mới. | **Backlog** |
| V3-P3-03 | **Privacy/race/history integration.** Owner/current teacher, change/revoke membership, old grants/direct originals/derived/cache/logs, immutable/audit. Nguồn V3-AC-04/06/07. | V3-P3-01/02 | Negative probes và race Atlas/provider thật; không classmate access dù approved, không object ID guessing; quyền lịch sử theo quyết định PRD, teacher quyền hiện tại; regrade không thay submitted content/streak/XP. | **Backlog** |

**Exit gate P3:** submit → teacher rubric → điểm/feedback công bố đúng; không lộ nội dung riêng, không sửa rubric/submission lịch sử hoặc thưởng sai. Chưa có P4 đủ evidence thì chưa nghiệm thu preview.

## 7. Phase 4 — QA, device/tải và recovery

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P4-01 | **Regression/contract/Atlas race V3 và V1/V2.** V3-AC-01…07, scoring/clock/OCC/retry/rollback/revocation, attempt/reward invariants V1/V2. | Exit P3 | Build/typecheck/checks phù hợp; runtime expected records/delta thực, không assert ≥0; fixture cleanup có ownership; contract/routes/indexes/code/docs khớp; failed assertion không bị bỏ. | **Backlog** |
| V3-P4-02 | **Browser/device/tải/4G/cold/accessibility.** Recorder/codecs/permission, image/text IME, actual playback `playing`, navigation/resume, VI/EN. Nguồn V3-AC-02/03/08, plan18A và D06/D07. | V3-P4-01 | Matrix thiết bị/browser versions thật theo baseline; tải 30 browser/người 4G theo18A, warm/cold tách; save/chấm/manual compute/stream/Web Vitals target được chốt trước đo; audio bytes không thay playing; thiếu người/device ghi Blocked khi thực thi, không waive. | **Backlog** |
| V3-P4-03 | **Backup/restore dữ liệu và binary riêng tư V3.** Source namespace/version/index/rubric/submission/assessment/identity mapping; concurrent snapshot/media manifest/checksum. Nguồn V3-AC-06/08, D07. | V3-P4-01; V3-P1-04 | Restore namespace rỗng/cách ly, binary nghe/xem được owner/teacher và vẫn private; references/types/indexes/score/history/streak đúng; artifact retention/quota/RPO/RTO theo nguồn đã duyệt; DB-only dump không đủ full PASS. | **Backlog** |
| V3-P4-04 | **Review V3-AC-01…08 và gate preview.** Đối chiếu evidence thay rerun đủ suites; no fail/waiver hidden, current versions/readiness. | V3-P4-01/02/03 | Matrix mỗi AC có môi trường/commit/limits và kết luận; toàn preview gate đạt; checklist production domain/Clerk/DB/index/email/tier/quota/media recovery/rollback có trạng thái thực; thiếu production vẫn chặn P5. | **Backlog** |

**Exit gate P4:** V3-P4-04 đạt dựa trên evidence đầy đủ; không chấp nhận emulation/HTTP workload thay QA thật hoặc tuổi artifact thay storage verification. V2 gate chưa đạt tiếp tục là blocker release baseline khi liên quan.

## 8. Phase 5 — phát hành và bàn giao

| Ticket | Phạm vi / nguồn | Dependency | Hoàn thành khi / evidence | Trạng thái |
| --- | --- | --- | --- | --- |
| V3-P5-01 | **Production preflight và release approval cụ thể.** Chốt release snapshot/domain/Clerk issuer/DB/provider/tier/quota/limits/migration/binary recovery, baseline V2. Nguồn V3-AC-08. | Exit P4; release baseline nghiệm thu | Manifest thật không secret, artifact/build/recovery/rollback sẵn sàng review; mọi blocker V2/production liên quan giải quyết hoặc quyết định nguồn phát hành có evidence không miễn gate; chưa deploy vì preflight. | **Backlog** |
| V3-P5-02 | **Deployment additive và production QA.** Deploy bản đã duyệt, verify indexes/version/media policy, teacher/student actual submit→grade→feedback, regression. | V3-P5-01; người dùng cho phép phát hành | Deployment IDs/commit/source đúng; recording/upload/text/image/quyền/streak/XP đã chốt thực trên production, no preview identities/data substitute; rollback không mất submitted binary/history; thiếu quyền/provider input giữ Blocked. | **Backlog** |
| V3-P5-03 | **Recovery production và vận hành quota/privacy.** Backup đúng nguồn, restore drill an toàn, retention/orphan/revoke/quota runbook. | V3-P5-02; V3-P4-03 | Backup artifact và binary manifest đúng production; restore namespace cách ly có assertions/cleanup, RPO/RTO/quota đã duyệt thực; không sao lưu nhầm preview hoặc xóa file đang tham chiếu; quyền vận hành xác nhận. | **Backlog** |
| V3-P5-04 | **Cẩm nang/bàn giao giáo viên và nghiệm thu V3.** Giao bài/version/rubric, recording/upload/IME, submit/retry, chấm/publication/regrade, revoke/errors/quota/recovery. | V3-P5-02/03 | Giáo viên thực hành từ cẩm nang, trách nhiệm/limits ghi rõ; V3-AC-01…08 và regression V1/V2 PASS production; không blocker release; board/docs trạng thái đúng ngày thực, ký nhận/bằng chứng; mới tuyên bố V3 exit đạt. | **Backlog** |

**Exit gate P5:** QA production/backup binary/private identity mapping đủ, giáo viên thực hành và nhận bàn giao, không còn blocker phát hành. Kế hoạch/tài liệu đầy đủ không bằng bàn giao ứng dụng đã hoạt động.

## 9. Ma trận truy vết

| Nguồn / yêu cầu | Ticket chính | Oracle |
| --- | --- | --- |
| V3-AC-01; BR-05; D01/02/05 | P0-02, P1-01, P2-01 | Rubric/version/publish invariants, snapshot giữ nguyên |
| V3-AC-02; D06 | P0-03, P1-03, P2-03, P4-02 | Record actual/error/fallback/upload/private playback |
| V3-AC-03; research21C; D02/06 | P1-03, P2-04, P4-02 | Hanzi IME/text persistence/actual image validation |
| V3-AC-04; BR-06; D03/05 | P1-01, P2-02/05, P4-01 | OCC/retry receipt/immutable/transaction boundary |
| V3-AC-05; research19C; D01/04 | P3-01/02, P4-01 | Server formula/snapshot/criterion/publication/audit |
| V3-AC-06; BR-04; D07 | P1-02/03/04, P3-03, P4-03 | Current rights/TOCTOU/private original+derived/history |
| V3-AC-07; BR-03; research31A; D08 | P2-05, P3-01/03, P4-01 | Immediate valid-submit day, actual delta, no duplicate/regrade reward |
| V3-AC-08; plan18A; D06/07 | P4-02/03/04, P5-01…04 | Devices/load/Web Vitals/cold/full restore/production/handoff |

Mã AC mới chỉ thuộc V3, không đổi AC-07/08 của V2. Số thứ tự rút gọn trong bảng trỏ ticket V3 cùng mã phase. Nguồn chưa được chốt thì acceptance cũng chưa thể PASS bằng giả định.

## 10. Quy tắc Done và handoff

Trước Done phải có ticket ID, phạm vi/file/commit, nguồn PRD/plan/D đã duyệt, assertions phù hợp, actual environment/provider/browser khi yêu cầu, cleanup và giới hạn. Error/race phải có ground truth độc lập, không chỉ snapshot UI hoặc 200 status.

Nếu bị chặn: ghi phần đã làm/chưa làm, file, validation đã chạy/còn thiếu, blocker và next step trong progress. Không sửa nguồn sản phẩm để test dễ PASS. Chưa có 30 người/device là đầu vào thiếu; không khai PASS hoặc tự đánh Done P3/P4 V2 khi lập V3.

**Hiện tại:** chỉ lập board và thiết kế. Chưa có ticket thực thi, deployment/migration/provider resource hay cẩm nang V3 được nghiệm thu.
