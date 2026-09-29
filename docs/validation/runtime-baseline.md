# P0-02 — Scaffold tối thiểu và kiểm chứng phiên bản

Ngày thực hiện: 2026-09-29, Windows x64. Kết quả: đủ điều kiện Done của P0-02 sau các kiểm tra bên dưới.

## Phạm vi và nguồn

Đã đọc [AGENTS.md](../../AGENTS.md), P0-02 trong [kanban](../kanban.md), ràng buộc/scope PRD §2–3, plan §2.1 và [baseline P0-01](phase-0-baseline.md). Dependency P0-01 đã Done. Ticket này không nghiệm thu FR/AC sản phẩm và không đổi BR.

Thành phần tạo: pnpm workspace/lockfile chung, exact pins, `.node-version`, TypeScript dùng chung và từng app; Next.js App Router + Tailwind/PostCSS với một trang kiểm tra; NestJS ESM với GET `/api/v1/health`; scripts install qua pnpm, build/typecheck/start; placeholder `.env.example` từng app; README. Cập nhật riêng tiến độ P0-02 và tổng quan liên quan trong kanban.

Không tạo auth/DB/media/email, UI bài học/game/giáo viên, tài nguyên provider hoặc deployment. Các SDK Clerk/Mongoose/Cloudinary/Resend, Swagger/DTO và Nest CLI chưa cần cho scaffold nên chưa cài; không suy ra chúng đã tương thích runtime từ ticket này.

## Runtime và dependency thực tế

| Thành phần | Phiên bản đã chạy/cài |
| --- | --- |
| Node | 24.21.0, binary Windows x64 từ nodejs.org |
| pnpm | 12.6.0, native Windows x64 |
| Next.js | 16.3.6 |
| React / React DOM | 19.3.0 / 19.3.0 |
| Nest common/core/platform-express | 12.1.1 |
| TypeScript | 6.0.3 |
| Tailwind / @tailwindcss/postcss | 4.3.3 / 4.3.3 |
| reflect-metadata / rxjs | 0.2.2 / 7.8.2 |
| @types/node | 24.10.0 |
| @types/react / @types/react-dom | 19.3.0 / 19.3.0 |

Các package hỗ trợ PostCSS/types chưa có pin trong plan được pin exact sau xác minh registry; không nâng hoặc thay các pin đã chốt. [Manifest máy đọc được](p0-02-packages.json) ghi 16 khai báo dependency/devDependency của hai apps, installed version, engines, peers và optional peers từ package đã cài; tất cả installed versions trùng pin.

Node toàn máy lúc đầu là 24.19.0, pnpm toàn máy 11.19.0. Đã dùng `.tools/node.exe` và `.tools/pnpm.exe` riêng trong workspace, không thay bản toàn máy. Node tải từ `https://nodejs.org/dist/v24.21.0/win-x64/node.exe`, so SHA-256 với `SHASUMS256.txt` cùng release: `ba4e6d110e8c1592a1ecd390f6b05f3da124b13871a5be62b341a07a853c6c32`. [Release chính thức](https://nodejs.org/en/blog/release/v24.21.0).

`pnpm-workspace.yaml` đặt `engineStrict: true`, `strictPeerDependencies: true`, `savePrefix: ''`; đọc lại bằng `pnpm config get engineStrict` và `pnpm config get strictPeerDependencies` đều trả `true`. Cấu hình theo [pnpm settings](https://pnpm.io/settings); file `.npmrc` thử ban đầu đã bỏ vì không dùng cho các settings này ở pnpm 12.

pnpm tự ghi `minimumReleaseAgeExclude` giới hạn đúng ba pin NestJS 12.1.1 đã được plan yêu cầu. Không tắt chính sách tuổi release toàn cục. Lockfile do pnpm 12 sinh gồm hai YAML documents (package manager và workspace); giữ nguyên định dạng của công cụ.

## Kiểm tra và kết quả

Các lệnh dưới dùng PATH ưu tiên `.tools` theo README; install/build được chạy ngoài sandbox sau khi sandbox không chạy được pnpm native/truy cập registry.

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Registry exact versions | HTTP 200 cho pnpm, Next, React, Nest, TypeScript, Tailwind/PostCSS và types đã chọn; metadata engines/peers đọc được |
| `pnpm install --store-dir .tools/pnpm-store` | Exit 0; scope 3 workspace projects, 141 packages added; sinh lockfile |
| `pnpm install --frozen-lockfile --store-dir .tools/pnpm-store` | Exit 0; lockfile up to date, bỏ bước resolution; kiểm tra cuối sau bật strict vẫn đạt |
| Hash lockfile trước/sau frozen install cuối | Không đổi: `52B8A03DAF313F6D7B1AA09A2B83FD9600422388685C062C0061D6BDE68D8E5E` |
| `pnpm typecheck` | Exit 0 cho API `tsc --noEmit`, web `next typegen && tsc --noEmit` |
| `pnpm build` | Exit 0 cho API và web; Next 16.3.6/Turbopack compile thành công, prerender `/` và `/_not-found` |
| `pnpm start` | Next ready trên 3000; Nest khởi chạy và map GET `/api/v1/health` trên 3001 |
| HTTP web | GET `http://localhost:3000` trả 200, HTML chứa Kazhen/P0-02 |
| HTTP API | GET `http://localhost:3001/api/v1/health` trả 200 và đúng `{"status":"ok","service":"api"}` |
| Browser | agent-browser 0.38.1, Chrome headless 153.0.0.0 trên Windows; mở `/` thành công, heading và hai đoạn nội dung hiển thị |
| CSS thực tế | main có background `lab(98.1563 -5.60117 2.75913)` và padding `32px`; Tailwind áp dụng, không chỉ có class trong HTML |
| Browser errors/console | Không có output lỗi từ lệnh `errors` hoặc `console`; không có `[data-nextjs-dialog]` |
| Review React | Hai server components tĩnh, không hooks/client state/fetch waterfall, semantic main/h1, lang vi; không thêm nghiệp vụ |

[Screenshot Chrome đã xem trực tiếp](p0-02-browser.png) cho thấy trang có nội dung và nền/card Tailwind, không trang trắng/overlay. Đây là kiểm tra desktop tối thiểu, không phải ma trận browser/device hoặc nghiệm thu UI V1.

Trước start, `netstat -ano -p tcp` không có kết nối ở 3000/3001; đã khởi chạy thành công đúng cổng. Sau smoke test đã đóng phiên agent-browser và dừng hai server kiểm thử; không còn listener 3000/3001 trong kiểm tra netstat. API lấy `process.env.PORT` trước fallback 3001, validate số nguyên 1–65535; Render thực tế **Chưa kiểm chứng**, không đổi local port.

## Lỗi gặp và xử lý trong phạm vi

- Tải qua PowerShell không trả dữ liệu, đã dừng; tải qua Node fetch có timeout thành công và kiểm tra checksum trước dùng binary.
- pnpm 12 native bị treo trong sandbox; ngoài sandbox chạy được. Cài pnpm tool với scripts disabled ban đầu để đọc package; dùng native binary đã có trong package `@pnpm/exe.win32-x64` làm `.tools/pnpm.exe`. Không dựa vào đường dẫn `bin/pnpm.cjs` của pnpm cũ.
- Typecheck đầu tiên báo TS1479 vì cấu hình CJS trong API trong khi NestJS 12 là ESM. Đã sửa `type: module` và import `./app.module.js`; typecheck/build/start/health sau sửa đều đạt. Đây là điều chỉnh cấu hình scaffold, không thay versions/architecture trong plan.

## Hạn chế và bàn giao

- Frozen install được kiểm tra trên workspace vừa cài, cùng máy Windows; chưa chạy CI/Linux/Render/Vercel. `.tools`, node_modules và build output được ignore; checkout mới phải chuẩn bị runtime đúng pin rồi chạy các lệnh trong README.
- Chưa xác minh engine/peer/runtime của SDK tích hợp chưa cài; chưa có resource, credentials, origins thật hoặc quota. Health chỉ là liveness của Nest process, không khẳng định web → API → Atlas hoặc bất cứ provider nào hoạt động.
- `.env.example` chỉ có placeholder, không có secret/URL provider được bịa. API đọc PORT từ process environment; không cần `.env` để chạy scaffold.
- Plan, PRD, AGENTS và báo cáo P0-01 giữ nguyên. P0-03 đã đủ dependency P0-01/P0-02 nhưng vẫn Backlog, chưa thực thi; tài nguyên/tier/credentials/origins của nó vẫn cần kiểm chứng. Các gate auth/media/backup và phát hành V1 còn mở.

P0-02 được nghiệm thu vì scaffold/lockfile/scripts/env placeholders đã có, frozen install + engines/peers + typecheck + build hai apps + HTTP/browser smoke đạt. Chưa đánh dấu bất kỳ AC sản phẩm hoặc ticket tiếp theo Done.
