# System Architecture (ARCHITECTURE) — KaZhen

<!-- Agent lookup: see §7 for the working-tree index and targeted queries. -->

> **Trạng thái nguồn chuẩn:** Tài liệu này mô tả kiến trúc thực tế đang vận hành trong mã nguồn theo mô hình C4 (Level 1, Level 2, Level 3), ranh giới module, quy tắc phụ thuộc, hạ tầng triển khai, quy trình khôi phục thảm họa và sự phân biệt giữa kiến trúc hiện tại với các chốt mở rộng đề xuất.
> **Tham chiếu liên quan:** Yêu cầu sản phẩm tại [PRD.md](./prd.md) · Hợp đồng API & Schema chi tiết tại [DESIGN.md](./DESIGN.md) · Lịch sử quyết định tại [ADR.md](./ADR.md).

---

## 1. Phân loại Kiến trúc thực tế (Current vs. Proposed)

### 1.1. Kiến trúc hiện tại trong Source Code
KaZhen **không phải** một ứng dụng Monolith đơn khối cho toàn hệ thống, mà là một **Distributed Monorepo gồm 3 ứng dụng triển khai độc lập** dưới `pnpm` workspace (`apps/*`):

1. **`apps/web` (`@kazhen/web`):** Ứng dụng giao diện Next.js 16 (App Router, SSR + Client Components).
2. **`apps/api` (`@kazhen/api`):** Backend nghiệp vụ trung tâm xây dựng trên NestJS 12 theo phong cách **Modular Monolith** (một đơn vị triển khai duy nhất chứa 16 module miền/hạ tầng có ranh giới rõ ràng, dùng chung kết nối MongoDB Replica Set và cổng hợp đồng HTTP `/api/v1`).
3. **`apps/ai-service` (`@kazhen/ai-service`):** Dịch vụ cổng AI nội bộ viết bằng Node.js 24 thuần (`node:http`), điều phối hàng đợi ưu tiên và circuit breaker tới các máy chủ suy luận `llama.cpp` cục bộ.

### 1.2. Phân biệt Kiến trúc Đang chạy & Kiến trúc Đề xuất / Chờ chốt
- **Đã triển khai và vận hành thật:**
  - Trên Cloud Preview: `apps/web` (Vercel) ↔ `apps/api` (Render Free, vùng Singapore) ↔ Clerk (Development) + MongoDB Atlas (`kazhen_dev`, Replica Set) + Cloudinary (`authenticated`) + GitHub Actions Encrypted Backup.
  - Trên Local Docker Compose (`compose.yaml` + `compose.ai.yaml`): Toàn bộ 3 ứng dụng `web`, `api`, `ai-service` chạy cùng các container `llama.cpp` (`qwen`, `paddleocr` và profile tùy chọn `chat-embeddings`).
- **Đề xuất / Chưa mở vận hành Production:**
  - Blueprint `render.prod.yaml` (gói Render Starter luôn bật với `kazhen_prod`), custom domain cho Clerk Production, chuyển giao gửi email xác thực sang Resend domain riêng, triển khai hạ tầng GPU/máy chủ từ xa cho `ai-service` và workflow sao lưu file nhị phân V3 mới dừng ở mức cấu hình/thiết kế chờ vượt qua các chốt nghiệm thu (xem [PRD.md §7](./prd.md#7-trạng-thái-tính-năng-thực-tế-feature-status)).
  - Bí danh model `grading` trong `apps/ai-service/server.mjs` chỉ là điểm mở rộng dự phòng trong hàng đợi ưu tiên; hệ thống hiện tại **chỉ sử dụng giáo viên chấm điểm thủ công theo rubric** và chưa có bất kỳ module AI tự chấm bài nào.

---

## 2. Mô hình C4 — Cấp độ 1: System Context

![C4 Level 1 — Ngữ cảnh hệ thống KaZhen](./diagrams/c4-l1-context.svg)

| Tác nhân / Hệ thống ngoài | Giao tiếp với KaZhen | Trách nhiệm ranh giới |
| --- | --- | --- |
| **Student / Guest** | HTTPS (Trình duyệt Desktop/Mobile) | Học bài công khai, đăng nhập, tham gia lớp, làm 5 dạng bài luyện, thi Thử thách tuần, nộp bài nói/viết và hỏi AI Tutor. |
| **Teacher** | HTTPS (Trình duyệt Desktop/Mobile) | Quản lý lớp/thành viên, soạn bài & tạo đề từ PDF, tải audio, tổ chức Thử thách tuần và chấm điểm rubric. |
| **Admin Principal** | HTTPS (`/api/v1/admin/*`) | Quản trị người dùng, hồ sơ giảng viên, bài học công khai, vận hành AI/mail/webhook, an ninh và kiểm toán theo capability `admin_principals` + Clerk MFA step-up (`fva`) + `ADMIN_IP_ALLOWLIST` (song song `TEACHER_REVIEWER_CLERK_IDS` trong giai đoạn chuyển tiếp). |
| **Clerk** | JWKS/REST & Svix Webhook (HTTPS) | Quản lý mật khẩu, Google OAuth, MFA reverification (`fva`), phiên đăng nhập/thu hồi phiên và phát sự kiện đồng bộ danh tính. |
| **MongoDB Atlas** | MongoDB Wire Protocol over TLS (`27017`) | Lưu trữ 42 collections nền và các phần mở rộng nêu trong [DESIGN.md](DESIGN.md#3-thiết-kế-cơ-sở-dữ-liệu-mongodb-atlas), hỗ trợ giao dịch đa tài liệu trên Replica Set. |
| **Cloudinary** | HTTPS Signed Upload & Authenticated Fetch | Lưu trữ audio, PDF nguồn ≤ 10 MiB và media bài nộp V3 riêng tư; PDF lớn dùng GridFS qua cùng backend authorization (DESIGN.md §5.4). |
| **llama.cpp Models** | HTTP OpenAI-compatible (`/v1/*`, mạng nội bộ) | Suy luận ngôn ngữ `Qwen3.5-4B`, nhận diện chữ `PaddleOCR-VL-1.6` và vector `multilingual-e5-small`. |
| **Resend & GitHub Actions** | HTTPS REST (`api.resend.com`) & Runner CI | Gửi email từ hàng đợi outbox và chụp bản sao lưu mã hóa `AES-256-GCM` hằng ngày. |

---

Các route `/teacher` và `/teacher/[...path]` dùng layout giáo viên để giữ shell khi chuyển màn hình. `TeacherHome` lấy module từ URL, kiểm tra role của hồ sơ và tải component tương ứng. Các module tiếp tục gọi client HTTP của từng miền. Danh mục route và các thành phần giao diện nằm trong [DESIGN §1.3](./DESIGN.md#13-không-gian-giáo-viên).

## 3. Mô hình C4 — Cấp độ 2: Container Topology

![C4 Level 2 — Sơ đồ các Container của KaZhen](./diagrams/c4-l2-containers.svg)

| Container | Công nghệ & Thư mục | Cổng mặc định | Vai trò & Giao thức kết nối |
| --- | --- | :---: | --- |
| **Next.js Web App** | Next.js 16.4.5, React 19.3.0, Tailwind 4.3.3 (`apps/web`) | `3000` | Phục vụ giao diện SSR/CSR, tích hợp `@clerk/nextjs`, gọi `apps/api` bằng `Authorization: Bearer` và upload trực tiếp media lớn lên Cloudinary bằng chữ ký giới hạn do API cấp. |
| **NestJS Backend API** | NestJS 12.1.1, Mongoose 9.12.2 (`apps/api`) | `3001` *(local/Docker)*<br>`10000` *(Render)* | Thực thi toàn bộ quy tắc nghiệp vụ, RBAC, giao dịch MongoDB, stream proxy HTTP 206 cho media riêng tư, nhận webhook Svix và gọi `ai-service`. |
| **AI Service Gateway** | Node.js 24 HTTP Server (`apps/ai-service`) | `3002` *(chỉ nội bộ)* | Đóng gói URL/API key của các model, xếp hàng ưu tiên 1 slot cho Qwen, stream tiến độ Tutor qua NDJSON và ngắt mạch khi model lỗi. |
| **Qwen3.5-4B Server** | `ghcr.io/ggml-org/llama.cpp:server` | `8091` *(host)* / `8080` *(compose)* | Chạy `Qwen3.5-4B-Q4_K_M.gguf` (`-c 8192`, `-np 1`) phục vụ AI Tutor và sinh/kiểm chứng câu hỏi từ PDF. |
| **PaddleOCR & E5 Servers** | `ghcr.io/ggml-org/llama.cpp:server` | `8092` / `8093` *(host)* | Chạy `PaddleOCR-VL-1.6-GGUF` kèm `mmproj` (`-c 4096`) cho trang PDF scan và profile tùy chọn `multilingual-e5-small-q8_0.gguf` cho tìm kiếm ngữ nghĩa. |

---

## 4. Mô hình C4 — Cấp độ 3: Component Boundaries & Dependency Rules

### 4.1. Cấu trúc Modular Monolith của `@kazhen/api`

![C4 Level 3 — Các Module nội bộ của NestJS Backend API](./diagrams/c4-l3-api-components.svg)

*(Chi tiết pipeline bên trong `ChatModule`, `PdfReviewModule` và `apps/ai-service` xem tại sơ đồ [c4-l3-ai-pipeline.svg](./diagrams/c4-l3-ai-pipeline.svg) trong [DESIGN.md §5](./DESIGN.md#5-kiến-trúc-pipeline-ai-local-appsai-service-pdf-review--ai-tutor)).*

Các module được đăng ký tại `apps/api/src/app.module.ts` tuân thủ **4 quy tắc phụ thuộc kiến trúc**:

1. **Không phụ thuộc vòng và tách biệt ứng dụng:** `apps/web`, `apps/api` và `apps/ai-service` không import mã nguồn trực tiếp của nhau; giao tiếp hoàn toàn qua hợp đồng HTTP/JSON hoặc NDJSON.
2. **Tầng nền tảng dùng chung một chiều:** `FoundationsModule` (kết nối DB, kiểm chỉ mục, `TransactionService`), `AuthModule` (guards, decorators) và `contract/` (pipes, filters, interceptors, operation keys) chỉ được các module miền phụ thuộc đi xuống, không chiều ngược lại.
3. **Cô lập miền theo thế hệ tính năng:**
   - `LessonsModule` + `PdfReviewModule` + `PracticeModule` + `MediaModule` xử lý học liệu và lượt luyện tự chấm V1.
   - `ChallengesModule` xử lý độc lập 2 collections thi đua V2, chỉ gọi sang `ProgressModule` (`XpEventsRepository`, `StreakService`) và kiểm tra membership qua `ClassesModule`.
   - `OpenWorkModule` sở hữu trọn vẹn 10 collections, media gateway và bộ tính điểm rubric riêng của V3; không ghi vào `mediaassets` hay `xpEvents` của V1/V2 (tổng XP chỉ tổng hợp ở chiều đọc tại `XpEventsRepository.getUserTotalXp`).
   - `AdminModule` sở hữu 13 collections quản trị, nhật ký kiểm toán chuỗi băm (hash-chain TTL 365 ngày + daily checkpoints) và phòng vệ chống lạm dụng theo hành vi; chỉ đọc metadata đã qua whitelist của các miền nghiệp vụ và tuyệt đối không truy cập nội dung bài nộp, rubric, lịch sử chat hay URL Cloudinary riêng tư.
   - `NotificationModule` sở hữu `notifications` và `notification_recipients`. Admin điều phối soạn và gửi qua quyền vận hành hiện có. Billing, tài khoản và lớp phát sự kiện sau khi ghi thành công; worker dùng nhịp của Admin outbox rồi ghi biên nhận trên Replica Set. Xem [hợp đồng và các điều kiện phân phối](DESIGN.md#33-notification-center).
   - `BillingModule` sở hữu subscription, ưu đãi và payment orders/transactions. SePay HMAC kích hoạt subscription trả phí, còn Admin cấp và thu hồi ưu đãi qua Billing với kiểm tra quyền, MFA và audit cùng transaction. Hồ sơ sở hữu số điện thoại tùy chọn. Xem [DESIGN.md §3.1](./DESIGN.md#31-sepay-payment--billing) và [§3.2](./DESIGN.md#32-ưu-đãi-do-admin-cấp).
   - `RefundService` thuộc Billing, sở hữu `refund_requests` và hold theo kỳ quyền lợi của đơn. Admin guards bảo vệ review/settlement, audit và Notification enqueue cùng transaction. Subscription giữ lineage, `ai_chat_accounts` giữ projection `paidWindows` và là điểm serialize cho `ChatStore.reserve`, `HybridStore.reserve` và điều chỉnh PDF. Refund settlement đọc reservation Tutor và PDF của kỳ đang hoàn. Xem [hợp đồng, migration và vòng đời hold](./DESIGN.md#311-refund-management).
   - `Plan Catalog` cấp hai hạn mức độc lập. `ChatStore` sở hữu lượt Tutor theo kỳ. `HybridStore` sở hữu bucket, job, sổ giao dịch và cache kết quả PDF. `HybridEngine` dùng cùng chính sách giá cho Qwen, Gemini và cache. Web hiển thị hai thanh từ entitlement, cập nhật theo reservation và quyết toán. Admin đọc metadata qua API có audit. Xem [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).
PDF source storage: LessonsService → pdf-review-sources → Cloudinary raw authenticated (≤ 10 MiB) hoặc MongoDB GridFS (> 10 MiB, parser tối đa 25 MiB). PracticeService kiểm tra quyền hiện hành trước khi đọc; metadata provider nằm trong activity, file Cloudinary cũ vẫn đọc được. Knowledge cache owner/hash/version tách biệt storage nhị phân; xem [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).

4. **Truy cập Local AI qua cổng duy nhất:** Mọi yêu cầu suy luận Local từ `PdfReviewModule` và `ChatModule` gọi qua `AI_SERVICE_BASE_URL` tới `apps/ai-service`, không gọi trực tiếp `llama-server`. Ngoại lệ có kiểm soát là Gemini draft của Hybrid PDF internal trial tại `gemini-provider.ts`, sau allowlist user/hash và security/quota gate; production bị chặn. Xem [ADR-018](./ADR.md#adr-018-hybrid-pdf-nội-bộ-knowledge-và-credits-tách-biệt-chatbot) và [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review). Chatbot không gọi Gemini.

---

## 5. Luồng Giao tiếp Trọng yếu (Communication Flows)

- **Luồng Xác thực & Yêu cầu Nghiệp vụ chuẩn:** Browser lấy JWT từ Clerk → gửi `HTTPS + Bearer` tới NestJS → Middleware gắn `X-Request-Id` → `AuthGuard`/`RolesGuard` xác thực → `ContractValidationPipe` lọc DTO → Service chạy logic/transaction trên MongoDB Atlas → `ContractResponseInterceptor` bọc `{ data, meta }`.
- **Luồng Phát Audio / PDF riêng tư (Streaming Proxy):** Browser xin vé grant ngắn hạn (`POST /media/:assetId/grant` hoặc `POST /open-submission-assets/:id/grant`) → Browser gắn vé vào thẻ `<audio>` / trình xem tài liệu kèm header `Range: bytes=...` → NestJS kiểm tra lại vé + trạng thái `approved` hiện tại của học sinh trên MongoDB → stream trực tiếp chunk nhị phân `206 Partial Content` từ Cloudinary `authenticated` về client với `Cache-Control: no-store`.
- **Luồng Nộp bài mở & Chấm Rubric V3:** Xem chi tiết tuần tự 9 bước tại sơ đồ [seq-open-work-lifecycle.svg](./diagrams/seq-open-work-lifecycle.svg) trong [DESIGN.md §4](./DESIGN.md#4-xác-thực-phân-quyền-media-riêng-tư--caching).
- **Luồng Tiến độ Thời gian thực (NDJSON Streaming):** Áp dụng cho các endpoint `/pdf-review/stream` của bài học và thử thách cùng `GET /chat/requests/:id/events`. Shell theo dõi tiến độ PDF qua các trang. Tác vụ PDF tiếp tục khi trình duyệt ngắt kết nối và có endpoint hủy theo mã tác vụ. Web lưu phiên theo bản nháp trong IndexedDB. Xem [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).

---

## 6. Hạ tầng, Triển khai & Khôi phục thảm họa (Infrastructure & DR)

### 6.1. Triển khai Container Cục bộ (Docker Compose)
- [Dockerfile](../Dockerfile) đa tầng (multi-stage trên nền `node:24.21.0-bookworm-slim`) đóng gói hai target `api` (cổng `3001`) và `web` (cổng `3000`); `apps/ai-service/Dockerfile` đóng gói riêng cổng `3002`.
- Lệnh một chạm `.\start-local.ps1` trên Windows kết hợp [compose.yaml](../compose.yaml) và [compose.ai.yaml](../compose.ai.yaml), mount thư mục mô hình GGUF ở chế độ chỉ đọc (`read_only: true` từ `KAZHEN_MODEL_DIRECTORY`, mặc định `D:/KaZhen-LocalAI`), giới hạn xoay vòng log JSON (`10m × 3 files`), chỉ mở cổng `127.0.0.1:3000` và `127.0.0.1:3001` ra máy host và chỉ báo sẵn sàng sau khi healthcheck xác nhận API kết nối thông suốt tới cả hai model `pdf-review` và `pdf-review-ocr`.

### 6.2. Triển khai Đám mây (Vercel & Render)
- **Frontend (Vercel):** Root directory `apps/web`, cấu hình trong `apps/web/vercel.json` (`pnpm install` → `next build`), nạp `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` và `CLERK_SECRET_KEY`.
- **Backend (Render Singapore):** Khai báo tại [render.yaml](../render.yaml) (preview `kazhen_dev`) và [render.prod.yaml](../render.prod.yaml) (blueprint production `kazhen_prod`), build bằng `pnpm install --frozen-lockfile && pnpm --filter @kazhen/api build`, khởi chạy `pnpm --filter @kazhen/api start`, giám sát qua `/api/v1/health`. Toàn bộ khóa bí mật (`MONGODB_URI`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `CLOUDINARY_*`, `RESEND_API_KEY`, `ALLOWED_ORIGINS`) đặt `sync: false` trên dashboard nhà cung cấp, tuyệt đối không lưu trong Git.

### 6.3. Sao lưu, Diễn tập Khôi phục & Quy tắc Rollback
- **Sao lưu tự động:** Workflow [backup.yml](../.github/workflows/backup.yml) chạy hằng ngày lúc `01:00` giờ Việt Nam (`18:00 UTC`), kiểm thử hợp đồng `.tools/backup-core.test.mjs`, chụp và mã hóa `AES-256-GCM` database `kazhen_dev`, tải lên GitHub Actions artifact (hạn lưu 90 ngày) và chạy job `retention` giữ đúng 7 bản thành công mới nhất. Ngày mùng 1 hằng tháng lúc `19:00 UTC` (hoặc khi bật `restore_drill` thủ công), job `restore-drill` tự tải bản sao lưu vừa tạo, giải mã và khôi phục vào database cách ly để kiểm định toàn vẹn bản ghi, chỉ mục và bảng xếp hạng.
- **Giới hạn an toàn khi Khôi phục & Rollback:**
  - Công cụ `.tools/restore.mjs` từ chối ghi đè trực tiếp vào `kazhen_prod` hoặc bất kỳ database nào đang có dữ liệu; chỉ cho phép khôi phục vào namespace đích rỗng `kazhen_test_*` trước khi người vận hành thẩm định.
  - Rollback mã nguồn ứng dụng (qua Instant Rollback trên Vercel hoặc deploy tag cũ trên Render) là thao tác độc lập với dữ liệu: schema bổ sung (additive) đảm bảo bản build cũ không tự xóa collections hay file media của phiên bản mới hơn.


## 7. Architecture-First index và đồng bộ

Index [dependency-map.json](./diagrams/dependency-map.json) được trích bằng TypeScript Compiler API đã có trong workspace. [architecture.json](./diagrams/architecture.json) là Archify Architecture IR v1, được duy trì trực tiếp và kiểm định bởi CLI Archify đã cài. CLI skill 3.2 chưa có Code Analysis/Drift; không gọi command giả hoặc tự cài runtime dependency. Đặt ARCHIFY_CLI tới bin/archify.mjs nếu skill nằm ngoài vị trí mặc định ~/.agents/skills/archify.

| Lệnh | Mục đích |
| --- | --- |
| pnpm arch:query | Danh sách module ID, không phân tích lại source |
| pnpm arch:query api:chat | Ownership, entry points, dependencies/dependents, tests, contracts, security |
| pnpm arch:query apps/api/src/chat/chat.service.ts | File imports và reverse impact trực tiếp |
| pnpm arch:generate | Tái tạo index từ working tree và validate IR tổng quan |
| pnpm arch:check | So sánh index đầy đủ, fingerprint và validate IR |
| pnpm arch:render | Archify finalize: validate, deliver, check và browser-check; HTML tại .archify/kazhen.html |
| pnpm arch:benchmark | Đo retrieval cùng target auth, billing, chat, classes |

C1/C2 nằm trong IR tổng quan; arch:render tạo thêm .archify/modules.html để mở rộng application → module → file theo snapshot index. Cạnh cây biểu diễn ownership, không phải lời gọi runtime. C3 dependency tra theo module ID và các sơ đồ C4 hiện có; C4 chỉ tra từng file khi cần. Module ownership được phân vùng theo thư mục API, route/UI slice Web và AI gateway; đây là ranh giới tra cứu, không đồng nghĩa mọi thư mục là Nest Module. Metadata đăng ký Nest, controllers/services/repositories, decorators route/guard, collection/ref khai báo và call site HTTP nằm ở record file. Global prefix, controller scope, DI thực tế, quan hệ ID thủ công và URL tính động vẫn phải đọc source. Các dependency là static imports/exports, có cả type imports; nhóm liên thông mạnh không chứng minh runtime circular DI.

Fingerprint SHA-256 dùng nội dung source/config/test và tài liệu liên quan, chuẩn hóa CRLF; nhận biết thay đổi chưa commit, file mới và file xóa, không phụ thuộc git HEAD. Không đọc .env, không lấy giá trị cấu hình runtime. Query không tự scan; hãy chạy check khi nghi ngờ dữ liệu cũ. Nếu check báo stale, review diff, cập nhật IR khi cần rồi generate/check; không coi việc generate tự động xác nhận sơ đồ đúng về ngữ nghĩa. Index lưu path và metadata AST, không lưu toàn bộ source. Assets được kiểm tra đường dẫn nhưng không được coi là module code.

Bằng chứng IR ghim commit, còn index mô tả working tree. Thay đổi billing/SePay đang dở chỉ được index để tìm code, không khẳng định đã phát hành. Tài liệu §4 nói không có vòng phụ thuộc; phân tích static phát hiện các nhóm coupling qua imports (kể cả type), nên cần truy vết loại edge trước khi kết luận vi phạm runtime. Không sửa business logic trong quá trình lập bản đồ. Các số collection trong tài liệu hiện có chưa được dùng làm số đo runtime của index.

Mâu thuẫn đã xác minh với quy tắc nền tảng một chiều ở §4: [foundations.module.ts](../apps/api/src/database/foundations.module.ts) import repository của classes, lessons, users và webhooks; [foundation-models.ts](../apps/api/src/database/foundation-models.ts) import schema của các miền này. Index giữ các cạnh thực tế đó, không loại bỏ để sơ đồ khớp quy tắc mong muốn. Chưa kiểm chứng vòng DI runtime hoặc đánh giá toàn bộ coupling về mặt thiết kế.

Benchmark là phép đo retrieval có kiểm soát: baseline đọc toàn bộ runtime source API; Architecture-First đọc source của module đích và imports trực tiếp, cộng metadata module. Báo số file/byte thực đọc; không quy đổi byte thành token. Chưa kiểm chứng input token thực tế, độ chính xác triển khai hoặc thời gian hoàn thành bốn bản sửa lỗi độc lập. Test liên quan là gợi ý từ tên/import, cần bổ sung theo tác động và quy tắc AGENTS.md.

HTML và evidence nằm trong .archify/ được gitignore. Các sơ đồ SVG C4 và OpenAPI hiện hữu giữ đường dẫn ổn định. Viewer của bản Archify này dùng UI tiếng Anh khi locale vi chưa có catalog; nội dung sơ đồ là tiếng Việt.
