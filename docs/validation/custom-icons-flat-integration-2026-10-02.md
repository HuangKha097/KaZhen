# Cập nhật app sang bộ icon 2D phẳng

Theo yêu cầu trực tiếp của người dùng: kiểm tra thiết kế icon đã đổi và cập nhật app. Phạm vi là tích hợp tài nguyên ảnh, không mở ticket mới hoặc thay đổi nghiệp vụ.

## Thay đổi

- Đã đối chiếu [bằng chứng thiết kế mới](./custom-icons-flat-2026-10-02.md), manifest và preview: 35 PNG runtime dùng thiết kế 2D phẳng, giữ tên file như bộ cũ.
- `scripts/sync-app-icons.mjs` tính SHA-256 từ nội dung từng PNG và sinh `app/ui/app-icon-assets.ts`. URL có `?v=<hash>` để ảnh thay cùng tên có địa chỉ cache mới.
- `AppIcon` đọc URL đã sinh; kiểu tên icon lấy từ danh sách này, tránh hai danh sách phải cập nhật riêng.
- Lệnh dev/build tự đồng bộ URL. Typecheck kiểm tra danh sách còn khớp nội dung asset; chạy script đồng bộ trước nếu vừa thay PNG và muốn typecheck ngay.
- `next.config.ts` cho phép query trên `/images/icons/*.png`, đồng thời giữ hỗ trợ các ảnh local không có query. Kiểm tra runtime ban đầu phát hiện Next.js từ chối URL icon có query khi chưa cấu hình localPatterns; cấu hình cuối đã xử lý và probe optimizer đạt.
- Không đổi kích thước, alt/aria-label, nội dung bài, API, XP/streak hoặc bộ ảnh người dùng vừa thiết kế. Không thêm dependency.

## Kiểm chứng trên bản cuối

- `pnpm --filter @kazhen/web build`: đạt.
- `pnpm --filter @kazhen/web typecheck`: đạt.
- `node apps/web/scripts/sync-app-icons.mjs --check`: 35/35 URL khớp asset hiện tại.
- `git diff --check` cho web và script browser: đạt.
- 35 PNG: header RGBA, 256 × 256; hash URL khớp bytes file. [Bằng chứng asset](./custom-icons-flat-assets-2026-10-02.json).
- Chrome/Windows, production local tại `http://localhost:3000`: 35/35 URL có phiên bản qua Next image optimizer tải và giải mã thành công. Icon trong vùng nhìn thấy của trang chủ 1280/390/320 px, menu 320 px và reader 390 px tải thành công; các lượt đo không tràn ngang. [Bằng chứng browser](./custom-icons-flat-integration-2026-10-02.json).
- Đã xem screenshot menu mobile và preview bộ ảnh để xác nhận chủ thể/style phẳng.

Ảnh: [Desktop](./custom-icons-flat-home-1280.png), [mobile](./custom-icons-flat-home-390.png), [menu](./custom-icons-flat-menu-320.png), [reader](./custom-icons-flat-reader-390.png).

Script browser: `node .tools/custom-icons-browser.mjs flat`. Kiểm tra chỉ đọc bài và điều hướng; không gửi bài hoặc sửa học liệu. Các bộ icon dùng chung trên màn giáo viên/luyện tập được cập nhật qua `AppIcon`, nhưng chưa chạy lại từng trạng thái runtime trên các màn đó trong đợt này. Không dùng kết quả này để tuyên bố ma trận QA toàn app hoặc deployment production.

Đã hoàn thành phạm vi cập nhật. Web local được khởi động lại với build cuối; API local được khởi động lại khi không còn listener trong phiên kiểm tra. Hai dịch vụ ở cổng 3000/3001 đang chạy khi kiểm tra kết thúc.
