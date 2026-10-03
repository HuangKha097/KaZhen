# Chuỗi học và EXP cạnh avatar

Yêu cầu trực tiếp bổ sung ngày 2026-10-03: hiển thị chuỗi và EXP cạnh avatar trên top bar của UI Mơ & Kem.

Đã thêm `HeaderProgress` trong `apps/web/app/learning-shell.tsx`, dùng API `/me/progress` hiện có và icon `streak`/`xp` của app. Số chưa tải/tải lỗi hiển thị “—”; không giả số 0 hoặc cộng thưởng tại client. Làm mới khi đổi route, focus cửa sổ hoặc quay lại tab; bỏ response cũ khi đổi tài khoản/unmount. Khách không có cụm chỉ số. Mobile ẩn chữ ngày/icon EXP phụ và đưa lựa chọn ngôn ngữ vào dialog tài khoản để header gọn.

Kiểm tra local production build trên Chrome headless: build và typecheck pass; chỉ số tài khoản QA là 3 ngày/120 EXP, khớp API 200. Không tràn ngang tại 1280/390/320 px; cụm chỉ số ở bên trái avatar. Axe ở 320 px có 0 violations/0 incomplete. Không nộp đáp án hoặc thay đổi luật XP/streak. Chưa kiểm tra thiết bị thật hoặc mọi trạng thái lỗi mạng.

[Log kiểm tra](./header-progress-2026-10-03.json), [desktop](./header-progress-1280.png), [mobile 390](./header-progress-390.png), [mobile 320](./header-progress-320.png). Đây là phần bổ sung sau [triển khai Mơ & Kem](./mo-kem-ui-2026-10-03.md), không đổi trạng thái ticket V1/V2.
