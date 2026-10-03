# Favicon quyển vở — 2026-10-03

Theo yêu cầu người dùng, thêm `apps/web/app/icon.svg` dùng nguyên ba path/màu của `BrandMark` quyển vở cam đang có, kích thước32×32. Không có icon metadata local trước đó. Dùng [file convention icon của Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons), không thêm thư viện hoặc chỉnh branding các phần khác.

Build production thành công, có route static `/icon.svg`. Kiểm tra HTTP local: home, Classes và Sign-in đều có một link rel=icon tới SVG mới; asset HTTP200, MIME image/svg+xml, XML hợp lệ32×32 có3path. [JSON](./book-favicon-2026-10-03.json). Chưa kiểm tra icon tab trên mọi browser/thiết bị hoặc deployment.
