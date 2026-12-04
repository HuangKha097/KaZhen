# Kết quả kiểm thử luyện tập và tạo bài từ PDF

Ngày **2026-12-04**, giờ Việt Nam. Mã được kiểm trong workspace local trên nền `92bff5c` cùng các thay đổi luyện tập/PDF. [Hành vi sản phẩm](../prd.md#36-luyện-tập-và-tạo-bài-từ-pdf-trong-bản-làm-việc-hiện-tại) · [Thiết kế màn luyện](../design-guidelines.md#reader-và-luyện-tập)

## Kết quả cục bộ

| Phần kiểm tra | Kết quả | Dữ liệu và môi trường |
| --- | --- | --- |
| API và web | Build TypeScript API và kiểm kiểu web đạt. | Node 24.19.0 trong phiên kiểm tra; cấu hình repository vẫn pin Node 24.21.0. |
| API | **47/47 đạt** trong bốn file test về PDF, luyện tập, bài học và kết quả theo lớp. Kiểm tra đúng tệp nguồn, quyền giáo viên, quyền chủ lượt, lưu/tiếp tục lượt, chặn PDF sau khi mất quyền lớp và giữ điểm theo lần đầu. | HTTP NestJS cục bộ, đọc và render PDF thật của bộ test. Model, Cloudinary và dữ liệu quyền được giả lập trong bộ test. |
| Web API client | **1/1 đạt** cho phân trang lịch sử và đọc kết quả/tiến độ đã lưu. | HTTP response giả lập trên Node. |
| Năm dạng bài | Edge chạy qua trắc nghiệm, ghép từ, xếp câu, nghe phản xạ và lật thẻ. Kiểm tra chuỗi đúng/sai, thử lại, hoàn thành, giảm chuyển động và tiếp tục lượt. | Viewport giả lập 320, 390 và 1280 px. Dữ liệu và kết quả API dùng fixture. |
| PDF trên màn động viên | Mục ôn chỉ hiện khi có PDF lưu kèm. Thử hai tệp, lỗi tải, mở lại đúng file, quay về câu chưa trả lời và giữ hai câu đã nộp. Kiểm tra bàn phím, trạng thái lỗi và nút tiếp tục ở 320×568 px. | Edge, PDF kiểm thử và API giả lập. Luồng giáo viên cũng được kiểm khi giả lập lỗi lưu và lưu lại cùng hai tệp gốc. |
| Chuyển cảnh | Đã chụp giữa đoạn mờ đi, xác nhận mảng trắng sau ảnh trước khi sửa và màu nền khớp sau khi sửa. Cả hai lời nhắn tự chuyển sau khoảng 2,8 giây; màn có PDF chờ người học chọn. | Edge, ảnh chụp khung hình giữa hiệu ứng và kiểm thời gian trong browser. |

Chạy lại bộ kiểm API từ thư mục repository bằng runtime đã pin:

```powershell
pnpm --filter @kazhen/api build
node --test apps/api/test/pdf-review.test.mjs apps/api/test/practice-contract.test.mjs apps/api/test/lessons-contract.test.mjs apps/api/test/class-review-update.test.mjs
node --test apps/web/test/practice-api.test.mjs
pnpm --filter @kazhen/web typecheck
```

## AI thật và các mốc kỹ thuật trước đó

| Ngày | Điều đã quan sát |
| --- | --- |
| 2026-12-04 | AI Service chạy trong Docker với Qwen và PaddleOCR thật. PaddleOCR đọc ảnh tạo từ chữ mẫu. NestJS gọi qua mạng Compose và trả một câu có trích dẫn đúng trang sau khoảng **88 giây** với Qwen CPU. Đây là thử ở tầng service trên dữ liệu tổng hợp. |
| 2026-12-03 | Kiểm kiểu API/web và build web production bằng webpack đã đạt trong đợt tách AI Service. Phiên đó bị giới hạn loopback; bộ HTTP đã được chạy lại ngày 04/12 như bảng trên. |
| 2026-12-02 | Qwen thật tạo ba câu từ hai PDF mẫu tổng 121 trang sau **232 giây**, chia 2–1 theo tệp. Một phép thử riêng dùng OCR giả lập đo số trang cần OCR giảm từ 41 xuống 5 nhờ tận dụng lớp chữ gốc. |
| 2026-11-30 | Trên máy Windows 16 GB RAM chạy CPU, PDF mẫu có lớp chữ cho hai câu trong khoảng **42 giây**. Mẫu raster một trang cho hai câu trong khoảng **87 giây**, gồm OCR. |

Các thời gian trên thuộc từng máy và bộ mẫu. Chưa xác minh thời gian với PDF thật của lớp, đề dài và nhiều yêu cầu cùng lúc.

## Phần còn cần xác minh

- Lưu và phục vụ PDF nguồn với tài khoản Cloudinary thật, kể cả quyền sau khi thu hồi thành viên qua luồng trình duyệt đầy đủ.
- Luồng giáo viên đăng nhập Clerk thật, tạo và xuất bản bài, học sinh đăng nhập để luyện và mở lại PDF trên cùng bản triển khai.
- Thiết bị di động vật lý, tải đồng thời và bản phát hành mới trên hosting. Các chốt V2/V3 tiếp tục theo [board V2](../kanban-v2.md) và [board V3](../kanban-v3.md).
