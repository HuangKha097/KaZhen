# P4-03 — nghiệm thu UI kết quả, lịch sử, XP/streak và luyện lại

- Trạng thái: **Done** (2026-10-01).
- Phạm vi: UI học sinh cho FR-09/10, AC-10; áp dụng BR-01/02/03/06 từ các dependency P4-01/P4-02. Đã đọc thêm bằng chứng P3-05 cho lịch sử và quyền truy cập.

## Triển khai

- `apps/web/app/practice-completion.tsx`: gọi API hoàn thành bằng operation key giữ nguyên khi retry; chỉ hiện kết quả/XP sau khi backend xác nhận `completed`. Lỗi request hiển thị trạng thái chưa xác nhận và cho thử lại.
- `apps/web/app/quiz-practice.tsx`, `apps/web/app/matching-practice.tsx`: dùng chung bước xác nhận hoàn thành, lấy điểm và tiến độ từ backend; luyện lại tạo operation key và attempt ID mới; mở lại attempt chính xác từ lịch sử.
- `apps/web/app/student-lessons.tsx`: lịch sử phân trang từ API, tiếp tục lượt dở dang, xem lại lượt hoàn thành, hiển thị XP/streak/ngày luyện; không mở nội dung đã mất quyền.
- `apps/web/app/practice-api.ts`: giữ metadata phân trang, tạo operation key bằng UUID.
- `apps/web/test/practice-api.test.mjs`: kiểm tra contract client cho lịch sử, completion, progress và Bearer/no-store.

## Kiểm chứng

- `pnpm --filter @kazhen/web build`: đạt, gồm TypeScript. `pnpm --filter @kazhen/api build`: đạt.
- `node --test apps/web/test/practice-api.test.mjs`: 1/1 đạt.
- `node --test apps/api/test/completion-contract.test.mjs apps/api/test/resume-history-contract.test.mjs apps/api/test/streak-contract.test.mjs`: 28/28 đạt.
- Browser thực: hai phiên Chromium độc lập, cùng đăng nhập một tài khoản học sinh thử nghiệm qua Clerk development; Next.js và NestJS local kết nối MongoDB Atlas development. Bài công khai “Phần 1 - [Luyện nghe tiếng Trung]Tiệm caffe P1”, hoạt động trắc nghiệm một đơn vị.
  1. Lượt `6abde2311417eb3208725c0f`: trả lời sai, UI chỉ báo hoàn thành sau phản hồi API, điểm `0.00/100`, `+10 XP`, tổng `10 XP`, streak `1 ngày`. Reload phiên thứ nhất: lịch sử vẫn có lượt và XP/streak đúng; xem lại không tăng XP.
  2. Luyện lại tạo `6abde2811417eb3208725c13`. Phiên Chromium thứ hai đăng nhập cùng tài khoản thấy lượt này ở trạng thái dở dang, tiếp tục đúng ID, hoàn thành và thấy tổng `20 XP`.
  3. Luyện lại lần nữa tạo `6abde3821417eb3208725c16`. Chặn request `/complete` trong Chromium: UI hiện “Chưa xác nhận hoàn thành”, không báo XP; API vẫn cho thấy attempt `in_progress`, tổng `20 XP` dù đáp án đã lưu. Bỏ chặn và bấm “Thử ghi nhận lại”: điểm `100.00/100`, `+10 XP`, tổng `30 XP`, streak vẫn `1 ngày`.
  4. Reload phiên thứ nhất: lịch sử hiện đủ ba lượt hoàn thành với điểm `100.00`, `0.00`, `0.00`; tổng `30 XP`, streak `1 ngày`.
- Đối chiếu trực tiếp Atlas trước khi dọn fixture: ba attempt `completed`, ba creation key khác nhau, ba completion key khác nhau, ba XP event tổng `30 XP`, một DailyActivity. Tài khoản và dữ liệu thử nghiệm đã được xóa khỏi Clerk development và Atlas development bằng `.tools/p403-browser-fixture.mjs cleanup`; hai phiên Chromium đã đóng.

**Bổ sung dọn fixture 2026-10-01:** Khi bắt đầu P4-04, kiểm tra lại script fixture còn một attempt `completed`, một XP event `10 XP` và một DailyActivity của tài khoản thử nghiệm. Đã chạy lại `.tools/p403-browser-fixture.mjs cleanup` thành công, xóa script tạm khỏi workspace và xác nhận hai file trạng thái/URL tạm không còn. Bằng chứng P4-03 ở trên là kết quả kiểm thử tại thời điểm đó; không dùng trạng thái cleanup ghi trước để suy ra dữ liệu thử nghiệm còn lại đã được dọn hết.

Điều kiện P4-03 được chứng minh bằng dữ liệu ghi thật và hai phiên đăng nhập độc lập. Chưa thử trên **hai thiết bị vật lý**; ma trận thiết bị là phạm vi QA P5-02. Game ghép cặp dùng cùng cổng hoàn thành trong code, nhưng phiên browser này chỉ chạy trắc nghiệm vì bài công khai có hoạt động trắc nghiệm.
