# Đồng bộ nút Mở bài — 2026-10-03

Nút card bài học trước đây có CSS riêng nền kem/chữ cam và background transparent trên mobile. Theo yêu cầu người dùng, `student-lessons.tsx` dùng `primary lesson-open`; bỏ màu, hover, typography và bo góc riêng để dùng cùng primary với nút Mở lớp học. Chỉ giữ bố cục/card và nút icon gọn trên mobile.

Build production (bao gồm TypeScript) và diff whitespace check thành công. Chrome local: cả5 nút có class primary, nền rgb(183,80,34), chữ trắng, bo12px, cao44px; hover dùng primary chung. Mobile320 giữ nền/chữ, kích thước44×44, aria-label đầy đủ và không tràn ngang. Bấm vẫn mở đúng route bài học. Không thêm dependency hoặc thay quyền/lượt luyện tập.

[JSON](./lesson-primary-button-2026-10-03.json), [desktop](./lesson-primary-button-1280.png), [mobile](./lesson-primary-button-320.png). Chưa kiểm chứng browser khác/thiết bị thật/deployment.
