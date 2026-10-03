# Bỏ nút luyện tập trùng và thuật ngữ chấm — 2026-10-03

Yêu cầu trực tiếp: xóa nút luyện tập trùng, bỏ icon viết tay, bỏ icon cạnh Tiến độ câu hỏi, sửa “0 đơn vị” khó hiểu.

- Reader giữ CTA của từng activity card, bỏ toàn nhóm CTA cuối lặp firstQuiz/firstMatching hoặc đăng nhập. Archived vẫn không có CTA mở lượt mới và có thông báo văn bản; empty vẫn có trạng thái riêng. Bỏ emoji viết tay trên CTA quiz, bỏ mã BR/FR trong mô tả cho người học.
- Quiz bỏ icon progress cạnh nhãn Tiến độ câu hỏi, giữ bộ đếm/progressbar. Feedback/tổng kết quiz dùng “Chính xác/Chưa chính xác”, “Đúng/Sai”; matching dùng “Lần đầu đúng/sai”, bỏ +1/0 đơn vị ở cả VI/EN.
- BR-01 định nghĩa đơn vị chấm (câu/cặp đúng đóng góp1, sai0), điểm=100×số đúng/tổng. Đây là chỉnh copy, không đổi count, score/scoreFormatted, API, lưu đáp án đầu hoặc quyền. Không đổi PRD/board.

Build production có TypeScript và diff check thành công. Chrome QA dùng lesson/student và lượt completed có sẵn, không tạo/nộp lượt mới hoặc thay điểm: reader desktop/mobile chỉ1 link practice cho1 activity, footer0 link, không emoji viết tay, không tràn ngang. Quiz completed không còn “đơn vị”; review câu sai hiện “Chưa chính xác”, progress “Tiến độ câu hỏi: 1/1”,0 icon phụ, không tràn ngang. Matching đã sửa copy ở source nhưng chưa kiểm tra runtime lần này.

[JSON](./practice-actions-copy-2026-10-03.json), [reader desktop](./practice-single-action-1280.png), [reader mobile](./practice-single-action-320.png), [quiz feedback](./practice-clean-feedback-1280.png). Chưa kiểm tra thiết bị thật/browser khác/deployment.
