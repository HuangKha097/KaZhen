# Card redesign — 2026-10-05

Thực hiện theo yêu cầu trực tiếp của người dùng: đồng bộ card trong app với ảnh skeleton đính kèm. Đây là thay đổi giao diện riêng; không cập nhật trạng thái ticket hoặc gate trong kanban.

## Thay đổi

- Card trắng, viền kem mảnh `#eee1d8`, góc bo 22px (20px trên mobile), shadow nhẹ, padding 24px (20px trên mobile).
- Nhãn/metadata ở đầu, tiêu đề và mô tả ở giữa, đường phân cách và thao tác ở chân card. Nút chính màu be `#eed9ce`, chiều cao tối thiểu 44px.
- Áp dụng cho danh sách bài học học sinh/giáo viên, lớp học học sinh/giáo viên, hoạt động luyện tập, thử thách tuần học sinh/giáo viên, audio đã tải lên và skeleton. Các surface/card trắng còn lại dùng cùng viền, radius và shadow.
- Giữ các handler, link, điều kiện quyền truy cập, trạng thái, deadline và hành vi nghiệp vụ hiện có. Màu trạng thái thành công/cảnh báo/lỗi được giữ.

## Kiểm tra đã chạy

- `pnpm --filter @kazhen/web typecheck`: PASS sau lượt thay đổi đầu tiên.
- `pnpm --filter @kazhen/web build`: PASS ở lượt cuối sau khi hoàn thiện audio, footer và skeleton; TypeScript và 9/9 static pages đều thành công.
- `git diff --check` trên các file giao diện thay đổi: PASS.
- Browser local dùng backend hiện có `https://kazhen-api.onrender.com/api/v1`: đọc dữ liệu thật, không tạo/sửa/xóa bài học, lớp hoặc đề thi.
- Danh sách bài học: kiểm tra desktop 1440px, mobile 390px và tiếng Anh 320px. Sáu card không tràn chiều ngang; nút mở bài cao 44px, tên dài tự xuống dòng.
- Không gian giáo viên: kiểm tra card bài học, 12 card lớp, và card lớp mở rộng. Ở 390px card lớp không tràn; nút quản lý cao 44px. Mở danh sách thành viên vẫn hoạt động.
- Card hoạt động ghép cặp trong bài Chào hỏi: tiếng Anh ở 320px không tràn; nút đăng nhập xuống dòng khi cần và cao khoảng 48px.
- Đã khôi phục các viewport và ngôn ngữ sau khi kiểm tra.

## Giới hạn xác minh

Chưa kiểm chứng runtime card thử thách có dữ liệu và card audio đã upload: hai lớp đã xem không có thử thách, danh sách upload chỉ giữ trong phiên. Card lớp phía học sinh chưa được kiểm tra bằng tài khoản học sinh. Các phần này đã được đổi markup/CSS và kiểm tra qua TypeScript/build; không tuyên bố đã QA toàn bộ luồng nghiệp vụ.

Kết nối API local bị timeout DNS MongoDB và proxy Clerk cần mạng đầy đủ. Preview đã kiểm tra thành công sau khi dùng backend hiện có và cho phép kết nối mạng. Không thay cấu hình môi trường trong file, không seed database.

## Ảnh preview

- [Bài học desktop](lessons-desktop.png)
- [Bài học mobile](lessons-mobile.png)
- [Bài học giáo viên desktop](teacher-lessons-desktop.png)
- [Lớp desktop](classes-desktop.png)
- [Lớp mobile](classes-mobile.png)
- [Hoạt động tiếng Anh mobile](activity-mobile-en.png)

Chưa deploy, push hoặc commit thay đổi giao diện này. Các thay đổi QA có sẵn trong workspace được giữ nguyên.
