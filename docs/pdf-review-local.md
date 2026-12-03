# Tạo bài ôn từ PDF bằng AI local

Giáo viên mở **Bài Nghe & Đọc → Tạo bài ôn từ PDF**. Sau khi đặt tên và chọn phạm vi cho bài, hãy tải PDF, chọn số câu và phạm vi trang. Trong bản nháp đã có, nút này nằm ở **Hoạt động & Câu hỏi luyện tập**.

Giáo viên có thể nhập yêu cầu về trình độ hoặc dạng câu. AI dùng PDF làm nguồn, soạn câu hỏi mới có đủ ngữ cảnh rồi giải lại từng nhóm trong một lượt riêng không thấy đáp án dự kiến. Hệ thống chỉ giữ câu có nguồn đối chiếu và có đáp án trùng giữa hai lượt. Trích đoạn bằng chứng nằm trong màn duyệt. Đoạn đọc bổ sung do AI viết lại và có thể sửa hoặc bỏ. Nhật ký hiển thị mốc đọc chữ, đọc hình, soạn đề, kiểm đáp án và số câu được giữ hoặc loại. Có thể xem lại nhật ký khi tạo xong hoặc gặp lỗi.

Giáo viên có thể mở trang nguồn, chỉnh đoạn đọc, sửa đáp án và chọn các câu muốn giữ. Dùng **Cắt ảnh từ PDF** ở câu phù hợp, khoanh vùng trên trang nguồn rồi bấm **Dùng vùng đã cắt**. Ảnh hiện trong bước duyệt và trong câu hỏi ở màn luyện tập sau khi lưu và xuất bản. Khi lưu đề, hệ thống gửi ảnh đã chọn lên Cloudinary dưới dạng có xác thực. Mỗi lượt tải ảnh trong bài luyện kiểm tra quyền xem bài và quyền truy cập lớp.

Mỗi lượt nhận từ 1 đến 3 PDF, tối đa 25 MiB mỗi tệp. Số câu đã chọn áp dụng cho toàn bộ lượt tạo và phải đủ để mỗi tệp có ít nhất một câu. KaZhen chia đều theo số tệp. Nếu có câu dư, các tệp được chọn trước nhận thêm một câu. Ví dụ, 10 câu từ 2 PDF chia 5–5 và 7 câu từ 3 PDF chia 3–2–2. **Tất cả** quét lớp chữ từ trang đầu đến trang cuối của mỗi tệp. Với một PDF, giáo viên có thể chọn **Chọn khoảng trang** và điền hai số trang. Màn duyệt hiện đúng tệp và trang nguồn cho từng câu, kể cả khi các tệp trùng số trang.

KaZhen đọc lớp chữ trước. Mỗi lượt chia ngân sách tối đa 9 trang OCR và 6 trang phân tích hình cho các tệp đã chọn. OCR ưu tiên các trang thiếu chữ, lấy mẫu trải đều nếu có nhiều trang scan. Khi tạo tối đa 10 câu từ toàn bộ tài liệu, tệp đã có đủ lớp chữ hữu ích sẽ dùng trực tiếp phần chữ để tiết kiệm lượt OCR. Màn duyệt liệt kê các trang thiếu nội dung dùng được. Giới hạn theo khoảng trang giúp tập trung OCR vào phần tài liệu cần ra đề.

Mỗi nhóm gửi tối đa 6.000 ký tự tới AI và soạn tối đa 5 câu. Với tài liệu dài và đề ngắn, KaZhen chọn trang nguồn từ các tệp và các phần khác nhau, ưu tiên từ khóa của giáo viên. Ví dụ, với 104 trang và yêu cầu 3 câu, lần soạn đầu dùng tối đa 12 trang đại diện và 4.200 ký tự. Câu có thể dùng hội thoại mới, tình huống vận dụng, sửa lỗi hoặc so sánh cách diễn đạt. Quy tắc được hỏi và đáp án phải có căn cứ trong trang nguồn. Lượt soạn chọn trang. Lượt kiểm đáp án độc lập chọn đoạn làm căn cứ từ các trích đoạn nguyên văn đã được máy chủ đánh số. KaZhen lấy đoạn chữ hiển thị trực tiếp từ PDF.

KaZhen dừng khi đủ số câu đã đối chiếu cho từng tệp. Với nhóm có nhiều tệp và dưới 5 câu, lượt soạn đầu có thể xin một ứng viên dự phòng cho tệp được giao ít câu nhất. Nếu vẫn thiếu, hệ thống thử tối đa hai vòng bổ sung, chỉ cho các tệp chưa đủ. Khi hết lượt hoặc model lỗi, màn chờ giữ nhật ký để giáo viên thấy số câu đã kiểm và báo rằng lượt tạo chưa hoàn tất.

## Bật KaZhen và AI bằng một lệnh trên Windows

Chạy từ thư mục KaZhen khi Docker Desktop đã mở.

```powershell
.\start-local.ps1
```

Lệnh bật Qwen trên cổng `8091` với 24 lớp trên GPU Vulkan và PaddleOCR trên cổng `8092` bằng CPU. Nếu model đã sẵn sàng, lệnh dùng tiến trình đang chạy. Sau đó lệnh build và bật web/API bằng Docker Compose, rồi kiểm tra hai model từ container API. Nhật ký khởi động AI nằm trong `tmp/kazhen-local-ai`.

Trên máy hiện tại, lệnh dùng model và `pdf-review.local-key` từ `D:\KaZhen-LocalAI`. Lệnh tìm `llama-server.exe` trong thư mục model, bản Vulkan đã tải trong workspace, rồi đến `PATH`. Nếu dùng vị trí khác, truyền `-ModelDirectory` và `-LlamaServer`. Dùng `-GpuLayers 0` để chạy Qwen trên CPU.

Lần cấu hình đầu tiên, đặt alias và khóa của hai model trong `apps/api/.env` theo các mục bên dưới. Với Docker Desktop, đặt hai URL sau trong `apps/api/.env.docker.local`.

```dotenv
PDF_REVIEW_AI_BASE_URL=http://host.docker.internal:8091/v1
PDF_REVIEW_OCR_BASE_URL=http://host.docker.internal:8092/v1
```

## Chạy cả hai model bằng Docker Desktop

Dùng image Linux của llama.cpp khi Windows chặn bản `llama-server.exe`. Docker Compose chạy Qwen và PaddleOCR trên CPU. API kết nối qua mạng nội bộ của Compose và tiếp tục dùng API key đã cấu hình. Các tệp GGUF và key được đọc từ `D:/KaZhen-LocalAI`. Nếu lưu model ở chỗ khác, đặt biến `KAZHEN_MODEL_DIRECTORY` trước khi chạy.

```powershell
docker compose --env-file apps/web/.env.local -f compose.yaml -f compose.ai.yaml up -d --build
docker compose --env-file apps/web/.env.local -f compose.yaml -f compose.ai.yaml logs -f qwen paddleocr
```

Khi log của cả hai model báo đã nạp xong, thử tạo câu hỏi PDF trên `http://localhost:3000`. Cấu hình Compose, đường dẫn model và API key đã được kiểm tra. Khởi động với Docker thật còn chờ xác minh vì phiên kiểm tra bị từ chối truy cập Docker Engine.

## Chạy Qwen3.5 riêng trên CPU

Tải Qwen3.5-4B bản GGUF và dùng llama.cpp trên máy chạy AI. Lệnh dưới đây chạy trên Windows trong thư mục chứa mô hình, với NestJS cùng máy. [Qwen trên Hugging Face](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/main/Qwen3.5-4B-Q4_K_M.gguf) · [Bản phát hành llama.cpp](https://github.com/ggml-org/llama.cpp/releases)

```powershell
llama-server -m .\Qwen3.5-4B-Q4_K_M.gguf --alias qwen3.5-4b --host 127.0.0.1 --port 8091 -ngl 0 -c 8192 -np 1 -t 6 --reasoning auto
```

Với Qwen qua llama.cpp, KaZhen đặt giới hạn suy luận theo từng lượt gọi. Khi khởi động server, để trống `--reasoning-budget` để API có thể đặt giới hạn riêng cho bước soạn và bước kiểm đáp án. [Cấu hình ngân sách suy luận theo yêu cầu trong llama.cpp](https://github.com/ggml-org/llama.cpp/discussions/21445)

Thêm vào `apps/api/.env`, rồi khởi động lại API theo hướng dẫn của dự án.

```dotenv
PDF_REVIEW_AI_BASE_URL=http://127.0.0.1:8091/v1
PDF_REVIEW_AI_MODEL=qwen3.5-4b
```

Nếu API nằm trong container còn llama.cpp chạy trên host, URL cần trỏ tới địa chỉ máy chủ AI mà API truy cập được. Chỉ cho phép API kết nối tới dịch vụ AI trong mạng tin cậy. Mỗi tiến trình API xử lý một yêu cầu tạo đề tại một thời điểm. Giới hạn là 2 phút 30 giây cho mỗi lượt OCR, 7 phút cho mỗi lượt soạn hoặc kiểm đáp án của một nhóm và 45 phút cho toàn bộ yêu cầu. Web nhận tiến độ qua kết nối đang mở.

Nếu llama.cpp được khởi động với khóa API, đặt khóa tương ứng vào `PDF_REVIEW_AI_API_KEY` và `PDF_REVIEW_OCR_API_KEY` ở phía backend.

Khi hộp thoại báo AI local chưa sẵn sàng, kiểm tra Qwen từ máy chạy API. `http://127.0.0.1:8091/health` trả HTTP 200 sau khi nạp model. Với Docker, kiểm tra từ container API bằng hostname đặt trong `PDF_REVIEW_AI_BASE_URL`. KaZhen kiểm tra kết nối trước khi đọc các trang PDF. Sau khi Qwen sẵn sàng, bấm **AI tạo câu hỏi** lại với tệp đang chọn.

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

```dotenv
PDF_REVIEW_OCR_BASE_URL=http://127.0.0.1:8092/v1
PDF_REVIEW_OCR_MODEL=paddleocr-vl
```

Backend gửi văn bản trích xuất cho Qwen. Khi cần OCR, backend gửi ảnh của trang được chọn cho máy OCR. PDF gốc và ảnh xem trước trang được giữ trong bộ nhớ trong lúc xử lý. Ảnh cắt do giáo viên chọn mới được lưu cùng câu hỏi.

## Cấu trúc mã nguồn

- Web đặt luồng tải PDF, nhận tiến độ và duyệt câu hỏi trong **apps/web/app/_pdf-review**. Màn Bài Nghe & Đọc và Weekly Challenge cùng mở hộp thoại này. Mỗi màn có component xem trước riêng.
- API dùng **apps/api/src/pdf-review** cho cả hai luồng. Controller ở lessons và challenges vẫn kiểm tra quyền theo bài hoặc lớp. Module PDF phụ trách đọc trang, chia nhóm nguồn, gọi model, đối chiếu đáp án và trả tiến độ.

Kiểm tra refactor ngày 03/12/2026 đạt TypeScript cho cả API và web, build production web bằng webpack, hai bài test xử lý PDF dùng model giả lập, và kiểm tra trực tiếp DI, luồng tiến độ, quyền sửa bản nháp và giữ ảnh đã lưu khi sửa câu hỏi. Bộ test HTTP cần chạy lại từ môi trường truy cập được localhost vì phiên kiểm tra nhận lỗi EACCES.

## Kiểm thử

```powershell
pnpm --filter @kazhen/api build
node --test apps/api/test/pdf-review.test.mjs
```

Bộ test đọc PDF và render trang thật trong NestJS. Với mô hình giả lập, PDF 50 trang trả lần lượt 25 và 50 câu. Nếu model lỗi giữa lượt, API gửi nhật ký tiến độ và báo lỗi trước khi có kết quả hoàn chỉnh. Bài test ảnh xác nhận lưu JPEG qua Cloudinary giả lập, chỉ cấp ảnh cho người có quyền làm bài và chặn tải ảnh sau khi mất quyền vào lớp. Trên Chrome, màn chờ đã được kiểm tra ở chiều rộng 1.366 và 390 px, gồm nhật ký, dừng tạo đề, cắt ảnh và lưu bản nháp với phản hồi API giả lập.

Ngày 02/12/2026, service tạo đề đọc tệp PDF 41 trang và trả 10 câu với mô hình giả lập. Kiểm tra tại service xác nhận lỗi kết nối hoặc HTTP 503 dừng luồng trước bước đọc trang. TypeScript cho API và web đạt. Phiên kiểm tra bị từ chối truy cập Docker Engine và kết nối HTTP loopback từ shell, nên còn cần build lại container và xác minh tạo đề bằng Qwen thật trên bản web local.

`start-local.ps1` đã qua kiểm tra cú pháp PowerShell và chạy với Docker và model giả lập để kiểm tra khởi động, chờ sẵn sàng, dùng lại tiến trình và kiểm tra alias từ container. Lượt chạy với Docker thật dừng ở kiểm tra quyền truy cập Docker Engine. Kiểm tra cả hai model từ container trên máy thật vẫn còn thiếu.

Phép so sánh trên PDF 41 trang ghi nhận số lượt OCR giảm từ 41 xuống 5, với 36 trang dùng lớp chữ gốc. Đoạn kiểm tra dùng OCR giả lập để đếm lượt và xác nhận đọc PDF thật, chưa đo thời gian chạy Qwen hoặc PaddleOCR thật. Kiểm tra service xác nhận giới hạn phân tích hình, giới hạn số tệp và nguồn đúng tệp khi các PDF có trùng số trang.

Ngày 02/12/2026, thử với Qwen thật và hai PDF mẫu tổng 121 trang. Service hoàn tất 3 câu sau 232 giây, chia 2–1 và cả 3 câu có trích dẫn. Lượt thử có một vòng bù cho tệp thiếu câu. Phép đo được thực hiện trước khi giới hạn ứng viên dự phòng còn một câu. Sau điều chỉnh, kiểm thử API xác nhận phân bổ, bù đúng tệp và báo lỗi nếu căn cứ chưa đủ. Chưa đo lại thời gian Qwen thật hoặc thay thế container Docker đang chạy.

Ngày 30/11/2026, Qwen3.5-4B và PaddleOCR-VL-1.6 chạy CPU trên máy Windows 16 GB RAM. Tệp mẫu Trung–Việt có lớp chữ cho 2 câu đúng trang trong khoảng 42 giây. Bản raster một trang cho 2 câu đúng trang trong khoảng 87 giây, gồm OCR và sinh câu hỏi. Các số này đo trên tệp mẫu tự tạo. Chất lượng với tài liệu thật của lớp và tải đồng thời chưa kiểm chứng.

Bản xem thử của phiên kiểm tra dùng web `localhost:3300` và API `localhost:3301`. Build web thành công và 36 kiểm thử API đạt trên Node 24.21.0. API preview trả health 200 và từ chối route PDF bằng 401 khi thiếu phiên đăng nhập. Luồng xác thực Clerk đầy đủ bằng tài khoản giáo viên và học viên thật còn chờ kiểm chứng. Các container ở cổng 3000 và 3001 vẫn trả HTTP, còn Docker Engine hết thời gian chờ khi gọi `/_ping` để kiểm tra khả năng cập nhật container.
