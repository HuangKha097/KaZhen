# Architecture Decision Records (ADR) — KaZhen

> **Trạng thái nguồn chuẩn:** Tài liệu này lưu trữ toàn bộ lịch sử quyết định kiến trúc của dự án KaZhen theo mã định danh duy nhất.
> **Quy tắc bất biến:** Giữ nguyên lịch sử các quyết định đã được ghi nhận. Khi một quyết định thay đổi, đánh dấu trạng thái **Superseded by ADR-xxx** và bổ sung bản ghi thay thế ngay trong cùng tài liệu này; tuyệt đối không xóa hay viết lại lịch sử cũ.

---

## Mục lục Quyết định

| ID | Tiêu đề quyết định | Ngày | Trạng thái |
| --- | --- | :---: | --- |
| [ADR-001](#adr-001-đề-xuất-khởi-thủy-nextjs-fullstack-postgresql-better-auth-supabase-storage-và-netlify) | Đề xuất khởi thủy: Next.js Fullstack, PostgreSQL, Better Auth, Supabase Storage và Netlify | 2026-09-29 | **Superseded** *(bởi ADR-002, ADR-003, ADR-004, ADR-006, ADR-007)* |
| [ADR-002](#adr-002-kiến-trúc-monorepo-tách-biệt-nextjs-frontend-và-nestjs-backend-trên-nodejs-24-lts) | Kiến trúc Monorepo tách biệt Next.js Frontend và NestJS Backend trên Node.js 24 LTS | 2026-09-29 | **Accepted** *(mở rộng bởi ADR-012)* |
| [ADR-003](#adr-003-cơ-sở-dữ-liệu-mongodb-atlas-replica-set-với-mongoose-strict-schemas-và-transactions) | Cơ sở dữ liệu MongoDB Atlas Replica Set với Mongoose Strict Schemas và Transactions | 2026-09-29 | **Accepted** |
| [ADR-004](#adr-004-xác-thực-qua-clerk-đồng-bộ-webhook-svix-và-lộ-trình-email-resend-theo-giai-đoạn) | Xác thực qua Clerk, đồng bộ Webhook Svix và lộ trình Email Resend theo giai đoạn | 2026-09-29 | **Accepted** |
| [ADR-005](#adr-005-định-hướng-thị-giác-ban-đầu-tông-xanh-lá-và-font-poppins) | Định hướng thị giác ban đầu: Tông xanh lá và font Poppins | 2026-09-29 | **Superseded** *(bởi ADR-009)* |
| [ADR-006](#adr-006-bảo-vệ-media-riêng-tư-bằng-cloudinary-authenticated-và-backend-streaming-proxy) | Bảo vệ Media riêng tư bằng Cloudinary Authenticated và Backend Streaming Proxy | 2026-09-29 | **Accepted** |
| [ADR-007](#adr-007-chiến-lược-cloud-hosting-ngân-sách-0-usd-vercel--render-singapore-và-tách-biệt-môi-trường) | Chiến lược Cloud Hosting ngân sách 0 USD (Vercel + Render Singapore) và tách biệt môi trường | 2026-09-29 | **Accepted** |
| [ADR-008](#adr-008-sao-lưu-cơ-sở-dữ-liệu-mã-hóa-aes-256-gcm-tự-động-qua-github-actions) | Sao lưu cơ sở dữ liệu mã hóa AES-256-GCM tự động qua GitHub Actions | 2026-09-29 | **Accepted** |
| [ADR-009](#adr-009-hệ-thiết-kế-giao-diện-mơ--kem-và-khung-ứng-dụng-bền-vững) | Hệ thiết kế giao diện "Mơ & Kem" và khung ứng dụng bền vững | 2026-10-03 | **Accepted** |
| [ADR-010](#adr-010-thiết-kế-thử-thách-tuần-v2-khóa-đề-bất-biến-đồng-hồ-server-và-xếp-hạng-1-1-3) | Thiết kế Thử thách tuần V2: Khóa đề bất biến, đồng hồ Server và xếp hạng 1-1-3 | 2026-10-01 | **Accepted** |
| [ADR-011](#adr-011-cô-lập-module-bài-mở-v3-bản-chụp-bất-biến-occ-công-thức-rubric-và-sổ-cái-xp-riêng) | Cô lập Module Bài mở V3, bản chụp bất biến, OCC, công thức Rubric và sổ cái XP riêng | 2026-10-05 | **Accepted** |
| [ADR-012](#adr-012-tách-dịch-vụ-trung-gian-ai-service-và-vận-hành-local-ai-qua-llamacpp) | Tách dịch vụ trung gian `ai-service` và vận hành Local AI qua `llama.cpp` | 2026-12-03 | **Accepted** |
| [ADR-013](#adr-013-quản-lý-hạn-mức-ai-tutor-nguyên-tử-cơ-chế-lease-và-định-tuyến-tri-thức-ưu-tiên-cục-bộ) | Quản lý hạn mức AI Tutor nguyên tử, cơ chế Lease và định tuyến tri thức ưu tiên cục bộ | 2026-12-04 | **Accepted** |
| [ADR-014](#adr-014-quy-trình-xét-duyệt-hồ-sơ-giảng-viên-nguyên-tử-với-transactional-mail-outbox) | Quy trình xét duyệt hồ sơ giảng viên nguyên tử với Transactional Mail Outbox | 2026-12-04 | **Accepted** |
| [ADR-015](#adr-015-admin-console-với-capability-tách-biệt-step-up-clerk-reverification-và-audit-hash-chain) | Admin Console với capability tách biệt, step-up Clerk reverification và audit hash-chain | 2026-12-08 | **Accepted** |
| [ADR-018](#adr-018-hybrid-pdf-nội-bộ-knowledge-và-credits-tách-biệt-chatbot) | Hybrid PDF nội bộ, Knowledge và Credits tách biệt Chatbot | 2026-12-10 | **Accepted — internal trial only** |
| [ADR-020](#adr-020-tính-giá-soạn-bài-theo-tác-vụ-và-cache) | Tính giá soạn bài theo tác vụ và cache | 2026-12-10 | **Proposed — In Review** |

---

## ADR-001: Đề xuất khởi thủy: Next.js Fullstack, PostgreSQL, Better Auth, Supabase Storage và Netlify

- **Status:** Superseded by [ADR-002](#adr-002-kiến-trúc-monorepo-tách-biệt-nextjs-frontend-và-nestjs-backend-trên-nodejs-24-lts), [ADR-003](#adr-003-cơ-sở-dữ-liệu-mongodb-atlas-replica-set-với-mongoose-strict-schemas-và-transactions), [ADR-004](#adr-004-xác-thực-qua-clerk-đồng-bộ-webhook-svix-và-lộ-trình-email-resend-theo-giai-đoạn), [ADR-006](#adr-006-bảo-vệ-media-riêng-tư-bằng-cloudinary-authenticated-và-backend-streaming-proxy), [ADR-007](#adr-007-chiến-lược-cloud-hosting-ngân-sách-0-usd-vercel--render-singapore-và-tách-biệt-môi-trường)
- **Date:** 2026-09-29
- **Context:** Trong giai đoạn khảo sát khả thi ban đầu, nhóm nghiên cứu cần tìm một tổ hợp công nghệ chi phí thấp cho nền tảng học tiếng Trung của một giáo viên (51–200 học sinh), hỗ trợ đăng nhập, lưu học liệu và chấm điểm trên server.
- **Decision:** Khảo sát phương án gom toàn bộ xử lý server vào Next.js App Router, kết hợp PostgreSQL (qua Supabase), Better Auth (username/password + email OTP + Google), Supabase Storage, Google Cloud Text-to-Speech và triển khai trên Netlify.
- **Alternatives:** Tách frontend/backend độc lập; dùng dịch vụ quản lý định danh chuyên biệt (Clerk) và cơ sở dữ liệu tài liệu (MongoDB Atlas).
- **Consequences:** Quá trình thẩm định giới hạn thực tế cho thấy Supabase Free có cơ chế tạm dừng sau 1 tuần không hoạt động, Google Cloud TTS yêu cầu bật tài khoản thanh toán (billing), Netlify Free bị giới hạn 300 credits/tháng và OTP email tiêu tốn nhanh hạn mức 100 email/ngày của gói miễn phí. Người dùng quyết định chốt bộ công nghệ chính thức mới tại ADR-002..007 và hoãn OTP/TTS.

---

## ADR-002: Kiến trúc Monorepo tách biệt Next.js Frontend và NestJS Backend trên Node.js 24 LTS

- **Status:** Accepted *(mở rộng thêm `apps/ai-service` tại [ADR-012](#adr-012-tách-dịch-vụ-trung-gian-ai-service-và-vận-hành-local-ai-qua-llamacpp))*
- **Date:** 2026-09-29
- **Context:** Hệ thống có nhiều nghiệp vụ phức tạp cần ranh giới phân quyền, giao dịch nguyên tử, stream media nhị phân và kiểm định hợp đồng DTO chặt chẽ, không phù hợp đặt lẫn trong các route handler của giao diện.
- **Decision:** Sử dụng `pnpm@12.6.0` workspace với một lockfile duy nhất trên `Node.js 24.21.0 LTS` và `TypeScript 6.0.3` (ghim phiên bản chính xác cho mọi dependency trực tiếp). Tách `apps/web` (`Next.js 16.3.6` + `React 19.3.0` + `Tailwind CSS 4.3.3`) làm giao diện và `apps/api` (`NestJS 12.1.1`) làm nguồn thẩm quyền duy nhất về nghiệp vụ dưới REST `/api/v1`.
- **Alternatives:** Next.js fullstack monolith (ADR-001); sử dụng TypeScript 7 hoặc gói beta (bị loại vì xung đột peer dependency với `@nestjs/swagger 12.0.2`).
- **Consequences:** Tách biệt hoàn toàn trách nhiệm hiển thị và chấm điểm/phân quyền; cài đặt tái lập chính xác qua `--frozen-lockfile`. Đổi lại cần cấu hình CORS tường minh và truyền Bearer token giữa hai origin khác nhau.

---

## ADR-003: Cơ sở dữ liệu MongoDB Atlas Replica Set với Mongoose Strict Schemas và Transactions

- **Status:** Accepted
- **Date:** 2026-09-29
- **Context:** Cấu trúc học liệu đa phiên bản (câu hỏi đa dạng dạng bài, cặp ghép, tiêu chí rubric động, bản chụp đề bất biến) đòi hỏi mô hình tài liệu linh hoạt nhưng vẫn phải bảo đảm tính nguyên tử tuyệt đối khi ghi nhận bài nộp, cộng XP và tính streak.
- **Decision:** Chọn **MongoDB Atlas** (cụm Replica Set 3 node, ưu tiên vùng AWS Singapore) kết hợp `Mongoose 9.10.2` (`@nestjs/mongoose 12.0.0`). Bật `strict: "throw"` trên schema, kiểm soát chỉ mục tường minh qua bootstrap/migration và dùng giao dịch đa tài liệu (`snapshot` / `majority`) cùng compound unique indexes cho mọi luồng hoàn thành lượt học, nộp bài và cộng thưởng.
- **Alternatives:** PostgreSQL trên Supabase Free (ADR-001); MongoDB standalone cục bộ (bị loại vì không hỗ trợ multi-document transactions).
- **Consequences:** Đảm bảo không phát sinh dữ liệu dở dang hoặc cộng XP trùng dưới các request đồng thời. Giới hạn tên database `38 bytes` trên Atlas Free đòi hỏi các bộ test tích hợp dùng tên namespace ngắn (`kazhen_test_*`) và tự dọn dẹp sau khi chạy.

---

## ADR-004: Xác thực qua Clerk, đồng bộ Webhook Svix và lộ trình Email Resend theo giai đoạn

- **Status:** Accepted
- **Date:** 2026-09-29
- **Context:** Sản phẩm cần hỗ trợ đăng ký/đăng nhập bằng Email hoặc Username + mật khẩu, Google OAuth, liên kết phương thức đăng nhập về cùng một hồ sơ và khôi phục mật khẩu mà không phải tự lưu trữ mật khẩu hay tốn hạn mức email sandbox cho học sinh.
- **Decision:**
  1. Giao toàn bộ xác thực danh tính và liên kết tài khoản cho **Clerk** (`@clerk/nextjs` + `@clerk/backend`); MongoDB chỉ lưu `clerkUserId`, `role` nghiệp vụ và hồ sơ ứng dụng.
  2. Đồng bộ sự kiện `user.created`, `user.updated`, `user.deleted` qua webhook xác minh chữ ký Svix trên raw body, kết hợp cơ chế tự khởi tạo hồ sơ ở request xác thực đầu tiên để chịu được độ trễ webhook.
  3. Giữ chế độ **Delivered by Clerk** cho email xác thực/khôi phục trong giai đoạn chưa có domain riêng; tích hợp **Resend** qua REST API (`fetch`) cho thông báo nội bộ và sẵn sàng endpoint `/api/v1/webhooks/clerk-email` để chuyển giao khi có domain gửi thư đã xác minh.
- **Alternatives:** Tự triển khai Better Auth + OTP email ngay từ V1 (ADR-001).
- **Consequences:** Loại bỏ rủi ro bảo mật lưu mật khẩu và vượt rào cản sandbox 100 email/ngày khi học sinh quên mật khẩu. Trước khi mở vận hành chính thức cho 51–200 học sinh, bắt buộc nâng từ Clerk development instance (trần 100 users) sang Clerk production kèm custom domain riêng.

---

## ADR-005: Định hướng thị giác ban đầu: Tông xanh lá và font Poppins

- **Status:** Superseded by [ADR-009](#adr-009-hệ-thiết-kế-giao-diện-mơ--kem-và-khung-ứng-dụng-bền-vững)
- **Date:** 2026-09-29
- **Context:** Ở giai đoạn V1 B đầu tiên, giao diện cần một bảng màu học tập quen thuộc và bộ font hiện đại kết hợp font chữ Hán giản thể.
- **Decision:** Sử dụng bảng màu xanh lá chủ đạo (`#006C49` forest / `#97F5CC` mint), bo góc tròn, font `Poppins` kết hợp `Noto Sans SC` và bộ 35 icon 2D phẳng tông xanh/mint.
- **Alternatives:** Thiết kế lại toàn bộ bảng màu thương hiệu riêng ngay từ Phase 0.
- **Consequences:** Giúp hoàn thành nghiệm thu luồng chức năng V1 B nhanh chóng, nhưng `Poppins` thiếu subset Tiếng Việt chuyên biệt trên Google Fonts và sắc thái xanh lá chưa tạo được bản sắc ấm áp riêng cho thương hiệu KaZhen. Quyết định này được thay thế bởi hệ thiết kế **Mơ & Kem** tại ADR-009 (riêng 35 file PNG icon phẳng hiện hữu vẫn được giữ làm asset điều khiển).

---

## ADR-006: Bảo vệ Media riêng tư bằng Cloudinary Authenticated và Backend Streaming Proxy

- **Status:** Accepted
- **Date:** 2026-09-29
- **Context:** Yêu cầu nghiệp vụ `BR-04` bắt buộc khi học sinh rời lớp hoặc bị giáo viên thu hồi quyền (`revoked`), mọi yêu cầu nghe/tải tiếp audio hoặc tài liệu riêng của lớp phải bị chặn ngay lập tức, đồng thời trình phát vẫn phải tua (seek) mượt trên cả Chrome và iOS Safari.
- **Decision:** Lưu trữ file media riêng trên **Cloudinary** ở chế độ `delivery_type: "authenticated"` (tạo sẵn bản MP3 phái sinh qua eager transformation cho audio bài học) và phân phối bắt buộc qua **NestJS Backend Streaming Proxy** (`/api/v1/media/:assetId/stream` và `/api/v1/open-submission-assets/:id/stream`) hỗ trợ `HTTP 206 Partial Content` (`Range`) kèm vé grant ngắn hạn. Tại mỗi request chunk/Range, backend đối chiếu lại quyền hiện hành trong MongoDB.
- **Alternatives:** Trả trực tiếp Cloudinary Signed URL có TTL 300 giây về trình duyệt; lưu file trên ổ đĩa tạm của Render.
- **Consequences:** Phép thử thực nghiệm xác nhận Direct Signed URL của CDN tiếp tục phát được cho tới khi hết TTL dù thành viên đã bị thu hồi quyền (vi phạm `BR-04`), còn Backend Streaming Proxy chặn tức thì bằng `403`/`404` và tương thích hoàn toàn với cơ chế probe `Range: bytes=0-1` của iOS WebKit. Đổi lại băng thông stream đi qua tiến trình API nên cần kiểm soát kích thước file nghiêm ngặt (20 MB cho bài học, 5 MiB cho bài nói V3).

---

## ADR-007: Chiến lược Cloud Hosting ngân sách 0 USD (Vercel + Render Singapore) và tách biệt môi trường

- **Status:** Accepted
- **Date:** 2026-09-29
- **Context:** Dự án ưu tiên chi phí hạ tầng `0 USD/tháng` trong giai đoạn phát triển/preview cho người học tại Việt Nam, nhưng vẫn cần lộ trình nâng cấp rõ ràng sang môi trường production tách biệt.
- **Decision:** Triển khai `apps/web` trên **Vercel** và `apps/api` trên **Render Web Service** đặt tại vùng **Singapore** (`render.yaml` dùng gói Free với `kazhen_dev`; chuẩn bị sẵn blueprint `render.prod.yaml` gói Starter luôn bật với `kazhen_prod` khi phát hành chính thức). Tách biệt hoàn toàn cấu hình `local`, `preview` và `production`; cấm dùng dữ liệu `kazhen_dev` hoặc khóa Clerk development cho môi trường production.
- **Alternatives:** Netlify Free (ADR-001); tạo preview có đăng nhập riêng cho từng Pull Request (bị loại để tránh phân mảnh cấu hình `authorizedParties` của Clerk).
- **Consequences:** Đạt độ trễ mạng thấp trong khu vực Đông Nam Á với chi phí `0 USD` cho preview. Gói Render Free có thời gian ngủ sau 15 phút không có truy cập (cold start 15–50 giây), do đó giao diện bắt buộc xử lý trạng thái chờ kết nối và retry an toàn.

---

## ADR-008: Sao lưu cơ sở dữ liệu mã hóa AES-256-GCM tự động qua GitHub Actions

- **Status:** Accepted
- **Date:** 2026-09-29
- **Context:** Cụm MongoDB Atlas M0 (Free Tier) không cung cấp tính năng sao lưu tự động tích hợp sẵn, trong khi hệ thống yêu cầu mục tiêu `RPO ≤ 24 giờ`, `RTO ≤ 4 giờ` và bảo toàn chính xác kiểu dữ liệu BSON (`ObjectId`, `Date`).
- **Decision:** Xây dựng bộ công cụ `.tools/backup.mjs`, `.tools/restore.mjs` và `.tools/backup-retention.mjs` chạy hằng ngày lúc `18:00 UTC` (`01:00` giờ Việt Nam) trên **GitHub Actions** (`.github/workflows/backup.yml`). Dữ liệu được tuần tự hóa chuẩn **BSON Relaxed/Canonical EJSON**, nén `gzip`, mã hóa đối xứng **AES-256-GCM** (khóa `BACKUP_ENCRYPTION_KEY` giữ độc lập trong GitHub Secrets), kèm file băm `SHA-256`, lưu làm private artifact và tự động tỉa giữ đúng **7 bản thành công gần nhất** cùng diễn tập khôi phục định kỳ hằng tháng vào namespace cách ly `kazhen_test_*`.
- **Alternatives:** Nâng cấp cụm Atlas trả phí chỉ để lấy backup; chỉ dựa vào `retention-days: 7` của GitHub (bị loại vì nếu lịch chạy lỗi liên tiếp sẽ mất hết bản sao lưu).
- **Consequences:** Diễn tập thực tế trên `kazhen_dev` (20 collections, 61 indexes) khôi phục toàn vẹn trong ~`24,1 giây` và chiếm rất ít dung lượng trong hạn mức 500 MB artifact. Bản dump Atlas không bao gồm binary trên Cloudinary hay danh tính trên Clerk nên V3 yêu cầu bổ sung manifest/backup nhị phân riêng trước khi phát hành production.

---

## ADR-009: Hệ thiết kế giao diện "Mơ & Kem" và khung ứng dụng bền vững

- **Status:** Accepted *(thay thế [ADR-005](#adr-005-định-hướng-thị-giác-ban-đầu-tông-xanh-lá-và-font-poppins))*
- **Date:** 2026-10-03
- **Context:** Giao diện V1 B tông xanh/Poppins thiếu độ ấm áp đặc trưng của không gian học Hán ngữ và gặp hạn chế hiển thị dấu Tiếng Việt/Pinyin đồng nhất, đồng thời việc render lại thanh điều hướng ở từng trang gây giật chuyển cảnh.
- **Decision:** Chuyển toàn bộ hệ thống giao diện sang chủ đề **01 — Mơ & Kem**: nền kem `#FFF8F2`, bề mặt trắng `#FFFFFF`, điểm nhấn cam KaZhen `#DF783F` / nút chính `#B75022`, chữ cocoa `#332D29`, font `Nunito Sans` nạp cục bộ kết hợp `Noto Sans SC`. Đặt `ApplicationShell` cố định ở `app/layout.tsx`, bổ sung trình phát nhạc nền BGM có `audioCoordinator`, con trỏ SVG tự vẽ và chuyển động nhẹ qua `MotionConfig reducedMotion="user"`.
- **Alternatives:** Phương án *02 — Sổ học Cam Đất* (`Be Vietnam Pro`, ít khung) và *03 — Cam Vui* (`Nunito` bo tròn đậm); giữ nguyên giao diện xanh lá cũ.
- **Consequences:** Mang lại bản sắc thị giác đồng bộ, tăng độ tương phản chuẩn WCAG AA và triệt tiêu hiện tượng remount thanh điều hướng khi chuyển tab.

---

## ADR-010: Thiết kế Thử thách tuần V2: Khóa đề bất biến, đồng hồ Server và xếp hạng 1-1-3

- **Status:** Accepted
- **Date:** 2026-10-01
- **Context:** Bảng xếp hạng tổng điểm hoặc tổng XP toàn hệ thống dễ dẫn tới hành vi tạo tài khoản phụ (smurf) và cày lại bài dễ (farm điểm), làm mất động lực của người mới bắt đầu.
- **Decision:** Chỉ tổ chức thi đua **trong phạm vi từng lớp đã được giáo viên duyệt thành viên**, giới hạn đúng **1 thử thách / lớp / tuần lịch Việt Nam** và **1 lượt thi / học sinh**. Khóa bất biến đề thi (`isLocked = true`) ngay tại giao dịch `start` đầu tiên; autosave bằng OCC `revision`; chỉ nhận bài nộp đủ 100% câu nghiêm ngặt trước `deadline` theo đồng hồ server; tính điểm thực chưa làm tròn và xếp hạng đồng hạng chuẩn `1, 1, 3` trên toàn tập thành viên hiện còn `approved` sau khi hết hạn.
- **Alternatives:** Bảng xếp hạng liên lớp/toàn trường; cộng XP vào điểm xếp hạng; tự động nộp bài dở dang khi hết giờ; xếp hạng theo điểm đã làm tròn 2 chữ số.
- **Consequences:** Đảm bảo công bằng tuyệt đối và ẩn hoàn toàn đáp án trước giờ công bố, đồng thời không phụ thuộc vào cron job chạy đúng giây hết hạn trên backend có thể ngủ.

---

## ADR-011: Cô lập Module Bài mở V3, bản chụp bất biến, OCC, công thức Rubric và sổ cái XP riêng

- **Status:** Accepted
- **Date:** 2026-10-05
- **Context:** Bài nói (ghi âm/upload) và bài viết (gõ chữ Hán/ảnh viết tay) có vòng đời lưu nháp, đính kèm media cá nhân, mở lại lượt nộp (reopen) và giáo viên chấm điểm đa tiêu chí hoàn toàn khác với bài tự chấm V1 và bài thi 1 lượt V2.
- **Decision:** Thiết kế module độc lập `OpenWorkModule` (`apps/api/src/open-work`) với **10 collections riêng biệt**:
  1. Lưu bản chụp bất biến (append-only + `snapshotChecksum`) cho `openActivityVersions`, `openSubmissions`, `openOperationReceipts` và `openRewardEvents`.
  2. Áp dụng Optimistic Concurrency Control (đồng bộ counter nghiệp vụ với `__v`) trên mọi bản ghi khả biến (`openActivities`, `openSubmissionHeads`, `openSubmissionDrafts`, `openAssessments`, `openSubmissionAssets`).
  3. Tính điểm rubric chuẩn hóa thang 100 theo trọng số trên server (D01), tách nháp chấm khỏi bản công bố (D04) và khóa cấu hình định lượng bản đầu `v3-initial-2026-10-05` (D06/D07).
  4. Ghi thưởng +10 XP lần nộp đầu tiên vào `openRewardEvents` và nối qua adapter đọc tổng XP (D08), giữ nguyên không đụng chạm dữ liệu V1/V2 để hỗ trợ rollback an toàn.
- **Alternatives:** Nhét bài nói/viết vào bảng `activities` / `practiceattempts` của V1; dùng chung bảng `mediaassets` phạm vi lớp cho bài nộp cá nhân; đặt TTL tự động xóa lịch sử bài nộp.
- **Consequences:** Bảo vệ tuyệt đối tính toàn vẹn lịch sử chấm điểm, quyền riêng tư của từng học sinh (kể cả sau khi rời lớp theo Nhóm C) và cho phép rollback mã nguồn mà không làm hỏng dữ liệu V1/V2.

---

## ADR-012: Tách dịch vụ trung gian `ai-service` và vận hành Local AI qua `llama.cpp`

- **Status:** Accepted
- **Date:** 2026-12-03
- **Context:** Tính năng tạo bài ôn từ PDF và AI Tutor cần suy luận ngôn ngữ tiếng Trung cùng OCR trang scan với chi phí vận hành thấp, kiểm soát dữ liệu nội bộ và không làm treo tiến trình `apps/api` khi nhiều yêu cầu gọi vào mô hình cục bộ vốn có tài nguyên CPU/GPU hữu hạn.
- **Decision:** Tách ứng dụng thứ ba `apps/ai-service` (Node.js HTTP server cổng `3002`) đứng trước các container `llama.cpp` chạy mô hình cục bộ: **`Qwen3.5-4B` (GGUF Q4_K_M)** cho sinh học liệu/kiểm chứng đáp án 2 lượt & AI Tutor, **`PaddleOCR-VL-1.6`** cho nhận diện trang PDF scan, và profile tùy chọn **`multilingual-e5-small`** cho embedding. `ai-service` quản lý khóa kết nối model, hàng đợi ưu tiên 1 slot (Tutor P1 > Grading alias P2 > PDF Review P3, chống đói 60s), luồng trạng thái NDJSON, hủy job chờ và circuit breaker 30s.
- **Alternatives:** Gọi trực tiếp các API LLM thương mại trả phí theo token từ NestJS; để `apps/api` kết nối thẳng tới từng cổng `llama-server` không qua điều phối hàng đợi.
- **Consequences:** Tự chủ hoàn toàn chi phí AI, bảo vệ dữ liệu học liệu và giữ cho yêu cầu chat ngắn của học sinh không bị kẹt cứng phía sau các tác vụ tạo đề PDF kéo dài nhiều phút. Khi triển khai đám mây (Render Free không chạy được GGUF nặng), các tính năng Local AI chỉ bật khi kết nối tới hạ tầng chạy `ai-service`.

---

## ADR-013: Quản lý hạn mức AI Tutor nguyên tử, cơ chế Lease và định tuyến tri thức ưu tiên cục bộ

- **Status:** Accepted
- **Date:** 2026-12-04
- **Context:** Nếu mọi câu hỏi chat đều đẩy thẳng vào LLM, hệ thống vừa lãng phí lượt Tutor/tài nguyên CPU cho các câu hỏi hướng dẫn sử dụng, vừa có nguy cơ bị LLM suy diễn sai quy tắc hệ thống hoặc làm lộ đáp án câu đang thi.
- **Decision:**
  1. Định tuyến ưu tiên kho tri thức ứng dụng đã kiểm duyệt (`chat-help.ts`, dữ liệu tiến độ/gói thực tế từ DB) cho các câu hỏi thao tác hệ thống mà **không trừ lượt Tutor**.
  2. Kiểm soát chính sách bài tập tại backend trước khi gọi Qwen: chặn tiết lộ đáp án khi câu chưa nộp hoặc thử thách chưa tới giờ công bố; kết hợp kho PDF đã duyệt (`ai_chat_knowledge`) và từ điển `CC-CEDICT` cục bộ tùy chọn.
  3. Đặt trước (reserve) và quyết toán trừ đúng 1 lượt Tutor trong giao dịch MongoDB chỉ khi câu trả lời do AI sinh ra thành công; dùng cơ chế lease `210 giây` để thu hồi các request bị đứt kết nối giữa chừng và lưu lịch sử hội thoại với TTL `7 ngày`.
- **Alternatives:** Trừ lượt ngay khi người dùng bấm gửi kể cả khi model lỗi hoặc hỏi FAQ; lưu trạng thái hàng đợi chat hoàn toàn trong RAM của một instance API.
- **Consequences:** Đảm bảo không trừ oan hạn mức của người dùng khi huỷ hoặc khi model timeout, đồng thời duy trì tính nhất quán ngay cả khi chạy nhiều tiến trình API.

---

## ADR-014: Quy trình xét duyệt hồ sơ giảng viên nguyên tử với Transactional Mail Outbox

- **Status:** Accepted
- **Date:** 2026-12-04
- **Context:** Cần mở luồng cho phép người dùng nộp hồ sơ chuyên môn và minh chứng để đăng ký làm giảng viên ngay trên web thay vì chỉ nâng quyền bằng script CLI thủ công, nhưng không được cấp nhầm quyền quản trị lớp học toàn hệ thống cho người xét duyệt hay làm mất thông báo khi dịch vụ email chập chờn.
- **Decision:** Lưu hồ sơ và tệp minh chứng đã kiểm định chữ ký byte (`%PDF-`, JPEG SOI/EOI, PNG signature/IEND, tối đa 3 tệp × 2 MiB) trong `teacher_applications`. Phân quyền người xét duyệt qua biến môi trường `TEACHER_REVIEWER_CLERK_IDS` (chặn tự duyệt hồ sơ của chính mình). Khi duyệt (`APPROVED`) hoặc đình chỉ (`SUSPENDED`), cập nhật trạng thái hồ sơ, `users.role` và bản ghi thông báo trong `teacher_application_mail` (transactional outbox có lease & retry lũy thừa tối đa 5 lần) bên trong **cùng một giao dịch MongoDB**.
- **Alternatives:** Lưu minh chứng đăng ký trên bucket công khai; gửi email trực tiếp tới Resend bên trong giao dịch DB; tạo role `admin` có toàn quyền đọc/sửa mọi lớp học của giáo viên khác.
- **Consequences:** Giữ nguyên nguyên tắc phân tách quyền tối thiểu (least privilege), đảm bảo vai trò giáo viên và lịch sử xét duyệt luôn đồng bộ nguyên tử ngay cả khi Resend tạm thời gián đoạn.

---

## ADR-015: Admin Console với capability tách biệt, step-up Clerk reverification và audit hash-chain

- **Status:** Accepted *(mở rộng quản trị hệ thống, giữ nguyên nguyên tắc bảo vệ nội dung lớp của [ADR-014](#adr-014-quy-trình-xét-duyệt-hồ-sơ-giảng-viên-nguyên-tử-với-transactional-mail-outbox))*
- **Date:** 2026-12-08
- **Context:** Khi mở rộng vận hành (quản lý tài khoản vi phạm, điều phối xét duyệt giảng viên, kiểm duyệt bài học công khai, giám sát hạn mức AI Tutor, hàng đợi mail/webhook và chống spam/lạm dụng API), hệ thống cần một Admin Console dưới `/api/v1/admin/*` có kiểm soát truy cập chặt chẽ, xác thực lại nhiều mức và nhật ký kiểm toán chống giả mạo, nhưng vẫn phải bảo toàn quyền riêng tư học đường và không tự lưu mật khẩu/OTP.
- **Decision:**
  1. **Tách biệt capability quản trị khỏi vai trò lớp học:** Giữ nguyên `users.role ∈ {student, teacher}` (bổ sung `users.status = "suspended"` bên cạnh `active | deleted`). Danh tính quản trị lưu riêng tại `admin_principals` (`super_admin`, `ops_admin`, `teacher_reviewer`, `content_moderator`, `support`, `auditor`), ánh xạ tĩnh trong mã nguồn sang tập `Permission` bất biến. Không có cơ chế break-glass: không tồn tại bất kỳ permission hay endpoint nào cho phép admin đọc bài nộp, rubric, nội dung chat, PDF hoặc media riêng tư (giữ nguyên tinh thần ADR-014, không supersede ADR-014). Biến môi trường `TEACHER_REVIEWER_CLERK_IDS` được duy trì trong giai đoạn chuyển tiếp song song với `admin.teacher_reviews.*` trước khi loại bỏ hoàn toàn khi vận hành ổn định trên Console.
  2. **Bảo mật nhiều lớp & Step-up qua Clerk Reverification:** Mọi route `/api/v1/admin/*` đi qua chuỗi `AdminIpAllowlistGuard` (`ADMIN_IP_ALLOWLIST` dùng `node:net` `BlockList`, fail-closed trên production, lấy IP qua `trust proxy` cố định số hop) → `AuthGuard` → `AdminPrincipalGuard` (stealth `404 NOT_FOUND` cho người không phải admin, principal bị thu hồi hoặc thiếu MFA `L1`) → `AdminConsoleSessionGuard` (idle 15 phút, tối đa 8 giờ theo `sid`) → `PermissionGuard` → `StepUpGuard` → `AdminRateLimitGuard`. Step-up đối chiếu claim `fva` của Clerk session token v2 (`L1`: `0 <= fva[1] <= 720`, `L2`: `fva[1] <= 10`, `L3`: `fva[1] <= 5` + Action Intent dùng 1 lần TTL 5 phút; riêng `grant_admin_role` áp dụng luật 4 mắt với 1 admin khác phê duyệt). Khi cần xác thực lại, API trả `403 STEP_UP_REQUIRED` kèm `reverification` chuẩn SDK `@clerk/shared@4.37.0` (`{ level: "second_factor", afterMinutes: 10 }` cho L2 và `{ level: "multi_factor", afterMinutes: 5 }` cho L3). `super_admin` đầu tiên (hoặc thứ hai khi chưa đủ người duyệt 4 mắt) chỉ được khởi tạo qua CLI `admin-bootstrap.mjs`.
  3. **Audit Hash-Chain nguyên tử & Lưu trữ 1 năm:** Mọi đột biến quản trị yêu cầu `reason` (`10..500` ký tự) và `operationKey`, ghi `admin_audit_events` (`seq` đơn điệu, `prevHash`, `hash` SHA-256 trên JSON chuẩn hóa, IP/UA băm HMAC-SHA256, không chứa PII thô) trong **cùng giao dịch MongoDB** với thay đổi nghiệp vụ và đẩy tác vụ gọi dịch vụ ngoài (thu hồi phiên Clerk, gửi email cảnh báo/thông báo hạn chế) ra transactional outbox. Nhật ký lưu tự động 365 ngày qua TTL kết hợp bảng mốc ngày `admin_audit_checkpoints` không TTL để kiểm chứng toàn vẹn chuỗi sau khi bản ghi cũ hết hạn, đồng thời hỗ trợ xuất trực tiếp luồng `.xlsx` (`exceljs@4.4.0` `WorkbookWriter` chống formula injection).
  4. **Chống lạm dụng dựa trên hành vi:** Áp dụng `RateLimitGuard` toàn cục kèm thu thập tín hiệu bất thường (`security_signals`, `security_counters`), tính điểm rủi ro có suy giảm theo thời gian để mở `abuse_cases` và chỉ tự động áp dụng hạn chế tạm thời có thời hạn (`user_restrictions`, có thông báo cho người dùng qua `/me` và email gom lô, không lộ luật phát hiện); việc tạm khóa tài khoản (`suspended`) bắt buộc do con người quyết định ở mức `L2`.
- **Alternatives:** Thêm giá trị `admin` trực tiếp vào `users.role`; tự xây bảng mật khẩu phụ hoặc tự gửi email OTP cho step-up; cho phép break-glass đọc bài nộp/chat khi điều tra; xóa vĩnh viễn không có checkpoint khiến chuỗi băm mất gốc kiểm chứng sau 365 ngày; chặn cứng ngay token thiếu `azp` khi chưa đo tỉ lệ thực tế.
- **Consequences:** Bảo đảm phân quyền tối thiểu, chống leo thang đặc quyền qua dữ liệu, kiểm chứng được tính toàn vẹn nhật ký kiểm toán và bảo vệ tuyệt đối dữ liệu học tập riêng tư, đổi lại tăng tổng số collection vật lý từ 29 lên 42 và yêu cầu quản trị viên bật MFA trên Clerk cùng cấu hình `ADMIN_IP_ALLOWLIST` khi lên production.


---

## ADR-016: Better Auth tự host, cookie cùng origin và ánh xạ ID nghiệp vụ bất biến

- **Status:** Superseded bởi ADR-017. Implementation/rehearsal đã bị hủy trước cutover; nội dung dưới đây giữ làm lịch sử quyết định.
- **Date:** 2026-12-09
- **Context:** Clerk development instance chặn SMS Việt Nam; đổi auth không được mất quan hệ lớp, tiến độ, payment, credit, redemption hoặc quyền quản trị đang gắn với ID Clerk.
- **Decision:** NestJS sở hữu duy nhất Better Auth/Mongo adapter, dùng chung pool Mongoose. Next.js proxy HttpOnly cookie cùng origin; API xác minh session ở server, chọn độc quyền provider bằng cờ. ObjectId auth ánh xạ qua internalUserId do server quản lý sang ID nghiệp vụ cũ; giữ tên trường clerkUserId để bảo toàn dữ liệu. TOTP proof gắn từng phiên, role/admin capability vẫn từ DB nghiệp vụ. Mật khẩu cũ dùng reset, session cũ yêu cầu đăng nhập lại, cấm implicit linking theo email.
- **Alternatives:** Viết lại toàn bộ foreign key; auth độc lập ở cả Next/Nest; fallback JWT Clerk khi cookie thất bại; tự xác minh phone hoặc nhập mật khẩu mặc định. Các phương án này tăng rủi ro sai danh tính/quyền và thay đổi ngoài phạm vi.
- **Consequences:** Thêm auth_* collections và lifecycle callback dùng lại MailService/luồng tombstone. SMS thật cần một provider được chọn và gate anti-abuse hiện có; khi chưa cấu hình phải đóng an toàn. Không gỡ Clerk, migration dữ liệu thật hoặc production cutover trước khi có OAuth/email thật, export, đối soát, restore rehearsal và nghiệm thu quyền/Billing. Chi tiết vận hành ở [DESIGN.md §4.1](./DESIGN.md#41-xác-thực--đồng-bộ-danh-tính).

---

## ADR-017: Hủy migration Better Auth, tiếp tục Clerk

- **Status:** Accepted.
- **Date:** 2026-12-09
- **Context:** Người dùng yêu cầu gỡ Better Auth và giữ hệ thống Clerk hiện có; chưa thực hiện migration dữ liệu thật hoặc cutover.
- **Decision:** Khôi phục Clerk SDK, middleware, Bearer JWT, Svix webhooks và giao diện Clerk. Gỡ runtime, proxy, migration scripts, tests và dependency chỉ phục vụ Better Auth. Giữ nguyên dữ liệu và cấu hình Clerk, Business Rules, giá/ưu đãi và các sửa lỗi SePay/Billing trước migration.
- **Consequences:** ADR-016 bị thay thế; Clerk tiếp tục là provider duy nhất. Giới hạn gửi SMS Việt Nam của instance vẫn cần giải quyết với Clerk; không bỏ xác minh để cấp ưu đãi. Xem [DESIGN.md §4.1](./DESIGN.md#41-xác-thực--đồng-bộ-danh-tính).

---

## ADR-018: Hybrid PDF nội bộ, Knowledge và Credits tách biệt Chatbot

- **Status:** Accepted cho thử nghiệm nội bộ; production chưa được phê duyệt. Bổ sung ADR-012/013, giữ nguyên kiến trúc Local mặc định và lịch sử quyết định.
- **Date:** 2026-12-10
- **Context:** Người dùng yêu cầu Hybrid AI v2.2, tái sử dụng kiến thức PDF và metering theo khối lượng; điều kiện dữ liệu/người dưới 18 tuổi và allowance production chưa được chốt.
- **Decision:** Tái dùng parser, gateway Qwen, queue và validator. Knowledge owner/hash/version lưu theo chunk có quote; chỉ payload nguồn đã duyệt qua security gate được gửi Gemini để tạo draft. Gemini không tham gia Chatbot. Credits PDF riêng, integer milli-credit, reservation/settlement cùng transaction với result receipt; không thay đổi lượt Tutor, giá, SePay hoặc quyền đã mua. Allowlist user/hash, chấp thuận unpaid nội bộ và chặn production được kiểm tại backend.
- **Consequences:** Thêm collections/index theo [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review), migration additive và feature flag rollback. Benchmark A/B/C, evaluator tiếng Trung, provider thật và điều kiện production vẫn là các chốt chưa nghiệm thu. Không sửa Admin Frontend.

---

## ADR-019: PDF nguồn kết hợp Cloudinary và MongoDB GridFS

- **Status:** Accepted theo yêu cầu người dùng; bổ sung cơ chế bảo vệ media của ADR-006, không thay đổi quyền đọc.
- **Date:** 2026-12-10
- **Context:** Cloudinary Free từ chối PDF raw 13.345.726 byte vì vượt giới hạn 10 MiB; người dùng chọn kết hợp MongoDB và Cloudinary, giữ PDF gốc và cache Knowledge Base.
- **Decision:** File ≤ 10 MiB dùng Cloudinary authenticated; file lớn hơn dùng GridFS trên kết nối MongoDB hiện có. Thêm metadata provider optional để tương thích bản ghi cũ, kiểm kích thước/hash khi đọc và dọn upload khi activity không lưu được. Cloudinary PDF tải qua signed download API phía backend. Không thay parser, model, entitlement hoặc Gemini flag.
- **Consequences:** Có thêm hai GridFS collections và dung lượng MongoDB; index do driver tạo. Raw PDF và Knowledge Base có reference/vòng đời riêng; hash cache vẫn tránh phân tích lại tài liệu hợp lệ. Cleanup khi lỗi là best effort, crash giữa upload và ghi activity có thể để file mồ côi như storage cũ. Chi tiết tại [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).

## ADR-020: Tính giá soạn bài theo tác vụ và cache

- **Status:** Proposed — In Review.
- **Context:** Token Gemini phản ánh tài nguyên provider. Tác vụ tạo học liệu qua Qwen, provider không báo token hoặc cache vẫn dùng dịch vụ và cần quyết toán theo một chính sách nhất quán.
- **Decision:** Dùng chung vòng đời Estimate → Reserve → Validate → Settle/Release cho các đường soạn PDF của giảng viên. Phần dịch vụ, xử lý và tạo bài tính theo chính sách backend có phiên bản. Tái dùng knowledge hoặc kết quả theo phạm vi người dùng và quyền hiện hành. Giữ điều kiện gửi dữ liệu Gemini của ADR-018, thêm fallback Qwen cho nhánh nội bộ. Sổ PDF, lượt Tutor và usage provider được đối soát riêng.
- **Consequences:** Bổ sung trường tùy chọn và index vào job hiện hữu. Receipt cũ và lịch sử ledger tiếp tục truy xuất được. Cấu hình giá, kiểm thử và kế hoạch rollback ở [DESIGN.md §5.4](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).
