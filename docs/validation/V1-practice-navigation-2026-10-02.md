# Bảo trì V1: mở bài luyện tập trong tab riêng

## Phạm vi

- Yêu cầu bổ sung của người dùng ngày 2026-10-02 cho luồng trắc nghiệm, game ghép cặp và lịch sử lượt làm (P3-03, P3-04, P4-03 đã nghiệm thu).
- Mỗi liên kết luyện tập mở một tab trình duyệt mới tại `/practice?activityId=<id>&lessonId=<id>`.
- Liên kết tiếp tục hoặc xem kết quả từ lịch sử có thêm `attemptId=<id>` để mở đúng lượt.
- Nút quay lại bài học dùng `/?lessonId=<id>` để khôi phục trình đọc bài học.

## Thay đổi

- `apps/web/app/student-lessons.tsx`: thay màn hình luyện tập nội tuyến bằng liên kết mở tab mới tại cả danh sách hoạt động, nút cuối bài và lịch sử; hỗ trợ mở lại bài học bằng `lessonId` trong URL.
- `apps/web/app/practice/page.tsx`, `practice-page-content.tsx`, `practice-route.ts`: thêm route riêng, tạo URL và kiểm tra hoạt động/lượt làm qua API hiện có trước khi hiện bài luyện tập.
- `apps/web/app/quiz-practice.tsx`, `matching-practice.tsx`: khi bắt đầu lượt mới thành công, bỏ `attemptId` cũ khỏi URL.
- `docs/prd.md` §4.1 và `docs/plan.md` §2.2: cập nhật luồng học sinh và URL kỹ thuật. Không đổi BR, AC hay API.

## Kiểm tra

- `pnpm --filter @kazhen/web typecheck`: đạt.
- `pnpm --filter @kazhen/web build`: đạt; Next.js nhận route động `/practice`.
- Trình duyệt tại `http://localhost:3000/practice?activityId=activity-test&lessonId=lesson-test`: trang mở với đúng hai tham số và hiện yêu cầu đăng nhập cho khách.
- Chưa kiểm chứng bằng trình duyệt có tài khoản học sinh và dữ liệu bài học thật: thao tác mở tab từ bài học, làm bài, tiếp tục lượt, xem kết quả và quay lại bài học.

## Lưu ý

- Các ID trong URL chỉ dùng để định tuyến; API vẫn xác thực quyền truy cập và quan hệ giữa bài học, hoạt động, lượt làm.
- Các thay đổi V2 và V1 P1-04 đã tồn tại trong working tree trước đợt bảo trì này; không thuộc phạm vi biên bản này.
