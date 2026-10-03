# Cursor SVG — 2026-10-03

Yêu cầu trực tiếp: tự custom SVG cursor cho app. Tự vẽ `arrow.svg` và `hand.svg` trong `apps/web/public/images/cursors`, kích thước tự nhiên 32×32 px, palette cam/kem và hai lớp viền để thấy trên nền sáng/tối. Hotspot mũi tên (4,4), bàn tay (10,4). Không thêm dependency, script overlay hoặc chỉnh nghiệp vụ.

CSS trong `globals.css` áp dụng ở media `(hover: hover) and (pointer: fine)`, dùng keyword fallback; giữ text/grab/grabbing/disabled/busy theo loại thao tác. Tham chiếu cú pháp, kích thước và SVG natural size: [MDN cursor](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/cursor).

Kiểm tra build production local, Chrome headless:

- Build thành công (bao gồm TypeScript). `git diff --check` trên `globals.css` thành công.
- Body dùng SVG mũi tên; nav link, link bài học, nút filter và nút Clerk dùng SVG bàn tay. Search và ô nhập Clerk giữ `text`; nút phân trang disabled giữ `not-allowed`; banner giữ `grab`. Không tràn ngang.
- Cả hai SVG trả HTTP200, content-type image/svg+xml, decode đúng 32×32, XML không lỗi. Không có script/foreignObject/image/use hay nguồn ngoài.
- Kiểm tra hình ở kích thước phóng to trên nền sáng/tối qua [ảnh xem trước](./svg-cursor-preview-2026-10-03.png). Đây là ảnh render SVG, không phải ảnh chụp con trỏ native của OS. Chưa kiểm chứng browser khác hoặc cursor native trên thiết bị thật; media touch/coarse không được giả lập trong lần kiểm tra này.

[Kết quả JSON](./svg-cursors-2026-10-03.json). Không cập nhật board hoặc FR/BR/AC.
