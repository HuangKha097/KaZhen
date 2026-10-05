# V2-P4-01 — Phát hành và QA production V2

Ngày preflight: **2026-10-05**, Asia/Saigon. **Trạng thái: Blocked — chưa Done.**

Người dùng giao duy nhất V2-P4-01 và yêu cầu tuân thủ AGENTS/đủ điều kiện Done. Đã kiểm tra đầu vào của ticket; chưa thể phát hành vì dependency V2-P3-04/exit gate Phase 3 chưa đạt, cấu hình production chưa được xác minh. Đây là preflight tài liệu/code, không phải deployment hoặc QA production thành công.

## Nguồn và dependency

- [AGENTS](../../AGENTS.md) §2/4/5/6; [board V2](../kanban-v2.md) §1/2/6/7: dependency Done, exit gate phase trước đạt và đầu vào đủ mới chuyển Ready; V2-P4-01 cần điều kiện production V2-P3-04 đầy đủ.
- [PRD](../prd.md) BR-07/08, AC-01 → AC-10 và §7: dùng tài khoản/nội dung/kết quả thật; không thay BR/AC để phát hành.
- [Plan](../plan.md) §7.2–7.5 và §10.9: domain/Clerk production và dữ liệu/keys riêng, tải/device/18A, backup đúng nguồn/namespace restore riêng và rollback giữ V1/dữ liệu.
- [Gate V2-P3-04](./V2-P3-04-gate-evidence.json), [handoff/checklist](./V2-P3-04-progress.md), [review D-03 → D-07](./v2-document-review.md).
- [P3-03 deployment/rollback đã ghi](./V2-P3-03-deployment-preservation.json), [restore preview](./V2-P3-03-actions-drill.json), [retention preview](./V2-P3-03-final-retention-evidence.json).
- [Manifest P0-01](./V2-P0-01-environment-manifest.md) và [manifest V1](./environment-manifest.md) chỉ được đối chiếu với evidence mới; domain blueprint, dự kiến nâng tier và các nhãn PASS cũ không thay xác minh production V2.

Gate P3-04 ngày 2026-10-05 ghi `previewGate=NOT_ACHIEVED`, `phase3ExitGate=NOT_ACHIEVED`, `productionGate=NOT_VERIFIED`, không có phê duyệt miễn mục tiêu. Save p95 **1532,39ms**, nộp/chấm đầu **4852,33ms**, vượt **1500ms**; thiết bị thật/hai major versions/30 browser trên 4G, audio `playing`, Web Vitals và cold start chưa đủ. P3-03 backup/restore **preview** đã đạt, không suy thành backup production.

## Manifest preflight và đầu vào còn thiếu

| Điều kiện phát hành | Bằng chứng/giới hạn | Kết luận |
| --- | --- | --- |
| Bản ứng dụng đã nghiệm thu | P3-04 chưa đạt. Evidence deployment ngày 2026-10-05T05:02:58.192Z ghi frontend f63d388, backend e95bc7b. HEAD local eaff0bc chứa backup/evidence; working tree còn edits QA/card chưa release | **Chưa có release snapshot được nghiệm thu**; không deploy working tree hoặc main chỉ vì có backup PASS |
| Domain production sở hữu/DNS/TLS | URL đã ghi là ka-zhen.vercel.app/kazhen-api.onrender.com, dùng preview. Domain trong manifest cũ là blueprint | **Chưa kiểm chứng** domain production; không dùng domain mẫu hoặc tự mua |
| Clerk production/live keys/issuer/origins | P3-04 chỉ có development instance; chưa có evidence production xác minh cùng deployment | **Chưa kiểm chứng**; không dùng tài khoản dev làm học sinh production, không yêu cầu gửi secrets qua chat |
| Database/permissions/data production | P3-04 runtime là kazhen_dev/preview; kazhen_prod trong blueprint không chứng minh API đang dùng nguồn production | **Chưa kiểm chứng** namespace/kết nối/quyền và tài khoản/học liệu thật production |
| Additive migration/indexes | Schema V2 khai báo unique class/week/year và challenge/user, nhưng `autoIndex: false`. Foundation bootstrap chỉ gọi createIndexes cho FOUNDATION_MODELS, không có WeeklyChallenge/ChallengeAttempt. Restore preview P3-03 chỉ ghi `_id_` cho hai collection V2 | **Chưa kiểm chứng** migration/indexes trên DB phục vụ/production. Không suy schema declaration hoặc fixture unique PASS thành index production đã tồn tại |
| Tier/quota/budget | render.prod.yaml ghi plan starter và autoDeploy, là blueprint; evidence runtime mới ghi Render Free. P3-04 không chứng minh quota/tier production, không có phê duyệt nâng tier | **Chưa kiểm chứng**; cấu hình file không chứng minh resource hoặc trả phí đã được kích hoạt |
| Email delivery | Plan 8A dùng Clerk gửi auth ở development/preview, Resend chỉ thử tích hợp đến khi có domain xác minh | **Chưa kiểm chứng** signup/verification/recovery/inbox và quota trên production |
| Backup đúng nguồn production | backup.yml ghi SOURCE_DB_NAME kazhen_dev, scope preview-kazhen_dev. 7 artifact/restore/RPO/RTO P3-03 đều từ preview; GitHub lookup P3-04 trả 404 với phiên CLI đó | **Chưa kiểm chứng** artifact/retention/freshness/RPO/RTO production; không đổi secret nguồn preview hoặc workflow đang hoạt động để suy thành production |
| Rollback không mất bài nộp | Alias frontend đã rollback về f63d388 theo phê duyệt P3-03; auto-promote tạm ngăn tại thời điểm quan sát. Chưa có drill production so sánh attempts/XP/day/operation keys trước/sau | **Chưa kiểm chứng** rollback dữ liệu production; giữ evidence/điều kiện rollback hiện có |

Các nhận xét code/index là kiểm tra tĩnh working tree đã có, không phải assertion runtime mới. Không sửa bootstrap/schema hoặc chạy migration vì gate đầu vào còn chặn. Guard DB hiện yêu cầu `MONGODB_DB_NAME` riêng ở production và fixture chỉ cho namespace `kazhen_test_*` có opt-in; không dùng guard code để khẳng định môi trường live đã cấu hình đúng. Không chạy lại script P6 cũ để tạo tài khoản/nội dung hoặc coi PASS cũ là release V2.

[Artifact preflight](./V2-P4-01-preflight-evidence.json) ghi timestamp, HEAD, hash nguồn, inherited deployment IDs, trạng thái xác minh từng mục và validation. Provider state trong manifest là **evidence kế thừa có timestamp**, chưa đọc provider/runtime mới trong P4-01. Không suy readiness hoặc availability hiện thời từ quan sát cũ.

## AC matrix production cần thực thi khi đầu vào đạt

| AC | Phép thử production bắt buộc | Kết quả P4-01 hiện tại |
| --- | --- | --- |
| AC-01 | Đăng ký/login Google/email/username, liên kết cùng lịch sử, đăng xuất/recovery/email thật | **Chưa thực thi** |
| AC-02 | Join/pending/approved/leave/revoke, lớp khác/guest/student không vượt quyền teacher | **Chưa thực thi** |
| AC-03 | Soạn/upload/listen/preview/publish bài thật, draft/thiếu bị chặn; audio Range/seek/expiry/auth | **Chưa thực thi** |
| AC-04 | Vocab/read/listen/matching; first-answer/feedback, sửa sau feedback không tăng điểm, 17/20=85 | **Chưa thực thi** |
| AC-05 | Hai lượt luyện độc lập +10/+10 XP, retry lượt cũ +0, bỏ dở/nộp lỗi +0 | **Chưa thực thi** |
| AC-06 | Streak ngày Việt Nam/tuần/protection/boundary theo BR-03 | **Chưa thực thi** |
| AC-07 | Một đề/lớp/tuần, một lượt, khóa đề, sửa/lưu/reload/resume giữ clock, nộp đủ trước hạn +10 XP/streak một lần; incomplete/late/replay không tạo lượt/thưởng trùng | **Chưa thực thi** |
| AC-08 | Pending không score/rank/đáp án; công bố theo server, raw score/time, đồng hạng 1-1-3, current approved only, privacy và revoke đúng | **Chưa thực thi** |
| AC-09 | VI/EN/font/touch/keyboard/error/audio/form/game; browser/device hai major versions theo plan | **Chưa thực thi** |
| AC-10 | Persistence qua reload/thiết bị khác, lỗi mạng/retry không báo giả/nhân đôi/lộ dữ liệu | **Chưa thực thi** |
| 18A/15A/19A | Điều kiện tải/4G/warm và cold riêng; backup nguồn production, 7 bản/≤24h, restore namespace riêng, RPO≤24h/RTO≤4h và rollback giữ dữ liệu | **Chưa thực thi** |

Test/evidence preview của P3 không được đánh dấu PASS production trong bảng này. Không tạo tài khoản QA/học liệu vào production trước khi xác định nguồn và gate release.

## Thay đổi, validation và handoff

File thay đổi riêng ticket:

- `docs/kanban-v2.md`: chuyển riêng V2-P4-01 Backlog → Blocked, cập nhật tổng trạng thái 13 Done/3 Blocked/1 Backlog, đoạn Phase 4/evidence P4-01. Không đổi dependency, điều kiện Done, ticket khác hoặc exit gate Phase 3.
- `docs/validation/V2-P4-01-progress.md`: preflight, AC matrix chưa thực thi, blocker và handoff này.
- `docs/validation/V2-P4-01-preflight-evidence.json`: snapshot kết quả kiểm tra tĩnh và hash nguồn, không chứa secret/token/đáp án riêng.

Validation: đối chiếu dependency/gate JSON với board; đọc phần nguồn PRD/plan và code/config liên quan; kiểm JSON/liên kết/whitespace/hash nguồn; so trạng thái ticket khác và hash các edits/artifacts có trước để bảo toàn working tree. Kết quả cụ thể ghi trong artifact preflight. Không chạy tests/build/workload/backup/restore mới: chưa có release candidate và môi trường production đã xác nhận để các phép thử đó nghiệm thu ticket.

**Blocker:** Phase 3 chưa đạt; dependency P3-04 Blocked; chưa có accepted release snapshot và các đầu vào production trong bảng trên. Lệnh giao P4-01 không miễn điều kiện dependency/18A, không chọn domain/tier hoặc xác nhận secrets/DB production. Không có auto-review từ chối thao tác: chưa yêu cầu thao tác cloud vì điều kiện nguồn đã chặn phát hành.

**Bước tiếp theo:** khi evidence P3-04 cho phép phát hành và production inputs được xác nhận, agent tiếp tục riêng P4-01: cố định release revisions; xác minh domain/issuer/keys/CORS/DB/tier/quota; kiểm catalog/duplicates/index compatibility và backup nguồn production trước additive migration; deploy snapshot đã nghiệm thu; chạy AC matrix/tải/device trên nguồn đúng; restore namespace cách ly và drill rollback bảo toàn attempts/XP, lưu commit/deployment/run/artifact IDs. Không tự tắt rollback/promote, đổi tier, xóa dữ liệu hoặc chạy ticket dependency/P4-02 khi chưa được giao.

Nếu cần khắc phục P3-02/P3-04 phải được giao riêng; P4-01 hiện **Blocked**, P4-02 giữ **Backlog**. Agent sau đọc báo cáo và artifact này, rồi dependency mới nhất trước khi tiếp tục. Chỉ đánh dấu Done khi toàn bộ điều kiện của ticket trong board có evidence thật.
