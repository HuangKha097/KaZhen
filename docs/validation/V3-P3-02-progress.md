# V3-P3-02 — teacher grading và student feedback/history

Ngày 2026-10-07. **In Review**, triển khai trong yêu cầu người dùng rà soát luồng nộp nói/viết và giáo viên nhận/chấm bài.

UI có queue/phân trang, đúng submission revision và rubric snapshot, xem/nghe media bằng grant riêng, lưu chấm nháp/công bố, chấm lại có reason. Student history chỉ hiển thị published feedback/history, pending không giả score0. Có xử lý 409 giữ edits, retry publish dùng lại key khi mất response, chuỗi VI/EN và nút cảm ứng ở UI grading/history.

Nguồn: V3-AC-05/06/08, D01/D04; `docs/v3-contract.md`. Files, screenshots, validation và handoff: [audit/sửa lỗi](./V3-open-work-repair-progress.md).

Đã thao tác component thật trên browser với API/danh tính fixture; không gọi đây là nghiệm thu Clerk/deployment. Chưa Done: P3-01/Exit P2 còn In Review, chưa actual two-account app/device/EN/privacy matrix. Không hứa SLA/email hoặc mở release gate.
