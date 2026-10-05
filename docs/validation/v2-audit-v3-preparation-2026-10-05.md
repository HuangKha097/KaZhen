# Rà soát V2 và chuẩn bị V3 — 2026-10-05

Phạm vi người dùng giao: kiểm tra lại V2, cập nhật tài liệu, lập kế hoạch V3 dựa trên PRD/research/plan/kanban rồi push. Người dùng xác nhận V3 có bài nói ghi âm web hoặc upload, giáo viên chấm rubric và phản hồi. Các thiếu hụt thiết bị/30 người thật vẫn còn; không miễn gate hoặc tuyên bố V2 hoàn thành.

## 1. Kết luận và nguồn

[Board V2](../kanban-v2.md): **17 ticket, 13 Done, 4 Blocked**. Không đổi trạng thái ticket trong lần audit này. [Board V3](../kanban-v3.md): **23 ticket, 6 phase, tất cả Backlog**, chưa có ticket triển khai, migration hoặc deployment V3.

| Ticket / gate | Bằng chứng gần nhất | Còn thiếu / kết luận |
| --- | --- | --- |
| V2-P3-02 | [QA/handoff](./V2-P3-02-progress.md), [phân vị workload](./V2-P3-02-performance-v2p302_mutpnyhw_eb2351.json), [autosave/resume](./V2-P3-02-resume-ui-evidence.json) | Save p95 1532,39069 ms; first submit p95 4852,32935 ms vượt 1500 ms. `playing` audio, Web Vitals/cold, hai major browser versions và 30 browser/người trên 4G chưa đủ evidence. Chỉ có phản hồi iPhone tổng quát, chưa full matrix sau fix. **Blocked**. |
| V2-P3-03 | [Backup/restore preview](./V2-P3-03-progress.md), [7 retained artifacts](./V2-P3-03-final-retention-evidence.json) | Ticket **Done** theo drill preview `kazhen_dev`; không coi là production/binary Cloudinary/Clerk DR. Không gọi lại cloud/Actions để biến lịch sử thành verification hôm nay. |
| V2-P3-04 | [Gate review](./V2-P3-04-progress.md), [gate evidence](./V2-P3-04-gate-evidence.json) | Thiếu P3-02 và checklist production; **Blocked**. File review/preflight cũ giữ thời điểm và số trạng thái lịch sử, không thay kết luận hiện tại. |
| V2-P4-01 | [Production preflight](./V2-P4-01-progress.md) | Chưa có accepted production snapshot/QA, domain/Clerk live issuer/DB/index/tier/email/quota/recovery đủ. Nhãn hosting Production không chứng minh dữ liệu production; quan sát gần nhất vẫn `kazhen_dev`/Clerk development. **Blocked**. |
| V2-P4-02 | [Handoff](./V2-P4-02-progress.md), [cẩm nang](../teacher-operations-manual.md) | Đầu mối **giáo viên** theo điều chỉnh của người dùng; thiếu thực hành/xác nhận bàn giao và production gate. **Blocked**. |

Preview deployment/rollback được đối chiếu bằng evidence P3-04/P4-01 có timestamp, không khẳng định đã reverify live providers ngày audit. Không deploy, promote alias, bỏ rollback pause, sửa tier, restore DB hoặc tạo cohort QA trong lần này.

## 2. Kiểm tra local mới

Runtime thực dùng: **Node 24.19.0** từ bundled runtime, **pnpm 12.6.0**. Baseline plan là Node **24.21.0**; binary local `.tools/node.exe`/`.tools/pnpm.exe` trong báo cáo lịch sử hiện không còn, global Node là 26.7.0 nên không dùng cho checks. Kết quả dưới đây cùng major 24 nhưng không chứng minh exact patch production/baseline 24.21.0.

| Check | Kết quả mới | Giới hạn |
| --- | --- | --- |
| API build (`pnpm --filter @kazhen/api build`) | PASS, exit 0 | Compile local worktree, không deploy |
| API typecheck | PASS, exit 0 | `tsc --noEmit` |
| Web typecheck | PASS, exit 0 | 35 icon assets verified, route typegen + tsc |
| Web production build | PASS, exit 0 | Next.js build local; không production QA |
| 5 pure web test files | **17 PASS / 0 FAIL**, exit 0 | Autosave/submission/challenges/practice/audio coordinator; không device thật |
| 20 API mock/localhost suites | **220 PASS / 2 FAIL / 0 SKIP**, exit 1 | 222 test entries gồm subtest và parent; một privacy subtest và parent fail do fixture tuần cố định. Không toàn bộ PASS. |
| Challenge suite chẩn đoán với clock cố định tuần 40 | **14 PASS / 0 FAIL**, exit 0 | Chỉ chẩn đoán fixture, không thay kết quả fail chạy theo thời gian hiện tại |

Privacy subtest trong `apps/api/test/challenges-contract.test.mjs:656` tạo đề cố định tuần 40/2026 rồi gọi `/current`. Ngày thực 2026-10-05 thuộc tuần 41 nên `/current` trả null; assertion yêu cầu data thất bại. Cố định clock chẩn đoán tại `2026-10-02T12:00:00Z` khiến suite đạt 14/14. **Test cần được sửa clock/fixture có chủ đích trong phạm vi code được giao**, không đổi behavior API để cho đề tuần cũ thành current. Không sửa code/test trong lượt cập nhật tài liệu này.

Giữ nguyên cả lỗi khởi chạy chẩn đoán đầu tiên: Date mock không giữ tên constructor khiến Mongoose schema reject; đã sửa **helper tạm ngoài source app**, lần chẩn đoán cuối đạt. Các lệnh khởi đầu gọi binary `.tools` vắng mặt không thực thi check; không tính là PASS. Log local ở `.tools/v2-v3-*.log` bị gitignore; counts/command/status/hash trong [audit JSON](./v2-audit-v3-preparation-2026-10-05.json). Không chạy glob toàn bộ tests: `*-db`, class-permissions/cloud/backup workflows không thuộc audit mock này.

Không thêm test mới để kiểm tra tài liệu; các test trên là regression đã có. Local mock/build không thay Atlas live indexes/races, 30 người/browser, 4G, audio `playing`, Web Vitals hoặc production acceptance.

## 3. Khoảng trống V3 và kế hoạch

Code hiện có chưa có Assignment/Submission/Assessment/rubric/MediaRecorder/getUserMedia bài mở. Activity chỉ quiz/matching với correctAnswer, không nên tự mở rộng scoring tự chấm để chứa bài mở. Module, schema và API trong [v3-design](../v3-design.md) đều **đề xuất**, chưa được triển khai.

Media học liệu upload teacher-only, scope `class` cho approved classmates đọc; không phù hợp bài riêng. Cleanup hiện chỉ hiểu refs học liệu/challenge, chưa bảo vệ bài nộp V3. Thiết kế phải có media purpose/quyền owner + giáo viên được phép, private original/derived/thumbnail, trusted metadata, intent/confirm, reference/delete guards và backup binary. Không chỉ thêm nút ghi âm vào upload học liệu.

Daily activity/streak hiện có có thể tái dùng sau transaction valid submit; XP schema chỉ practice/challenge và default 10 không phải luật XP bài mở. V3-D08 chưa chốt. Chấm/regrade không tự ghi hoạt động/thưởng lại; bài mở không vào leaderboard.

Index foundation bootstrap chỉ tạo 7 foundation models; autoIndex false ở một số schema không phải global. V2/V3 cần catalog và migration thực, không coi schema declaration thành index đã phục vụ. Không chạy syncIndexes hoặc migrate trong audit.

| Phase V3 | Số ticket | Nội dung |
| --- | --- | --- |
| P0 | 3 | Baseline, chốt V3-D01 → D08, spike recording/private media |
| P1 | 4 | Schema/index/contract, quyền, upload riêng và orphan/quota |
| P2 | 5 | Giao bài/version, draft/resume, nói, viết, submit/streak |
| P3 | 3 | Chấm rubric/server score, phản hồi/lịch sử, privacy/race |
| P4 | 4 | Regression, device/tải, backup binary, review preview |
| P5 | 4 | Production preflight/deploy/DR/bàn giao giáo viên |

PRD thêm FR-06/07/08 dự kiến V3 và V3-AC-01 → 08 dự thảo; BR-01 → 08 và AC V1/V2 giữ nguyên. D01 rubric; D02 nội dung hợp lệ; D03 nộp lại; D04 sửa điểm/công bố; D05 lịch; D06 giới hạn media; D07 retention/quota/backup; D08 XP còn mở, không chọn ngầm. Plan sửa hai mô tả deadline về `now < deadline` theo PRD/code, chú thích stale baseline/backup; không thay luật nghiệp vụ.

## 4. Phạm vi xuất bản và bước tiếp theo

Push **tài liệu/evidence** lên nhánh `codex/v2-audit-v3-plan`, không merge/deploy hoặc đưa dirty application code/tests/tools vào commit. Audit local phản ánh worktree có sửa đổi chưa commit, khác bản app trong nhánh tài liệu; evidence lịch sử có commit/hash/env riêng. Không tuyên bố checkout nhánh tài liệu có đầy đủ bản sửa app đã kiểm tra.

Nguồn push gồm AGENTS/README, PRD/plan/research, board V2/V3, thiết kế V3, cẩm nang và validation V2 phụ thuộc. Báo cáo không lưu password/token/secret; fixture evidence dùng tài khoản QA development, không phải dữ liệu học sinh thật. Tool runner chưa publish được ghi là đường dẫn local. Giữ nguyên toàn bộ code/tests đang sửa trong workspace.

V2 cần QA thật/hiệu năng đạt và nguồn production, backup đúng nguồn, giáo viên thực hành để đóng 4 ticket. Khi được giao V3-P0-01 có thể rà soát baseline; tiếp theo chốt D01 → D08 với người dùng và spike trước code phụ thuộc. **Không tự bắt đầu ticket V3 sau khi push tài liệu.**
