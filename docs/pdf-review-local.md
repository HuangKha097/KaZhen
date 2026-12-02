# Tạo bài ôn từ PDF bằng AI local

Giáo viên mở **Bài Nghe & Đọc → Tạo bài ôn từ PDF**. Sau khi đặt tên và chọn phạm vi cho bài, hãy tải PDF, chọn số câu và phạm vi trang. Trong bản nháp đã có, nút này nằm ở **Hoạt động & Câu hỏi luyện tập**.

Giáo viên có thể nhập yêu cầu về trình độ hoặc dạng câu. AI dùng PDF làm nguồn, soạn câu hỏi mới có đủ ngữ cảnh rồi giải lại từng nhóm trong một lượt riêng không thấy đáp án dự kiến. Hệ thống chỉ giữ câu có nguồn đối chiếu và có đáp án trùng giữa hai lượt. Trích đoạn bằng chứng nằm trong màn duyệt. Đoạn đọc bổ sung do AI viết lại và có thể sửa hoặc bỏ. Nhật ký hiển thị mốc đọc chữ, đọc hình, soạn đề, kiểm đáp án và số câu được giữ hoặc loại. Có thể xem lại nhật ký khi tạo xong hoặc gặp lỗi.

Giáo viên có thể mở trang nguồn, chỉnh đoạn đọc, sửa đáp án và chọn các câu muốn giữ. Dùng **Cắt ảnh từ PDF** ở câu phù hợp, khoanh vùng trên trang nguồn rồi bấm **Dùng vùng đã cắt**. Ảnh hiện trong bước duyệt và trong câu hỏi ở màn luyện tập sau khi lưu và xuất bản. Khi lưu đề, hệ thống gửi ảnh đã chọn lên Cloudinary dưới dạng có xác thực. Mỗi lượt tải ảnh trong bài luyện kiểm tra quyền xem bài và quyền truy cập lớp.

Mỗi lượt nhận PDF tối đa 25 MiB và cho chọn từ 1 đến 50 câu, mặc định 3. **Tất cả** đọc từ trang đầu đến trang cuối và khóa hai ô số trang. **Chọn khoảng trang** yêu cầu điền cả hai số trang. AI nhận trích đoạn tối đa 6.000 ký tự và soạn tối đa 5 câu trong mỗi lượt gọi. Máy chủ kiểm tra từng trích đoạn, bỏ câu trùng và trả về các câu có căn cứ. Nếu một nhóm bị gián đoạn, giáo viên vẫn có thể duyệt phần câu đã đối chiếu. Các trang scan được thử OCR khi đã cấu hình và màn duyệt báo rõ các trang bị bỏ qua.

## Chạy Qwen3.5 trên CPU

Tải Qwen3.5-4B bản GGUF và dùng llama.cpp trên máy chạy AI. Lệnh dưới đây chạy trên Windows trong thư mục chứa mô hình, với NestJS cùng máy. [Qwen trên Hugging Face](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/Qwen3.5-4B-Q4_K_M.gguf) · [Bản phát hành llama.cpp](https://github.com/ggml-org/llama.cpp/releases)

```powershell
llama-server -m .\Qwen3.5-4B-Q4_K_M.gguf --alias qwen3.5-4b --host 127.0.0.1 --port 8091 -ngl 0 -c 8192 -np 1 -t 6 --reasoning off
```

Thêm vào `apps/api/.env`, rồi khởi động lại API theo hướng dẫn của dự án.

```dotenv
PDF_REVIEW_AI_BASE_URL=http://127.0.0.1:8091/v1
PDF_REVIEW_AI_MODEL=qwen3.5-4b
```

Nếu API nằm trong container còn llama.cpp chạy trên host, URL cần trỏ tới địa chỉ máy chủ AI mà API truy cập được. Chỉ cho phép API kết nối tới dịch vụ AI trong mạng tin cậy. Mỗi tiến trình API xử lý một yêu cầu tạo đề tại một thời điểm. Giới hạn là 2 phút 30 giây cho mỗi lượt OCR, 7 phút cho mỗi lượt soạn hoặc kiểm đáp án của một nhóm và 45 phút cho toàn bộ yêu cầu. Web nhận tiến độ qua kết nối đang mở.

Nếu llama.cpp được khởi động với khóa API, đặt khóa tương ứng vào `PDF_REVIEW_AI_API_KEY` và `PDF_REVIEW_OCR_API_KEY` ở phía backend.

### Chạy Qwen với GPU Vulkan

Ngày 01/12/2026, bản Vulkan của llama.cpp `b11804` chuyển 24 lớp lên GTX 1650 SUPER 4 GB. Trong `llama-bench` với cùng mô hình, 6 luồng, 96 token sinh và hai lượt đo, tốc độ trung bình là 6,2 token/giây trên CPU và 18,9 token/giây với GPU. Một lượt tạo 2 câu từ PDF mẫu 2 trang có văn bản mất 30,4 giây với cấu hình GPU. Phép đo này chưa kiểm tra đề 50 câu hoặc PDF dài toàn trang scan. [Bản phát hành llama.cpp b11804](https://github.com/ggml-org/llama.cpp/releases/tag/b11804)

Với bản Windows Vulkan, thay `-ngl 0` trong lệnh Qwen bằng `-ngl 24` để dùng cấu hình đã thử. Kết quả có thể thay đổi theo bộ nhớ GPU đang khả dụng và khối lượng OCR.

## Đọc hình và biểu đồ trong PDF

Chạy Qwen3.5-4B cùng projector `mmproj-F16.gguf` từ cùng bộ GGUF. Cấu hình local đã dùng `--mmproj .\Qwen3.5-4B-mmproj-F16.gguf --reasoning auto --reasoning-budget 450 --image-max-tokens 1024`. Bật `PDF_REVIEW_AI_VISION=1` cho API sau khi máy chủ Qwen nhận ảnh. [Projector Qwen 3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/mmproj-F16.gguf)

KaZhen render các trang scan và trang phát hiện có hình hoặc nhiều đối tượng vẽ. Qwen đọc nhãn, giá trị và quan hệ nhìn thấy trên hình. Giáo viên xem bằng chứng tại trang nguồn và có thể cắt ảnh để đính kèm câu hỏi bài ôn. Các chi tiết nhỏ hoặc mờ cần đối chiếu với PDF gốc.

## Bật OCR cho trang scan

Tải cả mô hình và file `mmproj` theo [model card PaddleOCR-VL-1.6 GGUF](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF). Chạy thêm một llama.cpp server với alias riêng. Các trang OCR được đánh dấu trong màn duyệt để giáo viên so với ảnh gốc.

```powershell
llama-server -m .\PaddleOCR-VL-1.6-GGUF.gguf --mmproj .\PaddleOCR-VL-1.6-GGUF-mmproj.gguf --alias paddleocr-vl --host 127.0.0.1 --port 8092 -ngl 0 -c 4096 -np 1 -t 6
```

```dotenv
PDF_REVIEW_OCR_BASE_URL=http://127.0.0.1:8092/v1
PDF_REVIEW_OCR_MODEL=paddleocr-vl
```

Backend gửi văn bản trích xuất cho Qwen. Khi cần OCR, backend gửi ảnh của trang được chọn cho máy OCR. PDF gốc và ảnh xem trước trang được giữ trong bộ nhớ trong lúc xử lý. Ảnh cắt do giáo viên chọn mới được lưu cùng câu hỏi.

## Kiểm thử

```powershell
pnpm --filter @kazhen/api build
node --test apps/api/test/pdf-review.test.mjs
```

Bộ test đọc PDF và render trang thật trong NestJS. Với mô hình giả lập, PDF 50 trang trả lần lượt 25 và 50 câu, phát tiến độ trước kết quả và giữ lại câu đã đối chiếu nếu một nhóm bị lỗi. Bài test ảnh xác nhận lưu JPEG qua Cloudinary giả lập, chỉ cấp ảnh cho người có quyền làm bài và chặn tải ảnh sau khi mất quyền vào lớp. Trên Chrome, màn chờ đã được kiểm tra ở chiều rộng 1.366 và 390 px, gồm nhật ký, dừng tạo đề, cắt ảnh và lưu bản nháp với phản hồi API giả lập.

Ngày 30/11/2026, Qwen3.5-4B và PaddleOCR-VL-1.6 chạy CPU trên máy Windows 16 GB RAM. Tệp mẫu Trung–Việt có lớp chữ cho 2 câu đúng trang trong khoảng 42 giây. Bản raster một trang cho 2 câu đúng trang trong khoảng 87 giây, gồm OCR và sinh câu hỏi. Các số này đo trên tệp mẫu tự tạo. Chất lượng với tài liệu thật của lớp và tải đồng thời chưa kiểm chứng.

Bản xem thử của phiên kiểm tra dùng web `localhost:3300` và API `localhost:3301`. Build web thành công và 36 kiểm thử API đạt trên Node 24.21.0. API preview trả health 200 và từ chối route PDF bằng 401 khi thiếu phiên đăng nhập. Luồng xác thực Clerk đầy đủ bằng tài khoản giáo viên và học viên thật còn chờ kiểm chứng. Các container ở cổng 3000 và 3001 vẫn trả HTTP, còn Docker Engine hết thời gian chờ khi gọi `/_ping` để kiểm tra khả năng cập nhật container.
