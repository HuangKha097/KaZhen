# Changelog — KaZhen

Mọi thay đổi quan trọng của dự án **KaZhen** được ghi nhận tại tài liệu này theo chuẩn [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) và quy trình tại [docs/VERSIONING.md](docs/VERSIONING.md).

> **Lưu ý:** Dự án chưa phát hành Git tag SemVer chính thức (`vX.Y.Z`). Lịch sử dưới đây bám sát các mốc commit/tag thực tế trên nhánh `main` và trạng thái tính năng tại [docs/PRD.md](docs/prd.md).

---

## [Unreleased]

### Added
- **Hybrid AI Engine v2.2 (*In Review*, internal trial):** Knowledge owner/hash/version, Gemini draft sau security gate, Local validation, Credits PDF nguyên tử và Admin read APIs; user UI estimate/approval và Markdown chat an toàn. Mặc định tắt, production bị khóa; benchmark/provider thật chưa nghiệm thu. Xem [DESIGN.md §5.4](docs/DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).
- **Refund Management (*In Review*):** Yêu cầu hoàn toàn bộ tiền thực thu theo giao dịch, hold credit theo kỳ quyền lợi, snapshot đối soát, Admin duyệt/từ chối và xác nhận tiền ra thủ công; bảo toàn kỳ hợp lệ khác và dữ liệu học tập. Xem [hợp đồng, giới hạn dữ liệu và migration](docs/DESIGN.md#311-refund-management). Chưa nghiệm thu chuyển tiền ngân hàng hoặc phiên Clerk thật.
- **Admin Console (`/admin` & `/api/v1/admin/*`) & Phòng vệ chống lạm dụng theo hành vi (`AdminModule`, ADR-015):** Bổ sung 13 collections mới (nâng tổng số lên 42 collections), chuỗi bảo mật 7 lớp dưới `/api/v1/admin/*` (`AdminIpAllowlistGuard` dùng `node:net` `BlockList`, `AdminPrincipalGuard` kiểm MFA `L1`, `AdminConsoleSessionGuard`, `PermissionGuard`, `StepUpGuard` đối chiếu Clerk `fva` `L1`/`L2`/`L3`, `AdminRateLimitGuard`), cơ chế Action Intent dùng 1 lần kèm luật 4 mắt khi cấp quyền admin (`admin-bootstrap.mjs` cho CLI bootstrap), nhật ký kiểm toán chuỗi băm bất biến lưu 365 ngày kèm mốc `admin_audit_checkpoints` và luồng xuất `.xlsx` trực tiếp (`exceljs@4.4.0` `WorkbookWriter` chống formula injection), quản trị người dùng (`suspended` + outbox thu hồi phiên Clerk), lớp học, bài công khai, dọn media mồ côi, sổ cái điều chỉnh hạn mức AI Tutor, giám sát mail/webhook, hệ thống `RateLimitGuard` toàn cục + phát hiện bất thường/hạn chế tạm thời; đi kèm giao diện Web `/admin` theo mô hình Status board + List & Detail (12 phân khu phân quyền, hệ token trung tính Light/Dark độc lập, tích hợp Clerk `useReverification`, modal Action Intent 4 mắt, lịch chọn khoảng ngày tùy chỉnh và banner thông báo hạn chế tạm thời từ `/me`).
- **Trợ lý ứng dụng & Context-Aware AI Tutor (`ChatModule`):** Định tuyến hai tầng giữa kho hướng dẫn thao tác ứng dụng (không trừ lượt) và AI Tutor theo ngữ cảnh bài học/câu đang luyện; đặt trước và quyết toán lượt nguyên tử trên MongoDB (`ai_chat_accounts`, `ai_chat_requests` TTL 7 ngày), hỗ trợ danh mục gói tham khảo (`Free`, `Student Plus`, `Teacher Pro`), kho RAG từ PDF đã duyệt (`ai_chat_knowledge` + tùy chọn embedding `multilingual-e5-small`) và tra cứu từ điển `CC-CEDICT` cục bộ.
- **Đăng ký & Xét duyệt hồ sơ giảng viên (`TeacherApplicationsModule`):** Biểu mẫu nộp hồ sơ chuyên môn kèm 1–3 minh chứng nhị phân (PDF/JPG/PNG ≤ 2 MiB), trang xét duyệt `/admin/teacher-applications` theo danh sách reviewer `TEACHER_REVIEWER_CLERK_IDS`, nâng/thu hồi quyền `teacher` nguyên tử cùng hàng đợi `teacher_application_mail` gửi qua Resend.
- **Tạo bài ôn từ PDF & Dịch vụ `apps/ai-service`:** Trích xuất ứng dụng trung gian `@kazhen/ai-service` (cổng `3002`, hàng đợi ưu tiên 1 slot, circuit breaker, luồng NDJSON) kết nối `Qwen3.5-4B` và `PaddleOCR-VL-1.6` qua `llama.cpp`; hỗ trợ giáo viên tạo nháp 5 dạng bài luyện (`quiz`, `matching`, `sentence_order`, `dictation`, `flashcard`), cắt ảnh từ trang PDF, lưu PDF nguồn có xác thực trên Cloudinary và script khởi chạy một lệnh `.\start-local.ps1`.
- **Bài Nói/Viết & Giáo viên chấm Rubric — V3 (`OpenWorkModule`, *In Review*):** Bổ sung 10 collections độc lập có JSON Schema validator nghiêm ngặt, 25 REST endpoints, ghi âm web (`MediaRecorder` kèm thời lượng WebM) / tải audio, soạn chữ Hán IME (NFC) / đính kèm ảnh viết tay, cổng stream media riêng tư với vé grant 60 giây, công thức điểm rubric theo trọng số trên server và sổ cái thưởng +10 XP lần đầu `openRewardEvents`.
- **Kiến trúc tài liệu & Sơ đồ hệ thống chuẩn hóa:** Hợp nhất hệ thống tài liệu về 5 tài liệu cốt lõi trong `docs/` (`PRD.md`, `DESIGN.md`, `ADR.md`, `ARCHITECTURE.md`, `VERSIONING.md`) cùng 6 sơ đồ SVG kiến trúc/dữ liệu tại `docs/diagrams/`.

### Changed

- **In Review — Không gian giáo viên.** Năm module dùng chung nền học tập, breadcrumb và điều hướng theo URL. Thư viện Nghe & Đọc bổ sung tìm kiếm, lọc lớp và sắp xếp. Xem [thiết kế giao diện](docs/DESIGN.md#13-không-gian-giáo-viên).
- **AI Credit & Usage (*In Review*):** soạn, soạn lại và chỉnh câu PDF dùng giá theo dịch vụ, xử lý và tạo bài. Cache giảm credit, nhánh Gemini nội bộ có Qwen fallback. Thêm thanh năng lượng riêng cho từng hạn mức và đối soát provider theo tác vụ tại Admin. Xem [DESIGN.md §5.4](docs/DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review).
- **Lưu PDF nguồn:** Kết hợp Cloudinary authenticated (≤ 10 MiB) và MongoDB GridFS (> 10 MiB) để giữ tài liệu gốc khi lưu bài; đọc qua backend có kiểm quyền, kiểm hash GridFS và dọn upload khi lưu thất bại. Cache Knowledge Base giữ nguyên. Xem [ADR-019](docs/ADR.md#adr-019-pdf-nguồn-kết-hợp-cloudinary-và-mongodb-gridfs).
- **Khung luyện tập & Giao diện:** Thống nhất khung `/practice` cho cả 5 dạng bài luyện kèm phản hồi mascot chuyển câu và tính năng mở xem lại PDF nguồn ngay trên màn động viên; cập nhật phân trang, bộ lọc danh sách bài học và trang so sánh gói nâng cấp `/upgrade-plans`.

### Fixed
- **Soạn PDF có hình:** nhận diện thiếu AI thị giác trước khi OCR, trả lỗi cấu hình rõ ràng và kiểm tra mọi trang hình đã được đánh giá, kể cả khi có giới hạn số ảnh.
- **Security dependency remediation:** Ghim Mongoose `9.12.2`, MongoDB driver `7.8.0`, Next.js `16.4.5`, Zod `4.6.6`; override body-parser `2.4.0`, multer `2.5.0`, source-map-js `1.2.2`, unzipper `0.12.4`, qs `6.16.1` cho advisory đã xác minh. Không thay đổi phiên bản phát hành ứng dụng.
- Rà soát và sửa luồng xác nhận metadata thực của audio/ảnh bài nộp V3, đồng bộ counter chỉnh sửa `revision` của bản chấm nháp rubric và cơ chế tạm dừng/phục hồi nhạc nền BGM (`audioCoordinator`) khi ghi âm hoặc phát audio bài học.

### Removed
- Loại bỏ các tệp báo cáo tiến độ tạm thời theo từng ticket, bản kế hoạch/audit cũ và kho ảnh chụp QA lịch sử trùng lặp để giảm tải ngữ cảnh và chống phân mảnh nguồn sự thật.

---

## [deploy/2026-10-05-main-04d07b8] — 2026-10-05

*Mốc triển khai Preview đã xác minh trên Vercel (`ka-zhen.vercel.app`) và Render Singapore (`kazhen-api.onrender.com`, DB `kazhen_dev`).*

### Added
- **Weekly Challenge & Bảng xếp hạng trong lớp — V2 (`ChallengesModule`):** Triển khai đề thi riêng theo tuần lịch Việt Nam (`weeklychallenges`, `challengeattempts`), khóa đề bất biến ngay khi có học sinh đầu tiên bắt đầu làm bài, một lượt thi duy nhất, autosave kiểm soát xung đột `revision`, giao dịch nộp bài trước hạn (+10 XP & streak) và bảng xếp hạng công bố sau hạn theo điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng `1, 1, 3`.
- **Hệ thiết kế "Mơ & Kem" & Trình phát nhạc nền BGM:** Chuyển giao diện sang bảng màu cam đào/nền kem (`#FFF8F2`, `#DF783F`, `#B75022`), nạp cục bộ font `Nunito Sans` kết hợp `Noto Sans SC`, cố định `ApplicationShell` ở root layout, bổ sung trình phát BGM trên header, nền `ShapeGrid` cho màn xác thực và con trỏ SVG tự vẽ.
- **Sao lưu tự động & Diễn tập khôi phục V2:** Nâng cấp workflow `.github/workflows/backup.yml` sao lưu mã hóa `BSON EJSON + gzip + AES-256-GCM` hằng ngày, tỉa giữ đúng 7 snapshot thành công gần nhất và bổ sung job `restore-drill` kiểm chứng khôi phục cách ly trên `kazhen_test_*`.

### Fixed
- Sửa lỗi autosave Thử thách tuần gửi từng câu đơn lẻ làm ghi đè bản nháp thành cơ chế gửi full snapshot tuần tự theo `revision`, đồng thời khắc phục lỗi thanh điều hướng di động che khuất nút `Resume`.
- Sửa luồng proxy stream audio đề thi V2 dùng URL Cloudinary `authenticated` nội bộ đạt `HTTP 206 Partial Content` ổn định dưới phép thử 30 phiên đồng thời.

---

## [V1-B Baseline] — 2026-10-01

*Hoàn tất nghiệm thu phạm vi khóa V1 B (Vòng học luyện tập, audio bài học riêng tư và game ghép cặp).*

### Added
- **Nền tảng Monorepo & Hợp đồng HTTP:** Khởi tạo `pnpm` workspace trên `Node.js 24.21.0 LTS` gồm `apps/web` (Next.js 16) và `apps/api` (NestJS 12), chuẩn hóa envelope `/api/v1`, `ContractValidationPipe` whitelist, phân trang và cơ chế chống gửi trùng `operationKey`.
- **Định danh, Lớp học & Học liệu:** Tích hợp đăng nhập/khôi phục tài khoản Clerk (Email/Username + mật khẩu, Google OAuth), đồng bộ webhook Svix idempotent, quản lý lớp bằng mã 6 ký tự (`pending` → `approved` / `revoked`), trình soạn thảo học liệu đa phiên bản (`lessons`, `lessonversions`, `activities`) và proxy phát audio riêng tư từ Cloudinary hỗ trợ tua byte-range kèm thu hồi quyền tức thì.
- **Vòng luyện tập, Điểm số, XP & Streak:** Triển khai bài luyện trắc nghiệm phản hồi ngay và game ghép thẻ Hán tự thoải mái chấm theo lựa chọn đầu tiên (`BR-01`), sổ cái +10 XP nguyên tử (`BR-02`) và chuỗi ngày học theo giờ Việt Nam có bảo vệ 1 ngày nghỉ/tuần (`BR-03`).
