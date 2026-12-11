# Versioning & Release Policy (VERSIONING) — KaZhen

> **Trạng thái nguồn chuẩn:** Tài liệu này quy định chuẩn đánh số phiên bản (Semantic Versioning), phiên bản hóa API/dữ liệu, chính sách phát hành qua các môi trường, kiểm soát thay đổi phá vỡ tương thích (breaking changes), quy ước Git tags và quy trình cập nhật [CHANGELOG.md](../CHANGELOG.md).

---

## 1. Chuẩn Semantic Versioning (`MAJOR.MINOR.PATCH`)

Khi dự án tạo bản phát hành chính thức, số hiệu phiên bản tuân theo chuẩn **SemVer 2.0.0** (`vMAJOR.MINOR.PATCH`):

| Thành phần | Khi nào tăng | Ví dụ trong ngữ cảnh KaZhen |
| --- | --- | --- |
| **MAJOR (`X.0.0`)** | Thay đổi phá vỡ tương thích ngược ở API hợp đồng công khai, cấu trúc dữ liệu không thể đọc bởi bản cũ, hoặc thay đổi quy tắc nghiệp vụ cốt lõi đã khóa (BR). | Ra mắt thế hệ API `/api/v2` thay đổi cấu trúc envelope hoặc đổi cơ chế tính điểm đã khóa. |
| **MINOR (`0.Y.0`)** | Bổ sung tính năng/module mới theo hướng tương thích bổ sung (additive) mà không làm hỏng luồng cũ. | Bổ sung Thử thách tuần (`ChallengesModule`), Bài nói/viết (`OpenWorkModule`), hoặc tạo bài từ PDF. |
| **PATCH (`0.0.Z`)** | Sửa lỗi (bug fix), vá bảo mật, tối ưu hiệu năng hoặc chuẩn hóa tài liệu không làm đổi hợp đồng API/nghiệp vụ. | Sửa lỗi ghi đè autosave một câu, điều chỉnh bộ phối hợp nhạc nền BGM, tinh gọn tài liệu. |

> **Quy tắc nghiêm ngặt cho AI Agent & Developer:** Không tự ý tăng số phiên bản trong `package.json`, không tự gắn Git tag phát hành và không tự tạo mục release mới trong `CHANGELOG.md` nếu chưa được người dùng yêu cầu rõ ràng. Mọi thay đổi chưa phát hành được ghi nhận gọn dưới mục `[Unreleased]` khi có yêu cầu cập nhật lịch sử.

---

## 2. Phiên bản hóa Hợp đồng API, Schema & Dependencies

- **REST API Versioning:** Đặt tiền tố đường dẫn `/api/v1` trên toàn bộ `apps/api` và `apps/ai-service`. Mọi mở rộng trong phạm vi `v1` bắt buộc giữ nguyên cấu trúc envelope `{ data, meta }` / `{ error, requestId }` và không xóa hay đổi kiểu các trường đang phục vụ client. Khi thay đổi controller thuộc phạm vi kiểm thử hợp đồng nền, cập nhật artifact kiểm chứng bằng lệnh `pnpm --filter @kazhen/api openapi:generate` và kiểm tra bằng `pnpm --filter @kazhen/api test:contract`.
- **Database Schema & Policy Versioning:**
  - Mọi mở rộng cơ sở dữ liệu tuân thủ nguyên tắc **Additive Migration** (chỉ thêm collection, trường có giá trị mặc định an toàn hoặc index mới; không đổi tên/xóa cột đang được bản triển khai hiện hành đọc).
  - Các tài liệu V3 gắn trường `schemaVersion: 1` và đóng dấu bản chụp cấu hình định lượng theo mã phiên bản chính sách (ví dụ `v3-initial-2026-10-05`) ngay trong từng phiên bản đề và bài nộp để thay đổi giới hạn tương lai không làm sai lệch bài đã nộp.
- **Runtime & Dependency Pinning:** Toàn bộ dependencies trực tiếp trong `package.json` của workspace dùng **exact version** (không dùng `^` hoặc `~`, cấu hình `savePrefix: ''` trong `pnpm-workspace.yaml`), đồng bộ cùng một `pnpm-lock.yaml` trên `Node.js 24.21.0 LTS`. Không tự nâng major package hoặc cài bản beta/canary.

---

## 3. Chính sách Phát hành & Cổng Môi trường (Release Policy)

Quá trình đưa mã nguồn lên vận hành đi qua 3 cấp môi trường tách biệt:

1. **Local Workspace (`development` / Docker Compose):**
   - Kiểm tra bắt buộc trước khi bàn giao: `pnpm typecheck`, `pnpm build`, các bộ unit/contract tests liên quan và tích hợp DB trên namespace cách ly `kazhen_test_*` (khi thay đổi tầng dữ liệu).
2. **Online Preview (`NODE_ENV=preview`, Vercel + Render Free Singapore, DB `kazhen_dev`):**
   - Triển khai từ nhánh `main`; xác minh healthcheck `/api/v1/health`, kiểm tra khớp SHA commit trên cả Vercel và Render, xác thực CORS allowlist và chạy smoke probes chỉ đọc (`pnpm preview:probe`).
   - Lưu ý: Môi trường Vercel có thể gắn nhãn hiển thị là "Production" cho nhánh `main`, nhưng về mặt kiến trúc dự án đây vẫn là môi trường **Preview** chừng nào còn kết nối tới `kazhen_dev` và Clerk development instance.
3. **Production Chính thức (`NODE_ENV=production`, DB `kazhen_prod`):**
   - Chỉ được phép mở cho học sinh thực tế sau khi đạt đủ các cổng bắt buộc trong [PRD.md](./prd.md): custom domain riêng, Clerk production keys/issuer, database `kazhen_prod` tách biệt hoàn toàn khỏi dữ liệu thử nghiệm, xác minh chỉ mục DB, đạt ngưỡng hiệu năng/thiết bị và có bản sao lưu + diễn tập khôi phục đúng nguồn `kazhen_prod`.

---

## 4. Kiểm soát Thay đổi Phá vỡ Tương thích (Breaking Changes)

Một thay đổi được coi là **Breaking Change** nếu thuộc một trong các trường hợp sau:
- Xóa route, đổi đường dẫn/phương thức HTTP, thêm trường bắt buộc mới vào request DTO hiện hữu hoặc xóa/đổi kiểu trường trong response `data`.
- Đổi mã lỗi nghiệp vụ (`error.code`) mà frontend đang dùng để điều nhánh giao diện hoặc dịch thông báo.
- Thay đổi quy tắc tính điểm, hạn nộp, quyền truy cập lớp hoặc công thức XP/streak đã khóa trong `PRD.md`.
- Thay đổi cấu trúc lưu trữ hoặc chỉ mục khiến tiến trình API phiên bản liền trước không thể khởi động (`FoundationIndexesService` fail) hoặc không thể rollback an toàn.

**Quy trình bắt buộc khi cần Breaking Change:** Phải trình bày rõ lý do và phạm vi ảnh hưởng để người dùng phê duyệt trước → ghi nhận quyết định mới vào [ADR.md](./ADR.md) (đánh dấu `Superseded` cho ADR cũ nếu có) → thiết kế phương án tương thích chuyển tiếp hoặc migration hai pha → ghi chú rõ mục `BREAKING CHANGE` khi cập nhật phiên bản.

---

## 5. Quy ước Git Branches, Tags & Cập nhật `CHANGELOG.md`

### 5.1. Nhánh và Git Tags
- **Nhánh chính:** `main` là nhánh tích hợp chuẩn và nguồn triển khai duy nhất; không `force-push` lên `main`.
- **Tag phát hành phiên bản SemVer:** `vMAJOR.MINOR.PATCH` (ví dụ `v1.0.0`, `v2.0.0`) — chỉ tạo khi người dùng yêu cầu phát hành chính thức một phiên bản.
- **Tag mốc triển khai đã xác minh:** `deploy/<YYYY-MM-DD>-main-<short-sha>` (ví dụ `deploy/2026-10-05-main-04d07b8`) — đánh dấu commit đang chạy thực tế trên hosting để phục vụ đối soát và rollback tức thì.
- **Tag lưu trữ nhánh cũ trước khi dọn dẹp:** `archive/<YYYY-MM-DD>/<branch-name>` — bảo toàn lịch sử commit trước khi xóa các nhánh tính năng/QA đã hoàn tất.

### 5.2. Quy trình cập nhật `CHANGELOG.md`
1. Tuân theo định dạng chuẩn [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) với các nhóm phân loại: `Added`, `Changed`, `Fixed`, `Removed`, `Security`.
2. **Không sửa đổi lịch sử đã phát hành:** Các mốc phiên bản hoặc đợt triển khai đã chốt trong quá khứ được giữ nguyên làm biên bản lịch sử.
3. Chỉ ghi nhận những thay đổi có ý nghĩa ở cấp độ sản phẩm, kiến trúc, API, dữ liệu hoặc vận hành (không liệt kê từng commit sửa lỗi chính tả nhỏ lẻ).
4. Không tuyên bố một tính năng đang `In Review` hoặc `Blocked` là bản phát hành hoàn chỉnh trong `CHANGELOG.md`.
