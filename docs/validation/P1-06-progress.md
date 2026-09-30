# Nghiệm thu P1-06 — UI nền học sinh và giáo viên

Ngày: 2026-09-30.  
Trạng thái: **Done**.  
Ticket: **P1-06** — UI nền học sinh/giáo viên, xanh/bo tròn, Poppins + glyph fallback, Việt/Anh, trạng thái và accessibility.  
Tham chiếu yêu cầu: PRD FR-14, AC-09; plan.md mục 2.2, 7.4, 7.5; kanban.md Phase 1.

---

## 1. Phạm vi đã hoàn thành

1. **Thiết kế màu sắc và bo tròn (Design System Tokens):**
   - Palette màu theo thiết kế: nền canvas `#faf8ff`, màu chủ đạo xanh rừng `#006c49` (forest), xanh bạc hà `#97f5cc` (mint), tím oải hương `#eaedff` (lavender), chữ chính `#131b2e` (ink) và chữ phụ `#3c4a42` (ink-muted).
   - Góc bo tròn nhất quán: `rounded-2xl` (16px) cho card/panel, `rounded-xl` (12px) cho button/input, `rounded-full` cho badge/avatar.
   - Đổ bóng nhẹ nhàng cho card: `shadow-card: 0 12px 32px -8px rgb(16 185 129 / 8%)`.

2. **Typography & Glyph Fallback:**
   - Font chữ chính: **Poppins** (Google Fonts via `next/font/google`, weights 400, 500, 600, 700; subsets `latin`, `latin-ext`).
   - Fallback tiếng Việt: **Noto Sans** (subsets `latin`, `latin-ext`, `vietnamese`), đảm bảo 100% các ký tự dấu thanh tiếng Việt và dấu pinyin chuẩn xác, không bị lỗi font/vỡ layout.
   - Chữ Hán giản thể: **Noto Sans SC** (Simplified Chinese Hanzi glyphs), định nghĩa qua class/selector `:lang(zh-Hans)`.
   - Selector ngôn ngữ chuyên biệt:
     - `:lang(zh-Hans)`: `var(--font-hanzi), var(--font-fallback), sans-serif`.
     - `:lang(zh-Latn)`: `var(--font-fallback), sans-serif` (dành cho pinyin).

3. **Shell chung & Điều hướng:**
   - Banner phụ trên cùng hiển thị khẩu hiệu KaZhen và múi giờ hệ thống `Asia/Ho_Chi_Minh`.
   - Header chính gồm: Logo KaZhen, menu điều hướng responsive (tự động thu gọn vào toggle Menu trên màn hình di động < 1024px), nút chuyển đổi ngôn ngữ `LocaleSwitch`, và nút đăng nhập / hồ sơ / đăng xuất.
   - Thẻ Skip Link ẩn (`.skip-link`) đạt chuẩn WCAG, hiện khi bấm phím `Tab` đầu tiên và dẫn trực tiếp focus vào `#main-content`.

4. **Trang học sinh / Trang chủ (`/`):**
   - Ưu tiên hàng đầu cho học tập và bắt đầu luyện bài theo FR-14 / AC-09.
   - Hero banner: Lời chào cá nhân hóa theo tên hiển thị học viên (hoặc khách), nút "Khám phá bài học" trỏ tới danh sách bài.
   - Thẻ thống kê Streak & XP: Hiển thị giá trị trung thực `—` kèm thông báo rõ ràng "Tiến độ học chưa khả dụng", không dùng dữ liệu mẫu giả định trái quy định AGENTS.md.
   - Bộ lọc kỹ năng: "Tất cả bài học", "Từ vựng", "Nghe", "Đọc hiểu" với trạng thái `aria-pressed`.
   - Khối học tập chính: Thông báo trạng thái trung thực "Nội dung bài học chưa khả dụng. Danh sách bài học sẽ xuất hiện tại đây khi học liệu sẵn sàng."
   - Sidebar thông tin: Thẻ nhịp học, thẻ "Tiếng Trung mỗi ngày" hiển thị mẫu Hán tự `你好！` (`zh-Hans`), pinyin `Nǐ hǎo!` (`zh-Latn`), nghĩa tiếng Việt `Xin chào!` / `Hello!`.

5. **Trang không gian giáo viên (`/teacher`):**
   - Kiểm soát truy cập phân quyền: Nếu tài khoản là học sinh hoặc khách vãng lai, hiển thị cảnh báo "Cần tài khoản được cấp quyền giáo viên để xem không gian này" ("A teacher account is required to view this workspace") và nút quay lại trang bài học.
   - Giao diện giáo viên hợp lệ: Khi backend trả về role `teacher`, hiển thị portal "Soạn bài & Quản lý lớp", các tab "Học liệu", "Lớp học", "Audio" với trạng thái trung thực "Chưa khả dụng", loại bỏ hoàn toàn các tính năng ngoài V1 (không có nút nhập Excel, không có input file upload chưa được kết nối).

6. **Đa ngôn ngữ Việt / Anh (i18n) & Lưu trữ Locale:**
   - Bộ chuyển đổi `LocaleSwitch` (VI / EN).
   - SSR: Đọc ngôn ngữ từ cookie `kazhen-locale` để render đúng `html lang="vi|en"` ngay từ server.
   - Đồng bộ tài khoản: Tự động lưu ngôn ngữ vào hồ sơ người dùng trên MongoDB Atlas qua `PATCH /api/v1/me`.
   - Xử lý lỗi mạng: Khi mất kết nối tới API, hiển thị thông báo alert lỗi và giữ nguyên lựa chọn ngôn ngữ hiện tại, không gây crash ứng dụng.

7. **Trạng thái UI (Loading, Empty, Error, Saving):**
   - Skeleton loading khi đang nạp hồ sơ (`ProfileState`).
   - Error alert kèm nút "Thử lại" ("Try again") khi gặp sự cố mạng hoặc API không phản hồi.
   - Empty/Unavailable state (`Unavailable` component) trực quan, có biểu tượng và badge "Chưa khả dụng".
   - Saving indicator (`role="status"`) và Save error alert (`role="alert"`).

8. **Accessibility & Thiết bị di động (WCAG / Mobile touch):**
   - Kích thước vùng bấm (touch target): Toàn bộ controls (button, link, input) đều đạt chiều cao tối thiểu $\ge 44\text{ px}$ trên mọi kích thước màn hình.
   - Responsive toàn diện: Kiểm thử không bị tràn ngang (`scrollWidth === innerWidth`) trên các viewport: 1280px (Desktop), 768px (Tablet), 390px (Mobile iPhone), 320px (Narrow Mobile).
   - Điều khiển bàn phím: Hỗ trợ phím Tab, Enter, focus outline nổi bật `3px solid #006c49` với `outline-offset: 4px`.
   - ARIA semantics: Cung cấp đầy đủ `role="group"`, `aria-label`, `aria-pressed`, `aria-expanded`, `aria-controls`, `aria-current="page"`.
   - Hỗ trợ `prefers-reduced-motion: reduce`: Tắt toàn bộ transition và animation cho người dùng nhạy cảm chuyển động.

---

## 2. File và thành phần thay đổi

| File | Trách nhiệm |
| --- | --- |
| `apps/web/app/layout.tsx` | Cấu hình fonts Poppins, Noto Sans, Noto Sans SC, SSR cookie `kazhen-locale`, tích hợp `AppProviders`. |
| `apps/web/app/globals.css` | Token màu sắc Tailwind 4 (`--color-forest`, `--color-mint`, `--color-lavender`, `--color-canvas`, v.v.), chuẩn min-h-11 (44px), skip-link, reduced-motion. |
| `apps/web/app/ui-provider.tsx` | Quản lý Context ngôn ngữ, tải/lưu profile qua API `/api/v1/me`, timeout 15s, retry và error handling. |
| `apps/web/app/learning-shell.tsx` | Khung `Shell`, `LearningHome`, `TeacherHome`, `LocaleSwitch`, `ProfileState`, `Unavailable`. |
| `apps/web/app/page.tsx` | Điểm truy cập trang chủ bài học học sinh. |
| `apps/web/app/teacher/page.tsx` | Điểm truy cập không gian giáo viên. |
| `apps/api/test/guards-db.test.mjs` | Chuẩn hóa đường dẫn `scripts/assign-role.mjs` bằng `import.meta.dirname`. |
| `.tools/p106-browser.mjs` | Script kiểm thử tự động giao diện guest, viewports, touch targets, accessibility qua Chromium headless. |
| `.tools/p106-auth-ui.mjs` | Script kiểm thử tự động phiên đăng nhập Clerk thật, phân quyền MongoDB Atlas thật qua `assign-role.mjs`, kiểm thử lỗi mạng và khôi phục. |

---

## 3. Bằng chứng kiểm tra và kết quả thực tế

### 3.1. Build và Typecheck
- **Workspace Build (`pnpm -r run build`):** Exit code 0.
  - `apps/api`: `tsc -p tsconfig.json` biên dịch thành công.
  - `apps/web`: `next build` (Next.js 16.3.6 Turbopack) biên dịch toàn bộ các routes `/`, `/teacher`, `/profile`, `/sign-in`, `/sign-up`, `/_not-found` thành công.
- **Web Typecheck (`pnpm --filter @kazhen/web typecheck`):** Exit code 0 (`next typegen && tsc --noEmit`).
- **API Typecheck (`pnpm --filter @kazhen/api typecheck`):** Exit code 0 (`tsc -p tsconfig.json --noEmit`).

### 3.2. Kiểm thử hồi quy API backend
- **Node Test Runner (`node --test apps/api/test/*.test.mjs`):** 51/51 tests PASS (0 fail, 0 skipped, thời gian 13.2s).
  - P1-01 HTTP Contract: 10/10 tests pass.
  - P1-02 Atlas Foundations & Repositories: 9/9 tests pass.
  - P1-03 Profile Persistence & Contract: 7/7 tests pass.
  - P1-04 Webhooks Identity & Idempotency: 11/11 tests pass.
  - P1-05 Guards, CORS, Ownership & Teacher Role Assignment: 14/14 tests pass.

### 3.3. Kiểm thử giao diện Guest Browser (`.tools/p106-browser.mjs guest`)
Kết quả ghi nhận tại `docs/validation/P1-06-browser-evidence.json`: **15/15 checks PASS**.
1. `Guest locale persists on reload`: PASS.
2. `Switching UI locale preserves selected skill and Hanzi/pinyin`: PASS.
3. `No horizontal overflow at 1280px`: PASS.
4. `Visible controls >=44px high at 1280px`: PASS.
5. `No horizontal overflow at 768px`: PASS.
6. `Visible controls >=44px high at 768px`: PASS.
7. `No horizontal overflow at 390px`: PASS.
8. `Visible controls >=44px high at 390px`: PASS.
9. `No horizontal overflow at 320px`: PASS.
10. `Visible controls >=44px high at 320px`: PASS.
11. `Mobile navigation expands`: PASS.
12. `Keyboard skip link receives focus`: PASS.
13. `Skip link moves focus to content`: PASS.
14. `All images loaded`: PASS.
15. `Guest teacher route shows access requirement`: PASS.

### 3.4. Kiểm thử giao diện Authenticated & Phân quyền thật (`.tools/p106-auth-ui.mjs`)
Kết quả ghi nhận tại `docs/validation/P1-06-auth-ui-evidence.json`: **11/11 checks PASS**.
1. `Authenticated profile is rendered`: PASS (hiển thị "Maven Kazhen" trên UI).
2. `Student accessing teacher route shows access restriction`: PASS (học sinh bị chặn khi vào `/teacher`).
3. `Teacher workspace renders with real teacher role`: PASS (sau khi gán role teacher trên MongoDB Atlas qua `assign-role.mjs`, portal giáo viên hiển thị đầy đủ).
4. `Teacher class tab changes panel`: PASS.
5. `Teacher audio tab changes panel without upload feature`: PASS.
6. `Teacher no overflow at 1280px`: PASS.
7. `Teacher no overflow at 390px`: PASS.
8. `Teacher no overflow at 320px`: PASS.
9. `Failed locale save retains previous language and reports error`: PASS (khi ngắt mạng `/me`, hiển thị alert lỗi và giữ ngôn ngữ cũ).
10. `Profile failure blocks teacher workspace and exposes retry`: PASS (khi tải profile lỗi, hiện panel báo lỗi kèm nút "Thử lại").
11. `Retry returns to real student access restriction`: PASS (khôi phục mạng, role học sinh hiển thị chặn truy cập chính xác).

### 3.5. Artifacts hình ảnh thực tế
- Desktop Learning Home: [`P1-06-desktop.png`](./P1-06-desktop.png) (1280px).
- Mobile Learning Home: [`P1-06-mobile.png`](./P1-06-mobile.png) (390px).
- Teacher Portal Desktop: [`P1-06-teacher.png`](./P1-06-teacher.png) (1280px).
- Teacher Portal Mobile: [`P1-06-teacher-mobile.png`](./P1-06-teacher-mobile.png) (390px).

---

## 4. Hạn chế và phạm vi ngoài V1 được bảo vệ

1. Không triển khai tính năng ngoài V1: Weekly Challenge, bảng xếp hạng, nhập Excel/CSV, luyện nói, luyện viết chữ Hán, TTS tiếp tục nằm ngoài phạm vi theo đúng AGENTS.md.
2. Dữ liệu bài học và quản lý lớp học thực tế sẽ được hoàn thiện trong Phase 2 (P2-01 → P2-06). Hiện tại UI nền thể hiện đúng trạng thái trung thực "Chưa khả dụng".
3. Môi trường kiểm thử hiện tại chạy trên localhost (Next.js port 3000, NestJS port 3001) kết nối Clerk Development instance và MongoDB Atlas Replica Set `kazhen_dev`. Chưa deploy lên Vercel/Render preview (thuộc Phase 5).

---

## 5. Kết luận & Đánh giá Exit Gate Phase 1

- Toàn bộ 6 ticket của Phase 1 (**P1-01, P1-02, P1-03, P1-04, P1-05, P1-06**) đã hoàn thành 100% với đầy đủ bằng chứng runtime thực tế tại `docs/validation/`.
- Nền tảng ứng dụng (API contract, DB repositories/indexes/transactions, Clerk authentication & identity sync, Guards/phân quyền giáo viên, và UI nền học sinh/giáo viên đạt chuẩn WCAG/i18n) đã sẵn sàng.
- **Exit gate Phase 1 ĐẠT.** Ticket tiếp theo đủ điều kiện kích hoạt chuyển sang Ready là **P2-01** (thuộc Phase 2).
