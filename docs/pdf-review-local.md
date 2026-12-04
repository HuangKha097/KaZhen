# Tạo bài ôn từ PDF bằng AI local

## Soạn và duyệt bài

Giáo viên mở **Bài Nghe & Đọc → Tạo bài ôn từ PDF**. Chọn **Loại bài** gồm Trắc nghiệm, Ghép từ, Xếp câu, Nghe phản xạ hoặc Lật thẻ. Sau đó tải PDF, chọn số mục và phạm vi trang. Trong bản nháp đã có, nút này nằm ở **Hoạt động & Câu hỏi luyện tập**.

Giáo viên có thể nhập yêu cầu về trình độ hoặc nội dung. Với **Trắc nghiệm**, AI soạn câu từ PDF rồi giải lại từng nhóm trong một lượt riêng. KaZhen giữ câu có căn cứ trong PDF và đáp án trùng giữa hai lượt. Màn duyệt có trích đoạn bằng chứng và đoạn đọc bổ sung có thể chỉnh hoặc bỏ. Nhật ký ghi lại tiến độ đọc, soạn và kiểm đáp án.

Với các dạng luyện khác, KaZhen đối chiếu từ hoặc câu tiếng Trung với trang nguồn. Giáo viên kiểm tra, sửa hoặc bỏ từng mục trước khi lưu. Màn duyệt báo số mục tạo được nếu tài liệu chỉ đủ cho một phần yêu cầu. Nếu lời giải cho **Xếp câu** hoặc **Nghe phản xạ** thiếu bản dịch theo ngôn ngữ đã chọn, giáo viên điền lời giải khi duyệt bản nháp. Với **Nghe phản xạ**, giáo viên cũng gắn clip đọc đúng từng câu được giữ.

Với **Trắc nghiệm**, mở trang nguồn, khoanh vùng và bấm **Dùng vùng đã cắt** để gắn ảnh vào câu. Ảnh hiện trong bước duyệt và trong câu hỏi sau khi lưu và xuất bản.

Khi lưu hoạt động bài học, KaZhen lưu PDF gốc và ảnh cắt qua Cloudinary ở chế độ có xác thực. Trong màn động viên, học sinh có quyền thấy **Ôn lại bài ngay** nếu bài có PDF gốc. Mở một tệp sẽ rời màn luyện trong cùng tab; bấm Quay lại sẽ đọc đúng lượt đã lưu. Với Weekly Challenge, hộp thoại chỉ chuyển câu đã duyệt vào trình soạn thử thách.

## Giới hạn và kiểm nguồn

Mỗi lượt nhận từ 1 đến 3 PDF, tối đa 25 MiB mỗi tệp. Số câu đã chọn áp dụng cho toàn bộ lượt tạo và phải đủ để mỗi tệp có ít nhất một câu. KaZhen chia đều theo số tệp. Nếu có câu dư, các tệp được chọn trước nhận thêm một câu. Ví dụ, 10 câu từ 2 PDF chia 5–5 và 7 câu từ 3 PDF chia 3–2–2. **Tất cả** quét lớp chữ từ trang đầu đến trang cuối của mỗi tệp. Với một PDF, giáo viên có thể chọn **Chọn khoảng trang** và điền hai số trang. Màn duyệt hiện đúng tệp và trang nguồn cho từng câu, kể cả khi các tệp trùng số trang.

KaZhen đọc lớp chữ trước. Mỗi lượt chia ngân sách tối đa 9 trang OCR và 6 trang phân tích hình cho các tệp đã chọn. OCR ưu tiên các trang thiếu chữ, lấy mẫu trải đều nếu có nhiều trang scan. Khi tạo tối đa 10 câu từ toàn bộ tài liệu, tệp đã có đủ lớp chữ hữu ích sẽ dùng trực tiếp phần chữ để tiết kiệm lượt OCR. Màn duyệt liệt kê các trang thiếu nội dung dùng được. Giới hạn theo khoảng trang giúp tập trung OCR vào phần tài liệu cần ra đề.

Mỗi nhóm gửi tối đa 6.000 ký tự tới AI và soạn tối đa 5 mục. Với tài liệu dài và đề ngắn, KaZhen chọn trang nguồn từ các tệp và các phần khác nhau, ưu tiên từ khóa của giáo viên. Ví dụ, với 104 trang và yêu cầu 3 câu, lần soạn đầu dùng tối đa 12 trang đại diện và 4.200 ký tự. Câu trắc nghiệm có thể dùng hội thoại mới, tình huống vận dụng, sửa lỗi hoặc so sánh cách diễn đạt. Lượt kiểm đáp án trắc nghiệm chọn căn cứ từ các trích đoạn nguyên văn đã được máy chủ đánh số.

KaZhen dừng khi đủ số mục cho từng tệp. Với trắc nghiệm, lượt đầu có thể xin một ứng viên dự phòng cho tệp được giao ít câu nhất, rồi thử tối đa hai vòng bổ sung cho các tệp còn thiếu. Các dạng luyện khác có một vòng bổ sung và có thể trả về bản nháp ít mục hơn yêu cầu nếu mỗi PDF đã có mục hợp lệ. Khi tạo gặp lỗi, nhật ký ghi số mục đã kiểm.

## Bật KaZhen và AI bằng một lệnh trên Windows

Chạy từ thư mục KaZhen khi Docker Desktop đã mở.

```powershell
.\start-local.ps1
```

Lệnh bật Web, API, AI Service, Qwen và PaddleOCR bằng Docker Compose. Cả hai model chạy bằng image Linux của llama.cpp trên CPU. Lệnh báo sẵn sàng khi Web trả phản hồi HTTP, API trả health 200 và API truy cập được cả hai model qua AI Service. Mở `http://localhost:3000` sau khi lệnh báo sẵn sàng.

Kết quả build và khởi động được lưu ở `tmp/kazhen-local/startup.log`. Lệnh sau hiện 30 dòng log gần nhất của mỗi dịch vụ kèm thời gian. Log JSON của Docker tự xoay vòng ở 10 MiB mỗi file, tối đa 3 file mỗi container.

```powershell
.\start-local.ps1 -Logs
```

Lần cấu hình đầu tiên, chép `apps/ai-service/.env.example` thành `apps/ai-service/.env`, bật các biến OCR và đặt khóa cho hai model theo file `pdf-review.local-key`. Docker Compose đặt URL nội bộ cho cả hai model. Nếu đã cấu hình ở phiên bản trước, chuyển tên và khóa model từ `apps/api/.env` sang `apps/ai-service/.env`. `PDF_REVIEW_AI_VISION` thuộc API.

Thư mục model mặc định là `D:\KaZhen-LocalAI`. Nếu chuyển GGUF và `pdf-review.local-key` sang vị trí khác, chạy `.\start-local.ps1 -ModelDirectory 'D:\duong-dan-model'` hoặc đặt biến `KAZHEN_MODEL_DIRECTORY`.

## Chạy Qwen3.5 riêng trên CPU

Tải Qwen3.5-4B bản GGUF và dùng llama.cpp trên máy chạy AI. Lệnh dưới đây chạy trên Windows trong thư mục chứa mô hình, với AI Service cùng máy. [Qwen trên Hugging Face](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/Qwen3.5-4B-Q4_K_M.gguf) · [Bản phát hành llama.cpp](https://github.com/ggml-org/llama.cpp/releases)

```powershell
llama-server -m .\Qwen3.5-4B-Q4_K_M.gguf --alias qwen3.5-4b --host 127.0.0.1 --port 8091 -ngl 0 -c 8192 -np 1 -t 6 --reasoning auto
```

Với Qwen qua llama.cpp, KaZhen đặt giới hạn suy luận theo từng lượt gọi. Khi khởi động server, để trống `--reasoning-budget` để API có thể đặt giới hạn riêng cho bước soạn và bước kiểm đáp án. [Cấu hình ngân sách suy luận theo yêu cầu trong llama.cpp](https://github.com/ggml-org/llama.cpp/discussions/21445)

Thêm vào `apps/ai-service/.env`.

```dotenv
PDF_REVIEW_AI_BASE_URL=http://127.0.0.1:8091/v1
PDF_REVIEW_AI_MODEL=qwen3.5-4b
```

Khi chạy ngoài Docker, đặt `AI_SERVICE_BASE_URL=http://127.0.0.1:3002/api/v1` trong `apps/api/.env` và chạy `pnpm --filter @kazhen/ai-service start`. Mỗi tiến trình API xử lý một yêu cầu tạo đề tại một thời điểm. Giới hạn là 2 phút 30 giây cho mỗi lượt OCR, 7 phút cho mỗi lượt soạn hoặc kiểm đáp án của một nhóm và 45 phút cho toàn bộ yêu cầu. Web nhận tiến độ qua kết nối đang mở.

Nếu llama.cpp được khởi động với khóa API, đặt khóa tương ứng vào `PDF_REVIEW_AI_API_KEY` và `PDF_REVIEW_OCR_API_KEY` ở AI Service.

Khi hộp thoại báo AI local chưa sẵn sàng, kiểm tra `GET /api/v1/models/pdf-review` trên AI Service. Endpoint này đối chiếu tên Qwen với danh sách trên máy chạy model. KaZhen kiểm tra kết nối trước khi đọc các trang PDF. Sau khi Qwen sẵn sàng, bấm **AI tạo câu hỏi** lại với tệp đang chọn.

### Chạy Qwen với GPU Vulkan

Ngày 01/12/2026, bản Vulkan của llama.cpp `b11804` chuyển 24 lớp lên GTX 1650 SUPER 4 GB. Trong `llama-bench` với cùng mô hình, 6 luồng, 96 token sinh và hai lượt đo, tốc độ trung bình là 6,2 token/giây trên CPU và 18,9 token/giây với GPU. Một lượt tạo 2 câu từ PDF mẫu 2 trang có văn bản mất 30,4 giây với cấu hình GPU. Phép đo này chưa kiểm tra đề 50 câu hoặc PDF dài toàn trang scan. [Bản phát hành llama.cpp b11804](https://github.com/ggml-org/llama.cpp/releases/tag/b11804)

Với bản Windows Vulkan, thay `-ngl 0` trong lệnh Qwen bằng `-ngl 24` để dùng cấu hình đã thử. Kết quả có thể thay đổi theo bộ nhớ GPU đang khả dụng và khối lượng OCR.

## Đọc hình và biểu đồ trong PDF

Chạy Qwen3.5-4B cùng projector `mmproj-F16.gguf` từ cùng bộ GGUF. Thêm `--mmproj .\Qwen3.5-4B-mmproj-F16.gguf --image-max-tokens 1024` vào lệnh Qwen. Bật `PDF_REVIEW_AI_VISION=1` cho API sau khi máy chủ Qwen nhận ảnh. [Projector Qwen 3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/mmproj-F16.gguf)

Khi cấu hình vision, KaZhen kiểm tra một mẫu trang có khả năng chứa hình và ưu tiên lớp chữ nhắc đến biểu đồ, sơ đồ hoặc hình minh họa. Qwen phân tích ảnh xem nhanh có cạnh dài tối đa 960 px để lấy nhãn, giá trị và quan hệ nhìn rõ. Giáo viên có thể mở trang gốc và cắt vùng ảnh chi tiết để đính kèm câu hỏi.

## Bật OCR cho trang scan

Tải cả mô hình và file `mmproj` theo [model card PaddleOCR-VL-1.6 GGUF](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF). Chạy thêm một llama.cpp server với alias riêng. Các trang OCR được đánh dấu trong màn duyệt để giáo viên so với ảnh gốc.

```powershell
llama-server -m .\PaddleOCR-VL-1.6-GGUF.gguf --mmproj .\PaddleOCR-VL-1.6-GGUF-mmproj.gguf --alias paddleocr-vl --host 127.0.0.1 --port 8092 -ngl 0 -c 4096 -np 1 -t 6
```

Thêm vào `apps/ai-service/.env`.

```dotenv
PDF_REVIEW_OCR_BASE_URL=http://127.0.0.1:8092/v1
PDF_REVIEW_OCR_MODEL=paddleocr-vl
```

Backend gửi văn bản trích xuất cho Qwen qua AI Service. Khi cần OCR, backend gửi ảnh của các trang được chọn qua cùng dịch vụ. PDF gốc và ảnh xem trước nằm trong bộ nhớ trong lúc tạo. PDF gốc và ảnh cắt được lưu khi giáo viên xác nhận lưu hoạt động.

## Cấu trúc mã nguồn

- Web đặt luồng tải PDF, nhận tiến độ và duyệt câu hỏi trong **apps/web/app/_pdf-review**. Màn Bài Nghe & Đọc và Weekly Challenge cùng mở hộp thoại này. Mỗi màn có component xem trước riêng.
- API dùng **apps/api/src/pdf-review** để kiểm tra quyền, đọc trang, chia nguồn, soạn yêu cầu cho model, đối chiếu đáp án và trả tiến độ.
- **apps/ai-service** chạy riêng, sở hữu URL, tên và khóa của các model. API gọi vào một địa chỉ `AI_SERVICE_BASE_URL`. Docker Compose chỉ mở cổng của web và API ra host.

### API nội bộ của AI Service

| Endpoint | Chức năng |
| --- | --- |
| `GET /api/v1/models` | Danh sách alias đã cấu hình. |
| `GET /api/v1/models/:id` | Xác minh alias và model tương ứng trên máy chạy model. |
| `POST /api/v1/chat/completions` | JSON tương thích OpenAI cho lượt gọi không stream. Body có `model` và `messages`. Ảnh dùng JPEG nhúng dạng data URL. |

Alias `pdf-review` trỏ tới Qwen và `pdf-review-ocr` trỏ tới PaddleOCR nếu đã bật. `stream` có thể bỏ qua hoặc đặt `false`. Chỉ chạy dịch vụ này trong mạng nội bộ hoặc trên loopback.

## Kiểm thử

```powershell
pnpm --filter @kazhen/api build
node --test apps/api/test/pdf-review.test.mjs
```

Xem [kết quả luyện tập và tạo bài từ PDF](./validation/practice-pdf-2026-12-04.md) để đối chiếu các lượt kiểm API/browser với phép thử Qwen và PaddleOCR thật. Việc tải, lưu và phục vụ PDF gốc trong bộ kiểm thử hiện dùng Cloudinary giả lập.
