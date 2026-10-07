# V3-P3-03 — Privacy/race/history integration

Ngày: 2026-10-05, giờ Việt Nam. **Blocked; chưa Done.** Người dùng giao chính xác `V3-P3-03`; không thay bằng P0-03. Baseline Git `04d07b8a34d63365307e1d6262d5d9647edd55d9`; workspace có tài liệu chưa commit từ các lượt trước, được giữ nguyên.

## Nguồn và dependency

[AGENTS](../../AGENTS.md) yêu cầu chỉ làm ticket được giao sau khi đạt dependency. [Board §6](../kanban-v3.md) yêu cầu P3-01/02 và exit phase trước. Cả **V3-P3-01 và V3-P3-02 đang Backlog**, chưa có file validation của hai dependency; **Exit P2 chưa đạt**. Không có đầu vào runtime để kiểm thử tích hợp submit → assessment → publication → history.

Nguồn WHAT: [PRD §3.3/7.3](../prd.md), V3-AC-04/06/07, BR-03/04/06. Nguồn HOW: [plan §11](../plan.md), [design](../v3-design.md), [contract §2/3/7/8](../v3-contract.md). [Quyết định P0-02](./V3-P0-02-progress.md) đã duyệt nhóm A/B/C và XP +10; không coi tất cả D01–08 chưa duyệt. D06 limits sản phẩm và D07 binary storage/quota cuối vẫn thiếu spike/quyết định cuối. [Preflight P1-03](./V3-P1-03-progress.md) là bằng chứng thiếu đầu vào ở thời điểm đó, không là kết quả private media V3.

## Đã làm và giới hạn bằng chứng

Đối chiếu dependency, policy quyền/history/immutable/reward đã duyệt và source hiện tại. `apps/api/src/app.module.ts` đăng ký module V1/V2, chưa đăng ký Assignment/Submission/Assessment. Quét TS/TSX ở API source và web không thấy các tên route/model/recorder V3 đã đề xuất; kết quả này kết hợp inventory module/controller xác nhận chưa có đầu vào tích hợp, không chứng minh privacy runtime đạt.

`auth/ownership.guard.ts` có teacher override theo role; riêng override này không đủ chứng minh teacher quản lý đúng lớp của bài nộp. `media/media.service.ts` hiện có quyền audio học liệu/class, recheck stream và no-store; cleanup references học liệu/activity/challenge. Các thành phần đó chưa có reference riêng của submission/history V3. XP schema hiện có practice/challenge completion, repository tính tổng ledger nền; chưa có ledger V3 activity/user. Đây là khoảng trống cho dependency triển khai, không phải lỗi bảo mật đã khai thác trong V3 hoặc lý do sửa V1/V2 trong ticket này.

Không gọi route chưa tồn tại rồi coi HTTP 404 là negative privacy PASS. Không tạo tài khoản, fixture, grant/upload, truy vấn hoặc ghi DB/provider, cleanup, migration, build/app tests, commit/push/deploy. Chưa có dữ liệu bài nộp/chấm V3 thật để chạy các assertions dưới đây.

## Ma trận cần thực thi khi dependency đạt

Toàn bộ hàng sau là **Chưa chạy / Chưa kiểm chứng**. Mỗi lần chạy cần commit/environment/actor roles hiện hành, fixture ownership, request/status/headers, ground truth DB và provider/checksum trước/sau, log đã lọc secret, cleanup an toàn và giới hạn thực. Không dùng mock hoặc chỉ HTTP 200 thay race Atlas/provider.

| Nhóm / AC | Thao tác cần kiểm | Oracle theo policy đã duyệt |
| --- | --- | --- |
| Actor/object lookup — AC06 | Owner, teacher đúng lớp, guest, approved classmate, pending/rejected, lớp khác, teacher khác; đoán ID và pagination/count | Owner/current teacher đọc submitted; classmate dù approved không đọc bài/media/điểm. Private lookup trái quyền và nonexistent cùng 404; no-session 401; class action trái quyền 403 theo contract. Không lộ nội dung/identity/count bài khác. |
| Leave/revoke/history — AC04/06 | Chủ bài trước/sau leave/revoke; draft-only asset và asset gắn submitted revision; giáo viên chấm bài người đã rời lớp | Chủ bài giữ own submitted content/media và điểm/feedback đã công bố; mất đề/học liệu/nháp/write lớp. Teacher hiện quản lý lớp vẫn chấm submitted. History projection không chứa instructions/linked lesson/audio của lớp hoặc assessment nháp. |
| Role/ownership/grant race — AC06 | Đổi teacher role/class owner, revoke membership đồng thời read/grant/renew/stream/Range; phát lại grant cũ sau thay đổi | Teacher mất quyền không đọc/chấm/công bố. Mỗi request/Range recheck actor/reference/purpose hiện hành; draft grant không được mở bởi ngoại lệ own submitted history. Record commit ordering/fence để xác định request hợp lệ trước và sau thay đổi, không giả thu hồi bytes đã tải hợp lệ. |
| Original/derived/cache/logs — AC06 | Direct original/derived/thumbnail, Range/HEAD, gọi gateway với actor khác; kiểm private JSON/binary/cache và log | Provider actual original/derived/thumbnail không public; vé bound actor/asset/reference/purpose; no-store theo contract; DTO/log không token/grant/signed URL/provider ID/Clerk ID/email/nội dung riêng. Thu evidence actual provider, không dựa tên authenticated hoặc bytes audio V1. |
| Immutable/regrade/publication — AC04/06 | Chấm nháp/công bố, tạo regrade có lý do, concurrent assess/publish, reopen/resubmit/retry, xem old/current revisions | Submission bytes/content/rubric snapshot/hash cũ không đổi; published assessment bất biến, giữ actor/time/reason/audit, pointer không lùi. Nháp điểm không lộ; bản công bố cũ giữ đến bản mới công bố. New submitted revision pending, không gắn điểm cũ cho revision mới. |
| Reward/history invariants — AC07 | Đo riêng first valid submit, retry, reopen/resubmit, new version cùng activity, assess/regrade/publish; đo ngày VN và reward nền | First committed valid submit: đúng một +10 XP mỗi activity/user và day ngay; cùng ngày không thêm day. Retry không thêm record/reward; resubmit hợp lệ có thể ghi day mới nhưng không thêm XP. Assess/regrade/publish: delta XP=0, day/streak/submitted content không đổi. Tổng XP UI/API phải bao gồm ledger V3; V1/V2 records/rewards giữ nguyên. |

## Đối chiếu Done

| Điều kiện P3-03 | Trạng thái |
| --- | --- |
| P3-01/02 có backend/UI và validation; Exit P2 | **Thiếu** |
| Negative probes và race Atlas/provider thật | **Chưa chạy** |
| Classmate/ID guessing/direct original/derived/cache/log | **Chưa kiểm chứng V3** |
| History sau leave và teacher quyền hiện hành | Policy đã duyệt; **chưa kiểm chứng runtime** |
| Regrade giữ submitted content/streak/XP, immutable/audit | Oracle đã đối chiếu; **chưa kiểm chứng runtime** |

## File, validation và handoff

File thuộc lượt này: `docs/kanban-v3.md`, progress này và [preflight JSON](./V3-P3-03-preflight-evidence.json). Helper/snapshot kiểm tra ở `tmp/` bị Git ignore. Chỉ row P3-03 đổi trạng thái; cập nhật tổng board 17 Backlog/5 Blocked/1 Done. JSON ghi hash/source inventory và kết quả kiểm tra tài liệu, không có acceptance PASS runtime.

Validation phù hợp: JSON parse, local links, 23 ticket duy nhất, 22 row khác giữ nguyên, so SHA-256 toàn bộ file có trước (ngoại trừ board được phép đổi), source app/config/lock/workflow giữ nguyên và `git diff --check`. Không chạy application tests cho tài liệu preflight. Không có fixture/resource mới nên không có cleanup provider/DB.

Blocker trực tiếp: P3-01/02 Backlog và Exit P2 chưa đạt. Chuỗi đầu vào cần hoàn tất khi từng ticket được giao riêng: P0-03 spike → P0-02 chốt D06/D07 → Exit P0 → các gate P1/P2 → P3-01 → P3-02. Không tự thực hiện chuỗi này trong P3-03.

Khi dependency có evidence đạt, đọc lại nguồn/contract/validation mới rồi tiếp tục đúng P3-03 với ma trận actual Atlas/provider. Chỉ Done sau khi toàn bộ điều kiện ticket đạt; thiếu thiết bị/30 người của V2 không được miễn gate V2 hoặc biến kết quả preflight này thành nghiệm thu V3.
