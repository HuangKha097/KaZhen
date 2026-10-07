# V3-P0-02 / V3-P0-03 — Đóng theo ngoại lệ của user

Ngày 2026-10-05, Asia/Saigon. User yêu cầu trực tiếp: **“mấy cái này tiểu tiết quá cứ pass và done trước đi khi nào lỗi to back lại xem”**. Quyết định này thay yêu cầu trước đó phải đạt toàn bộ điều kiện mới đóng **hai ticket P0-02/P0-03**, trong phạm vi chấp nhận rủi ro/đóng công việc hiện tại.

Trạng thái board: **Done (user waiver)**. Đây là đóng theo ngoại lệ, không phải full acceptance. Các testcase đã đo hoặc được user xác nhận giữ PASS theo nguồn cũ; các mục chưa thực hiện ghi **Waived / chưa kiểm chứng**, không tạo test result hoặc giả lập user đã chọn policy. [Manifest ngoại lệ](./V3-P0-02-03-waiver-evidence.json) lưu nguồn, phạm vi và các giá trị còn mở.

| Ticket | Phần đã có | Phần được miễn khi đóng |
| --- | --- | --- |
| V3-P0-02 | WHAT A/B/C, D08 +10, PRD/plan/design/contract và traceability | D06 allowlist/numeric caps sản phẩm cuối; D07 binary storage/quota cuối; full lock contract từ các input này |
| V3-P0-03 | Provider/quota/privacy prototype với giới hạn; Preview HTTPS; iPhone microphone MP4 record/play/seek; unsupported/size guard; fallback audio/ảnh/mic-denied user xác nhận | Binary/trusted provider metadata iPhone; actual resource/background errors; phần đo và proposal limits/recovery còn thiếu |

Giữ [progress P0-02](./V3-P0-02-progress.md), [progress P0-03](./V3-P0-03-progress.md), raw/evidence trước ngoại lệ như lịch sử. Không sửa các JSON cũ thành PASS/Done. Model/network/user agent, MIME/codecs/checksum đã có nguồn nào giữ nguồn đó; không thêm binary, quota hoặc recovery success chưa đo.

D06/D07 chưa có giá trị cụ thể cuối. Ngoại lệ đóng ticket không chọn ngầm 5MiB/60s/2MiB/70MiB QA thành limits sản phẩm, không chọn GitHub artifact làm storage chính, không chứng minh backup full recovery. **Exit P0 cho triển khai vẫn chưa đạt** vì WHAT/HOW liên quan chưa khóa đủ. P1 và các ticket khác giữ trạng thái; chỉ bắt đầu ticket được giao và có input cần thiết. Không sửa BR/AC hoặc tự chọn provider/tier.

Mở lại ticket liên quan khi provider/codec/playback lỗi, ghi bị gián đoạn/mất dữ liệu, policy limits/quota/storage không đủ để triển khai hoặc recovery; bảo toàn evidence cũ và bổ sung nguyên nhân/số đo thay vì hồi tố PASS. Kiểm tra thiết bị/30 người/production/backup nghiệm thu ở phase sau và các blocker V2 giữ nguyên, không được miễn bởi quyết định này.

Lượt này chỉ cập nhật trạng thái/note/handoff và tham chiếu readiness tài liệu. Không code, chạy test/runtime mới, thêm dependency, tạo resource, commit/push/deploy. Validation: JSON, scope/rows của ticket khác, bảo toàn evidence trước ngoại lệ và links/diff check. Bước kế tiếp còn cần quyết định cụ thể D06/D07 trước implementation; user có thể giao hoàn thiện input hoặc mở lại ticket khi cần.
