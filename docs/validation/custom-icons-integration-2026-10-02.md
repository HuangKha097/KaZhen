# Tích hợp bộ icon custom KaZhen

Ngày: 2026-10-02. Theo yêu cầu trực tiếp của người dùng: dùng bộ icon trong `apps/web/public/images/icons` cho app; rà lại và hoàn thiện sau yêu cầu “làm lại”. Đây là thay đổi giao diện theo yêu cầu riêng, không thực thi ticket V2 tiếp theo.

## Đã thực hiện

- Component chung `apps/web/app/ui/app-icon.tsx` dùng `next/image`, tên icon có kiểu TypeScript, kích thước cố định, mặc định icon trang trí có `alt=""` và `aria-hidden`. Icon trạng thái độc lập có alt Việt/Anh; nút chỉ có icon có nhãn riêng.
- Thay SVG Figma dùng làm icon trong trắc nghiệm/ghép cặp và các emoji tương ứng trong bài học, audio, lớp học, editor, preview, trạng thái, lịch sử và khu soạn Weekly Challenge hiện có.
- Điều hướng và tab giáo viên dùng bộ mới; XP/streak ở trang chủ và phần kết quả dùng icon mới. Audio dùng play/pause trên nền mint để đọc rõ chủ thể.
- Các biểu tượng không có asset tương ứng và logo thương hiệu hiện có được giữ. Không thêm tính năng để sử dụng hết danh mục 35 icon.
- Các file liên quan: `learning-shell`, `student-lessons`, `student-classes`, `teacher-lessons`, `teacher-classes`, `teacher-audio`, `teacher-challenges`, `audio-player`, `quiz-practice`, `matching-practice`, `practice-completion`, `ui/modal`, `ui/app-icon` và README bộ icon.
- Giữ các thay đổi có sẵn trong working tree. Không thêm dependency, không thay API/chấm điểm/thưởng, PRD/BR/AC hoặc trạng thái board.

## Kiểm chứng

- `pnpm --filter @kazhen/web typecheck`: đạt.
- `pnpm --filter @kazhen/web build`: đạt trên bản cuối.
- `node --test apps/web/test/practice-api.test.mjs apps/web/test/challenges-api.test.mjs`: 4/4 đạt.
- `git diff --check -- apps/web`: đạt.
- Chrome trên Windows, bản production local `http://localhost:3000`, API local `http://localhost:3001`: icon hiển thị có kích thước cố định, tất cả ảnh icon hiện trên các màn được đo tải thành công.
- 35/35 asset qua Next image optimizer giải mã thành công. Bản cuối tải biến thể nhỏ phù hợp (ví dụ icon 20–24 px dùng nguồn 48 px), thay vì dùng responsive sizes cho toàn viewport.
- Trang khách ở 1280/390/320 px, menu 320 px, reader khách 390 px, giáo viên 1280/320 px và XP/streak học sinh 390 px: không tràn ngang trong các lượt đo.
- Menu có nhãn nút đóng; Escape đóng. Axe trên trang giáo viên và trang học sinh: 0 violation. Reader khách còn một cảnh báo có sẵn `aria-allowed-role` cho `aside role="status"`; không liên quan đến ảnh icon.

Bằng chứng: [JSON](./custom-icons-integration-2026-10-02.json). Script tái kiểm tra: `.tools/custom-icons-browser.mjs` với mode `guest`, `teacher`, `student`, dùng hai tài khoản QA development hiện có; không gửi bài, sửa học liệu hoặc đổi quyền.

Ảnh: [Trang chủ desktop](./custom-icons-home-1280.png), [menu mobile](./custom-icons-menu-320.png), [reader mobile](./custom-icons-reader-390.png), [giáo viên desktop](./custom-icons-teacher-1280.png), [giáo viên mobile](./custom-icons-teacher-320.png), [XP/streak học sinh](./custom-icons-student-390.png).

## Giới hạn

- Các trạng thái trắc nghiệm/ghép cặp và tổng kết đã đổi icon, qua typecheck/build; chưa chạy lại đầy đủ hành trình runtime trong đợt tích hợp này.
- Thiết bị vật lý, trình duyệt khác Chrome, screen reader thật và deployment production: chưa kiểm chứng.
- Không dùng kiểm tra này để tuyên bố nghiệm thu lại toàn bộ V1/V2 hoặc hiệu năng production.

Đã hoàn thành phạm vi tích hợp icon. Web/API local được khởi động lại để kiểm tra bản build cuối; API từng dừng trong phiên kiểm tra, không sửa cấu hình để xử lý tình trạng đó.
