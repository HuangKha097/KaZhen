# React Bits auth và banner — 2026-10-03

Thực hiện theo lệnh người dùng: cài `@react-bits/ShapeGrid-TS-CSS` và `@react-bits/MorphSlider-TS-CSS` qua shadcn; sau đó đổi home thành banner ảnh toàn khung không chữ/CTA/nút. ShapeGrid được chỉnh nền sáng hơn theo yêu cầu tiếp theo.

- Component, CSS và bản giấy phép upstream MIT + Commons Clause nằm trong `apps/web/app/ui/react-bits`; README/source-manifest lưu nguồn, hash và các điều chỉnh. Thêm/pin `ogl` 1.0.11, `gsap` 3.15.0. Không thay provider/auth hoặc API.
- ShapeGrid trang trí hai trang auth, nền gần trắng, alpha fade cùng màu để không xuất hiện quầng xám. Pointer events none; reduced motion vẽ tĩnh, resize redraw, dừng loop khi tab ẩn/offscreen.
- MorphSlider dùng ba ảnh minh họa local, fit cover để phủ banner (cắt phần ảnh theo tỷ lệ khung), không nút/link/headings/captions/indicators. Tự đổi 6 giây, pause hover/focus; phím trái/phải và kéo vẫn hoạt động. Reduced motion/thiếu WebGL dùng ảnh tĩnh có phím đổi ảnh. Cleanup rendering và load texture khi unmount.

Kiểm tra build production local/Chrome headless:

- Banner rộng bằng vùng nội dung: 972×320 desktop, 288×180 mobile320; 0 nút/link/headings, không tràn ngang. WebGL hoạt động; ArrowRight đổi slide0→1; giữ focus hơn6giây vẫn1, Tab ra ngoài tiếp tục tới2.
- Login/signup 1280/390/320: canvas phủ viewport, một main, 2/3 form controls, không tràn ngang, pointer events none. Pixel mép canvas [254,253,252,255], không quầng tối.
- Reduced motion: banner không WebGL, fallback có phím đổi ảnh; ShapeGrid không gọi clearRect trong500ms quan sát. WebGL bị giả lập trả null cũng fallback và đổi ảnh được.
- Axe home: 0 violations, 0 incomplete. Auth signup: 0 violations, 1 incomplete contrast liên quan canvas/pseudo/gradient/branding Clerk. Không suy ra mọi trạng thái hoặc browser đã kiểm tra.
- Build/typecheck thành công; chưa đo hiệu năng GPU, kiểm tra browser khác, thiết bị thật hoặc deployment.

[Dữ liệu JSON](./react-bits-auth-home-2026-10-03.json), [banner desktop](./react-bits-banner-1280.png), [banner mobile](./react-bits-banner-320.png), [auth/slogan cuối](./sidebar-auth-slogan-2026-10-03.md).
