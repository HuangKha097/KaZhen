# Minh họa Mơ & Kem

Ba PNG nền trong suốt được tạo riêng bằng **image_gen tích hợp** ngày 2026-10-03. Tham chiếu phong cách: [mẫu 01 đã chọn](../../../../../docs/design/orange-redesign-2026-10-03/01-mo-kem.png). Không cắt hình từ ảnh mockup; không chứa nội dung bài học có tính nghiệp vụ.

| File | Brief tạo ảnh | Output gốc |
| --- | --- | --- |
| `study-book.png` | Sách mở giấy kem, 你 / nǐ và 好 / hǎo, gáy cam, bút chì, lá olive, chùa nhỏ; 2D ấm áp, không UI, toàn hình nằm trong khung. | `exec-b6c6b9e0-f96e-4117-8431-425c803cd160.png` |
| `coffee.png` | Tách/đĩa latte hình tim, bảng nhỏ với nét trang trí; 2D cam/kem, không UI, nền trong suốt. | `exec-f3db98e2-d491-45c6-83a0-96dacd1d31fc.png` |
| `conversation.png` | Hai người trò chuyện, áo coral/xanh trầm, bong bóng 你好!; 2D cam/kem, không UI, nền trong suốt. | `exec-e5746aa1-16e3-4b49-a3d6-b9cfae5189d8.png` |

Output gốc lưu trong thư mục generated_images của Codex; bản dùng trong app nằm tại đây. App dùng `next/image` để chọn kích thước/định dạng phân phối; minh họa trang trí có `alt=""`. Không thay bộ 35 icon PNG tại `../icons`; icon điều hướng SVG có thể đổi màu theo theme. Metadata/hash file tại [manifest.json](./manifest.json).
