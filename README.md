# KaZhen — AI-Powered Chinese Learning Platform

KaZhen là nền tảng học và luyện tập tiếng Trung tích hợp trí tuệ nhân tạo cục bộ (Local AI), kết nối học sinh và giáo viên trong một hệ sinh thái học tập tương tác, quản lý lớp học khép kín và tự chủ chi phí vận hành.

<img width="1903" height="946" alt="KaZhen Workspace Preview" src="https://github.com/user-attachments/assets/7d02bddc-2d0e-4f84-8b72-c2d30d985f89" />

---

## Tính năng chính

- **Vòng học & 5 dạng luyện tập tương tác:** Tự do chọn học bài Nghe/Đọc chữ Hán giản thể, Pinyin và bản dịch (không khóa tuần tự); phát audio bản ngữ có điều phối nhạc nền BGM; luyện tập qua **Trắc nghiệm, Ghép từ, Xếp câu, Nghe phản xạ** và **Lật thẻ** kèm phản hồi mascot, sổ cái **XP** và chuỗi ngày học **Streak** (múi giờ Việt Nam, tự động bảo vệ 1 ngày nghỉ/tuần).
- **Tạo học liệu từ PDF bằng Local AI:** Giáo viên tải PDF theo giới hạn gói để mô hình `Qwen3.5-4B` và `PaddleOCR-VL-1.6` trích xuất văn bản/trang scan, sinh bản nháp câu hỏi có dẫn chứng trang nguồn, giải đáp án độc lập rồi đối chiếu nguồn, cắt ảnh minh họa và lưu PDF gốc có xác thực cho học sinh ôn lại.
- **Trợ lý ứng dụng & Context-Aware AI Tutor:** Hỗ trợ giải đáp thao tác hệ thống theo vai trò (không tốn lượt) và gợi ý học thuật bám sát bài đọc hoặc câu hỏi đang mở mà không làm lộ đáp án chưa nộp; tích hợp kho RAG từ PDF đã duyệt và từ điển `CC-CEDICT` cục bộ.
- **Quản lý lớp & Thi đua Thử thách tuần (V2):** Gia nhập lớp qua mã 6 ký tự có giáo viên phê duyệt; tổ chức 1 kỳ thi trắc nghiệm tính hạng/lớp/tuần Việt Nam với cơ chế tự động khóa đề khi có người bắt đầu, 1 lượt làm bài duy nhất và bảng xếp hạng đồng hạng `1, 1, 3` công bố sau hạn.
- **Bài Nói/Viết & Chấm điểm Rubric (V3 — *Đang rà soát*):** Học sinh ghi âm trực tiếp trên trình duyệt hoặc tải file audio, gõ chữ Hán IME hoặc đính kèm ảnh viết tay; giáo viên chấm điểm theo tiêu chí trọng số và công bố phản hồi riêng tư.
- **Đăng ký & Xét duyệt Giảng viên:** Luồng nộp hồ sơ chuyên môn kèm minh chứng PDF/JPG/PNG và bảng điều khiển xét duyệt nguyên tử với hàng đợi thông báo email.
- **Billing & SePay:** VietQR theo đơn, webhook HMAC, lịch sử trong Hồ sơ, gia hạn thủ công và đối soát Admin; đã kiểm thử cục bộ và probe ký HMAC qua Ngrok, chưa kiểm chứng thanh toán thật. Xem [cấu hình và giới hạn kiểm chứng](docs/DESIGN.md#31-sepay-payment--billing).

*(Xem bảng trạng thái nghiệm thu chi tiết của từng nhóm tính năng tại [docs/PRD.md](docs/prd.md#7-trạng-thái-tính-năng-thực-tế-feature-status)).*

---

## Kiến trúc & Công nghệ

![Sơ đồ Container hệ thống KaZhen](docs/diagrams/c4-l2-containers.svg)

| Tầng | Công nghệ sử dụng |
| --- | --- |
| **Frontend (`apps/web`)** | Next.js `16.4.5` (App Router), React `19.3.0`, Tailwind CSS `4.3.3`, Motion |
| **Backend (`apps/api`)** | NestJS `12.1.1`, TypeScript `6.0.3`, REST/NDJSON dưới `/api/v1`, `class-validator` |
| **AI Gateway (`apps/ai-service`)** | Node.js `24` HTTP Server (hàng đợi ưu tiên 1 slot, circuit breaker) |
| **Local AI (`llama.cpp`)** | `Qwen3.5-4B` (GGUF Q4_K_M), `PaddleOCR-VL-1.6`, tùy chọn `multilingual-e5-small` |
| **Database** | MongoDB Atlas (Replica Set, Mongoose `9.12.2`, multi-document transactions) |
| **Authentication & Media** | Clerk (`@clerk/nextjs`, `@clerk/backend`, Svix webhooks), Cloudinary (`authenticated` proxy stream) |
| **Email & Backup DR** | Resend REST Outbox, GitHub Actions (`BSON EJSON + gzip + AES-256-GCM`, giữ 7 bản) |
| **Workspace & Hạ tầng** | `pnpm@12.6.0` Monorepo, Node.js `24.21.0 LTS`, Docker Compose, Vercel & Render |

---

## Cài đặt & Chạy dự án

### 1. Yêu cầu môi trường
- **Node.js:** `>= 24.0.0` (khuyến nghị `24.21.0 LTS`) và **pnpm:** `12.6.0`.
- **Dịch vụ cấu hình:** Cụm MongoDB Replica Set (Atlas hoặc Docker), khóa Clerk Development, tài khoản Cloudinary (và tùy chọn Resend).
- **Chạy kèm Local AI:** Docker Desktop + thư mục chứa file mô hình `.gguf` (mặc định `D:\KaZhen-LocalAI`).
- **Đọc hình PDF:** thư mục model cần `Qwen3.5-4B-Q4_K_M.gguf` và bộ chiếu ảnh tương thích `Qwen3.5-4B-mmproj-F16.gguf`, cùng hai file PaddleOCR đã cấu hình trong `compose.ai.yaml`. Docker nạp Qwen với `--mmproj` và bật `PDF_REVIEW_AI_VISION=1` cho API. Nguồn bộ chiếu ảnh tại [Unsloth Qwen3.5-4B GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/e87f176479d0855a907a41277aca2f8ee7a09523/mmproj-F16.gguf), SHA-256 `cd88edcf8d031894960bb0c9c5b9b7e1fea6ebee02b9f7ce925a00d12891f864`.
- **RAM khi đọc nhiều trang:** Qwen local dùng `--cache-ram 0 --ctx-checkpoints 1 -b 512 -ub 128` để giới hạn bộ nhớ inference. [Prompt cache của llama.cpp](https://github.com/ggml-org/llama.cpp/pull/16391) nằm trong RAM; mặc định 8 GiB của runner vượt ngân sách Docker 7,7 GiB trên máy đã kiểm tra. Cache kiến thức/kết quả và chính sách credit của ứng dụng xem [DESIGN.md §5.4](docs/DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).

### 2. Khởi tạo biến môi trường & Cài đặt gói
Sao chép các tệp mẫu và điền thông tin kết nối thực tế (không commit tệp `.env` chứa khóa bí mật):

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
Copy-Item apps/ai-service/.env.example apps/ai-service/.env

pnpm install --frozen-lockfile
```

### 3. Chạy ứng dụng

**Cách A — Khởi chạy toàn bộ Web + API + AI Service + Qwen + PaddleOCR bằng Docker trên Windows:**
```powershell
.\start-local.ps1
# Xem 30 dòng log gần nhất của các container:
.\start-local.ps1 -Logs
```

Nếu Docker Compose báo khởi động thất bại, xem log build và healthcheck trong `tmp/kazhen-local/startup.log`.

**Cách B — Chạy trực tiếp trên máy phát triển (Local Node.js):**
```powershell
# Biên dịch và kiểm tra kiểu toàn bộ monorepo
pnpm typecheck
pnpm build

# Chạy đồng thời các ứng dụng (Web tại http://localhost:3000, API tại http://localhost:3001)
pnpm --filter @kazhen/api start
pnpm --filter @kazhen/web dev
# Tùy chọn bật cổng AI khi đã chạy llama-server ở cổng 8091/8092:
pnpm --filter @kazhen/ai-service start
```

### 4. Kiểm thử & Tiện ích quản trị
```powershell
# Kiểm thử hợp đồng API & logic cốt lõi (không cần kết nối cloud thật)
pnpm --filter @kazhen/api test:contract
pnpm --filter @kazhen/api test:admin
pnpm --filter @kazhen/api test:practice
pnpm --filter @kazhen/api test:challenges
pnpm --filter @kazhen/api test:leaderboard

# Gán vai trò giáo viên hoặc khởi tạo super_admin đầu tiên qua CLI
pnpm assign-role <clerkUserId> teacher
pnpm --filter @kazhen/api admin:bootstrap -- --clerk-user-id <clerkUserId> --reason "Bootstrap initial super_admin"
```

---

## Hệ thống Tài liệu Chuẩn

| Tài liệu | Trách nhiệm quản lý |
| --- | --- |
| [docs/PRD.md](docs/prd.md) | Yêu cầu sản phẩm, user stories, quy tắc nghiệp vụ (`BR-01..08`, `D01..08`), NFR, tiêu chí nghiệm thu và trạng thái tính năng. |
| [docs/DESIGN.md](docs/DESIGN.md) | Thiết kế kỹ thuật, hợp đồng REST API `/api/v1`, mô hình 42 collections MongoDB, xác thực/phân quyền, media proxy, pipeline AI, xử lý lỗi và kiểm thử. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Kiến trúc thực tế theo mô hình C4 (Level 1–3), ranh giới module, quy tắc phụ thuộc, hạ tầng triển khai và khôi phục thảm họa. |
| [docs/ADR.md](docs/ADR.md) | Biên bản quyết định kiến trúc (`ADR-001` → `ADR-015`) và lịch sử các phương án đã thay thế (`Superseded`). |
| [docs/VERSIONING.md](docs/VERSIONING.md) | Quy định Semantic Versioning, chính sách môi trường phát hành, kiểm soát breaking changes và quy ước Git tags. |
| [CHANGELOG.md](CHANGELOG.md) | Lịch sử thay đổi theo các mốc phát hành và triển khai. |
| [AGENTS.md](AGENTS.md) | Quy chuẩn làm việc, quy ước lập trình, quản trị tài liệu và Definition of Done dành cho AI coding agents. |

---

### Tác giả

**Quách Hoàng Kha** — [GitHub @HuangKha097](https://github.com/HuangKha097)

**KaZhen — Learn smarter, grow together.**
