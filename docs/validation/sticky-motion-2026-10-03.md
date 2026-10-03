# Sticky top bar và Motion React — 2026-10-03

Điều chỉnh sau cùng của người dùng: top bar giữ sticky nhưng hình thức không đổi khi cuộn, bỏ viền/bóng của bản được ghi bên dưới và bỏ theo dõi scroll trong shell. Kiểm tra bản cuối nằm tại [sidebar/auth/top evidence](./sidebar-auth-slogan-2026-10-03.md); biên bản và JSON dưới đây giữ lịch sử kiểm tra trước điều chỉnh này.

Yêu cầu trực tiếp: top bar ghim khi cuộn, hiệu ứng Motion React dùng chung toàn app, chỉnh nền top phủ toàn bộ vùng nội dung và căn nhóm bên trong theo max-width.

Thực hiện:

- `ApplicationShell` giữ header ngoài vùng chuyển động; header sticky `top: 0`, z-index 45, nền đặc và viền/bóng nhẹ khi cuộn. Nền rộng toàn workspace; `.workspace-header-inner` giới hạn 1160 px, căn/padding cùng main.
- `PageMotion` dùng `useAnimate` cho route/tab và các khối mới được gắn vào DOM, bao gồm lesson cards, surface, profile, teacher panels và vùng practice. Fade route 180 ms; reveal 220 ms, dịch chuyển 8 px, stagger tối đa 100 ms. Observer chỉ xử lý node thêm mới, không theo dõi mỗi lần gõ/chọn/class thay đổi. Không key/remount children và không đợi animation để điều hướng.
- Navbar/avatar dùng motion hover/tap; dropdown dùng motion enter, giữ đúng 4 mục và hành vi bàn phím. Dialog/AnimatedButton hiện có dùng cùng MotionConfig. Focus menu/trigger có `preventScroll`.
- `useReducedMotion` bỏ hiệu ứng route/reveal/gesture. Nội dung SSR vẫn hiện; không cần animation để đọc/bấm. Không thêm dependency hoặc đổi API/scoring.

Kiểm tra production local trên Chrome headless:

- Sticky ở 1280/320 px: header có vị trí `sticky`, top = 0 sau khi cuộn, không tràn ngang.
- Dropdown có đúng 4 mục, focus menuitem, Escape trở lại avatar. Vị trí cuộn trước và sau mở/Escape được kiểm tra bổ sung trong shared-shell JSON.
- Route dùng browser animation API; header/sidebar/avatar/progress giữ DOM, không phát request progress do chuyển trang, không đổi EXP thành dấu “—”.
- Giả lập reduced motion: chuyển sang Classes có 0 animation API call mới và 0 running animations.
- Axe Classes mobile: 0 violations, 1 incomplete về heading-order của empty challenge hiện có. Home mobile: 0 violations, 0 incomplete. Không tuyên bố mọi trạng thái đã nghiệm thu.
- Build production và TypeScript thành công. Phân trang kiểm tra lại trên bản có Motion ở 1280/768/390/320 px vẫn có chiều cao cố định và nằm sát đáy khung; auth/practice giữ main/khung riêng.

Bằng chứng: [Motion JSON](sticky-motion-2026-10-03.json), [shared-shell/focus/width JSON](shared-shell-2026-10-03.json), [pagination JSON](lesson-pagination-fixed-box-2026-10-03.json), [mobile sticky](sticky-header-320.png), [desktop rộng](sticky-header-1920.png).

Nguồn API: [Motion useAnimate](https://motion.dev/docs/react-use-animate), [Motion accessibility](https://motion.dev/docs/react-accessibility). Giới hạn: Chrome/local; chưa kiểm tra thiết bị thật, mọi browser hoặc deployment. CSS feedback/trạng thái hiện có vẫn được giữ; không chuyển mọi animation CSS của app sang Motion trong đợt này.
