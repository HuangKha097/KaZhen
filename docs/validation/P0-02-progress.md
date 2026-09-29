# P0-02 — Tiến độ và bàn giao kiểm chứng scaffold

Ngày cập nhật: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-02 — Scaffold tối thiểu và kiểm chứng phiên bản**  
Trạng thái: **Done** (đủ điều kiện nghiệm thu)  
Tài liệu bằng chứng chi tiết: [runtime-baseline.md](./runtime-baseline.md)  
Manifest gói dependency: [p0-02-packages.json](./p0-02-packages.json)  
Ảnh chụp smoke UI: [p0-02-browser.png](./p0-02-browser.png)  

---

## 1. Mục tiêu và phạm vi ticket

- **Mục tiêu:** Chứng minh baseline packages có thể cài đặt, build và chạy cùng nhau trong pnpm workspace.
- **Phạm vi:** pnpm workspace gồm `apps/web` (Next.js 16.3.6, React 19.3.0, Tailwind CSS 4.3.3) và `apps/api` (NestJS 12.1.1, reflect-metadata 0.2.2, rxjs 7.8.2); exact version pins, lockfile chung, TypeScript 6.0.3, trang web kiểm tra tối thiểu, health endpoint `/api/v1/health`, scripts npm chuẩn, `.env.example` chỉ có placeholder.
- **Không bao gồm:** Không tích hợp auth (Clerk), database (MongoDB Atlas), media (Cloudinary), email (Resend); không xây UI bài học, game, quản trị giáo viên; không cấu hình tài nguyên provider hoặc triển khai cloud (Render/Vercel).

---

## 2. Phần đã hoàn thành

1. **Khởi tạo pnpm workspace:**
   - Cấu hình `pnpm-workspace.yaml` với `apps/*`, bật `engineStrict: true`, `strictPeerDependencies: true`, `savePrefix: ''`.
   - Giới hạn `minimumReleaseAgeExclude` cho 3 package NestJS 12.1.1 đã chốt trong plan.
   - Ghim `.node-version` là `24.21.0`.
   - `package.json` gốc khai báo `packageManager: pnpm@12.6.0`, engines Node 24.21.0, pnpm 12.6.0 cùng các scripts chạy đệ quy (`build`, `typecheck`, `start`).

2. **Scaffold `apps/web`:**
   - Next.js 16.3.6 App Router, React 19.3.0, React DOM 19.3.0.
   - Tailwind CSS 4.3.3 kết hợp `@tailwindcss/postcss` 4.3.3.
   - TypeScript 6.0.3 và cấu hình `tsconfig.json` kế thừa `tsconfig.base.json`.
   - Giao diện kiểm tra tĩnh tại `app/page.tsx` và `app/layout.tsx`.
   - `.env.example` chứa placeholder `NEXT_PUBLIC_API_BASE_URL`.

3. **Scaffold `apps/api`:**
   - NestJS 12.1.1 (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`), `reflect-metadata` 0.2.2, `rxjs` 7.8.2.
   - Thiết lập ESM đầy đủ: `type: "module"` trong `package.json`, TypeScript cấu hình module `Node16` / `Node16` resolution.
   - Health endpoint: `@Controller("health")` trả `{"status":"ok","service":"api"}` dưới tiền tố toàn cục `api/v1`.
   - Dynamic port: Đọc `process.env.PORT` với fallback cổng 3001, validate số nguyên 1–65535.
   - `.env.example` chứa placeholder `PORT`.

4. **Exact pins và lockfile:**
   - Toàn bộ 16 dependencies/devDependencies của cả 2 ứng dụng đều ghim exact version (không có `^` hoặc `~`).
   - Đã tạo `pnpm-lock.yaml` với SHA-256: `52B8A03DAF313F6D7B1AA09A2B83FD9600422388685C062C0061D6BDE68D8E5E`.

---

## 3. Danh sách file đã tạo và thay đổi

| Đường dẫn | Trách nhiệm |
| --- | --- |
| `.gitignore` | Bỏ qua node_modules, build outputs, `.tools`, file môi trường `.env*` |
| `.node-version` | Ghim Node 24.21.0 LTS |
| `package.json` | Khai báo workspace gốc, scripts đệ quy, engines và packageManager |
| `pnpm-lock.yaml` | Frozen lockfile cho toàn bộ workspace |
| `pnpm-workspace.yaml` | Khai báo workspace packages và quy tắc pnpm 12 |
| `tsconfig.base.json` | Cấu hình TypeScript nền tảng chung |
| `README.md` | Hướng dẫn cài đặt, thiết lập runtime local và chạy lệnh |
| `apps/web/package.json` | Dependency và scripts của frontend Next.js |
| `apps/web/tsconfig.json` | TypeScript config cho Next.js App Router |
| `apps/web/postcss.config.mjs` | Plugin PostCSS tích hợp Tailwind CSS v4 |
| `apps/web/.env.example` | Placeholder biến môi trường frontend |
| `apps/web/app/globals.css` | Import `@import "tailwindcss";` |
| `apps/web/app/layout.tsx` | Layout chuẩn HTML/body với lang `vi` |
| `apps/web/app/page.tsx` | Server Component hiển thị thông điệp smoke test P0-02 |
| `apps/api/package.json` | Dependency và scripts của backend NestJS (ESM) |
| `apps/api/tsconfig.json` | TypeScript config cho NestJS (Node16 / Decorators) |
| `apps/api/.env.example` | Placeholder biến môi trường backend |
| `apps/api/src/main.ts` | Khởi tạo NestFactory, prefix `api/v1`, shutdown hooks, validate PORT |
| `apps/api/src/app.module.ts` | AppModule và HealthController (`/health`) |
| `docs/validation/runtime-baseline.md` | Báo cáo kiểm chứng runtime chi tiết |
| `docs/validation/p0-02-packages.json` | Manifest phiên bản cài đặt, engines, peers của các packages |
| `docs/validation/p0-02-browser.png` | Ảnh chụp màn hình Chrome headless hiển thị kết quả UI smoke |
| `docs/validation/P0-02-progress.md` | Tài liệu tiến độ và bàn giao này |

---

## 4. Bằng chứng kiểm tra đã chạy

| Lệnh / Thao tác kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | Exit 0 | Lockfile hoàn toàn đồng bộ, không phát sinh thay đổi hash |
| `pnpm typecheck` | Exit 0 | API: `tsc --noEmit` đạt; Web: `next typegen && tsc --noEmit` đạt |
| `pnpm build` | Exit 0 | API: compile ra `dist/`; Web: compile Turbopack và prerender routes thành công |
| Web HTTP request | 200 OK | `http://localhost:3000` trả mã 200, nội dung chứa "Kazhen — P0-02" |
| API HTTP request | 200 OK | `http://localhost:3001/api/v1/health` trả `{"status":"ok","service":"api"}` |
| Browser rendering | Đạt | Chrome headless 153 hiển thị đúng layout, áp dụng CSS Tailwind (nền lab, bo góc, padding 32px) |
| Port hygiene | Đạt | Sau smoke test, các listener cổng 3000 và 3001 đã đóng hoàn toàn |

---

## 5. Giới hạn và validation còn thiếu

- **Môi trường thực thi:** Đã kiểm chứng trên Windows x64 với Node 24.21.0 và pnpm 12.6.0. Chưa chạy trên runner Linux/CI hoặc môi trường container của Vercel/Render.
- **Dịch vụ tích hợp:** Chưa cài đặt các package của Clerk, Mongoose, Cloudinary, Resend; chưa kiểm chứng tương thích peer/engine của các SDK này (sẽ kiểm chứng ở P0-04, P0-05, P0-06).
- **Hạ tầng cloud:** Chưa triển khai web lên Vercel và api lên Render (thuộc các ticket sau theo plan).

---

## 6. Trở ngại (Blocker)

- Hiện tại **không có blocker** nào đối với scaffold và runtime baseline của P0-02.

---

## 7. Kết luận và bước tiếp theo

1. **Kết luận:** Ticket `P0-02` đã hoàn thành đầy đủ tất cả các tiêu chí nghiệm thu được quy định trong `kanban.md`. Trạng thái chuyển thành **Done**.
2. **Cập nhật kanban:** Cập nhật trạng thái `P0-02` thành `Done`, bổ sung phần nghiệm thu và chuyển `P0-03` sang **Ready**.
3. **Tuân thủ AGENTS.md:** Không tự ý bắt đầu `P0-03` hoặc các ticket tiếp theo khi chưa có yêu cầu rõ ràng từ người dùng.
