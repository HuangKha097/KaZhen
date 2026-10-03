# Sidebar và slogan auth — 2026-10-03

Yêu cầu trực tiếp của người dùng: mục sidebar có hình dáng theo trang, Hồ sơ chỉ hiện khi đã đăng nhập; slogan auth có nét chữ lặp và subtitle lật. Điều chỉnh tiếp theo: nền auth sáng hơn, tiêu đề in hoa viết nhanh từng chữ từ trái sang phải, sidebar nối liền nền nội dung, hover chỉ đổi màu chữ.

Thực hiện:

- `ApplicationShell` giữ cùng root; danh sách học sinh/khách lọc Hồ sơ theo `useAuth().userId`. Mobile khách dùng hai cột, đăng nhập ba cột; teacher vẫn bốn khu hiện có.
- Sidebar kem `#FFF8F2`, tab được chọn dùng nền `#FFFDFB` cùng main, kéo sát mép và nối bằng hai đường cong lõm. Motion indicator có layoutId riêng desktop/mobile, chuyển theo URL; nhãn/aria-current vẫn tồn tại. Hover chỉ đổi màu nhãn, không thêm nền hoặc đổi màu icon.
- Theo yêu cầu sau cùng, top giữ sticky nhưng không thêm viền/bóng hoặc đổi nền khi cuộn. Bỏ state và subscription scroll khỏi shell; nền vẫn phủ toàn vùng workspace, inner max-width 1160 px.
- Auth gần trắng `#FFFEFD`; ShapeGrid có nét cam opacity 0,055 và lớp canvas opacity 0,55. Giữ canvas phía sau form, không nhận pointer/focus.
- Tiêu đề **HỆ THỐNG LUYỆN TẬP TIẾNG TRUNG**, outline font Nunito Sans local weight 800, không thêm font parser runtime. Motion vẽ/tô từng glyph 180 ms, stagger 45 ms; hoàn tất khoảng 1,3 giây, giữ rồi lặp toàn chữ sau 5,5 giây. Subtitle lật ba câu mỗi 4,5 giây. Giữ h1 ngữ nghĩa, SVG aria-hidden; reserve chiều cao để form không nhảy. Reduced motion dùng chữ/subtitle tĩnh; tab ẩn dừng vòng chuyển động.

Kiểm tra build production local, Chrome headless, tài khoản QA sẵn có:

- Guest desktop/mobile có hai mục; student có ba mục và chọn Hồ sơ đúng route. Header/sidebar/avatar/progress giữ DOM qua chuyển trang; không có chuyển EXP thành dấu “—”. Profile có request progress riêng của trang.
- Mục chọn chạm đúng mép sidebar ở 1280/1920 px (224/250 px). Các màn đăng nhập/đăng ký ở 1280/390/320 px có đúng một main, form giữ nguyên control, tiêu đề hiện và không tràn ngang.
- Hover thực tế: background link vẫn transparent, màu icon vẫn `rgb(102,89,80)`, nhãn đổi sang `rgb(167,68,27)`; nền tab bằng main `rgb(255,253,251)`. Auth nền `rgb(255,254,253)`, canvas opacity 0,55; tiếng Anh có 23 glyph và không tràn ngang. Sidebar teacher vẫn có bốn mục hiện có.
- Top 1280/320 px trước/sau cuộn500px: vẫn `position: sticky`, top0, nền `rgb(255,253,251)`, box-shadow none, border-bottom0px, class giữ `workspace-header`; không tràn ngang. [Desktop](./sticky-flat-header-1280.png), [mobile](./sticky-flat-header-320.png).
- Vòng viết thực tế: 3 glyph đã tô sau 260 ms, 12 sau tổng 660 ms, toàn bộ 25 sau tổng 1560 ms trong lần đo; tất cả là prefix từ trái sang phải. Subtitle đổi chỉ số 0→1; vị trí form desktop giữ 188,03 px. Reduced motion giữ toàn chữ đã tô và subtitle 0 sau 5 giây.
- Axe login: 0 violations, 1 incomplete về contrast do canvas/pseudo/gradient và phần branding Clerk; không tuyên bố contrast tự động đã xác nhận hết.
- `pnpm --filter @kazhen/web typecheck`, build production và `git diff --check` trên các file UI liên quan đều thành công. Không cập nhật trạng thái ticket hoặc BR/AC; chưa kiểm tra thiết bị thật, browser khác hoặc deployment.

Dữ liệu: [JSON](./sidebar-auth-slogan-2026-10-03.json). Ảnh: [sidebar](./sidebar-curved-home-1280.png), [Classes](./sidebar-curved-classes-1280.png), [Profile](./sidebar-curved-profile-1280.png), [guest mobile](./sidebar-guest-320.png), [login desktop](./auth-slogan-sign-in-1280.png), [login mobile](./auth-slogan-sign-in-320.png), [signup desktop](./auth-slogan-sign-up-1280.png), [signup mobile](./auth-slogan-sign-up-320.png).
