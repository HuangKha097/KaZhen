# KaZhen — ba hướng thiết kế mới, tone cam

Ngày 2026-10-03, theo yêu cầu trực tiếp: đề xuất giao diện mới hoàn toàn, thân thiện hơn, tone cam dịu và tự chọn font. Công cụ tạo ảnh: **image_gen tích hợp**, ba lượt generation độc lập. Các ảnh là concept với dữ liệu minh họa, chưa phải giao diện đã triển khai.

**Quyết định cùng ngày:** người dùng chọn **01 — Mơ & Kem**, chấp nhận cách tổ chức dạng dashboard với sidebar desktop và điều hướng đáy mobile. [Định hướng giao diện đã chọn](../../design-guidelines.md) là nguồn áp dụng cho toàn app. 02/03 là phương án không được chọn, lưu để tham khảo lịch sử; không ghép với 01. Chưa triển khai hoặc QA mockup trên app.

## Các mẫu

| Mẫu | Ảnh desktop/mobile | Cảm giác | Font đề xuất |
| --- | --- | --- | --- |
| 01 — Mơ & Kem | [Ảnh](./01-mo-kem.png) | Thân thiện, ấm áp; sidebar gọn trên desktop, tab bar trên mobile | Nunito Sans; Noto Sans SC cho chữ Hán |
| 02 — Sổ học Cam Đất | [Ảnh](./02-so-hoc-cam-dat.png) | Điềm tĩnh, dễ đọc; danh sách bài dùng đường phân cách, ít khung | Be Vietnam Pro; Noto Sans SC cho chữ Hán |
| 03 — Cam Vui | [Ảnh](./03-cam-vui.png) | Tươi sáng, có cá tính; hình minh họa và nút bo tròn nổi bật | Nunito; Noto Sans SC cho chữ Hán |

Font trong ảnh tạo sinh là định hướng thị giác; khi triển khai phải dùng file/font loader thật và kiểm tra glyph tiếng Việt/Hanzi/pinyin. Các lesson titles, hình minh họa và nội dung trên ảnh là ví dụ thiết kế.

**Đã chọn:** Mơ & Kem là hệ nhận diện chính với Nunito Sans và Noto Sans SC. Khi hiện thực hóa cần hạn chế chiều cao minh họa trên mobile để nút học và lựa chọn bài xuất hiện sớm. Palette và bố cục hai phương án còn lại chỉ là lịch sử đề xuất.

## Vì sao cần thay đổi cấu trúc

Ảnh giao diện hiện tại được đối chiếu: `docs/validation/custom-icons-flat-home-390.png`. Khối chào mừng, bộ lọc nội dung, bộ lọc quyền và tìm kiếm chiếm phần lớn viewport đầu. Nhiều bề mặt có cùng mức nổi bật khiến khó xác định tác vụ chính.

Các concept ưu tiên bài đang học hoặc bài người dùng chọn, một nút học chính và danh sách có thể mở tự do. Không dùng đường học khóa tuần tự. Các khu lớp/hồ sơ có điều hướng riêng; không tạo thêm tính năng nghiệp vụ.

## Hướng áp dụng cho toàn app

Các nguyên tắc sau là brief ban đầu; quyết định đầy đủ về sidebar/điều hướng đáy, từng khu và ranh giới nghiệp vụ tại [design-guidelines.md](../../design-guidelines.md).

- **Trang bài học:** lời chào ngắn, hành động học rõ, tìm kiếm nhỏ và danh sách bài. Tiếp tục học chỉ hiện khi có lượt dở dang thật; khi không có thì chọn bài. Thông báo lỗi/quyền/trạng thái lưu phải rõ; trạng thái lớp cần xử lý có thể hiển thị thông báo ngắn dẫn sang khu lớp.
- **Đọc bài:** vùng đọc có giới hạn độ rộng, Hanzi lớn và pinyin/dịch có thể bật tắt; audio đặt sát nội dung. Hoạt động luyện tập nằm sau phần đọc hoặc ở khu riêng dễ tìm. Hình minh họa không chiếm diện tích cần cho nội dung học.
- **Trắc nghiệm:** một câu làm trọng tâm, lựa chọn lớn, một nút xác nhận chính; phản hồi và lời giải ở gần lựa chọn sau khi API chấm. Mobile dùng một cột và không để minh họa đẩy đáp án xuống xa.
- **Ghép cặp:** bảng thẻ rõ ràng, hai nhóm Hanzi/nghĩa, vùng chọn và nút xác nhận dễ nhận biết. Ít khung phụ; chữ/ký hiệu cùng màu thể hiện trạng thái đúng/sai.
- **Kết quả/lịch sử:** điểm số rõ, XP/streak ở mức phụ; hành động quay về bài hoặc luyện lại có cấp độ khác nhau. Chỉ báo ghi nhận sau xác nhận backend.
- **Lớp học sinh:** danh sách lớp và trạng thái; một điểm vào form nhập mã. Nhãn chờ duyệt/từ chối/thu hồi không chỉ dựa trên màu.
- **Giáo viên:** dùng cùng palette/font, ưu tiên danh sách học liệu và lớp; editor chia nhóm nội dung/hoạt động/preview, hạn chế form dài đồng mức. Giữ các quy tắc publish/archive và Weekly Challenge đã có.
- **Auth/hồ sơ:** theme màu/typography của Clerk trong phạm vi SDK hỗ trợ, đồng bộ với app.

## Palette định hướng

| Mẫu | Canvas | Surface | Accent | Chữ chính |
| --- | --- | --- | --- | --- |
| Mơ & Kem | `#FFF8F2` | `#FFFFFF` | `#DF783F`, peach `#FFE5CF` | `#332D29` |
| Sổ học Cam Đất | `#FBF6EE` | `#FFFDF9` | `#C56B45`, peach `#F4E0D2` | `#342D29` |
| Cam Vui | `#FFF9EF` | cream white | `#ED8B4B`, peach `#FFE5C9` | `#38302A` |

Đây là palette art direction, chưa nghiệm thu tương phản cho control/text. Khi triển khai, dùng orange đậm hơn cho chữ hoặc nền nút khi cần, giữ sắc cam nhạt cho bề mặt. Nền sáng, chữ cocoa; cam làm điểm nhấn. Hệ bo tròn, spacing, focus, hover, loading/error và reduced motion phải thống nhất.

## Brief tạo ảnh

[Prompt brief cho từng concept](./prompts.md). Không dùng ảnh app cũ làm reference trong các lượt generation. Đã xem cả ba output để đối chiếu bố cục desktop/mobile, palette, cấp độ nút và nội dung minh họa.

Phạm vi đầu ra: ba ảnh đề xuất và tài liệu định hướng. Không thay FR/BR/AC, kiến trúc, trạng thái ticket hoặc code app trong đợt đề xuất này. Thiết kế không thêm AI tutor, speaking, TTS, lives/hearts, đường học bắt buộc hoặc bảng hạng ngoài lớp.
