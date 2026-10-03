# Bộ icon custom KaZhen

35 icon được tạo bằng công cụ **image_gen tích hợp** ngày 2026-10-02.
Phong cách **2D phẳng theo mẫu streak được người dùng chọn**, hình đơn giản, không viền ngoài, bóng, bevel hoặc khối phồng; palette theo `apps/web/app/globals.css`: forest `#006C49`, mint `#97F5CC`, ivory, vàng và cam.

**Quyết định thiết kế 2026-10-03:** toàn app chuyển định hướng sang [Mơ & Kem](../../../../../docs/design-guidelines.md), cam đào/nền kem. Palette xanh/mint ở trên mô tả bộ PNG hiện có và lịch sử tạo ảnh, không ràng buộc palette tương lai. Chưa tạo lại hoặc đổi màu 35 icon theo hướng mới; hình minh họa trong mockup không phải asset production.

## File sử dụng

- `<name>.png`: PNG RGBA 256 × 256 px, nền trong suốt.
- `source/<name>.png`: bản gốc do image_gen tạo, giữ nguyên alpha và độ phân giải.
- `manifest.json`: tên, nhãn, URL, kích thước và **prompt đầy đủ của từng icon**.
- `preview.png`: ảnh tổng hợp xem trước.
- `index.html`: gallery có tìm kiếm, chọn kích thước 24/32/48/64/96 px và màu nền.

Khi chạy web, mở `/images/icons/index.html` để xem gallery. Có thể mở trực tiếp file HTML; gallery không cần gọi API hoặc tải thư viện ngoài.

## Dùng trong Next.js

```tsx
import Image from "next/image";

<Image
  src="/images/icons/streak.png"
  width={32}
  height={32}
  alt=""
  className="shrink-0"
/>
```

Đường dẫn không chứa `public`. Đặt `alt=""` cho icon trang trí bên cạnh nhãn chữ.
Với icon truyền tải nội dung độc lập, dùng alt có ý nghĩa, ví dụ `alt="Chuỗi ngày học"`.
Nút chỉ có icon cần nhãn cho nút, ví dụ `aria-label="Phát audio"`.
Khai báo width/height để giữ chỗ và tránh thay đổi bố cục khi ảnh tải.
Dùng ảnh PNG 256 px cho giao diện; bản gốc phục vụ chỉnh sửa hoặc xuất kích thước khác.

## Danh mục

| File | Ý nghĩa |
| --- | --- |
| `streak.png` | chuỗi ngày |
| `star.png` | sao |
| `book.png` | sách |
| `academy.png` | lớp học |
| `clock.png` | thời gian |
| `xp.png` | kinh nghiệm |
| `lock.png` | khóa |
| `unlock.png` | mở khóa |
| `shield.png` | bảo vệ |
| `headphones.png` | nghe |
| `speaker.png` | âm thanh |
| `trophy.png` | thành tích |
| `target.png` | luyện tập |
| `puzzle.png` | ghép cặp |
| `globe.png` | công khai |
| `users.png` | học viên |
| `scroll.png` | lịch sử |
| `idea.png` | gợi ý |
| `clipboard.png` | danh sách |
| `archive.png` | lưu trữ |
| `eye.png` | xem trước |
| `rocket.png` | xuất bản |
| `edit.png` | soạn bài |
| `calendar.png` | lịch tuần |
| `progress.png` | tiến độ |
| `check.png` | hoàn thành |
| `close.png` | đóng |
| `refresh.png` | làm lại |
| `next.png` | tiếp tục |
| `play.png` | phát |
| `pause.png` | tạm dừng |
| `menu.png` | điều hướng |
| `profile.png` | hồ sơ |
| `home.png` | trang chủ |
| `settings.png` | thiết lập |

## Custom tiếp

Khi được yêu cầu tạo lại ảnh, dùng palette Mơ & Kem đã chọn, giữ phong cách 2D phẳng và bố cục/chủ thể nhất quán cho cả bộ. Cập nhật đồng bộ PNG sử dụng, bản gốc `source/`, prompt trong `manifest.json` và preview/gallery; giữ bản cũ trong archive khi cần đối chiếu. Sau thay PNG, đồng bộ URL phiên bản bằng script ở phần dưới; không tuyên bố đồng bộ thiết kế khi chỉ sửa prompt hoặc tài liệu.
Giữ ảnh thay thế dưới tên phiên bản mới nếu cần so sánh. PNG là ảnh raster; bộ này không có file SVG vector.

## Kiểm chứng

Đã kiểm tra giải mã PNG, kích thước 256 × 256, kênh alpha, có pixel trong suốt và pixel đặc cho mọi icon; đã xem ảnh tổng hợp để đối chiếu chủ thể và phong cách.
Bằng chứng: `docs/validation/custom-icons-flat-2026-10-02.json`.

Các control/trạng thái bài học, audio, trắc nghiệm, ghép cặp, XP/streak và khu giáo viên tiếp tục dùng bộ icon qua `apps/web/app/ui/app-icon.tsx`. Từ bản Mơ & Kem ngày 2026-10-03, sidebar/bar đáy dùng SVG nét đơn trong `navigation-icon.tsx` để theo màu theme; ba minh họa mới có [nguồn riêng](../mo-kem/README.md). Bộ PNG tại đây chưa được tạo lại màu cam.

```tsx
import { AppIcon } from "./ui/app-icon";

<AppIcon name="streak" size={28} />
```

Component dùng `next/image`, giữ kích thước cố định và mặc định ẩn icon trang trí khỏi accessibility tree. Truyền `alt` khi icon biểu thị trạng thái độc lập; nút chỉ có icon vẫn cần `aria-label` riêng.

URL của mỗi icon có phiên bản SHA-256 từ nội dung PNG (`?v=…`), giúp app tải thiết kế mới khi thay ảnh cùng tên. `pnpm --filter @kazhen/web dev` và `build` tự đồng bộ danh sách URL. Nếu vừa đổi ảnh và muốn chạy typecheck trước, chạy `node apps/web/scripts/sync-app-icons.mjs` tại root repository; có thể kiểm tra đồng bộ bằng cờ `--check`.
