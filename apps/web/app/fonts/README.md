# Font giao diện Mơ & Kem

`nunito-sans-variable.ttf` là Nunito Sans variable, bản upright, lấy ngày 2026-10-03 từ repository chính thức [Google Fonts / Nunito Sans](https://github.com/google/fonts/tree/main/ofl/nunitosans). File nguồn: `NunitoSans[YTLC,opsz,wdth,wght].ttf`, 571.240 byte. Giấy phép SIL Open Font License được lưu nguyên văn tại [OFL-Nunito-Sans.txt](./OFL-Nunito-Sans.txt).

App nạp file bằng `next/font/local`, weight 200–1000, `display: swap`; không tải Nunito từ Google khi build. Noto Sans SC tiếp tục dùng loader `next/font/google` trong `layout.tsx`. Kiểm tra tải font local và glyph trong các màn đã xem: [bằng chứng UI](../../../../docs/validation/mo-kem-ui-2026-10-03.md).

`../ui/auth-lettering.ts` chứa đường nét glyph trích từ chính file này ở weight 800 bằng fontTools 4.66.1, để slogan auth có hiệu ứng vẽ chữ SVG. Công cụ trích font chỉ dùng khi tạo asset, không phải dependency runtime của app. Giấy phép OFL trên cũng áp dụng cho nguồn glyph; tiêu đề ngữ nghĩa được giữ riêng trong `auth-slogan.tsx`.
