# Dropdown avatar — 2026-10-03

Yêu cầu trực tiếp: thay popup avatar bằng dropdown custom, chỉ có Trang cá nhân, Đăng xuất, About và Upgrade plans.

Đã thay `AccountControl` dùng Modal bằng `ui/account-menu.tsx`: dropdown neo phía dưới/phải avatar, không backdrop hoặc scroll lock. Bốn mục theo thứ tự Trang cá nhân → About → Upgrade plans → Đăng xuất; SVG nét đơn và màu cam/kem theo hệ Mơ & Kem. Không có tên tài khoản, khu giáo viên hoặc locale trong dropdown. Locale mobile chuyển ra footer, tiếp tục có trong hồ sơ; XP/chuỗi cạnh avatar giữ nguyên.

Menu đóng khi bấm ngoài, mất focus ra ngoài, Tab/Escape hoặc đổi route/tài khoản. Escape trả focus về avatar; ArrowDown/ArrowUp mở và chuyển mục, Home/End đến đầu/cuối. Trang cá nhân dùng route hiện có, Đăng xuất tiếp tục qua Clerk. Thêm `/about` với giới thiệu sản phẩm hiện có và `/upgrade-plans` có trạng thái chưa có thông tin gói; không tạo giá, thanh toán, thuê bao hoặc quyền mới. Hai trang thông tin không đánh dấu Bài học là mục đang chọn.

Kiểm tra build production local và typecheck pass. Chrome headless/session QA riêng, tài khoản học sinh có sẵn: 1280/390/320 px đều có đúng bốn mục, dropdown nằm dưới avatar và trong viewport, không overflow ngang, không có dialog/overlay, body overflow vẫn visible. Đã kiểm Escape/focus, ArrowDown/Home/End/Shift+Tab, bấm ngoài, ba route và đăng xuất. Không nộp đáp án, không đổi BR/FR/AC hoặc trạng thái ticket V1/V2.

Axe 4.12.1 ở 320 px có 0 violations, 2 incomplete: kiểm tham chiếu aria-controls của menu và tương phản nội dung phía sau đang bị dropdown che. Không coi kết quả này là chứng nhận accessibility toàn diện. Chưa kiểm thiết bị thật hoặc mọi browser/trạng thái lỗi auth.

[Log QA](./avatar-dropdown-2026-10-03.json), [ảnh desktop](./avatar-dropdown-1280.png), [390 px](./avatar-dropdown-390.png), [320 px](./avatar-dropdown-320.png). Bản bổ sung sau [UI Mơ & Kem](./mo-kem-ui-2026-10-03.md) và [chuỗi/EXP](./header-progress-2026-10-03.md); ghi chú menu locale của bằng chứng trước là lịch sử, hiện menu chỉ có bốn mục như trên.
