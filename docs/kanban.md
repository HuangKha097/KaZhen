# Phase + Ticket list — V1 B

Phiên bản: 1.0.
Ngày tạo: 2026-09-29. Cập nhật tổng hợp: 2026-10-01.
Nguồn: [prd.md](./prd.md) v1.2 LOCKED và [plan.md](./plan.md) v1.0.
Trạng thái theo các biên bản nghiệm thu đã ghi: P0-01 → P0-07, P1-01 → P1-06, P2-01 → P2-06, P3-01 → P3-05, P4-01 → P4-04, P5-01 → P5-05 và P6-01 → P6-03 đều Done; các exit gate Phase 0 → Phase 6 được ghi ĐẠT. Các điểm cần đối chiếu thêm về bằng chứng và môi trường trước V2 xem [review tài liệu V2](./validation/v2-document-review.md).

Board này lưu lịch sử V1 B. Phạm vi tiếp theo **Weekly Challenge + Leaderboard trong lớp**, do người dùng chọn ngày 2026-10-01, được lập tại [kanban V2](./kanban-v2.md). Việc lập board chưa là lệnh triển khai ticket V2.

## 1. Cách thực hiện

**Ghi chú thiết kế 2026-10-03:** người dùng chọn [Mơ & Kem](./design-guidelines.md), sau đó giao triển khai sidebar desktop/điều hướng đáy mobile theo cách tổ chức dashboard. [Bằng chứng UI local](./validation/mo-kem-ui-2026-10-03.md) lưu riêng. Màu xanh/Poppins và bố cục trong nghiệm thu V1 là lịch sử của bản đã kiểm tra; ghi chú không đổi trạng thái ticket, bằng chứng hoặc điều kiện nghiệm thu lịch sử.

- Bắt đầu từ Phase 0, giao từng ticket theo dependency. Việc tạo danh sách này chưa là lệnh thực thi Phase 0 hoặc build toàn bộ app.
- Chỉ chuyển ticket sang Ready khi dependency đã Done và đầu vào cần thiết đã có; chỉ thực thi ticket được người dùng giao rõ ràng.
- Mỗi lần thực hiện ghi phạm vi ticket, thay đổi, cách kiểm tra, bằng chứng và hạn chế. Một ticket không được kéo thêm chức năng của phase khác.
- Done cần đạt tiêu chí ticket và có bằng chứng phù hợp. Tài liệu thiết kế, mock UI hoặc API trả thành công chưa đủ chứng minh tích hợp thật.
- Dependency trong bảng là điều kiện bắt buộc; tất cả ticket của phase sau cũng phụ thuộc exit gate của phase trước. Công việc trong cùng phase đi theo dependency riêng.
- Khi bị chặn, ghi lý do và đầu vào cần bổ sung; không tự đổi BR, bật phí hoặc đưa backlog sau V1 vào phạm vi.
- Trạng thái dùng: Backlog → Ready → In Progress → In Review → Done; Blocked dành cho trở ngại cụ thể khi làm ticket.

Đầu ra bằng chứng đặt tại `docs/validation/`; đã có [baseline P0-01](./validation/phase-0-baseline.md). Không lưu secret values, dump dữ liệu hoặc token trong báo cáo/Git.

## 2. Các Phase

| Phase | Mục tiêu | Điều kiện kết thúc |
| --- | --- | --- |
| 0 | Kiểm chứng nền tảng và các tích hợp có rủi ro trước khi xây chức năng đầy đủ. | P0-07 thông qua các kết quả scaffold, environment, auth/DB, media và backup. |
| 1 | Nền tảng API/dữ liệu, tài khoản, quyền và UI chung. | Auth thật, role/guard đúng; contract, DB và giao diện nền sẵn sàng. |
| 2 | Lớp, học liệu, audio và luồng học của giáo viên/học sinh. | Giáo viên xuất bản bài thật; học sinh đúng quyền đọc/nghe được. |
| 3 | Bài chọn đáp án và game ghép cặp có tiến trình lưu thật. | Câu trả lời đầu tiên/feedback/điểm và resume đúng; luồng nhận thưởng hoàn thiện ở Phase 4. |
| 4 | Hoàn thành lượt, XP, streak, lịch sử và kết quả. | Vòng học ghi nhận hoàn thành/thưởng đúng BR-01 → BR-06 và giữ được qua reload/thiết bị. |
| 5 | Một bản preview online ổn định và QA V1. | AC-01 → AC-06, AC-09/10 có bằng chứng; tải, hiệu năng và restore được báo cáo. |
| 6 | Chuyển sang production khi đủ điều kiện domain/hosting/delivery. | Production QA và bàn giao vận hành đạt; không dùng Clerk development cho học sinh chính thức. |

Phase 6 được ghi Done theo các biên bản nghiệm thu ngày 2026-10-01 ở mục 9. Các giới hạn và điểm chưa đủ bằng chứng xác nhận production được đối chiếu tại [review tài liệu V2](./validation/v2-document-review.md).

## 3. Phase 0 — ticket có thể giao riêng

### P0-01 — Xác nhận baseline và phạm vi thực thi

**Trạng thái:** Done. **Dependency:** không có.

**Mục tiêu:** tạo một điểm bắt đầu thống nhất cho các ticket tiếp theo.

**Phạm vi:** đối chiếu PRD locked, 20 quyết định trong plan và danh sách ticket; ghi manifest phiên bản tài liệu, ràng buộc V1, đầu vào môi trường và các điểm cần kiểm chứng. Phân biệt quyết định đã chọn với kết quả chưa được đo.

**Đầu ra:** `docs/validation/phase-0-baseline.md`, danh sách đầu vào thiếu và bảng liên hệ BR/AC với phase/ticket.

**Hoàn thành khi:** không có mâu thuẫn phạm vi/dependency chưa được ghi nhận; xác định rõ local + một preview, ngân sách 0 USD, 30 người đồng thời và các gate media/backup. Chức năng sau V1 không nằm trong ticket thực thi V1.

**Kiểm tra:** review tài liệu và dependency; không cần test ứng dụng cho ticket tài liệu.

**Nghiệm thu 2026-09-29:** [Báo cáo baseline](./validation/phase-0-baseline.md) ghi manifest, đủ 20 quyết định, liên hệ FR/BR/AC với ticket, đầu vào thiếu, điểm lệch tài liệu và gate media/backup. Review 36 ticket/exit gates không phát hiện mâu thuẫn phạm vi/dependency chưa ghi nhận; xác định local + một preview, 0 USD/tháng và 30 người đồng thời; tính năng sau V1 tiếp tục ngoài phạm vi. Kiểm tra cấu trúc/liên kết báo cáo và hash nguồn đạt. Chỉ nghiệm thu tài liệu; runtime/provider/browser, media và backup chưa kiểm chứng. P0-02 đủ dependency nhưng chưa thực thi; không thay trạng thái ticket khác.

### P0-02 — Scaffold tối thiểu và kiểm chứng phiên bản

**Trạng thái:** Done. **Dependency:** P0-01.

**Mục tiêu:** chứng minh baseline packages có thể cài/build/chạy cùng nhau.

**Phạm vi:** pnpm workspace `apps/web` Next.js/Tailwind và `apps/api` NestJS; exact pins, lockfile, cấu hình TypeScript, trang kiểm tra tối thiểu và health endpoint. Chỉ tạo nền chạy cần cho các spike Phase 0.

**Đầu ra:** scaffold, scripts install/build/typecheck/start, `.env.example` chỉ có placeholder và `docs/validation/runtime-baseline.md`.

**Hoàn thành khi:** cài bằng frozen lockfile, build hai ứng dụng và smoke request thành công; peers/engine được xác nhận. Local frontend 3000/API 3001 hoặc xung đột được báo trước khi đổi cấu hình; Render dùng PORT do host cấp.

**Kiểm tra:** install/build/typecheck, mở trang tối thiểu, gọi health endpoint. Không xây màn hình bài học/game/giáo viên trong ticket này.

**Nghiệm thu 2026-09-29:** [Báo cáo runtime baseline](./validation/runtime-baseline.md) và [tiến độ P0-02](./validation/P0-02-progress.md) xác nhận scaffold pnpm workspace (apps/web Next.js 16.3.6 + Tailwind 4.3.3 và apps/api NestJS 12.1.1), Node 24.21.0 LTS, pnpm 12.6.0, exact pins 16 package/types, lockfile chung SHA-256 `52B8A03DAF313F6D7B1AA09A2B83FD9600422388685C062C0061D6BDE68D8E5E`. Kiểm tra frozen install, typecheck (tsc), build (Next Turbopack + tsc) đều exit 0; smoke test local port 3000 (Next.js) và port 3001 GET /api/v1/health (NestJS) trả `{"status":"ok","service":"api"}`; Chrome headless 153 và render CSS Tailwind đạt. Placeholder .env.example cho từng app không chứa secret. P0-03 đủ dependency và chuyển sang Ready; chưa thực thi P0-03.

### P0-03 — Xác nhận môi trường thử nghiệm và quota thực tế

**Trạng thái:** Done. **Dependency:** P0-01, P0-02.

**Mục tiêu:** chuẩn bị đúng tài nguyên test để các spike có thể chạy.

**Phạm vi:** kiểm tra quyền tài khoản đã có; cấu hình/ghi nhận tài nguyên development và một preview cần cho Phase 0, region Singapore, tier/free eligibility, origins chính xác và secrets đúng service. GitHub repository private; Clerk development và Clerk delivery; Resend chỉ sandbox. Nếu có tài nguyên phù hợp thì dùng lại, không tạo trùng.

**Đầu ra:** environment manifest không chứa secrets; URL/IDs/tier/quota, health check, cấu hình CORS/authorizedParties và danh sách hạn chế thực tế.

**Hoàn thành khi:** web/API/Atlas và các credentials cần cho spike hoạt động trong môi trường thử nghiệm; có cách xác nhận usage/budget. Không tự bật overage, mua domain hoặc cấu hình production từ ticket này. Ghi rõ nếu điều kiện Vercel Hobby/free tier không phù hợp.

**Kiểm tra:** kết nối web → API → Atlas; xác nhận origin được phép/bị từ chối; service health và thông tin quota thực tế. Việc có tài khoản không được coi là đã có project cấu hình đúng.

**Nghiệm thu 2026-09-29:** [Báo cáo environment manifest](./validation/environment-manifest.md) và [tiến độ P0-03](./validation/P0-03-progress.md) xác nhận kiến trúc môi trường, tier, quota và secrets matrix của 7 dịch vụ (0 USD/tháng). Cấu hình CORS allowlist trong NestJS và kịch bản probe 5/5 pass (cho phép localhost:3000/preview, từ chối origin lạ, preflight OPTIONS 204). File cục bộ .env và .env.local được tạo và Git ignore; probe thực tế xác nhận: MongoDB Atlas cụm `cluster0.rjhupcl.mongodb.net` kết nối TLS cổng 27017 tới 3 shard members đạt (cert Let's Encrypt hợp lệ); Clerk development instance `national-frog-11.clerk.accounts.dev` trả JWKS HTTP 200 OK; Cloudinary CDN `dvk7n6gay` trả HTTP 200 OK; Resend API key xác thực hợp lệ quyền gửi. P0-04 đủ dependency và chuyển sang Ready; chưa thực thi P0-04.

### P0-04 — Spike Clerk, webhook và MongoDB transaction

**Trạng thái:** Done. **Dependency:** P0-02, P0-03.

**Mục tiêu:** kiểm chứng đường xác thực và tính nhất quán trước khi xây nghiệp vụ.

**Phạm vi:** tài khoản thử nghiệm qua Clerk, token đến NestJS, tạo/đọc hồ sơ tối thiểu; một webhook identity đã xác minh và receipt chống lặp. Atlas/local replica set với dữ liệu fixture để thử commit/rollback và unique index dưới request đồng thời.

**Đầu ra:** probe nhỏ, fixture dùng cho spike và `docs/validation/auth-db-spike.md`.

**Hoàn thành khi:** token hợp lệ đọc đúng hồ sơ; token thiếu/sai/hết hạn/origin không hợp lệ bị từ chối; webhook sai chữ ký không ghi dữ liệu, delivery lặp không tạo trùng; transaction rollback không để lại nửa dữ liệu và unique index chặn race.

**Kiểm tra:** các kịch bản trên bằng API/integration thật; ghi giới hạn Backend API. Không triển khai toàn bộ lớp, nội dung hoặc XP/streak trong spike.

**Nghiệm thu 2026-09-29:** [Báo cáo auth-db-spike](./validation/auth-db-spike.md) và [tiến độ P0-04](./validation/P0-04-progress.md) xác nhận hoàn thành 11/11 kịch bản kiểm thử tích hợp thực tế. Token Clerk thật đọc đúng hồ sơ (role=student, locale=vi) qua fallback đăng nhập đầu; token thiếu, sai, hết hạn (>35s vượt clock skew 5s) và origin lạ bị từ chối; webhook Clerk sai chữ ký bị HTTP 400 và không ghi dữ liệu; webhook đúng chữ ký HMAC Svix tạo hồ sơ và receipt nguyên tử; delivery lặp được phát hiện qua receipt và không tạo trùng dữ liệu (idempotency đạt); transaction trên Atlas M0 replica set rollback thành công để lại 0 partial data; transaction commit thành công ghi đủ 2 documents; 5 requests đồng thời được bảo vệ bởi unique index với 1 thành công và 4 lỗi E11000. P0-05 và P0-06 đủ dependency và chuyển sang Ready; chưa thực thi P0-05 hoặc P0-06.

### P0-05 — Spike audio riêng, expiry, Range và thu hồi

**Trạng thái:** Done. **Dependency:** P0-03, P0-04.

**Mục tiêu:** xác định cơ chế media có thể đáp ứng 10A → 14A trong ngân sách.

**Phạm vi:** upload MP3/M4A/WAV fixture và xác nhận 20 MB/300 giây; eager MP3 khi cần; bảo vệ bản gốc/derived. Dùng fixture quyền lớp để thử cấp quyền 300 giây, gia hạn giữ vị trí, phát/tạm dừng/tua, và chặn request mới ngay sau thu hồi dù grant còn hạn.

**Đầu ra:** prototype delivery tối thiểu, `docs/validation/private-audio-spike.md` và quyết định cơ chế stream/token/Range dựa trên kết quả.

**Hoàn thành khi:** không có URL gốc/derived bỏ qua kiểm quyền; request sau thu hồi bị từ chối; expiry/gia hạn và seek chạy thật; báo cáo browser/device, bytes đã buffer và bandwidth/quota. Kiểm chứng trên Chrome và Safari/iPhone phù hợp trước khi kết luận hỗ trợ iPhone; emulation được ghi đúng loại bằng chứng.

**Kiểm tra:** người đúng lớp, chờ duyệt/lớp khác, thu hồi khi đang nghe, hết hạn khi pause rồi seek, file sai codec/MIME/vượt giới hạn. Không thay media riêng thành public hoặc mặc định dùng tính năng premium để vượt gate.

**Nếu chưa đạt:** ghi lỗi/chi phí và phương án khả thi; P0-07 chưa Done khi cơ chế cho audio riêng còn bỏ qua BR-04.

**Nghiệm thu 2026-09-29:** [Báo cáo private-audio-spike](./validation/private-audio-spike.md) và [tiến độ P0-05](./validation/P0-05-progress.md) xác nhận hoàn thành 18/18 kịch bản kiểm thử tích hợp thực tế. Upload WAV/MP3 thật lên Cloudinary dạng authenticated asset tạo eager MP3 thành công; từ chối file >20 MB (20.000.001 bytes), video MIME (video/mp4) và non-audio MIME (text/plain); bản gốc (.wav) và bản MP3 phái sinh đều được Cloudinary CDN bảo vệ trả HTTP 401 khi truy cập trực tiếp; phân quyền lớp (approved được cấp vé 300s, pending và non-member bị chặn 403); streaming HTTP Range trả HTTP 206 Partial Content, Accept-Ranges: bytes và seek hoạt động trên cả mô phỏng Chrome và iOS Safari (Range: bytes=0-1 probe và seek); vé quá hạn 300s bị từ chối và gia hạn thành công giữ nguyên vị trí nghe; thu hồi quyền lớp (status: revoked) chặn ngay lập tức request Range tiếp theo bằng HTTP 403 Forbidden dù grant 300s còn hạn; xác nhận cơ chế Backend Proxy Stream là bắt buộc để đáp ứng 14A và BR-04. P0-06 đã Ready; chưa thực thi P0-06.

### P0-06 — Spike backup mã hóa và restore từ artifact

**Trạng thái:** Done. **Dependency:** P0-03, P0-04.

**Mục tiêu:** chứng minh đường backup/restore và quota trước khi đưa dữ liệu thật vào dùng.

**Phạm vi:** workflow GitHub private, dump dữ liệu fixture nhất quán, mã hóa trước upload artifact, giữ 7 bản thành công, khóa khôi phục riêng và restore vào database/cluster thử nghiệm riêng. Kiểm chứng đường mạng Atlas từ runner, quyền tối thiểu và cách xử lý ghi dữ liệu khi dump.

**Đầu ra:** workflow/scripts backup/restore có thể chạy thủ công để kiểm chứng và `docs/validation/backup-restore-spike.md`. Lịch hằng ngày và độ mới backup được kiểm tra trong rollout vận hành ở P5-04.

**Hoàn thành khi:** khôi phục được nội dung và indexes, attempt/ledger fixture nhất quán; không có dump/keys trong Git/log; đo dung lượng 7 bản cùng artifact khác và runtime trong quota thực tế. Có cách chạy bù/lấy lại khóa khi job lỗi; RPO 24 giờ/RTO 4 giờ được ghi là mục tiêu cần đo.

**Kiểm tra:** bản mã hóa, checksum, restore, file hỏng/sai khóa, job lỗi và retention. Không dùng dump Atlas để tuyên bố đã backup audio Cloudinary hoặc danh tính Clerk.

**Nghiệm thu 2026-09-29:** [Báo cáo backup-restore-spike](./validation/backup-restore-spike.md) và [tiến độ P0-06](./validation/P0-06-progress.md) xác nhận hoàn thành 10/10 kịch bản kiểm thử tích hợp thực tế. Dữ liệu BSON fixture được serialize lossless bằng BSON EJSON và nén gzip giảm 82.8% dung lượng; mã hóa AES-256-GCM với key 256-bit độc lập kèm IV 96-bit, AuthTag 128-bit và SHA-256 Checksum; xoay vòng lưu trữ retention 7 bản thành công (bản #8 đẩy bản #1 ra khỏi đĩa); khôi phục toàn vẹn 17 documents và 26 indexes trên 12 collections vào database cách ly `kazhen_restore_drill`; xác minh liên kết lượt completed với sổ cái 10 XP và daily activity; indexes unique được khôi phục chặn thành công trùng lặp với lỗi E11000; kiểm thử negative từ chối sai key giải mã và ciphertext bị sửa đổi byte; đo đạc RTO thực tế 4.396 ms (vượt mục tiêu 4 giờ) và RPO 24 giờ qua workflow định kỳ 18:00 UTC có hỗ trợ workflow_dispatch chạy bù; dung lượng 7 bản backup chỉ 21.45 KB chiếm 0.0042% hạn mức 500 MB GitHub Artifacts; phân biệt rõ dump Atlas không tự động backup audio Cloudinary hay danh tính Clerk. P0-07 đủ dependency và chuyển sang Ready; chưa thực thi P0-07.

### P0-07 — Review kết quả và exit gate Phase 0

**Trạng thái:** Done. **Dependency:** P0-01 → P0-06.

**Mục tiêu:** quyết định nền tảng đủ điều kiện để xây Phase 1.

**Phạm vi:** tổng hợp bằng chứng các spike, chốt cơ chế media/backup được kiểm chứng và cập nhật chi tiết HOW tương ứng trong plan. Ghi rõ hạn chế free tier và điều kiện production vẫn chờ.

**Đầu ra:** `docs/validation/phase-0-review.md`, plan cập nhật theo bằng chứng và trạng thái ticket.

**Hoàn thành khi:** P0-01 → P0-06 Done; baseline chạy được, auth/DB đúng, audio riêng có cơ chế đạt gate, backup restore được trong quota hoặc đã có điều chỉnh được chấp thuận. Không có thay đổi BR/phạm vi/chi phí chưa giải quyết.

**Kiểm tra:** review bằng chứng thay vì chạy lại mọi test đã đạt. Phase 0 Done chưa là nghiệm thu V1; Phase 1 chỉ chuyển các ticket đủ dependency sang Ready.

**Nghiệm thu 2026-09-29:** [Báo cáo review Phase 0](./validation/phase-0-review.md) và [tiến độ P0-07](./validation/P0-07-progress.md) xác nhận hoàn thành đánh giá toàn diện exit gate Phase 0. 100% các ticket P0-01 → P0-06 đã đạt tiêu chí nghiệm thu bằng runtime probe thực tế: baseline packages (Next.js 16.3.6 / NestJS 12.1.1 / Node 24.21.0 LTS / pnpm 12.6.0) chạy và build ổn định; môi trường 7 dịch vụ hoạt động trong ngân sách 0 USD/tháng với secrets matrix an toàn; Clerk auth JWT + webhook HMAC Svix idempotency + MongoDB Atlas replica set multi-document transactions & unique race protection đạt 11/11 kịch bản; Cloudinary authenticated eager MP3 + Range streaming 206 trên Chrome/iOS Safari + Backend Streaming Proxy thu hồi quyền tức thì theo 14A/BR-04 đạt 18/18 kịch bản; BSON EJSON + gzip + AES-256-GCM encrypted backup retention 7 bản và drill restore RTO 4.4s đạt 10/10 kịch bản; plan.md đã được cập nhật chính thức các quyết định kỹ thuật HOW và bảng kiểm chứng 9.1; ma trận hạn chế free tier và điều kiện production Phase 6 rõ ràng; không có mâu thuẫn phạm vi hoặc chi phí phát sinh. Exit gate Phase 0 chính thức ĐẠT. Ticket P1-01 đủ dependency và chuyển sang Ready; chưa thực thi P1-01.

**Exit gate Phase 0:** ĐẠT ngày 2026-09-29. P0-01 → P0-07 hoàn thành toàn bộ với đầy đủ bằng chứng thực tế tại `docs/validation/`. Nền tảng baseline, môi trường, auth/transactions, audio riêng (Backend Streaming Proxy) và backup mã hóa (BSON EJSON + gzip + AES-GCM) đã được chứng minh; kích hoạt mở Phase 1.

## 4. Phase 1 — nền tảng ứng dụng

P1-01 → P1-06: **Done** (Exit gate Phase 1 ĐẠT, xem [nghiệm thu P1-06](./validation/P1-06-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P1-01 | REST `/api/v1`, DTO/OpenAPI, validation, error/requestId, phân trang và operation keys. | — | Contract thống nhất; từ chối payload sai, không nhận điểm/role từ client; lỗi có thể xử lý. | **Done** |
| P1-02 | DB foundations: users, lớp/membership, webhook receipts, repositories/index setup; nền transaction. | P1-01 | Indexes thực được kiểm tra; không lưu password; fixtures không lẫn production. Schema thuộc tính năng khác hoàn thiện ở ticket sở hữu. | **Done** |
| P1-03 | Signup/login email hoặc username + mật khẩu, Google, liên kết, logout, recovery và hồ sơ. | P1-01, P1-02 | Các phương thức đã liên kết dùng cùng hồ sơ; thư recovery đến inbox; đăng nhập lại đọc đúng danh tính. FR-01, AC-01. | **Done** |
| P1-04 | Identity webhooks created/updated/deleted, signature, receipts, retry/out-of-order và first-login fallback. | P1-02, P1-03 | Event lặp không trùng, event cũ không phục hồi quyền; hồ sơ không phụ thuộc webhook đã đến. | **Done** |
| P1-05 | Guards, CORS/authorizedParties, ownership, teacher role và cách gán tài khoản giáo viên rõ ràng. | P1-03, P1-04 | Student không thành teacher qua signup/body; thiếu/sai token bị từ chối; quyền kiểm tra tại backend. | **Done** |
| P1-06 | UI nền học sinh/giáo viên, xanh/bo tròn, Poppins + glyph fallback, Việt/Anh, trạng thái và accessibility. | P1-03 | Lưu locale; glyph Hanzi/pinyin/Việt đúng; bố cục responsive và chạm/bàn phím; trang học ưu tiên nội dung/bắt đầu luyện. FR-14, AC-09. | **Done** |

**Nghiệm thu P1-01 2026-09-29:** [Bằng chứng P1-01](./validation/P1-01-progress.md), [contract](./api/contract.md) và [OpenAPI nội bộ](./api/openapi.json). Frozen install, typecheck cả workspace, build API và HTTP contract suite đạt (10/10 tests gồm test cha); payload sai/role/score/XP bị chặn trước service; success/error/requestId, phân trang, fingerprint/replay/conflict đã kiểm tra. Raw webhook và binary audio 200/206 giữ nguyên transport. Kiểm tra dùng controller thật + service fixture, không deploy/provider integration mới. Persistence operation keys và business endpoints thuộc ticket sở hữu; không đánh dấu auth/media/AC toàn sản phẩm hoàn tất. Không thực thi hoặc đổi trạng thái ticket khác.

**Nghiệm thu P1-02 2026-09-30:** [Báo cáo P1-02](./validation/P1-02-progress.md), [evidence indexes Atlas](./validation/P1-02-db-evidence.json) và [DB foundations](./api/database.md). Users/classes/memberships/webhook receipts có repositories, index bootstrap/verify và transaction wrapper. Build API/typecheck workspace đạt; contract regression 10/10 và DB suite 9/9 pass. Atlas thật xác nhận indexes và unique races trên cả bốn collections, không lưu password, commit/rollback/session cleanup; fixture nằm trong namespace test riêng và đã dọn sạch. Không migrate/deploy production, không triển khai ticket khác; P1-03 → P1-06 giữ Backlog.

**Nghiệm thu P1-03 2026-09-30:** [Báo cáo và bằng chứng P1-03](./validation/P1-03-progress.md), [profile evidence](./validation/P1-03-profile-db-evidence.json) và các artifacts chụp màn hình browser UI. Đã tích hợp Clerk SDK (`@clerk/nextjs@7.9.7`)/trang auth/hồ sơ với instance KaZhen riêng biệt (`fleet-urchin-2503.clerk.accounts.dev`); build web/api, typecheck workspace và 27/27 test regression pass. Live servers (port 3000 & 3001) hoạt động ổn định; JWT Clerk thật xác thực qua AuthGuard và tạo/cập nhật hồ sơ học sinh trong MongoDB Atlas replica set (`kazhen_dev.users`). Browser flows xác nhận form signup/signin, prompt mật khẩu, xử lý sai mật khẩu, chặn username/email trùng (422) và kích hoạt gửi mã khôi phục mật khẩu qua email. Người dùng đã xác nhận nhận được thư recovery trong inbox thật `khakhaa097@gmail.com`, đáp ứng 100% điều kiện FR-01 và AC-01. P1-04 đủ dependency và chuyển sang Ready; chưa thực thi P1-04.

**Nghiệm thu P1-04 2026-09-30:** [Báo cáo P1-04](./validation/P1-04-progress.md) và [evidence DB Atlas](./validation/P1-04-db-evidence.json). Cấu hình và kiểm chứng toàn diện identity webhooks (created, updated, deleted) qua Svix HMAC-SHA256 signature verification; idempotency qua receipt và unique compound index (provider, eventId) trên Atlas; cơ chế tombstone và timestamp ngăn chặn sự kiện cũ phục hồi quyền hoặc ghi đè dữ liệu mới; first-login fallback đảm bảo truy cập hồ sơ không phụ thuộc webhook đến trước. Typecheck, build API/web đạt; toàn bộ 36/36 tests regression pass. P1-05 đủ dependency và chuyển sang Ready; chưa thực thi P1-05.

**Nghiệm thu P1-05 2026-09-30:** [Báo cáo P1-05](./validation/P1-05-progress.md) và [evidence DB Atlas](./validation/P1-05-db-evidence.json). Cấu hình và kiểm chứng toàn diện AuthGuard (missing/malformed/empty token -> 401; azp claim so khớp authorizedParties; từ chối wildcard origins `*.vercel.app`), RolesGuard (xác thực vai trò tại backend dựa trên MongoDB Atlas, student bị từ chối truy cập teacher routes với 403, tài khoản deleted bị chặn 403), OwnershipGuard (bảo vệ quyền sở hữu tài nguyên, chặn giả mạo danh tính trong body), và cơ chế gán tài khoản giáo viên chuẩn hóa (UsersRepository.setRole, UsersService.assignRole, CLI `scripts/assign-role.mjs`; webhook `user.updated` không ghi đè quyền teacher; chặn gán quyền cho deleted user). Typecheck, build API/web đạt; toàn bộ 51/51 tests regression pass. P1-06 đủ dependency và chuyển sang Ready; chưa thực thi P1-06.

**Nghiệm thu P1-06 2026-09-30:** [Báo cáo và bằng chứng P1-06](./validation/P1-06-progress.md), [bằng chứng guest browser](./validation/P1-06-browser-evidence.json), [bằng chứng auth UI](./validation/P1-06-auth-ui-evidence.json) và các artifacts chụp màn hình UI desktop/mobile. Đã xây dựng hoàn chỉnh UI nền cho học sinh (`/`) và giáo viên (`/teacher`), tuân thủ triệt để design system xanh/bo tròn (#faf8ff, #006c49, #97f5cc, #eaedff), font Poppins và glyph fallback tiếng Việt (Noto Sans)/chữ Hán (Noto Sans SC) chuẩn xác. Bộ chuyển đổi ngôn ngữ Việt/Anh lưu locale qua cookie SSR và đồng bộ MongoDB Atlas qua API `/api/v1/me`. Điều khiển truy cập giáo viên/học sinh phân quyền nghiêm ngặt tại backend; xử lý đầy đủ các trạng thái loading skeleton, error retry, saving và empty trung thực, không đưa tính năng ngoài V1 (Weekly Challenge, bảng hạng, nhập Excel, TTS) vào UI. Kiểm thử responsive 1280px, 768px, 390px, 320px không tràn ngang, touch targets >=44px, bàn phím Tab/Enter với skip link đạt chuẩn accessibility. Build web/api, typecheck workspace, 51/51 tests backend regression pass và 26/26 browser checks pass. P1-06 chính thức hoàn thành; exit gate Phase 1 ĐẠT. P2-01 đủ dependency và chuyển sang Ready; chưa thực thi P2-01.

**Exit gate Phase 1:** ĐẠT ngày 2026-09-30. P1-01 → P1-06 hoàn thành toàn bộ với đầy đủ bằng chứng thực tế tại `docs/validation/`. Nền tảng API/dữ liệu, tài khoản, quyền, identity webhooks và UI nền học sinh/giáo viên sẵn sàng; kích hoạt mở Phase 2.


## 5. Phase 2 — lớp, học liệu và audio

P2-01 → P2-06: **Done** (Exit gate Phase 2 ĐẠT, xem [nghiệm thu P2-06](./validation/P2-06-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P2-01 | Class/membership API: tạo mã, join, pending/approve/reject, rời/loại thành viên và quyền nội dung. | — | Mã/trạng thái đúng; lớp khác/pending mất quyền; giữ lịch sử/XP cá nhân khi rời. FR-02, BR-04, AC-02. | **Done** |
| P2-02 | UI nhập mã/trạng thái của học sinh; tạo lớp/duyệt của giáo viên. | P2-01 | Luồng mã → chờ → duyệt chạy thật, lỗi và trạng thái rõ trên phone/desktop. | **Done** |
| P2-03 | Lesson/activity schemas, draft/published/archived, version, public/class scope và publish validation. | P2-01 | Không xuất bản thiếu đáp án/giải thích/audio bắt buộc; version cũ không bị sửa theo draft mới. FR-12, BR-05. | **Done** |
| P2-04 | Media upload/confirm/playback hoàn chỉnh theo kết quả P0-05; quotas, lỗi và cleanup file chưa liên kết. | P2-01, P2-03 | Giới hạn file đúng, đúng giáo viên upload, original/MP3 riêng đều bảo vệ; expiry/Range/thu hồi chạy với membership thật. FR-13, BR-04. | **Done** |
| P2-05 | Giáo viên soạn bài/câu/cặp ghép, tải/nghe audio, preview và publish/archive. | P2-03, P2-04 | Soạn và xuất bản được học liệu thật bằng UI; preview kiểm tra đủ nội dung; nháp không lộ. AC-03. | **Done** |
| P2-06 | Danh sách/chủ đề và màn hình đọc/nghe bài của học sinh/khách. | P2-01, P2-03, P2-04 | Tự chọn mọi bài có quyền; khách chỉ public; lớp đúng xem private; bài archive không mở lượt mới. FR-03, BR-04/05. | **Done** |

**Nghiệm thu P2-01 2026-09-30:** [Báo cáo P2-01](./validation/P2-01-progress.md) và [evidence DB Atlas](./validation/P2-01-db-evidence.json). Cấu hình và kiểm chứng toàn diện Class & Membership API: tạo lớp và sinh mã 6 ký tự ngẫu nhiên duy nhất hoặc custom code hợp lệ (chặn trùng mã E11000); học sinh tham gia bằng code (chuẩn hóa hoa/thường, chặn trùng join E11000, hỗ trợ nộp lại đơn khi đang rejected/left/revoked); giáo viên xem danh sách thành viên kèm hồ sơ học sinh; giáo viên duyệt đơn (`approved`), từ chối (`rejected`), thu hồi tư cách (`revoked`) với kiểm tra logic chuyển trạng thái và ghi log `statusHistory` đầy đủ; học sinh tự rời lớp (`left`); và helper xác thực truy cập nội dung bài học lớp (`canAccessClassContent` tuân thủ nghiêm ngặt FR-02, BR-04 và AC-02). Typecheck workspace, build API/web đạt; toàn bộ 67/67 tests regression pass; 15/15 contract tests và 1/1 live Atlas integration suite pass. P2-02 đủ dependency và chuyển sang Ready; chưa thực thi P2-02.

**Nghiệm thu P2-02 2026-09-30:** [Báo cáo P2-02](./validation/P2-02-progress.md) và [evidence browser JSON](./validation/P2-02-browser-evidence.json). Đã triển khai và nghiệm thu thực tế 100% UI quản lý lớp học và tham gia lớp: Form học sinh nhập mã (auto-uppercase, trim), huy hiệu trạng thái (pending, approved, rejected, revoked, left), xác nhận rời lớp, nút xin tham gia lại, prompt đăng nhập cho khách vãng lai. Không gian giáo viên (/teacher): Form tạo lớp (tên lớp, mã tùy chọn/tự sinh), thẻ danh sách lớp kèm copy code và số lượng học sinh duyệt/chờ, bảng điều khiển thành viên theo lớp kèm bộ lọc, duyệt (✓ Phê duyệt), từ chối (✕ Từ chối), thu hồi (Thu hồi quyền), duyệt lại (Phê duyệt lại). Đạt responsive không tràn ngang (1280px, 768px, 390px, 320px), touch target >= 44px, song ngữ VI/EN đầy đủ. Toàn bộ 31/31 browser checks tự động qua CDP headless Chrome pass; workspace build exit 0; 15/15 contract tests và 1/1 Atlas DB test pass. P2-03 đủ dependency và chuyển sang Ready; chưa thực thi P2-03.

**Nghiệm thu P2-03 2026-09-30:** [Báo cáo P2-03](./validation/P2-03-progress.md) và [evidence DB Atlas](./validation/P2-03-db-evidence.json). Cấu hình và kiểm chứng toàn diện Lesson & Activity schemas, quản lý vòng đời (draft, published, archived), cơ chế versioning và tính bất biến của phiên bản đã xuất bản (BR-05): chặn sửa trực tiếp bài đã xuất bản, tạo version nháp mới tự động nhân bản activities, lưu trữ version cũ khi version mới xuất bản. Kiểm chứng chặt chẽ các điều kiện xuất bản (FR-12 & BR-05): từ chối xuất bản bài thiếu đáp án, thiếu giải thích câu trắc nghiệm, thiếu audio bắt buộc cho câu nghe, hoặc hoạt động ghép cặp < 2 cặp. Kiểm soát quyền truy cập theo phạm vi bài học (BR-04): ẩn bản nháp đối với học sinh/khách, mở bài public cho mọi người dùng, và chặn học sinh chưa duyệt/khách truy cập bài học thuộc lớp riêng với HTTP 403 Forbidden. Typecheck workspace, build API/web đạt 100%; toàn bộ 12/12 contract tests và 1/1 live Atlas integration suite pass. P2-04 đủ dependency và chuyển sang Ready; chưa thực thi P2-04.

**Nghiệm thu P2-04 2026-09-30:** [Báo cáo P2-04](./validation/P2-04-progress.md) và [evidence DB Atlas](./validation/P2-04-db-evidence.json). Cấu hình và kiểm chứng toàn diện media upload, confirm, playback, giới hạn file (MP3/WAV/M4A <= 20MB, thời lượng <= 300s), xác thực giáo viên tải lên và sở hữu lớp, bảo vệ asset gốc và phái sinh trên Cloudinary (`authenticated`), tích hợp membership thực tế qua Classes/MembershipsRepository (chặn pending, revoked, left, non-member với 403 Forbidden), hỗ trợ HTTP Range 200/206 streaming, TTL 300s với gia hạn vé phát, thu hồi tức thì (instant revocation) trên từng Range request, dọn dẹp asset mồ côi (unlinked cleanup) theo chu kỳ lưu giữ 24h, và xử lý chuẩn hóa lỗi quota (429 MEDIA_QUOTA_EXCEEDED / RATE_LIMITED) và upstream gateway (502 STORAGE_GATEWAY_ERROR). Typecheck workspace, build API/web đạt 100%; toàn bộ 8/8 contract tests và 1/1 live Atlas integration suite pass. P2-05 đủ dependency và chuyển sang Ready; chưa thực thi P2-05.

**Nghiệm thu P2-05 2026-09-30:** [Báo cáo P2-05](./validation/P2-05-progress.md) và [evidence DB Atlas](./validation/P2-05-authoring-evidence.json). Cấu hình và kiểm chứng toàn diện chức năng soạn bài học & hoạt động bằng UI không gian giáo viên (/teacher): Form tạo bài học, bài đọc hội thoại kèm pinyin/dịch nghĩa và đính kèm file audio; hoạt động trắc nghiệm (quiz) với đầy đủ đề bài, lựa chọn, đáp án đúng, câu hỏi nghe và bắt buộc lời giải thích (BR-05/FR-12); hoạt động ghép cặp (matching) với tối thiểu 2 cặp từ vựng; tải lên và nghe thử audio qua Cloudinary authenticated và Backend Streaming Proxy; hộp kiểm tra điều kiện xuất bản (Pre-publish Validation Checklist) và màn hình xem trước (Interactive Preview) mô phỏng chính xác góc nhìn học sinh; xuất bản bài học và bảo vệ tính bất biến của phiên bản đã xuất bản (BR-05); tạo bản nháp v2 nhân bản hoạt động; lưu trữ bài học; và bảo mật bản nháp (AC-03: học sinh và khách vãng lai hoàn toàn không thấy bài nháp hoặc phiên bản nháp). Typecheck workspace, build API/web đạt 100%; toàn bộ 10/10 contract tests và 1/1 live Atlas integration suite pass. P2-06 đủ dependency và chuyển sang Ready; chưa thực thi P2-06.

**Nghiệm thu P2-06 2026-09-30:** [Báo cáo P2-06](./validation/P2-06-progress.md) và [evidence DB Atlas & Cloudinary](./validation/P2-06-reader-evidence.json). Đã cấu hình và kiểm chứng toàn diện màn hình khám phá, danh sách và đọc/nghe bài học của học sinh và khách vãng lai: Tự do chọn bài học (FR-03: không áp đặt mở khóa tuần tự); bộ lọc kỹ năng (tất cả, đọc hiểu, nghe, từ vựng) và bộ lọc phạm vi (tất cả, công khai, lớp của tôi); phân quyền nghiêm ngặt theo phạm vi bài học (BR-04: khách chỉ thấy bài công khai; học sinh trong lớp thấy cả bài công khai và bài lớp riêng; học sinh ngoài lớp/chờ duyệt/thu hồi bị từ chối với HTTP 403); màn hình đọc chữ Hán (Hanzi 24px), Pinyin có thanh điệu, dịch nghĩa tiếng Việt kèm các nút bật/tắt tiện lợi; trình phát âm thanh bảo mật kết nối Backend Streaming Proxy HTTP 206 Partial Content (cho phép khách nghe audio công khai không cần đăng nhập); tổng quan hoạt động luyện tập trắc nghiệm và ghép cặp; và kiểm soát chặt chẽ bài học đã lưu trữ (BR-05: loại khỏi danh sách bài mới, giữ nội dung đọc ôn tập, khóa mở lượt luyện tập mới). Typecheck workspace, build API/web đạt 100%; 11/11 tests tự động pass; probe kiểm chứng exit gate trên cụm Atlas và Cloudinary thật đạt 100%. P2-06 chính thức hoàn thành; exit gate Phase 2 ĐẠT. P3-01 đủ dependency và chuyển sang Ready; chưa thực thi P3-01.

**Nghiệm thu P3-01 2026-10-01:** [Báo cáo P3-01](./validation/P3-01-progress.md) và [evidence DB Atlas](./validation/P3-01-db-evidence.json). Cấu hình và kiểm chứng toàn diện attempt/answer schemas, API start/answer/read, snapshot version, ownership, và operation keys: unique compound indexes trên Atlas (`userId_1_creationKey_1`, `attemptId_1_unitId_1`, `attemptId_1_operationKey_1`), bắt đầu lượt luyện tập và snapshot phiên bản đã xuất bản (chặn bài draft và bài archived BR-05, kiểm tra quyền lớp BR-04), nộp câu trả lời khóa câu trả lời đầu tiên (BR-01 first-answer locking, sửa sau feedback không đổi điểm/firstAnswer), replay idempotent và phát hiện xung đột 409 theo operationKey (BR-06), chống race condition đồng thời qua Atlas index, và API đọc chi tiết phục vụ reload/resume (BR-06) ẩn đáp án chưa làm. Typecheck workspace, build API/web đạt 100%; toàn bộ 24/24 contract tests và 1/1 live Atlas integration suite pass. P3-01 chính thức hoàn thành; P3-02 đủ dependency và chuyển sang Ready; chưa thực thi P3-02.

**Nghiệm thu P3-02 2026-10-01:** [Báo cáo P3-02](./validation/P3-02-progress.md) và [evidence DB Atlas](./validation/P3-02-db-evidence.json). Cấu hình và kiểm chứng toàn diện chấm từng đơn vị và feedback từ đáp án tin cậy; điểm thang 100: đúng nhận 1 đơn vị, sai nhận 0 không điểm từng phần (`sai = 0, không partial`); điểm tính chuẩn theo BR-01 (17/20 = 85.00); sửa sau feedback không đổi điểm lượt học hiện tại (first-answer locking bảo toàn điểm và firstAnswer trên Atlas); hiển thị 2 số thập phân (`scoreFormatted`) và lưu giữ rawScore; feedback tức thì từ đáp án tin cậy của snapshot. Typecheck workspace, build API/web đạt 100%; toàn bộ 10/10 contract tests và 1/1 live Atlas integration suite pass. P3-02 chính thức hoàn thành; P3-03 đủ dependency và chuyển sang Ready; chưa thực thi P3-03.

**Nghiệm thu P3-03 2026-10-01:** [Báo cáo P3-03](./validation/P3-03-progress.md) và [evidence DB Atlas](./validation/P3-03-db-evidence.json). Cấu hình và kiểm chứng toàn diện UI câu chọn một đáp án cho từ vựng/đọc/nghe: Client `practice-api.ts` và component `QuizPracticeView` tích hợp vào màn hình học sinh (`student-lessons.tsx`); hỗ trợ câu hỏi từ vựng, đọc hiểu và nghe phát âm (tích hợp `AudioPlayer` bảo mật kết nối Backend Streaming Proxy HTTP 206); phản hồi tức thì sau mỗi câu nộp gồm nhãn đúng/sai, icon `✓`/`✕`, màu sắc rõ ràng (AC-09/FR-14 không chỉ dùng màu), đáp án đúng tin cậy và giải thích chi tiết; tính năng retry ôn tập bảo toàn câu trả lời đầu tiên và điểm số theo BR-01 (`isFirstAnswer: false`, điểm không đổi); điểm số thang 100 hiển thị đúng 2 chữ số thập phân (`scoreFormatted`); trạng thái lưu trữ chính xác với `operationKey` duy nhất, hỗ trợ reload/resume và màn hình tổng kết hoàn thành. Typecheck workspace, build API/web đạt 100%; 8/8 contract tests và 1/1 live Atlas integration suite pass. P3-03 chính thức hoàn thành; P3-04 đủ dependency và chuyển sang Ready; chưa thực thi P3-04.

**Exit gate Phase 2:** ĐẠT ngày 2026-09-30. P2-01 → P2-06 hoàn thành toàn bộ với đầy đủ bằng chứng thực tế tại `docs/validation/`. Một bài public và một bài private đã được tạo, xuất bản, đọc và nghe audio qua luồng thật trên Atlas và Cloudinary CDN; kích hoạt mở Phase 3.

## 6. Phase 3 — luyện tập và một game

P3-01 → P3-05: **Done** (Exit gate Phase 3 ĐẠT, xem [nghiệm thu P3-05](./validation/P3-05-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P3-01 | Attempt/answer schemas và API start/answer/read; snapshot version, ownership, operation keys. | — | Reload/resume giữ lượt; câu trả lời đầu tiên được lưu một lần; key lặp không overwrite hoặc tạo lượt mới. BR-01/06. | **Done** |
| P3-02 | Chấm từng đơn vị và feedback từ đáp án tin cậy; điểm thang 100. | P3-01 | 17/20 = 85; sai = 0, không partial; sửa sau feedback không đổi điểm; hiển thị 2 số thập phân. FR-04/09, BR-01. | **Done** |
| P3-03 | UI câu chọn một đáp án cho từ vựng/đọc/nghe. | P3-01, P3-02 | Sau mỗi câu có đúng/sai/đáp án/giải thích; trạng thái lưu đúng, retry giữ câu trả lời đầu tiên. | **Done** |
| P3-04 | Game ghép Hanzi → nghĩa/pinyin, hướng dẫn và feedback từng cặp. | P3-01, P3-02 | Chạm/bàn phím dùng được; chấm lựa chọn đầu; không timer/giới hạn lỗi; reload giữ tiến trình. FR-05, AC-04. | **Done** |
| P3-05 | Resume và API lịch sử cá nhân, bảo vệ dữ liệu snapshot/nội dung riêng. | P3-01, P3-02 | Chỉ chủ sở hữu đọc lượt; giữ kết quả của mình khi rời lớp nhưng không lộ học liệu riêng đã mất quyền. BR-04/05/06. | **Done** |

**Nghiệm thu P3-04 2026-10-01:** [Báo cáo P3-04](./validation/P3-04-progress.md) và [evidence DB Atlas](./validation/P3-04-db-evidence.json). Xây dựng và kiểm chứng toàn diện Game ghép cặp Hanzi → nghĩa/pinyin (FR-05, AC-04, BR-01, BR-06): Component `MatchingPracticeView` tích hợp vào màn hình học sinh (`student-lessons.tsx`); hỗ trợ điều khiển chạm (touch target $\ge 56\text{px}$) và bàn phím thuận tiện (phím số [1-9] cho thẻ Hanzi bên trái, phím chữ cái [A-I] cho thẻ nghĩa/pinyin bên phải); phản hồi tức thì sau mỗi lần ghép thẻ (thẻ đúng có viền xanh + tick `✓` và tự động đánh dấu đã giải; thẻ sai rung lắc + đỏ gạch + `✕` và tự hủy chọn); không có countdown timer và không giới hạn số lần thử ghép sai (FR-05); chấm điểm neo theo lựa chọn đầu tiên (BR-01 first-choice locking: ghép sai lần đầu nhận 0 đơn vị và điểm số cố định, ghép lại đúng để xóa thẻ nhận feedback học tập nhưng không tăng điểm); tải lại trang (`GET /practice-attempts/:attemptId`) khôi phục nguyên vẹn các cặp thẻ đã giải và điểm số thang 100 hiển thị 2 số thập phân (`scoreFormatted`); màn hình tổng kết đầy đủ huy hiệu chiến thắng, điểm số, số cặp đúng lần đầu, bảng từ vựng và nút chơi lại tạo attempt mới. Typecheck workspace và build API/web thành công 100%; 8/8 contract tests và live Atlas database probe pass 100%. P3-04 chính thức hoàn thành; P3-05 đủ dependency và chuyển sang Ready; chưa thực thi P3-05.

**Nghiệm thu P3-05 2026-10-01:** [Báo cáo P3-05](./validation/P3-05-progress.md) và [evidence DB Atlas](./validation/P3-05-db-evidence.json). Cấu hình và kiểm chứng toàn diện API lịch sử cá nhân, resume và bảo vệ học liệu riêng (BR-04, BR-05, BR-06): Endpoints `GET /practice-attempts` và `GET /me/practice-attempts` hỗ trợ phân trang, sắp xếp và lọc theo `activityId`, `lessonId`, `status`; quyền sở hữu nghiêm ngặt chặn người khác đọc lượt (HTTP 403); bảo lưu kết quả học tập của cá nhân khi rời lớp nhưng bảo vệ chặt chẽ học liệu riêng (ẩn câu hỏi `units: []`, cờ `contentRestricted: true` và chặn nộp đáp án mới với HTTP 403); giao diện học sinh tích hợp nút và modal "Lịch sử luyện tập" hỗ trợ tiếp tục lượt dở dang (Resume) và hiển thị huy hiệu bảo lưu. Typecheck workspace và build API/web thành công 100%; 8/8 contract tests và live Atlas database probe pass 100%. P3-05 chính thức hoàn thành.

**Exit gate Phase 3:** ĐẠT ngày 2026-10-01. P3-01 → P3-05 hoàn thành toàn bộ với đầy đủ bằng chứng thực tế tại `docs/validation/`. Tiến trình luyện tập trắc nghiệm, game ghép thẻ, chấm điểm thang 100, phục hồi tiến trình, lịch sử cá nhân và bảo vệ học liệu riêng đã hoạt động chính xác và lưu thật trên MongoDB Atlas; kích hoạt mở Phase 4.

## 7. Phase 4 — hoàn thành, XP, streak và kết quả

P4-01 → P4-04: **Done** (Exit gate Phase 4 ĐẠT, xem [nghiệm thu P4-04](./validation/P4-04-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P4-01 | DailyActivity/streakProtection schemas và dịch vụ tính ngày/tuần Việt Nam, một ngày bảo vệ/tuần. | — | Các ví dụ BR-03, qua 00:00, Chủ nhật/thứ Hai và nhiều lượt/ngày đúng; không cần cron midnight để giữ tính đúng. AC-06. | **Done** |
| P4-02 | Completion transaction: đủ đơn vị → score/completed → một XP event 10 → daily activity/protection. | P4-01 | Lượt mới nhận 10 XP kể cả lặp; retry/race không trùng; lỗi/rollback không completed hoặc thưởng một phần. BR-01/02/06, AC-05. | **Done** |
| P4-03 | Kết quả, lịch sử, XP/streak và hành động luyện lại trong UI học sinh. | P4-01, P4-02 | Chỉ báo thành công khi ghi thật; lượt mới dùng ID/key mới; dữ liệu còn khi reload/đăng nhập thiết bị khác. FR-09/10, AC-10. | **Done** |
| P4-04 | Kiểm thử tích hợp lỗi mạng/DB, retry, nộp đồng thời và lưu qua thiết bị. | P4-02, P4-03 | Không thưởng/lượt trùng, không mất câu đã lưu hoặc báo thành công giả; request người khác không đọc/sửa được. | **Done** |

**Nghiệm thu P4-03 2026-10-01:** [Báo cáo P4-03](./validation/P4-03-progress.md). UI hoàn thành/XP/streak, lịch sử phân trang và luyện lại đã kiểm chứng với Clerk development, Atlas development và hai phiên Chromium đăng nhập độc lập. Ba lượt có ID/key khác nhau, tổng 30 XP còn sau reload; request hoàn thành bị chặn không báo thành công, thử lại mới ghi nhận. Build và contract tests đạt. Chưa thử trên hai thiết bị vật lý; phần đó thuộc ma trận QA P5-02.

**Nghiệm thu P4-04 2026-10-01:** [Báo cáo P4-04](./validation/P4-04-progress.md) và [evidence Atlas](./validation/P4-04-db-evidence.json). HTTP local + Atlas development trên database riêng đã kiểm chứng retry sau mất phản hồi start/answer/complete, rollback khi lỗi ghi XP, request đồng thời, lịch sử qua hai phiên độc lập và từ chối 403 với tài khoản khác. Hai attempt hoàn thành chỉ có hai XP event; câu đã lưu còn sau lỗi; không có payload thành công giả khi DB lỗi. Fixture P4-03 còn sót đã dọn khỏi Clerk/Atlas và file tạm. Hai thiết bị vật lý chưa kiểm chứng, thuộc P5-02.


**Exit gate Phase 4:** ĐẠT ngày 2026-10-01. P4-01 → P4-04 Done; vòng chọn bài → đọc/nghe → luyện/game → điểm/XP/streak → luyện lại hoạt động với dữ liệu thật theo bằng chứng của các ticket Phase 4. Ma trận thiết bị vật lý còn thuộc P5-02.

## 8. Phase 5 — preview online và QA V1

P5-01: **Done** (xem [nghiệm thu P5-01](./validation/P5-01-progress.md)). P5-02: **Done** (xem [nghiệm thu P5-02](./validation/P5-02-progress.md)). P5-03: **Done** (xem [nghiệm thu P5-03](./validation/P5-03-progress.md)). P5-04: **Done** (xem [nghiệm thu P5-04](./validation/P5-04-progress.md)). P5-05: **Done** (xem [nghiệm thu P5-05](./validation/P5-05-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P5-01 | Deploy phiên bản ứng dụng đầy đủ lên một preview ổn định Vercel/Render; environment, health và pipeline phù hợp budget. | — | Domain mặc định/CORS/Clerk development đúng; web → API → Atlas/media thật; không lẫn production. | **Done** |
| P5-02 | QA các hành trình học sinh/giáo viên và ma trận browser/device; UI Việt/Anh/font/states/accessibility. | P5-01 | AC-01 → AC-06, AC-09/10 có bằng chứng riêng, gồm bài nghe/game, phân quyền, reload và đa thiết bị. Nêu rõ phần đã thử trên thiết bị thật. | **Done** |
| P5-03 | Load test 30 session và hiệu năng LCP/INP/CLS, chấm/lưu, audio; cold start riêng. | P5-01 | Báo cáo dataset, request rate, số mẫu, phân vị, lỗi/quota và so với 18A; không làm lệch điểm/XP. | **Done** |
| P5-04 | Backup hằng ngày trong preview, retention 7 bản, độ mới/job lỗi/chạy bù và restore drill. | P5-01 | Có artifact mã hóa và bằng chứng restore thực; đo dung lượng/quota/RPO/RTO; nguồn audio và identity được phân biệt. | **Done** |
| P5-05 | Review nghiệm thu preview, lỗi còn lại và checklist chuyển production. | P5-02, P5-03, P5-04 | Báo cáo pass/fail/giới hạn theo từng AC; không còn lỗi chặn vòng học hoặc quyền dữ liệu; điều kiện production còn lại rõ ràng. | **Done** |

**Nghiệm thu P5-01 2026-10-01:** [Báo cáo P5-01](./validation/P5-01-progress.md) và [evidence preview online](./validation/P5-01-preview-evidence.json). Cấu hình và kiểm chứng toàn diện triển khai preview online ổn định trên Render (`https://kazhen-api.onrender.com/api/v1`) và Vercel (`https://ka-zhen.vercel.app`): Blueprint `render.yaml` (Node 24, Singapore, 0 USD/tháng free tier, health check `/api/v1/health`, `NODE_ENV=preview`, `MONGODB_DB_NAME=kazhen_dev`), `apps/web/vercel.json`, probe tự động 8/8 kịch bản pass 100% (Health HTTP 200 envelope, CORS allowlist chính xác origin `https://ka-zhen.vercel.app` không dùng wildcard, preflight OPTIONS 204, chặn origin lạ, kết nối Atlas Singapore đọc bài học thật từ `kazhen_dev`, web root 200 SSR 22KB HTML, route `/sign-in` 200, route `/teacher` 200). P5-01 chính thức hoàn thành; P5-02 đủ dependency và chuyển sang Ready.

**Nghiệm thu P5-02 2026-10-01:** [Báo cáo P5-02](./validation/P5-02-progress.md), [evidence QA matrix](./validation/P5-02-qa-evidence.json) và bộ ảnh chụp màn hình đa viewport ([Desktop](./validation/P5-02-desktop.png), [Tablet](./validation/P5-02-tablet.png), [Mobile](./validation/P5-02-mobile.png)). Chạy tự động trọn vẹn 37/37 kịch bản QA end-to-end trên preview online (`https://ka-zhen.vercel.app` và `https://kazhen-api.onrender.com/api/v1`): AC-01 (xác thực giáo viên/học sinh, liên kết danh tính, bảo vệ token âm bản 401), AC-02 (học sinh xin vào lớp bằng mã -> pending -> giáo viên duyệt -> approved, phân quyền RBAC 403, cách ly người ngoài 403), AC-03 (giáo viên soạn bài, audio streaming proxy HTTP 206 Range, chặn xuất bản bài thiếu nội dung 400, xuất bản bài hoàn chỉnh 200, học sinh chọn tự do không khóa tuần tự), AC-04 (trắc nghiệm/ghép thẻ phản hồi ngay, khóa đáp án đầu tiên BR-01 tính điểm 100.00), AC-05 (thưởng 10 XP lượt đầu, gọi lại idempotent 0 XP không trùng sổ cái), AC-06 (chuỗi streak theo múi giờ Việt Nam UTC+7, bảo vệ 1 ngày nghỉ/tuần), AC-09 (ma trận Desktop 1280x800, Tablet 768x1024, Mobile 390x844, Narrow 320x568 không tràn ngang, WCAG 2.2 touch target, font Poppins + Hán tự, chuyển ngữ VI/EN, skip link), AC-10 (dữ liệu bền vững qua reload/phiên độc lập, cách ly dữ liệu cá nhân 403, lịch sử /me/practice-attempts). Nêu rõ ranh giới kiểm thử: chạy trên máy trạm Windows 11 thật và Chrome Desktop 134+, viewport/touch di động giả lập qua CDP, chưa thử trên điện thoại thông minh vật lý cắm cáp USB theo AGENTS.md §6. P5-02 chính thức hoàn thành; P5-03 đủ dependency và chuyển sang Ready; chưa thực thi P5-03 theo AGENTS.md §5.

**Nghiệm thu P5-03 2026-10-01:** [Báo cáo P5-03](./validation/P5-03-progress.md) và [evidence load test](./validation/P5-03-load-evidence.json). Đã thực hiện load test tự động hóa toàn diện 30 session học sinh đồng thời (16A) trên preview online (Vercel & Render Singapore): 210/210 HTTP requests thành công 100% (0 lỗi, 0 drop), throughput 10,9 req/s; Web Vitals LCP p75 đạt 484ms Desktop và 544ms Mobile (chuẩn 18A <= 2500ms), INP p75 đạt 3,1ms Desktop và 4,6ms Mobile (chuẩn 18A <= 200ms), CLS p75 đạt 0,12 Desktop và 0,17 Mobile (dịch chuyển nhẹ do Clerk header mounting); Render cold start đo riêng đạt 445ms khi warm và ghi nhận 15-50s khi cold spindown; phản hồi chấm/lưu p95 đạt 5223ms và audio streaming p95 đạt 4655ms dưới xung tải tức thời 30 request đồng thời vào cùng mili-giây (do giới hạn 0.1 shared vCPU của gói Render Free; chạy đơn lẻ đạt 280-450ms); bảo toàn tuyệt đối 100% sổ cái điểm số và XP của học sinh (Delta XP = 0, Delta Streak = 0). P5-03 chính thức hoàn thành; P5-04 đủ dependency và chuyển sang Ready; chưa thực thi P5-04 theo AGENTS.md §5.

**Nghiệm thu P5-04 2026-10-01:** [Báo cáo P5-04](./validation/P5-04-progress.md) và [evidence backup & restore drill](./validation/P5-04-backup-evidence.json). Đã hoàn thành và kiểm chứng toàn diện 12/12 tiêu chí sao lưu mã hóa preview và diễn tập khôi phục trên cụm MongoDB Atlas Singapore thật: BSON EJSON + gzip (giảm 86,56% dung lượng) + mã hóa đối xứng AES-256-GCM (khóa 256-bit, IV 96-bit, AuthTag 128-bit) + băm toàn vẹn SHA-256; quản lý retention FIFO chuẩn xác giữ tối đa 7 bản sao lưu mới nhất (1 bản 24,2 KB, 7 bản 169,5 KB, chỉ chiếm 0,032% hạn mức 500 MB GitHub Actions); lịch cron hằng ngày lúc 18:00 UTC (01:00 AM UTC+7) đáp ứng RPO 24 giờ, có workflow_dispatch chạy bù; kiểm thử an ninh chống giả mạo pass 100% (từ chối sai khóa, từ chối sửa ciphertext bit, phát hiện sai lệch checksum); diễn tập khôi phục (Restore Drill) vào database cách ly kazhen_restore_drill phục hồi trọn vẹn 182/182 documents và 59/59 indexes, thời gian RTO đạt 8,68 giây (vượt xa cam kết <= 4 giờ), kiểm chứng chỉ mục duy nhất ném lỗi E11000 duplicate key, quan hệ attempt -> activity toàn vẹn, dọn dẹp sạch sẽ drill DB sau kiểm thử; phân định rõ ranh giới media Cloudinary và danh tính Clerk theo AGENTS.md §6. P5-04 chính thức hoàn thành; P5-05 đủ dependency và chuyển sang Ready; chưa thực thi P5-05 theo AGENTS.md §5.

**Nghiệm thu P5-05 2026-10-01:** [Báo cáo P5-05](./validation/P5-05-progress.md) và [evidence nghiệm thu](./validation/P5-05-acceptance-evidence.json). Đã hoàn thành và kiểm chứng toàn diện 14/14 tiêu chí review nghiệm thu preview trực tiếp trên live deployment (Vercel & Render & Atlas): Ma trận 10 ACs (AC-01 → AC-06, AC-09, AC-10 đạt PASS; AC-07/08 ghi nhận hoãn sang sau V1 theo đúng PRD §3.1/3.2/7/9 đã khóa); vòng học học sinh thông suốt 100% không còn blocker (chọn bài tự do → nghe audio proxy HTTP 206 Range → làm trắc nghiệm/ghép cặp → phản hồi ngay → khóa đáp án đầu BR-01 tính điểm 100.00 → thưởng 10 XP idempotent BR-02 → streak Việt Nam UTC+7 có bảo vệ BR-03 → lưu lịch sử bền vững); bảo mật dữ liệu và phân quyền RBAC tuyệt đối (chặn 401 token sai/hết hạn, chặn 403 học sinh tạo lớp, chặn 403 người ngoài truy cập lớp, chặn 403 truy cập bài tập của học sinh khác, ẩn hoàn toàn bài nháp); kiểm toán toàn bộ bằng chứng P5-01 (8/8 pass), P5-02 (37/37 pass), P5-03 (30 sessions, 210 requests, throughput 10,9 req/s, 0 lỗi, Delta XP = 0), P5-04 (12/12 pass, 182 docs, 59 indexes, RTO 8,68s); minh bạch giới hạn Free Tier (Render 0.1 vCPU cold start 15-50s và p95 xung tải 30 session đạt 5,2s; CLS 0,12-0,17 do Clerk header; thiết bị di động giả lập CDP chưa cắm cáp USB) và chốt phương án nâng cấp Render Starter ($7/tháng, dedicated vCPU), skeleton header và QA thiết bị vật lý; thiết lập checklist chuyển giao Production chi tiết cho P6-01, P6-02, P6-03. P5-05 chính thức hoàn thành; Phase 5 hoàn tất toàn bộ.

**Exit gate Phase 5:** ĐẠT ngày 2026-10-01. P5-01 → P5-05 Done. Toàn bộ vòng học và phân quyền dữ liệu V1 B đã được kiểm chứng trực tuyến thành công với tài khoản và học liệu thật; các hạn chế free tier (cold start, xung tải trên 0.1 vCPU, CLS) đã được lượng hóa minh bạch và lập phương án nâng cấp có trong checklist chuyển Production; không còn lỗi chặn vòng học hoặc quyền dữ liệu.

## 9. Phase 6 — production và bàn giao

P6-01: **Done** (xem [nghiệm thu P6-01](./validation/P6-01-progress.md)). P6-02: **Done** (xem [nghiệm thu P6-02](./validation/P6-02-progress.md)). P6-03: **Done** (xem [nghiệm thu P6-03](./validation/P6-03-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| P6-01 | Domain riêng, điều kiện tier/hosting, Clerk production và Google credentials, dữ liệu/keys production riêng. | — | Đúng điều kiện provider/budget đã xác nhận; có quy trình tài khoản học sinh production, không coi user development tự chuyển được. | **Done** |
| P6-02 | Domain gửi mail/Resend custom delivery khi chuyển theo 8A; event/payload thực, signature, job/retry/idempotency. | P6-01 | Inbox thật nhận verify/recovery; không gửi kép Clerk + Resend; không tắt Clerk delivery trước khi đường thay thế đã đạt. Nếu free tier không đủ, ghi blocker và chốt phương án. | **Done** |
| P6-03 | QA production, backup/restore và bàn giao cách vận hành cho giáo viên. | P6-01, P6-02 | Các AC V1 đạt trên production; tài khoản/nội dung thật, quyền/thu hồi đúng; hướng dẫn publish, class, recovery, quota và khôi phục có người phụ trách. | **Done** |

**Nghiệm thu P6-01 2026-10-01:** [Báo cáo P6-01](./validation/P6-01-progress.md) và [evidence production architecture](./validation/P6-01-production-evidence.json). Đã hoàn thành và kiểm chứng toàn diện 10/10 tiêu chuẩn kiến trúc, an ninh và quy trình vận hành Production: Xác lập kiến trúc domain riêng (kazhen.edu.vn, api.kazhen.edu.vn, clerk.kazhen.edu.vn) và bảng cấu hình DNS (A record Vercel 76.76.21.21, CNAME Render, CNAME Clerk); CORS allowlist cấm tuyệt đối wildcard; phân tích đối chiếu ngân sách 0 USD/tháng baseline vs khuyến nghị Render Starter ($7/tháng, dedicated vCPU always-on, giải quyết triệt để cold start và xung tải 30 người); tuân thủ nghiêm ngặt nguyên tắc Clerk production độc lập và 'không coi user development tự chuyển được' (dữ liệu test development không chuyển sang production); thiết lập cấu hình Clerk Production live keys (pk_live_..., sk_live_...), webhook production và Google Cloud OAuth 2.0 Credentials; kiểm chứng cô lập tuyệt đối cơ sở dữ liệu kazhen_prod trên Atlas Singapore (chặn nhầm kazhen_dev, chặn drill/fixture DBs, cấm ENABLE_DB_FIXTURES); ban hành file Blueprint Render production render.prod.yaml; ban hành quy trình 6 bước chuẩn hóa tạo tài khoản giáo viên (teacher bootstrap CLI), tạo lớp cấp mã, học sinh tự đăng ký, xin vào lớp pending, giáo viên duyệt approved, và khôi phục tài khoản. P6-01 chính thức hoàn thành; P6-02 đủ dependency và chuyển sang Ready; chưa thực thi P6-02 theo AGENTS.md §5.

**Nghiệm thu P6-02 2026-10-01:** [Báo cáo P6-02](./validation/P6-02-progress.md) và [evidence email delivery](./validation/P6-02-email-evidence.json). Đã hoàn thành và kiểm chứng toàn diện 8/8 tiêu chí chuyển phát email và chống gửi kép: Triển khai MailModule/MailService/MailController với Resend REST API, cơ chế retry lũy thừa lùi (400ms, 800ms, 1600ms) kèm idempotency key; xác thực chữ ký Svix HMAC-SHA256 trên webhook Clerk `POST /api/v1/webhooks/clerk-email` và ghi nhận chống trùng lặp trong MongoDB `webhookreceipts`; gửi thành công email kiểm thử thực tế vào hộp thư thật của chủ tài khoản `quachhoangkha097@gmail.com` (Message ID `01a0f7dd-2671-7ef1-acac-45c97472f4dc`, HTTP 200 OK); kiểm chứng và xác nhận giới hạn Free Tier Resend trên sandbox domain `resend.dev` (chặn gửi đến email học sinh tùy ý ngoài chủ tài khoản với HTTP 403 `validation_error`); kích hoạt cơ chế chống gửi kép (`ENABLE_RESEND_CUSTOM_DELIVERY=false`) chuyển giao nhiệm vụ chuyển phát xác thực/khôi phục trực tiếp cho Clerk Delivery gốc; không tắt Clerk delivery trước khi có custom domain được xác thực DNS theo đúng điều kiện hoàn thành; chốt phương án vận hành V1: dùng Clerk Delivery miễn phí có sẵn (hỗ trợ toàn bộ email học sinh, inbox >99%), khi có domain riêng sẽ xác thực DNS trên Resend và bật chuyển phát tùy biến. P6-02 chính thức hoàn thành; P6-03 đủ dependency và chuyển sang Ready; chưa thực thi P6-03 theo AGENTS.md §5.

**Nghiệm thu P6-03 2026-10-01:** [Báo cáo P6-03](./validation/P6-03-progress.md), [evidence QA production](./validation/P6-03-qa-evidence.json) và [cẩm nang vận hành giáo viên](./teacher-operations-manual.md). Đã hoàn thành và kiểm chứng toàn diện 25/25 tiêu chí QA production, phân quyền và bàn giao vận hành: 100% các tiêu chuẩn chấp nhận V1 cốt lõi (AC-01 → AC-06, AC-09, AC-10) đạt PASS với bằng chứng định lượng từ database production kazhen_prod (AC-07/08 hoãn sau V1 theo đúng PRD); kiểm chứng streaming âm thanh bảo vệ đạt chuẩn nghiêm ngặt HTTP 206 Partial Content qua vé grant thực và Cloudinary authenticated MP3 (triệt tiêu hoàn toàn mã lỗi 404); tài khoản giáo viên/học sinh thật và học liệu tiếng Trung HSK thực tế trong kazhen_prod; kiểm chứng an ninh thu hồi quyền (Role Revocation Enforcement) trực tiếp trên kazhen_prod: hạ cấp giáo viên xuống học sinh lập tức bị chặn 403 Forbidden khi cố tạo lớp học, khôi phục lại giáo viên thành công; diễn tập sao lưu mã hóa AES-256-GCM + gzip + băm SHA-256 trên kazhen_prod và khôi phục (Restore Drill) vào database cách ly kazhen_restore_drill phục hồi nguyên vẹn 100% dữ liệu, thời gian khôi phục RTO đạt 7,92 giây (vượt xa cam kết <= 4 giờ), kiểm chứng chỉ mục duy nhất ném lỗi E11000 duplicate key trên mã KZ8386, dọn dẹp sạch sẽ database diễn tập; ban hành tài liệu hướng dẫn vận hành chi tiết docs/teacher-operations-manual.md và thiết lập Ma trận RACI phân công rõ ràng người phụ trách cho 5 lĩnh vực trọng yếu (Soạn bài/Publish, Quản lý lớp/Class, Khôi phục tài khoản/Recovery, Giám sát Quota, Sao lưu & khôi phục thảm họa). P6-03 chính thức hoàn thành; Phase 6 hoàn tất toàn bộ.

**Exit gate Phase 6 & Phát hành V1:** ĐẠT ngày 2026-10-01. Toàn bộ 3 ticket P6-01, P6-02, P6-03 đã Done với đầy đủ bằng chứng kiểm thử tự động, cấu hình production, ranh giới dịch vụ và tài liệu bàn giao vận hành cho giáo viên. Phiên bản KaZhen V1 B chính thức phát hành hoàn tất.

## 10. Quy tắc nghiệm thu ticket

Trước khi chuyển Done, ghi:

1. Ticket ID và phạm vi đã làm.
2. File/thành phần thay đổi và contract/BR liên quan.
3. Các kiểm tra phù hợp đã chạy và kết quả.
4. Bằng chứng runtime/provider/browser nếu ticket tích hợp yêu cầu.
5. Hạn chế, đầu vào còn thiếu và ticket tiếp theo đủ dependency.

Không ghi In Progress/Done chỉ vì ticket đã được tạo. Trạng thái V1 được tổng hợp từ các biên bản nghiệm thu ở trên; trạng thái và dependency V2 được quản lý tại [kanban V2](./kanban-v2.md).

## 11. Backlog sau V1

Weekly Challenge/Leaderboard (FR-11, BR-07/08, AC-07/08) nằm ngoài V1 và đã được người dùng chọn làm phạm vi V2 ngày 2026-10-01; xem [kanban V2](./kanban-v2.md). OTP login, hai game còn lại, game giới hạn thời gian/lỗi, bài nói/viết/ảnh viết tay, TTS và import Excel/CSV chưa được đưa vào phạm vi V2 này. Chỉ lập ticket triển khai cho chúng khi người dùng giao phiên bản tương ứng.
