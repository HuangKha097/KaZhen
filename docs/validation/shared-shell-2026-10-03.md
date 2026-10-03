# Root shell dùng chung — 2026-10-03

Phạm vi: yêu cầu UI trực tiếp của người dùng; đưa navbar/top bar vào root layout để giữ nguyên khi chuyển trang. Không đổi BR/AC hoặc trạng thái ticket V2.

`app/layout.tsx` gắn `ApplicationShell` một lần trong `AppProviders`. Home, Classes, Profile, reader và trang thông tin tài khoản chỉ trả nội dung. Header progress không phụ thuộc pathname; refresh khi đổi tài khoản/focus/visibility và giữ dữ liệu đã tải của đúng tài khoản nếu refresh nền lỗi. Auth/practice giữ khung chuyên biệt.

Kiểm tra Chrome headless trên production local:

- Tài khoản QA học sinh: Classes, About, Upgrade plans, reader, Profile và mobile Classes giữ nguyên DOM navbar/header/avatar/progress; không xuất hiện dấu “—” khi chuyển trang. Không gọi `/me/progress` do điều hướng; Profile vẫn có một request riêng cho nội dung hồ sơ.
- Tài khoản QA giáo viên: liên kết `?tab=audio` rồi `?tab=lessons` giữ nguyên shell và tiêu đề đang soạn chưa lưu. Chỉ sửa state local trong browser, không lưu/xuất bản bài học; đã đăng xuất phiên QA.
- Root mới có đúng một `main`; auth/practice không có workspace header. Build production cuối cùng tiếp tục giữ shell khi chuyển từ home sang Classes.
- Typecheck và production build thành công. Axe trên Profile mobile: 0 violations, 1 incomplete cho hai ký hiệu trang trí; không tuyên bố mọi trạng thái đã nghiệm thu.

Bằng chứng: [JSON](shared-shell-2026-10-03.json), [Profile 320 px](shared-shell-profile-320.png), kiểm tra bản build cuối trong [pagination JSON](lesson-pagination-fixed-box-2026-10-03.json).

Giới hạn: Chrome local; hard reload và đi vào auth/practice vẫn theo vòng đời trang/khung riêng. Chưa kiểm chứng mọi browser hoặc môi trường deployed. Node local 26.7.0; không thay baseline runtime trong plan.
