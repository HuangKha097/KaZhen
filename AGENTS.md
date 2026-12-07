# AGENTS.md — Quy chuẩn Làm việc & Quản trị Tài liệu cho AI Agents

Tài liệu này là quy tắc cấp dự án bắt buộc đối với mọi AI coding agent (Antigravity, Codex, Claude Code, Cursor, v.v.) làm việc trong repository **KaZhen**.

---

## 1. Kiến trúc hệ thống & Công nghệ thực tế

KaZhen là một **Distributed Monorepo** quản lý bằng `pnpm@12.6.0` trên `Node.js 24.21.0 LTS` (`TypeScript 6.0.3`, ghim phiên bản chính xác cho mọi dependency trực tiếp), gồm 3 ứng dụng độc lập dưới `apps/`:

```text
apps/
├── web/          # @kazhen/web — Next.js 16.3.6 (App Router), React 19.3.0, Tailwind CSS 4.3.3, Clerk SDK
├── api/          # @kazhen/api — NestJS 12.1.1 Modular Monolith (/api/v1), Mongoose 9.10.2, Cloudinary, Resend
└── ai-service/   # @kazhen/ai-service — Node.js 24 HTTP gateway (cổng 3002) điều phối hàng đợi tới llama.cpp
```

- **Hạ tầng ngoài & Local AI:** MongoDB Atlas (Replica Set, 29 collections), Clerk (Auth & Svix raw-body webhooks), Cloudinary (`authenticated` delivery phát qua NestJS Streaming Proxy HTTP 206), Resend (email outbox), Vercel (frontend), Render Singapore (backend), GitHub Actions (`BSON EJSON + gzip + AES-256-GCM` daily backup) và Docker Compose chạy `Qwen3.5-4B`, `PaddleOCR-VL-1.6`, tùy chọn `multilingual-e5-small`.
- **Tệp quy tắc framework bảo vệ riêng:** Giữ nguyên `apps/web/AGENTS.md` và `apps/web/CLAUDE.md` do Next.js 16 tự sinh.

---

## 2. Cấu trúc Nguồn sự thật (Single Source of Truth)

Toàn bộ tài liệu dự án được chuẩn hóa cố định theo cấu trúc sau; mỗi tài liệu chịu trách nhiệm duy nhất cho một miền thông tin:

| Đường dẫn | Trách nhiệm duy nhất |
| --- | --- |
| `README.md` | Giới thiệu dự án, tính năng chính, công nghệ, hướng dẫn cài đặt/chạy và liên kết tới tài liệu chuẩn. |
| `AGENTS.md` | Quy tắc vận hành của AI agent, coding conventions, yêu cầu kiểm thử, quản trị tài liệu và Definition of Done. |
| `CHANGELOG.md` | Lịch sử thay đổi theo phiên bản/mốc triển khai (không tự ý tăng version hay tạo release khi chưa được yêu cầu). |
| `docs/PRD.md` | Yêu cầu sản phẩm, user stories, Business Rules (`BR-01..08`, `D01..08`), FR, NFR, Acceptance Criteria và trạng thái tính năng. |
| `docs/DESIGN.md` | Thiết kế kỹ thuật, hợp đồng REST API `/api/v1`, thiết kế 29 collections MongoDB, auth/RBAC, caching, AI pipeline, integrations, hệ màu *Mơ & Kem*, xử lý lỗi và chiến lược kiểm thử. |
| `docs/ADR.md` | Các quyết định kiến trúc theo ID duy nhất (`ADR-xxx`), giữ nguyên lịch sử và đánh dấu `Superseded` khi thay đổi. |
| `docs/ARCHITECTURE.md` | Kiến trúc thực tế, mô hình C4 (Level 1–3), ranh giới module, quy tắc phụ thuộc, hạ tầng triển khai và luồng giao tiếp. |
| `docs/VERSIONING.md` | Semantic Versioning, chính sách môi trường phát hành, kiểm soát breaking changes, Git tags và quy trình cập nhật `CHANGELOG.md`. |
| `docs/diagrams/*.svg` | Bộ sơ đồ kiến trúc/dữ liệu SVG ổn định nhúng trực tiếp vào các tài liệu chính. |

*(Lưu ý kỹ thuật: `docs/api/openapi.json` là artifact kiểm thử bắt buộc của `apps/api/test/contract.test.mjs`, không xóa).*

### Thứ tự ưu tiên khi đối chiếu
1. **Phạm vi & hành vi nghiệp vụ:** `docs/PRD.md` là nguồn chuẩn (Business Rules đang khóa, không tự ý sửa đổi để code dễ hơn).
2. **Kiến trúc, hợp đồng API & mô hình dữ liệu:** Mã nguồn thực tế kết hợp `docs/DESIGN.md`, `docs/ARCHITECTURE.md` và `docs/ADR.md`. Nếu phát hiện runtime thực tế khác với tài liệu, phải ghi nhận bằng chứng, báo rõ mâu thuẫn cho người dùng và không tự ý đoán.

---

## 3. Quy ước Lập trình & Kỷ luật Phạm vi (Coding Conventions)

1. **Kỷ luật phạm vi:** Chỉ thực hiện đúng nhiệm vụ người dùng giao. Không tự thêm tính năng ngoài phạm vi, không refactor lan man, không tự nâng cấp gói dịch vụ trả phí, không đổi provider và không cài thêm dependency nếu chưa thật sự cần thiết (khi thêm phải ghim phiên bản chính xác, không dùng `^`/`~` hoặc bản beta).
2. **Tách biệt trách nhiệm ứng dụng:** Không import chéo mã nguồn giữa `apps/web`, `apps/api` và `apps/ai-service`. Mọi quyền truy cập, chấm điểm, tính thời gian, hạn nộp và cộng XP/streak đều do `apps/api` quyết định; không bao giờ tin `userId`, `role`, `score`, `xp` hay đồng hồ thiết bị từ client.
3. **Hợp đồng HTTP & DTO:** Mọi endpoint mới trong `apps/api` đặt dưới `/api/v1`, tuân thủ envelope `{ data, meta }` / `{ error, requestId }`, dùng class DTO thật với `class-validator` (`whitelist` + `forbidNonWhitelisted`). Không lộ stack trace, token, PII, URL Cloudinary nội bộ hoặc giá trị nhập lỗi trong response/log.
4. **Tính toàn vẹn dữ liệu & Đồng thời:** Dùng `strict: "throw"` cho Mongoose schema; sử dụng `TransactionService.run` (`snapshot`/`majority`, truyền `session` và `await` tuần tự, không gọi HTTP/email bên trong callback) cho các đột biến nhiều bảng; áp dụng Optimistic Concurrency Control (`revision`/`__v`) và `operationKey` chống ghi đè hoặc cộng thưởng trùng.
5. **Không bịa đặt thông tin:** Tuyệt đối không tự bịa API key, secret, domain, URL triển khai, kết quả kiểm thử, số đo hiệu năng, độ tương thích thiết bị thật hay trạng thái backup. Phần chưa chạy kiểm chứng thực tế phải ghi rõ là `Chưa kiểm chứng`.

---

## 4. Yêu cầu Kiểm thử (Testing Requirements)

- Trước khi kết thúc nhiệm vụ thay đổi mã nguồn, bắt buộc chạy kiểm tra kiểu và build tương ứng (`pnpm typecheck`, `pnpm build`) cùng các bộ test `node --test` liên quan.
- Không sửa, xóa hoặc bỏ qua (`skip`) bài test hiện hữu chỉ để làm lệnh kiểm tra báo đạt; không dùng hằng số giả hoặc mock che giấu lỗi hợp đồng/index.
- Khi thay đổi controller thuộc phạm vi kiểm thử hợp đồng nền, kiểm tra `pnpm --filter @kazhen/api test:contract` (và cập nhật `openapi:generate` nếu hợp đồng nền thay đổi hợp lệ).
- Các bài test tích hợp MongoDB thật chỉ được phép ghi dữ liệu khi có `ENABLE_DB_FIXTURES=true`, `NODE_ENV !== "production"` và kết nối vào database cách ly `kazhen_test_*` (tên `≤ 38 bytes`), đồng thời phải xóa sạch database tạm sau khi chạy xong.

---

## 5. Quy tắc Quản trị Tài liệu Vĩnh viễn (Permanent Documentation Governance)

Mọi agent phải tuyệt đối tuân thủ **12 quy tắc bất biến** dưới đây trong mọi phiên làm việc:

1. Các tài liệu chính (`README.md`, `AGENTS.md`, `CHANGELOG.md`, `docs/PRD.md`, `docs/DESIGN.md`, `docs/ADR.md`, `docs/ARCHITECTURE.md`, `docs/VERSIONING.md`) là nguồn thông tin chuẩn, mỗi tài liệu có một trách nhiệm riêng.
2. Trước khi triển khai, chỉ đọc những phần tài liệu liên quan trực tiếp đến nhiệm vụ để tiết kiệm context token.
3. Sau khi triển khai thành công, xác định chính xác tài liệu nào trong cấu trúc chuẩn thực sự bị ảnh hưởng.
4. Cập nhật trực tiếp vào file gốc tương ứng.
5. **Tuyệt đối không** tạo thêm file Markdown rời cho từng task, bug fix, implementation plan, audit, progress log hoặc completion report.
6. Báo cáo tiến độ, kết quả kiểm thử, bằng chứng chạy lệnh và tóm tắt công việc **trực tiếp trong khung chat**.
7. Không sao chép cùng một nội dung vào nhiều tài liệu; sử dụng liên kết tham chiếu tương đối giữa các tài liệu chuẩn.
8. Không mô tả tính năng chưa hoàn thành, đang `In Review` hoặc đang `Blocked` là đã triển khai/phát hành hoàn chỉnh.
9. Không tự ý tạo document mới ngoài cấu trúc đã thống nhất nếu chưa được người dùng cho phép rõ ràng.
10. Khi cập nhật kiến trúc hoặc mô hình dữ liệu, cập nhật sơ đồ liên quan ngay tại đường dẫn ổn định hiện có trong `docs/diagrams/` bằng skill `diagram-design`.
11. Không tự động thay đổi lịch sử các bản ghi `ADR` đã chấp nhận (chỉ đánh dấu `Superseded` và thêm bản ghi mới khi đổi quyết định) hoặc các mục `CHANGELOG.md` đã phát hành; không tự ý tăng version.
12. Chỉ đánh dấu nhiệm vụ hoàn thành sau khi đã kiểm tra đồng bộ mã nguồn, kết quả test và tính nhất quán của tài liệu.

---

## 6. Definition of Done (DoD)

Một nhiệm vụ chỉ được xem là hoàn tất khi thỏa mãn toàn bộ các điều kiện sau:

- [ ] Thực hiện đúng và đủ phạm vi người dùng yêu cầu, không làm thay đổi ngoài phạm vi.
- [ ] Mã nguồn (nếu có chỉnh sửa) vượt qua `typecheck`, `build` và các bài kiểm thử liên quan.
- [ ] Tài liệu chuẩn bị ảnh hưởng đã được cập nhật trực tiếp, phản ánh trung thực trạng thái thực tế của dự án (bao gồm cả phần `Chưa kiểm chứng` nếu có).
- [ ] Không phát sinh bất kỳ file báo cáo, kế hoạch hay nhật ký Markdown dư thừa nào.
- [ ] Không có liên kết nội bộ bị hỏng giữa các tài liệu Markdown và sơ đồ `docs/diagrams/`.
- [ ] Đã rà soát `git status` và `git diff` sạch sẽ trước khi bàn giao kết quả trong chat.
