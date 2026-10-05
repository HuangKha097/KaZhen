# V2-P4-02 — Hướng dẫn thi đua và nghiệm thu V2

Ngày cập nhật: **2026-10-05**, Asia/Saigon. **Trạng thái: Blocked — chưa Done.**

Đã chuẩn bị phần tài liệu có thể thực hiện độc lập trong ticket: bổ sung cẩm nang V2, điều hướng docs, checklist thực hành và phân công người nhận. Dependency V2-P4-01 đang Blocked nên chưa có nghiệm thu production/backup hoặc buổi giáo viên thực hiện theo hướng dẫn; không ký nhận hay tuyên bố exit gate V2 đạt.

## Nguồn và phạm vi

- [AGENTS](../../AGENTS.md); [ticket chính thức](../kanban-v2.md) V2-P4-02; [PRD](../prd.md) FR-11/14, BR-02/04/07/08, AC-07/08 và regression V1.
- [Plan](../plan.md) §7.2–7.5/10.8/10.9; [cẩm nang và ma trận vận hành V1](../teacher-operations-manual.md), [biên bản V1 P6-03](./P6-03-progress.md).
- Dependency [P4-01 progress](./V2-P4-01-progress.md) và [preflight](./V2-P4-01-preflight-evidence.json): Blocked, production AC-01 → AC-10 chưa thực thi; chưa có accepted release snapshot/domain/live keys/DB/index/tier/email/production-source backup và rollback được xác minh.
- [Gate P3-04](./V2-P3-04-gate-evidence.json), [review](./V2-P3-04-progress.md), [backup runbook P3-03](./V2-P3-03-progress.md): kế thừa đúng scope preview, không suy thành production.
- Đối chiếu code read-only: navigation/learning shell, teacher/student challenges, leaderboard, audio UI, challenge errors, media verifier và runner restore.

Không thay PRD/plan/BR/AC, application code/test/workflow/provider/keys hoặc trạng thái dependency. Không phát hành, chạy workload/restore/migration, tạo tài khoản/nội dung production hay gửi tài liệu/email cho người khác. Phân công trong báo cáo không là một thao tác cấp role hoặc quyền cloud.

## Phần hướng dẫn đã bổ sung

| Nội dung của ticket | Vị trí cẩm nang | Kết quả review |
| --- | --- | --- |
| Soạn đề riêng, cùng lớp/tuần, lịch VN, lưu/xem trước/publish | §8.1/8.2 | Có bước/nút theo UI hiện có, checklist dữ liệu/lịch/audio và xử lý lỗi |
| Khóa sau start, một lượt, sửa/lưu/resume, nộp/mất mạng/deadline | §8.3 | Phân biệt saved/server receipt và lựa chọn chưa lưu; giữ cùng lượt/clock, retry không thưởng trùng, đúng/sau hạn không nộp mới |
| Công bố/score raw/time/đồng hạng/privacy/membership | §8.4 | Pending không score/answer; 1-1-3, approved hiện tại, revoke không xóa XP hợp lệ |
| Hỗ trợ lỗi/tài khoản/audio/UI | §8.5 | Cách xử lý và nội dung báo lỗi, không thu password/OTP/token/vé/đáp án riêng |
| Backup/restore và ranh giới dịch vụ | §6 | Nguồn preview thực, 7 successful snapshots/freshness/RPO/RTO, restore chỉ namespace rỗng cách ly, binary Cloudinary/identity Clerk ngoài dump Atlas |
| Phân công/checklist ký nhận | §9 | Đầu mối giáo viên do người dùng chỉ định; mọi ô thực hành production chưa ký nhận |
| Điều hướng/trạng thái tài liệu | README, kanban V2, đầu cẩm nang | Có liên kết hướng dẫn/evidence, ghi rõ chưa nghiệm thu production/không Done |

Sửa hai diễn đạt XP cũ trong chính cẩm nang để khớp BR-02 đã khóa: mỗi lượt luyện mới hoàn thành +10 XP kể cả luyện lại; retry cùng lượt +0. Không thay nghiệp vụ V1. Thay chỉ dẫn restore trực tiếp `kazhen_prod` bằng runner cách ly hiện hành; không tuyên bố có artifact production hoặc RTO production từ bản preview.

Sai lệch nhãn audio được ghi trong §8.1: UI ghi “Cloudinary Audio Public ID”, payload/verifyChallengeAudio dùng Asset ID của app, phải là audio ready/private/đúng lớp/owner. Hướng dẫn lấy nút “Sao chép ID” từ Audio; không sửa UI ngoài ticket docs hoặc biến mismatch thành test runtime mới.

## Xác nhận người nhận và biên bản bàn giao

Người dùng trả lời câu hỏi phân công năm nhóm “admin”, sau đó chỉ đạo **“đổi lại giáo viên đi”**. Chỉ đạo sau cùng được áp dụng: **giáo viên** là đầu mối nhận cẩm nang/phụ trách học liệu, lớp học, hỗ trợ tài khoản, quota và backup/restore V2. Vai trò phối hợp kỹ thuật theo quyền dịch vụ, không tạo role mới trong ứng dụng.

| Mục biên bản | Trạng thái |
| --- | --- |
| Chỉ định đầu mối/năm nhóm vận hành | **Đã xác nhận vai trò giáo viên** qua chỉ đạo người dùng ngày 2026-10-05 |
| Cẩm nang/checklist chuẩn bị để review | **Đã có bản bổ sung V2** trong repository |
| Người nhận tự thực hiện từ authoring đến submit/publication/revoke theo hướng dẫn | **Chưa thực hiện/xác nhận** |
| Release/môi trường/tài khoản/học liệu production dùng khi bàn giao | **Chưa kiểm chứng**, P4-01 Blocked |
| QA AC-07/08, regression V1, load/device/cold production | **Chưa thực hiện**, không dùng PASS preview thay thế |
| Artifact/retention/freshness/restore/rollback đúng nguồn production | **Chưa kiểm chứng** |
| Ký nhận hoàn thành bàn giao/ngày nghiệm thu V2 | **Chưa có**; ngày 2026-10-05 là ngày chuẩn bị tài liệu, không phải ngày nghiệm thu |

## Kết luận AC và exit gate

P3-04 có kết quả regression/race/time/privacy/AC-07/08 trong phạm vi test/Atlas/preview đã lưu; audio HTTP và autosave/resume sau sửa có evidence. Preview gate vẫn chưa đạt: save p95 1532,39ms/chấm 4852,33ms vượt 1500ms, device/hai majors/30 browser/4G/playing/Web Vitals/cold còn thiếu. P3-03 Done chứng minh backup/restore **kazhen_dev**, không nguồn production.

P4-01 preflight ghi tất cả AC production **NOT_EXECUTED**. P4-02 kế thừa kết luận này, chưa có quan sát giáo viên tự thực hành, không biến checklist/ảnh mock/phân công thành AC PASS. Dependency P4-01 chưa Done, blocker phát hành chưa hết, production/backup chưa đúng nguồn có evidence: **P4-02 Blocked; exit gate Phase 4/V2 chưa đạt**.

## File thay đổi và validation

- `docs/teacher-operations-manual.md`: thêm §8/9, nhãn trạng thái đầu tài liệu; chỉnh XP/backup/restore liên quan trực tiếp hướng dẫn V2. Ma trận V1 và biên bản V1 lịch sử không bị thay trạng thái.
- `README.md`: điều hướng cẩm nang/checklist/handoff và giới hạn release; làm rõ runner backup được track, runtime local vẫn ignore.
- `docs/kanban-v2.md`: chuyển riêng P4-02 Backlog → Blocked; tổng 13 Done/4 Blocked, đoạn Phase 4 và evidence P4-02. Không đổi điều kiện Done/nguồn BR hoặc ticket khác.
- `docs/validation/V2-P4-02-progress.md` và `V2-P4-02-handoff-evidence.json`: biên bản chuẩn bị/owner confirmation/evidence/handoff này.

Validation của thay đổi docs: đối chiếu nhãn/navigations/luật/error/restore guard với code và nguồn; kiểm Markdown links/anchors, JSON, nguồn SHA-256, trạng thái board và git diff --check; so hash edits/artifacts có trước để bảo toàn working tree. [Artifact handoff](./V2-P4-02-handoff-evidence.json) ghi kết quả/số lượng thực. Không chạy lại application tests/build hoặc QA production vì đây là tài liệu, chưa có release/môi trường đạt dependency để nghiệm thu.

## Blocker và bước tiếp theo

1. Dependency **P4-01 Blocked** bởi P3-04/Phase 3 và đầu vào production chưa đủ. Không làm thay P3-02/P3-04/P4-01 trong P4-02; chỉ giao riêng mới xử lý dependency.
2. Khi P4-01 đạt đúng nguồn, giáo viên nhận tài liệu, tự thực hành các ô §9 với tài khoản/học liệu production, ghi ngày/commit/môi trường/evidence/mục đạt/lỗi; xác nhận hiểu hỗ trợ và trách nhiệm năm nhóm. Phân công đã có, không hỏi lại chỉ định vai trò nếu chưa thay đổi.
3. Review kết quả AC-07/08/regression/backup/rollback từ dependency mới, sửa hướng dẫn nếu UI release khác bản hiện nay. Chỉ khi giáo viên làm được, không còn blocker phát hành và production/backup có evidence đúng mới đánh dấu P4-02 Done/exit gate V2 đạt với ngày thật.

Agent tiếp theo đọc handoff/artifact này, cẩm nang và dependency mới nhất trước khi tiếp tục. Giữ toàn bộ code/QA/card edits có trước; không bắt đầu phiên bản/ticket tiếp theo hoặc thay provider/tier/secret.
