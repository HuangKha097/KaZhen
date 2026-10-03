# Bảo trì V1: giao diện luyện tập theo Figma

## Thiết kế tham chiếu

- File Figma KaZhen `1Ync5QPYX2wkSZLKT7hKiD`, frame `9:381` (trắc nghiệm toàn màn hình) và `9:5` (ghép thẻ Hanzi toàn màn hình).
- Ảnh chụp và design context được lấy trực tiếp từ hai frame trên ngày 2026-10-02.

## Phạm vi đã cập nhật

- `/practice` dùng màn hình tập trung, không dùng header/footer của trang học.
- Trắc nghiệm: header điểm và tiến độ từng câu; vùng câu hỏi và lựa chọn A–D (phím số 1–4 hoặc chữ A–D); sidebar phản hồi/ghi nhớ; thanh điều hướng cuối màn hình. Giữ phản hồi tức thì, retry học tập và kết quả theo BR-01.
- Ghép cặp: header điểm và tiến độ từng cặp; bảng Hanzi/nghĩa hai cột; trạng thái chưa ghép/đang chọn/đúng/sai; sidebar từ vựng và phản hồi; chọn hai thẻ rồi xác nhận bằng nút hoặc Enter. Cặp sai lần đầu vẫn ghép lại được để hoàn thành, điểm không đổi.
- Badge streak lấy từ API tiến độ học sinh nếu có thể tải; lỗi tải badge không chặn bài luyện. Giải thích và đáp án trong sidebar lấy từ phản hồi API sau khi có lựa chọn đầu tiên.
- Các icon sử dụng được lưu cục bộ trong `apps/web/public/figma/practice/` từ asset SVG của hai frame.
- Trên màn hình hẹp, bảng/sidebars xếp dọc. Nội dung phân tích, âm thanh và nghĩa chỉ hiện khi API có dữ liệu và khi phù hợp với trạng thái đã chấm; không dùng nội dung mẫu của Figma làm dữ liệu thật.
- `docs/prd.md` §4.1 và `docs/plan.md` §2.2 được cập nhật ở phần luồng và UI; không đổi FR/BR/AC.

## Kiểm tra

- `pnpm --filter @kazhen/web typecheck`: đạt.
- `pnpm --filter @kazhen/web build`: đạt, route `/practice` được tạo.
- `git diff --check` cho các file thuộc thay đổi UI và tài liệu: đạt. 12 SVG cục bộ có dữ liệu.
- Trình duyệt mở `http://localhost:3000/practice?activityId=activity-test&lessonId=lesson-test`: đạt ở trạng thái khách, màn hình tập trung hiện yêu cầu đăng nhập và không có header/footer trang học.
- Chưa kiểm chứng trực quan bằng phiên học sinh có dữ liệu thật cho trạng thái câu chưa làm/đã chấm, ghép đúng/sai, tải lại lượt và màn hình hẹp.
