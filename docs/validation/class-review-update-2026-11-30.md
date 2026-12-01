# Bản cập nhật ôn tập theo lớp ngày 30/11/2026

Bản này sẵn sàng để người dùng kiểm tra ở môi trường phát triển. Giai đoạn AI được xem xét sau khi người dùng duyệt luồng giao bài và nộp bài.

## Phạm vi đã làm

- Học viên mở **Lớp học → Vào lớp** để xem bài giáo viên giao. Có thể lọc theo **Nghe, Nói, Đọc hoặc Viết**. Nghe và Đọc dựa trên học liệu đã xuất bản có trắc nghiệm. Nói và Viết dùng luồng nộp riêng tư theo lớp.
- Giáo viên dùng **Bài Nghe & Đọc** để soạn bài và xem các lượt hoàn thành của học viên thuộc lớp mình quản lý. Kết quả dựa trên phiên bản bài đã làm. Màn **Bài nói & viết** nhận bài nộp và chấm rubric.
- Đề viết mới mặc định cho phép gõ chữ hoặc tải ảnh. Với đề cho phép cả hai, học viên chuyển giữa sổ viết và khung ảnh ngay trong bản nháp. In đậm, in nghiêng và gạch chân lưu cùng văn bản dưới dạng các khoảng ký tự Unicode. Bài cũ có văn bản thuần vẫn mở được.
- Nút và nhãn trạng thái dùng Lucide React. Linh vật lấy từ bộ ảnh trong `apps/web/app/mascot` và dùng chuỗi khung hình khi đang lưu bài soạn hoặc bài chấm. Chế độ giảm chuyển động hiển thị khung đầu.

## Kiểm chứng

- Kiểm thử backend dùng dữ liệu cách ly để xác nhận quyền lớp, phiên bản đề, kết quả giáo viên được phép xem, lưu định dạng, xử lý ảnh, bản ghi âm, nộp bài và rubric.
- Kiểm thử Chrome dùng dữ liệu mẫu và mic giả lập để đổi lớp, chọn kỹ năng, thu âm, nghe thử, thu lại, lưu định dạng, mở lại nháp và nộp bài viết.
- Cần người dùng kiểm tra bằng một tài khoản giáo viên và một tài khoản học viên có chung lớp. Quy trình kiểm tra gồm xuất bản đề, làm bài dưới vai trò học viên, rồi mở kết quả hoặc bài nộp dưới vai trò giáo viên. Thiết bị thật và media provider thật chưa kiểm chứng cho bản này.
