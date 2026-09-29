# Báo cáo tổng kết kết quả và Đánh giá Exit Gate Phase 0 (P0-07)

Ngày lập báo cáo: 2026-09-29  
Môi trường thực thi: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-07 — Review kết quả và exit gate Phase 0**  
Trạng thái: **Done**  
Quyết định Exit Gate Phase 0: **ĐẠT (PASSED) 100% — ĐỦ ĐIỀU KIỆN MỞ PHASE 1**

---

## 1. Mục đích và Quyết định Exit Gate Phase 0

Căn cứ theo quy định tại [`AGENTS.md`](../../AGENTS.md), [`docs/kanban.md`](../kanban.md) và [`docs/plan.md`](../plan.md) mục 8 (Bước 0):
- **Mục tiêu của Phase 0:** Kiểm chứng toàn diện nền tảng runtime, packages, môi trường thử nghiệm, ngân sách 0 USD/tháng, và các tích hợp kỹ thuật có độ rủi ro cao (Clerk Auth, Webhook Idempotency, MongoDB Transactions/Indexes, Private Audio Streaming/Revocation, Encrypted Backup & Restore Drill) trước khi bắt đầu xây dựng nghiệp vụ ở Phase 1.
- **Quyết định Exit Gate:** Toàn bộ 6 ticket kỹ thuật trước đó (**P0-01 → P0-06**) đã hoàn thành xuất sắc, được kiểm chứng 100% bằng runtime probe thực tế trên tài nguyên đám mây thật (Atlas Replica Set Singapore, Clerk Dev, Cloudinary CDN, Resend API). Không có bất kỳ mâu thuẫn phạm vi, thay đổi Business Rules hay phát sinh chi phí nào ngoài kế hoạch.
- **Kết luận:** **Phase 0 chính thức hoàn tất và đạt Exit Gate.** Nền tảng ứng dụng đã sẵn sàng bước vào **Phase 1 — Nền tảng ứng dụng**.

---

## 2. Bảng tổng hợp kết quả kiểm chứng thực tế Phase 0 (P0-01 → P0-06)

| Ticket | Tên công việc | Phạm vi & Tiêu chí nghiệm thu | Kết quả thực tế & Bằng chứng | Trạng thái |
| :---: | --- | --- | --- | :---: |
| **P0-01** | Xác nhận baseline và phạm vi thực thi | Đối chiếu PRD locked v1.2, 20 quyết định trong plan v1.0; xác định local + 1 preview, ngân sách 0 USD/tháng, 30 session đồng thời, loại bỏ toàn bộ tính năng sau V1 (Weekly Challenge, Leaderboard, TTS, OTP, v.v.). | Đã đối chiếu 20/20 quyết định, liên kết đầy đủ FR/BR/AC với phase/ticket. Bằng chứng: [`docs/validation/phase-0-baseline.md`](./phase-0-baseline.md). | **DONE** |
| **P0-02** | Scaffold tối thiểu và kiểm chứng phiên bản | Khởi tạo pnpm workspace `apps/web` (Next.js 16.3.6 + Tailwind 4.3.3) và `apps/api` (NestJS 12.1.1), Node 24.21.0 LTS, pnpm 12.6.0, exact pins 16 packages, frozen lockfile SHA-256. | Cài đặt và build thành công (`pnpm -r build` exit 0, `typecheck` exit 0). Smoke test local port 3000 và GET `/api/v1/health` port 3001 trả HTTP 200 `status: ok`. Chrome 153 headless render CSS Tailwind đạt. Bằng chứng: [`docs/validation/runtime-baseline.md`](./runtime-baseline.md). | **DONE** |
| **P0-03** | Xác nhận môi trường thử nghiệm và quota thực tế | Kiểm tra quyền tài khoản và kết nối tới 7 dịch vụ (GitHub, Vercel, Render, Atlas, Clerk, Cloudinary, Resend); thiết lập origins, CORS allowlist, secrets matrix. | Chạy probe thực tế đạt 5/5 kịch bản: Atlas 3-node replica set AWS Singapore TLS 27017 kết nối thành công; Clerk JWKS trả HTTP 200; Cloudinary CDN trả HTTP 200; Resend API key xác thực hợp lệ; CORS chặn origin lạ và cho phép frontend local/preview. Bằng chứng: [`docs/validation/environment-manifest.md`](./environment-manifest.md). | **DONE** |
| **P0-04** | Spike Clerk, webhook và MongoDB transaction | Kiểm chứng xác thực JWT Clerk, webhook HMAC Svix với idempotency receipt, first-login profile fallback, multi-document transactions trên Atlas M0, và unique index race protection. | Hoàn thành **11/11 kịch bản kiểm thử tích hợp thực tế**: Token Clerk hợp lệ đọc hồ sơ đúng; token thiếu/sai/hết hạn (>35s) bị từ chối; webhook sai chữ ký bị 400; webhook lặp được nhận diện qua receipt (idempotency); transaction rollback thành công để lại 0 partial data; transaction commit ghi 2 documents; 5 requests đồng thời được unique index bảo vệ (1 win, 4 E11000). Bằng chứng: [`docs/validation/auth-db-spike.md`](./auth-db-spike.md). | **DONE** |
| **P0-05** | Spike audio riêng, expiry, Range và thu hồi tức thì | Upload MP3/WAV authenticated asset lên Cloudinary kèm eager MP3; giới hạn 20MB/300s; bảo vệ bản gốc/derived trả HTTP 401; cấp quyền 300s và gia hạn giữ vị trí; streaming HTTP Range 206 trên Chrome và iOS Safari; thu hồi quyền tức thì theo 14A/BR-04. | Hoàn thành **18/18 kịch bản kiểm thử tích hợp thực tế**: Chặn file >20MB và file non-audio; Cloudinary CDN chặn direct URL; cấp vé 300s và gia hạn giữ vị trí seek; Range streaming trả HTTP 206 trên cả Chrome và Safari iPhone (`Range: bytes=0-1`); Backend Streaming Proxy chặn tức thì HTTP 403 Forbidden khi membership revoked dù vé 300s còn hạn (chứng minh Cloudinary direct signed URL thất bại). Bằng chứng: [`docs/validation/private-audio-spike.md`](./private-audio-spike.md). | **DONE** |
| **P0-06** | Spike backup mã hóa và restore từ artifact | Dump dữ liệu BSON fixture nhất quán, mã hóa đối xứng AES-256-GCM + SHA-256 trước khi lưu artifact, giữ 7 bản retention (FIFO), restore drill vào database riêng biệt trên Atlas, kiểm tra attempted ledger và unique index enforcement. | Hoàn thành **10/10 kịch bản kiểm thử tích hợp thực tế**: BSON EJSON serialization lossless + gzip nén 82.8% + AES-256-GCM 256-bit; xoay vòng retention 7 bản (bản #8 đẩy bản #1); drill restore vào `kazhen_restore_drill` khôi phục 100% 17 docs và 26 indexes trên 12 collections; attempt liên kết khớp 10 XP; Atlas ném lỗi E11000 trên unique indexes được restore; negative test từ chối sai key và bit giả mạo; RTO 4.396 ms (< 4 giờ); RPO 24 giờ qua workflow định kỳ 18:00 UTC + dispatch; dung lượng 7 bản chỉ 21.45 KB (0.0042% quota 500 MB). Bằng chứng: [`docs/validation/backup-restore-spike.md`](./backup-restore-spike.md). | **DONE** |

---

## 3. Các quyết định kỹ thuật HOW cốt lõi đã được chốt trong Plan

Sau khi hoàn thành các spike thực tế, các quyết định kiến trúc đã được cập nhật chính thức vào [`docs/plan.md`](../plan.md):

### 3.1. Quyết định về Phân phối Âm thanh Riêng tư (10A → 14A & BR-04)
- **Cơ chế bắt buộc:** Áp dụng **Backend-Controlled Streaming Proxy** (`GET /api/v1/media/:assetId/stream?grantTicket=...`).
- **Lý do kỹ thuật đối chứng:**
  + Phương án Cloudinary Direct Signed URL thất bại trong việc đáp ứng **14A / BR-04**: Khi một học sinh bị giáo viên thu hồi quyền hoặc loại khỏi lớp trong database, Cloudinary CDN là hệ thống độc lập không biết được sự kiện này, do đó URL signed đã cấp tiếp tục phát và tua được cho đến hết 300 giây (vi phạm bảo mật bài học riêng tư).
  + Với Backend Streaming Proxy: Mỗi yêu cầu byte-range (`Range: bytes=...`) từ trình duyệt học sinh đều được NestJS kiểm tra trực tiếp trạng thái thành viên trong MongoDB Atlas. Nếu `status === 'revoked'`, request bị chặn đứng ngay lập tức với mã lỗi `HTTP 403 Forbidden` dù vé nghe 300s vẫn còn hạn.
  + Hỗ trợ đầy đủ HTTP 206 Partial Content, Accept-Ranges, tua mượt mà trên cả máy tính (Chrome/Edge) và điện thoại (Safari iPhone).

### 3.2. Quyết định về Sao lưu và Phục hồi Dữ liệu (15A, 19A)
- **Cơ chế sao lưu:**
  + Không phụ thuộc vào snapshot tự động của cloud provider (MongoDB Atlas M0 không hỗ trợ).
  + Sử dụng chuẩn **BSON EJSON** (`mongoose.mongo.BSON.EJSON`) để xuất dữ liệu, đảm bảo bảo toàn trọn vẹn 100% các kiểu dữ liệu `ObjectId`, `Date`, `Binary` khi đóng gói vào JSON envelope.
  + Tích hợp nén `zlib.gzipSync` nén giảm 82.8% dung lượng payload trước khi mã hóa.
  + Mã hóa đối xứng cấp quân sự **AES-256-GCM** với khóa 256-bit độc lập `BACKUP_ENCRYPTION_KEY`, IV ngẫu nhiên 96-bit (12 bytes), Authentication Tag 128-bit (16 bytes) và băm toàn vẹn SHA-256 Checksum trên toàn bộ envelope.
  + Quản lý Retention FIFO: Giữ chính xác 7 bản sao lưu mới nhất; tự động xoay vòng loại bỏ bản cũ nhất khi có bản thứ 8.
  + Tự động hóa qua GitHub Actions [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml) (cron hằng ngày lúc 18:00 UTC / 01:00 AM UTC+7) kèm hỗ trợ `workflow_dispatch` để chạy bù thủ công.
- **Ranh giới trách nhiệm (Disclaimer):**
  + Bản dump Atlas **CHỈ** bảo vệ cấu trúc, dữ liệu và index specifications của cơ sở dữ liệu MongoDB.
  + **KHÔNG** tự động sao lưu dữ liệu âm thanh nhị phân trên Cloudinary CDN.
  + **KHÔNG** tự động sao lưu danh tính, thông tin đăng nhập và mật khẩu trên Clerk IdP.

### 3.3. Quyết định về Tính nhất quán và Sổ cái Ghi nhận (BR-01 → BR-06)
- Sử dụng MongoDB Multi-Document Transactions trên cụm Replica Set Singapore cho các luồng nộp bài và hoàn thành lượt luyện: ghi nhận nguyên tử giữa `practiceAttempts` (completed), `xpevents` (+10 XP) và `dailyactivities` (ngày streak).
- Áp dụng triệt để Compound Unique Indexes để ngăn chặn tuyệt đối tình trạng race condition và duplicate data (ví dụ `(userId, creationKey)` cho attempt, `(userId, attemptId, eventType)` cho XP event, `(userId, localDate)` cho ngày streak, `deliveryId` cho webhook receipt).

---

## 4. Ma trận Quota và Hạn chế Free Tier thực tế (Ngân sách 0 USD/tháng)

Tất cả các dịch vụ đã được kiểm chứng hoạt động ổn định trong hạn mức miễn phí 0 USD/tháng:

| Dịch vụ | Gói sử dụng | Giới hạn gói Free Tier | Mức tiêu thụ đo được tại Phase 0 | Đánh giá & Chiến lược xử lý hạn chế |
| --- | --- | --- | :---: | --- |
| **MongoDB Atlas** | M0 Sandbox (AWS Singapore) | 512 MB Storage, Shared RAM/vCPU, TLS Replica Set | ~0.05 MB (17 documents) | **Bền vững.** Còn trống >99.9% dung lượng. Đủ sức chứa hàng chục nghìn bài tập và lượt học. |
| **GitHub Actions** | Free Plan | 500 MB Artifact Storage, 2.000 phút runner/tháng | 21.45 KB (7 bản backup retention), ~1.3s/run | **Bền vững tuyệt đối.** 7 bản backup chỉ chiếm 0.0042% hạn mức 500 MB; tiêu tốn chưa đến 1 phút runner mỗi tháng. |
| **Clerk Auth** | Development Instance | 100 User Accounts, 100 req/10s Backend API | Đã test 3 tài khoản probe | Phù hợp trọn vẹn cho Phase 1 → Phase 5; chuyển sang Production Instance có custom domain ở Phase 6. |
| **Cloudinary** | Free Tier | 25 Monthly Credits (~25 GB net) | Đã test upload 3 asset audio | Đủ cho quy mô thử nghiệm 30 học sinh đồng thời; bản phát MP3 được nén 128kbps tiêu tốn ~0.96 MB/phút nghe. |
| **Resend** | Free Sandbox | 3.000 emails/tháng (100 emails/ngày) | Đã verify API key và gửi thử sandbox | Giai đoạn V1 email auth do Clerk gửi trực tiếp (`Delivered by Clerk`); Resend sandbox sẵn sàng khi chuyển custom domain ở Phase 6. |
| **Render** | Free Web Service | 512 MB RAM, Sleep sau 15 phút không traffic | Đã cấu hình và kiểm chứng health probe | Cần xử lý giao diện hiển thị trạng thái "đang kết nối", timeout và retry rõ ràng khi gặp cold start (~50s). |
| **Vercel** | Hobby Plan | Non-commercial personal usage | Đã cấu hình build Next.js 16.3.6 Turbopack | Đủ cho môi trường preview online V1 B. |

---

## 5. Danh sách các điều kiện bàn giao cho Phase 6 (Production)

Các hạng mục sau tiếp tục được giữ nguyên trạng thái chờ tới Phase 6 (khi sản phẩm phát hành chính thức sau khi preview Phase 5 đạt QA):
1. **Tên miền tùy chỉnh (Custom Domain):** Mua/cấu hình domain chính thức cho Web frontend (`kazhen.edu.vn` hoặc tương đương) và API backend.
2. **Clerk Production:** Kích hoạt Clerk production instance gắn với custom domain, cấu hình Google OAuth Client ID & Secret chính thức, thiết lập quy trình tạo tài khoản học sinh production (không chuyển dữ liệu test development sang production).
3. **Resend Custom Sending Domain:** Xác minh bản ghi DNS (DKIM, SPF, DMARC) cho tên miền gửi thư để chuyển giao quyền gửi thư từ Clerk sang Resend nếu chọn phương án 8A hoàn chỉnh.
4. **Production MongoDB Atlas Cluster:** Cụm cơ sở dữ liệu production độc lập hoàn toàn với môi trường test `kazhen_dev`.

---

## 6. Kế hoạch chuyển tiếp sang Phase 1

Exit gate của Phase 0 đã hoàn tất. Kế hoạch chuyển giao công việc:
1. **Cập nhật Bảng Kanban (`docs/kanban.md`):**
   - Đánh dấu **P0-07** chuyển sang **Done**.
   - Đánh dấu **Exit gate Phase 0** đã vượt qua thành công.
   - Chuyển ticket đầu tiên của Phase 1: **P1-01 — REST `/api/v1`, DTO/OpenAPI, validation, error/requestId, phân trang và operation keys** từ `Backlog` sang **Ready**.
2. **Kỷ luật phạm vi (`AGENTS.md`):**
   - Dừng thực thi sau khi hoàn thành ticket P0-07.
   - KHÔNG tự ý thực thi ticket P1-01 cho đến khi nhận được yêu cầu cụ thể từ người dùng.
