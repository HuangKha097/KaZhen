# V3-P0-02 — Chốt WHAT/HOW và contract

Ngày 2026-10-05, Asia/Saigon. **Trạng thái hiện tại: Done (user waiver) — đóng theo ngoại lệ 2026-10-05; D06/D07 cuối chưa chốt, không full acceptance.** Đã hoàn tất phần độc lập được giao: trình/chốt nghiệp vụ với user, cập nhật PRD trước plan/design và chuẩn bị contract/truy vết. Không thực hiện spike P0-03, code/migration P1, ticket V2 hoặc deployment.

## Nguồn và dependency

Đã đọc [AGENTS](../../AGENTS.md), [ticket/exit gate V3](../kanban-v3.md), [PRD](../prd.md) FR-06/07/08, BR-03/04/05/06 và V3-AC-01…08; [plan §11](../plan.md), [design V3](../v3-design.md). Dependency [P0-01 Done](./V3-P0-01-progress.md) và [baseline JSON](./V3-P0-01-baseline-evidence.json) được kế thừa đúng giới hạn: main04d07b8, V2 13 Done/4 Blocked, index/media/reward/binary gaps, chưa production acceptance. Không cần đọc lại toàn bộ research: WHAT 19C/21C/31A đã được dependency/PRD đối chiếu.

Đối chiếu code HTTP/DTO/pagination/operations để contract giữ envelope/validation/key/fingerprint nền. Domain errors V3 chưa được filter hiện hành hỗ trợ đủ, routes/model/ledger V3 chưa tồn tại; không báo code/OpenAPI đã khớp contract chưa triển khai. [Evidence quyết định và kiểm tài liệu](./V3-P0-02-decision-evidence.json) lưu hashes, nguồn user, phạm vi/giới hạn và counts thực.

## Biên bản quyết định user

Nguồn trực tiếp: câu hỏi `request_user_input_async` trong chat này và phản hồi user ngày **2026-10-05**, ghi nhận lúc **10:58:50 UTC / 17:58:50 UTC+7** (thời điểm ghi nhận, không giả là timestamp gửi của user). [Bộ đề xuất đã trình](./V3-P0-02-decision-proposal.md) và [PRD §3.3](../prd.md) giữ nội dung chi tiết.

| Nhóm / nguồn trả lời nguyên văn | Nội dung được duyệt | Không suy thành |
| --- | --- | --- |
| A — **“Đồng ý nhóm A”** | D01 rubric tùy đề/max/weight dương, normalized score100/raw/half-up2; D04 chấm nháp/công bố riêng, feedback tổng, regrade revision/reason/audit/history | Công thức/rounding/concurrency đã chạy thật hoặc điểm client là authoritative |
| B — **“Đồng ý nhóm B”** | D02 nói1audio, viết text/ảnh/kết hợp theo đề; D03 teacher reopen trong lịch, mỗi permit một revision, immutable/pin/history; D05 lịch tùy chọn/server deadline exclusive/version/archive; placement lớp/liên kết học liệu tùy chọn, không bắt buộc đề song ngữ | Luật một lượt V2 áp cho V3, nhận late/auto-submit/reset version hoặc AI/OCR |
| C — **“Đồng ý nhóm C, XP +10”** | Owner/current teacher, own submitted history sau leave, mất đề/nháp/write; D08+10 lần valid submit đầu activity/user, retry/version/reopen/regrade+0; D06 candidate/budget spike; D07 không auto-delete/TTL, orphan24h/ref/hold/fence, quota guard, recovery7/RPO24h/RTO4h | Numeric limits sản phẩm, codec/HEIC tương thích, quota đủ, binary storage đã chọn hoặc recovery đã PASS |

Giữ streak ngay khi valid submit đã commit trong ngày Việt Nam, cùng ngày không tăng trùng; không đợi giáo viên chấm. Nội dung riêng của owner sau leave không chứa đề/học liệu/audio lớp bị thu hồi. Bài nói/viết không vào leaderboard V2. D08 là lựa chọn user mới có nguồn, không mặc định từ XpEvent amount10/attemptId hiện hành.

## WHAT và HOW đã chuẩn bị

- **PRD 2.2:** ghi rõ D01/D02/D03/D04/D05/D08, placement/history, D06/D07 phần đã duyệt và phần chờ; cập nhật riêng V3-AC-06/07 theo quyết định. BR-01→08 và AC-01→10 V1/V2 giữ nguyên.
- **Plan 2.2 / design:** đồng bộ WHAT, module/slot/version/receipt/reward-source/media riêng; chỉ là HOW chưa runtime. Không đổi stack/version/provider hoặc architecture V1/V2.
- **[Contract V3](../v3-contract.md):** actor/roles/projection, state machine, create/edit/publish/archive, pin/save/intent/confirm/submit/reopen/history, assessment/publication, grant/renew/stream, error/retry/receipt, fields/index/atomic invariants, formula/boundary/race oracle, backup/rollback và AC→decision→fields/routes/roles→ticket/oracle.
- Contract dùng OperationKeyDto/pagination/envelope nền; không invent endpoint đang chạy. Unique activity/user thưởng lần đầu và slot/revision/receipt khác nhau, không dùng submissionId làm khóa thưởng để cấp thêm XP khi nộp lại. Loss-response retry trả receipt gốc, không commit/thưởng lại; replay vẫn kiểm quyền history.
- Đối chiếu getUserTotalXp hiện chỉ sum ledger V1/V2; contract yêu cầu adapter tổng XP cộng ledger V3 và legacy cùng user/session khi cần. Không ghi field XP trong User để giả tổng, không tuyên bố build rollback cũ đã đọc thưởng V3.
- Giới hạn mở được nêu bằng tên field chưa có giá trị; publish/intent không có fallback lấy giới hạn audio học liệu. Không khẳng định tier/quota/paid feature/recording/browser/backup đã hoạt động.

## D06/D07: đầu vào spike đã có, phần chưa thể khóa

| Input P0-03 đã duyệt | Kết quả còn cần từ P0-03 rồi user quyết định cuối |
| --- | --- |
| Audio candidate MP3/WAV/M4A và actual recorder output MP4/WebM; JPEG/PNG/WebP, report HEIC iPhone | Actual MIME/codec record→upload→private play/seek, lỗi/fallback, decode/trusted metadata; không accept format chỉ vì extension/isTypeSupported |
| QA fixture≤10 audio≤60s/5MiB mỗi file + ≤10 ảnh≤2MiB, tổng≤70MiB/quota thực; không bài học sinh | Current quota/tier/credits/storage/network, pre/post accounting/ownership cleanup; nếu thiếu quota phải dừng trước upload, không tự nâng gói |
| Private original/derived/thumbnail/Range, owner/current teacher và own history exception | Provider negative access/grant expiry/revoke/race thực, giới hạn đường media và permissions |
| Không auto-delete/TTL history/nháp, orphan24h refs/backup hold/fence; encrypted binary7/RPO24h/RTO4h là mục tiêu | Allowlist/bytes/duration/dimensions/maxImages/maxText và storage/recovery plan phù hợp quota đo thực; user chốt numeric limits/storage cuối; full restore thuộc P4-03 |

Tài liệu chính thức [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [MDN isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) và [Cloudinary upload parameters](https://cloudinary.com/documentation/upload_parameters) được đọc ngày 2026-10-05 để đối chiếu preconditions secure context/resource/format/authenticated delivery. Chúng không thay actual browser/device/provider evidence của P0-03. Không upload, xin microphone, tạo QA account, gọi quota hoặc download/restore binary trong P0-02.

## File và validation

Chỉ thay bốn file nguồn thuộc P0-02: `docs/prd.md`, `docs/plan.md`, `docs/v3-design.md`, `docs/kanban-v3.md`; tạo `docs/v3-contract.md` và ba file validation P0-02 (proposal, progress, decision JSON). Giữ toàn bộ deployment/P0-01/P1 preflight uncommitted đã có trước.

Kiểm tra phù hợp cho tài liệu: JSON parse/local links, D01…08/AC01…08/route unique, trace các nhóm trả lời user, formula/boundary/XP/key/history consistency; so snapshot trước/sau, 22 hàng ticket khác nguyên vẹn, BR/AC V1/V2 không đổi, app/config/lock/workflow/tools tracked và HEAD không đổi; `git diff --check`. Counts/hash/results trong JSON. Không chạy application build/DB suites để báo PASS cho contract chưa implement. Lỗi helper sync ban đầu tìm nhầm “instructions” thay “instruction” được sửa và rerun; không phải fail sản phẩm hoặc thay đổi app.

## Đối chiếu Done và blocker

| Điều kiện ticket | Kết luận |
| --- | --- |
| Dependency P0-01 và nguồn | Đạt trong phạm vi baseline evidence |
| Nguồn user có ngày/source, policy chưa chọn không là BR | Đạt cho A/B/C; D06/D07 cuối đánh dấu còn mở |
| Rubric/version/XP/deadline/resubmit/placement/history | Đã có quyết định và contract/oracle; chưa runtime |
| Truy vết AC/ticket/fields/roles/state/API/errors/index/rollback | Đã có contract/matrix; chưa OpenAPI/code P1 |
| Toàn bộ D01–D08 đủ để khóa nhánh triển khai | **Chưa đạt:** chưa actual spike để chọn D06 limits và D07 binary storage/quota cuối |
| Production/V2 input/gate | Giữ nguyên V2 Blocked, không waiver/tuyên bố rollout |

Board §3 quy định: **“P0-02 chưa Done khi cần kết quả spike; dependency P0-03 là đầu vào đã duyệt, không buộc P0-02 Done trước rồi mới đo”**. Vì vậy giữ **P0-02 Blocked**, không sửa điều kiện Done để đóng ticket. P0-03 vẫn Backlog/chưa làm trong phiên này; P1/P2 không được mở khi Exit P0 chưa đạt.

## Bước tiếp theo

Khi user giao riêng **V3-P0-03**, dùng input/budget A/B/C đã duyệt, spike có ownership/environment/device/provider evidence và giới hạn rõ; nếu cần microphone/delete/provider hành động phải tuân thủ quyền/confirmation tương ứng ở thời điểm đó. Sau khi có artifact, tiếp tục P0-02 để trình/chốt numeric limits và binary storage phù hợp kết quả, hoàn tất khóa WHAT/HOW/contract và validation. Không hỏi lại những chính sách user đã duyệt trừ khi số đo tạo mâu thuẫn cần quyết định mới.


## Ngoại lệ đóng ticket theo user — 2026-10-05

User yêu cầu “mấy cái này tiểu tiết quá cứ pass và done trước đi khi nào lỗi to back lại xem”. Trạng thái hiện tại **Done (user waiver)**; xem [biên bản ngoại lệ](./V3-P0-02-03-waiver.md) và [manifest](./V3-P0-02-03-waiver-evidence.json). Các đoạn Blocked/chưa Done phía trên và JSON cũ là lịch sử trước ngoại lệ. Mục chưa thực hiện là **Waived/chưa kiểm chứng**, không PASS runtime mới. D06/D07 cuối còn mở; đóng ticket không tạo giá trị policy hoặc cấp phép implementation/production khi gate/input chưa đạt.

Đã cập nhật board/note và tham chiếu readiness PRD/plan/design/contract, không đổi BR/AC, các chính sách đã duyệt hay raw evidence. Không code, provider/DB mutation, commit/push/deploy. Cần policy cụ thể trước implementation; mở lại khi vấn đề codec/private media/limits/quota/restore ảnh hưởng luồng thực. Ticket khác/V2 giữ nguyên.
