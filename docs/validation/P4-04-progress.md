# P4-04 — kiểm thử tích hợp lỗi và lưu dữ liệu

- Trạng thái: **Done** (2026-10-01).
- Phạm vi: lỗi mạng/DB, retry, request đồng thời, dữ liệu qua phiên độc lập và quyền sở hữu. Đối chiếu FR-09/10, BR-01/02/06, AC-05/10.
- Dependency đã đọc: [P4-02](./P4-02-progress.md), [P4-03](./P4-03-progress.md).
- Bằng chứng máy đọc được: [P4-04-db-evidence.json](./P4-04-db-evidence.json).

## Kiểm thử

`apps/api/test/p4-04-integration.test.mjs` chạy NestJS HTTP local với repository thật, transaction và unique indexes trên một database Atlas development riêng. Guard xác thực trong bài thử dùng hai danh tính giả để cô lập kịch bản; không dùng kết quả này để khẳng định đã kiểm thử Clerk hoặc hai thiết bị vật lý. Bài thử luôn xóa database riêng sau khi chạy.

1. Mô phỏng mất phản hồi sau khi server tạo lượt; phiên HTTP thứ hai retry cùng operation key. Atlas chỉ có một attempt.
2. Mô phỏng mất phản hồi sau khi lưu câu trả lời; phiên thứ hai retry và đọc lại từ Atlas. Hai câu trả lời vẫn còn, không nhân đôi hoặc ghi đè.
3. Tài khoản khác nhận HTTP 403 khi đọc chi tiết, nộp câu trả lời hoặc hoàn thành lượt. Lịch sử của tài khoản khác rỗng; dữ liệu chủ sở hữu không đổi.
4. Ép lỗi ghi XP giữa transaction hoàn thành: HTTP 500 không có payload thành công; attempt vẫn `in_progress`, không có XP event hoặc DailyActivity, hai câu trả lời vẫn còn.
5. Retry cùng completion key sau lỗi DB: giao dịch thành công. Sau đó mô phỏng mất phản hồi HTTP đã ghi; retry từ phiên thứ hai trả `completed`, tổng 10 XP; Atlas chỉ có một XP event và một DailyActivity.
6. Hai request tạo lượt đồng thời với cùng key và hai request hoàn thành đồng thời cho lượt mới: cuối cùng có đúng hai attempt, hai XP event (mỗi lượt một), điểm lượt mới `50.00`; kết quả và lịch sử đọc được từ phiên độc lập.

P4-03 đã kiểm tra riêng hai phiên Chromium đăng nhập độc lập qua Clerk development và Atlas development: kết quả/XP còn sau reload và phiên thứ hai tiếp tục đúng attempt. Kết hợp với kiểm thử fault/race P4-04, điều kiện ticket trong `kanban.md` đã đạt. Hai thiết bị vật lý và ma trận browser/device là phạm vi P5-02, **chưa kiểm chứng** ở đây.

## Validation chạy

- `pnpm --filter @kazhen/api build`: đạt.
- `node --test apps/api/test/p4-04-integration.test.mjs`: 1/1 đạt; fixture database đã xóa.
- `node --test apps/api/test/completion-contract.test.mjs apps/api/test/resume-history-contract.test.mjs apps/web/test/practice-api.test.mjs`: 19/19 đạt.
- `git diff --check`: đạt; chỉ có cảnh báo chuẩn hóa LF/CRLF từ Git.

## Dọn fixture P4-03

Kiểm tra sau nghiệm thu P4-03 phát hiện một attempt, một XP event 10 XP và một DailyActivity còn trong Atlas development. Đã chạy cleanup script P4-03 thành công, xóa script thử nghiệm khỏi workspace, xác nhận file state/URL đăng nhập tạm không còn. Ghi chú đối chiếu cũng được bổ sung vào báo cáo P4-03.
