# P0-01 — Baseline và phạm vi thực thi

Ngày review: 2026-09-29. Loại bằng chứng: review tài liệu và dependency, không phải kiểm thử ứng dụng/provider.

## 1. Manifest nguồn

Đọc trực tiếp các file dưới đây. PRD quyết định WHAT/BR/AC, plan quyết định HOW, kanban quyết định phạm vi/dependency/nghiệm thu. Không cần đọc research để chọn lại stack. P0-01 không có dependency hoặc validation tiền nhiệm.

| File | Phiên bản/trạng thái trong nguồn | SHA-256 tại đầu review |
| --- | --- | --- |
| [AGENTS.md](../../AGENTS.md) | Không ghi phiên bản/ngày; quy tắc agent | `FAE7EA28C5970FBC43885DA2EEA7D9890510B537466FD53679EDE1BD82CE7654` |
| [prd.md](../prd.md) | 1.2, 2026-09-29, V1 B LOCKED | `DD44D2254955FC42ED3CE94A169D278175AE85463556FBC3B94EF8BB83D9AD62` |
| [plan.md](../plan.md) | 1.0, 2026-09-29, 20 quyết định đã chọn; mục 9.1 còn mở | `121B20D50D836F7DEDB73B951F1E92B95F1BCF72A326125F910AF762B1C16DCA` |
| [kanban.md](../kanban.md) | 1.0, 2026-09-29; đầu review P0-01 Ready, còn lại Backlog | `15554770CDB0B92EE5D5BF97B79137E56548441606C7669B3EDD98A569A9F41C` |

Hash kanban là bản đầu vào trước cập nhật nghiệm thu P0-01, không phải hash bản sau cập nhật. Tại đầu review, `git status --short` cho thấy AGENTS.md và docs/ chưa được Git theo dõi; không có commit baseline được dùng làm bằng chứng. Inventory repository chỉ có tài liệu và .git; chưa có scaffold/lockfile trong workspace.

## 2. Ràng buộc V1

- Người học từ 18 tuổi, bắt đầu từ số 0; tiếng Trung phổ thông, chữ giản thể/pinyin; giáo trình riêng của một giáo viên, nhiều lớp, tổng 51–200 học sinh. Mục tiêu tải là **30 người đồng thời**, không thay quy mô tài khoản.
- Vòng học: chọn bài có quyền → đọc/nghe → câu chọn một đáp án hoặc game ghép Hanzi với nghĩa/pinyin → feedback/điểm → hoàn thành ghi thật → XP/streak/lịch sử → luyện lại.
- Tài khoản email hoặc username + mật khẩu và Google, liên kết xác minh, logout/recovery. Signup không cấp quyền giáo viên. Khách chỉ xem học liệu public; lưu kết quả cần đăng nhập.
- Lớp qua mã và duyệt; chỉ thành viên được duyệt xem private. Rời/loại thành viên mất quyền nội dung nhưng giữ lịch sử/XP cá nhân trong phạm vi quyền còn hiệu lực.
- Giáo viên soạn trực tiếp, upload/nghe audio, preview/publish/archive. Thiếu đáp án/giải thích/audio bắt buộc không publish; version cũ không bị sửa theo draft mới; archive không mở lượt mới.
- Điểm = 100 × đúng/tổng, tổng > 0; lựa chọn đầu tiên, sai = 0, không partial; 17/20 = 85, hiển thị hai số thập phân. Không ngưỡng đạt; phải trả lời đủ và ghi thành công mới hoàn thành.
- Mỗi lượt hoàn thành mới nhận 10 XP kể cả luyện lại, không giới hạn lượt/ngày; retry cùng lượt không thưởng trùng. Chỉ báo lưu/hoàn thành sau khi ghi thật; reload/thiết bị khác đọc lại được.
- Streak theo Asia/Ho_Chi_Minh, 00:00, tuần thứ Hai–Chủ nhật; một ngày bảo vệ/tuần giữ nhưng không tăng streak; ngày nghỉ thứ hai làm đứt; hôm nay chưa kết thúc chưa tính nghỉ. Chủ nhật/thứ Hai có thể dùng bảo vệ riêng mỗi tuần.
- UI Việt/Anh, xanh/bo tròn, Poppins có fallback Hanzi/pinyin/Việt; đổi UI không tự dịch đề hoặc đổi điểm. Phone/desktop, chạm/bàn phím, loading/empty/error và đúng/sai bằng chữ/ký hiệu cùng màu.
- **Local + một preview online ổn định**, không tạo preview login riêng mỗi PR. Local dự kiến web 3000/API 3001, kiểm tra xung đột trước đổi; Render dùng PORT của host. URL mặc định chỉ là kế hoạch, chưa có URL thực được kiểm chứng.
- **0 USD/tháng**, ưu tiên Singapore cho backend/DB, không tự bật billing/overage hoặc thay BR để vừa quota. Preview dùng Clerk development và Clerk gửi auth email; Resend chỉ sandbox. Production tách keys/dữ liệu và phải qua Phase 6.

Ngoài thực thi V1: FR-06/07/08 (bài mở), FR-11/BR-07/08/AC-07/08 (thi đua), OTP login, hai game còn lại, game giới hạn thời gian/lỗi, nói/viết/ảnh viết tay/ghi âm trực tiếp, TTS, Excel/CSV import. Các phần thi đua trong BR-01/02/04 cũng hoãn. Bài luyện nghe chọn đáp án thông thường vẫn thuộc V1. Ngoài phạm vi sản phẩm hiện tại còn có nhiều giáo viên độc lập, bảng hạng toàn nền tảng, thanh toán, AI chấm nói/viết, nhận dạng chữ viết, chat/lớp trực tuyến.

## 3. Đối chiếu đủ 20 quyết định

Nguồn: plan mục 9, chi tiết mục 2–7. Cột cuối là nơi sẽ kiểm chứng, không phải ticket được thực hiện trong lần này. Tất cả kết quả runtime/provider dưới đây **Chưa kiểm chứng** trong P0-01; 20B là xác nhận tài khoản do người dùng cung cấp trong plan.

| Quyết định | Baseline đã chọn | Ticket kiểm chứng/triển khai |
| --- | --- | --- |
| 1A | Node.js 24 LTS, stable tương thích, exact pins/lockfile, không beta/tự nâng major | P0-02 |
| 2A | pnpm workspace, apps/web + apps/api, chung lockfile | P0-02 |
| 3A | REST/JSON /api/v1, DTO/OpenAPI/Swagger, Mongoose | P0-04; P1-01/02 |
| 4A | 0 USD/tháng, chấp nhận quota/cold start | P0-03/05/06/07; P5-03/04; P6-01 |
| 5A | Ưu tiên Singapore cho Render/Atlas | P0-03 |
| 6 | Chưa custom domain; domain mặc định Vercel/Render | P0-03; P5-01 |
| 7A | Thử nghiệm trước, xử lý domain/production trước dùng chính thức | P0-03; P6-01/03 |
| 8A | Clerk gửi auth email; Resend thử trước, chuyển khi domain gửi mail xác minh | P0-03; P1-03; P6-02 |
| 9A | Local + một preview ổn định; production riêng keys/dữ liệu | P0-02/03; P5-01; P6-01 |
| 10A | MP3/M4A/WAV đầu vào, MP3 để phát | P0-05; P2-04 |
| 11A | Tối đa 20.000.000 bytes và 300 giây/file | P0-05; P2-04 |
| 12A | Grant audio riêng 300 giây, gia hạn kiểm quyền lại và giữ vị trí | P0-05; P2-04 |
| 13A | Phát/pause/nghe lại/tua tùy ý | P0-05; P2-04; P5-02 |
| 14A | Thu hồi chặn ngay request audio mới dù grant còn hạn; buffer đã nhận không thu hồi được | P0-05/07; P2-04; P5-02 |
| 15A | Backup hằng ngày, 7 bản thành công; drill trước vận hành và hằng tháng; RPO 24 giờ/RTO 4 giờ là mục tiêu | P0-06/07; P5-04; P6-03 |
| 16A | 30 học sinh đồng thời | P5-03 |
| 17A | Chrome/Edge desktop, Chrome Android, Safari iPhone, hai major gần nhất lúc QA | P0-05; P5-02/03 |
| 18A | Warm backend, 4G ổn định, 30 session: LCP ≤ 2,5 s p75; chấm/lưu ≤ 1,5 s và audio ≤ 2 s p95; hướng tới INP ≤ 200 ms, CLS ≤ 0,1; cold start đo riêng | P5-03 |
| 19A | GitHub private/Actions, artifact dump mã hóa, giữ 7 bản | P0-03/06; P5-04 |
| 20B | Đã có tài khoản GitHub/Vercel/Render/Atlas/Clerk/Cloudinary/Resend; chưa xác nhận project/quyền/tier/credentials | P0-03 |

Stack: Next.js/Tailwind → NestJS → MongoDB Atlas; Clerk auth, Cloudinary audio, Resend email theo 8A, Vercel web, Render API. NestJS sở hữu quyền/chấm/thưởng; Next.js không có bản nghiệp vụ thứ hai. API start/answer/complete dùng operation key/fingerprint; ownership, transaction và unique indexes bảo vệ dữ liệu. Contract/schema chi tiết trong plan là dự kiến, chưa có API hoạt động.

Manifest packages chép từ plan §2.1 để giữ baseline, **không xác minh lại release/registry hoặc khả năng cài đặt ở P0-01**: Node local/Render 24.21.0, Vercel 24.x; pnpm 12.6.0; Next 16.3.6; React/React DOM 19.3.0; Nest core/common/platform-express 12.1.1, CLI 12.0.8; TypeScript 6.0.3; Tailwind 4.3.3; @clerk/nextjs 7.9.7, @clerk/backend 3.20.1; @nestjs/mongoose 12.0.0, mongoose 9.10.2; @nestjs/swagger 12.0.2; class-validator 0.15.1, class-transformer 0.5.1; rxjs 7.8.2, reflect-metadata 0.2.2; Resend 6.30.0, Cloudinary 2.11.0. P0-02 phải xác minh versions/engines/peers, frozen install/build/typecheck/smoke; nếu không đạt, ghi bằng chứng và báo mâu thuẫn trước thay baseline.

## 4. Liên hệ BR/AC và FR với ticket

Mỗi dòng là phân bổ trách nhiệm, chưa là kết quả pass AC. P5-02/05 review các AC V1 trên preview; P6-03 nghiệm thu production.

| BR | Phần áp dụng V1 | Phase/ticket sở hữu và kiểm tra |
| --- | --- | --- |
| BR-01 | Đủ đơn vị/ghi thật, lựa chọn đầu, điểm 100, lượt mới | P3-01/02/03/04; P4-02/04; P5-02 |
| BR-02 | 10 XP/lượt mới, chống thưởng trùng | P4-02/03/04; P5-02/03 |
| BR-03 | Ngày/tuần Việt Nam, streak/protection | P4-01/02/03/04; P5-02 |
| BR-04 | Quyền lớp/public/private, thu hồi, lịch sử cá nhân | P0-05/07; P1-05; P2-01/02/04/06; P3-05; P5-02 |
| BR-05 | Publish validation, version/archive, locale không dịch đề | P1-06; P2-03/05/06; P3-01/05; P5-02 |
| BR-06 | Ghi bền vững, lỗi/retry, đa thiết bị | P0-04; P1-01/02; P3-01/05; P4-02/03/04; P5-02/03 |
| BR-07/08 | Sau V1, không thực thi | Chỉ backlog §11; không có ticket triển khai V1 |

| AC | FR liên quan | Phase/ticket tạo hành vi và bằng chứng |
| --- | --- | --- |
| AC-01 | FR-01 | P1-03/04/05; P4-03/04 (cùng dữ liệu); P5-02; P6-01/02/03 |
| AC-02 | FR-02 | P1-05; P2-01/02/04/06; P5-02; P6-03 |
| AC-03 | FR-03/12/13 | P2-03/04/05/06; P5-02; P6-03 |
| AC-04 | FR-04/05/09 | P3-01/02/03/04; P4-02/03; P5-02; P6-03 |
| AC-05 | FR-09 | P4-02/03/04; P5-02/03; P6-03 |
| AC-06 | FR-10 | P4-01/02/03/04; P5-02; P6-03 |
| AC-09 | FR-14, FR-05/13 | P1-06; P2-02/04/05/06; P3-03/04; P4-03; P5-02; P6-03 |
| AC-10 | FR-01/04/09/10 | P1-05; P3-01/05; P4-02/03/04; P5-02; P6-03 |
| AC-07/08 | FR-11 | Sau V1, không là điều kiện phát hành V1 |

Các FR V1 trong PRD §5 (01/02/03/04/05/09/10/12/13/14) đều có ticket trong bảng. FR-06/07/08 và FR-11 không được đưa vào thực thi qua việc ánh xạ này.

## 5. Review dependency và điểm lệch/cần lưu ý

Review toàn bộ 36 ticket: 7 + 6 + 6 + 5 + 4 + 5 + 3. Các ID dependency đều tồn tại; không thấy vòng lặp hoặc cạnh bắt buộc trỏ tới ticket tương lai tạo bế tắc khi tính cả exit gate.

Phase 0: P0-01 → P0-02 → P0-03 (cũng phụ thuộc P0-01) → P0-04 (cũng phụ thuộc P0-02); P0-05 và P0-06 cùng phụ thuộc P0-03/04; P0-07 cần toàn bộ P0-01…06 Done. Phase 1 chờ P0-07; Phase 2 chờ đủ Phase 1; Phase 3 chờ đủ Phase 2; Phase 4 chờ đủ Phase 3; Phase 5 chờ đủ Phase 4; Phase 6 chờ P5-05 và đầu vào production. Dấu “—” ở dependency trong phase không bỏ exit gate trước đó.

| Điểm đối chiếu | Ghi nhận và cách áp dụng nguồn hiện tại |
| --- | --- |
| PRD phần đầu gọi plan “hiện là nháp”, plan 1.0 ghi đã chốt 20 quyết định | Lệch mô tả trạng thái tài liệu. Theo AGENTS, HOW lấy từ plan 1.0; quyết định đã chọn, điều kiện kiểm chứng vẫn mở. Không sửa PRD/plan trong P0-01. |
| AGENTS.md kết thúc ở cây apps/web, apps/api trong code fence chưa đóng | Ghi nhận giới hạn file đầu vào; không suy ra quy tắc chưa có phía sau, không tự sửa file chỉ dẫn. Tên file hiện tại đã là AGENTS.md. |
| PRD 51–200 tổng tài khoản; plan mô tả Clerk development tối đa 100 | Rủi ro đã được plan §7.2/kanban Phase 6 ghi nhận: preview chỉ dùng test users, không thay quy mô PRD hoặc coi development là production. Quota thực tế kiểm tra P0-03. |
| 0 USD, domain riêng/production, điều kiện Hobby và free tier | Chưa chứng minh đủ điều kiện phát hành chính thức trong ngân sách. P0-03 ghi tier thực, P6-01 giữ gate domain/hosting; không tự mua domain hoặc xác nhận production khả thi. |
| Grant 300 giây và thu hồi ngay | Không mâu thuẫn hành vi: 14A yêu cầu kiểm quyền request mới, không chờ hết grant. Cơ chế direct URL TTL có nguy cơ không đạt; P0-05 phải đo, P0-07 bị chặn nếu bỏ qua BR-04. |
| Backup/attempt/ledger ở P0-06 trước schema nghiệp vụ Phase 3/4 | Kanban quy định fixture spike, không triển khai nghiệp vụ trước dependency. P5-04 kiểm tra lại với dữ liệu ứng dụng và lịch hằng ngày; P0-06 không tự chứng minh RPO/RTO vận hành. |
| P0-03 đã có preview trong khi P5-01 mới deploy | P0-03 tạo/gắn môi trường thử tích hợp tối thiểu; P5-01 đưa ứng dụng đầy đủ lên một preview ổn định theo 9A, không bắt buộc tạo preview thứ hai. |
| P1-03 auth trước P1-04 webhook hoàn chỉnh; P3 trước completion Phase 4 | P0-04 đã có spike auth/DB; P1-04 hoàn thiện event handling trước exit gate Phase 1. Phase 3 chỉ nghiệm thu tiến trình/feedback/điểm, chưa báo hoàn thành có thưởng; P4-02 sở hữu completion transaction. |
| Plan §9.1 gom điều kiện kiểm chứng, kanban chia spike/triển khai/QA | Ticket/gate lấy từ kanban: P0 không nghiệm thu toàn bộ auth/UI, lịch backup, tải hoặc production. P0-07 vẫn cần media/restore thực; không dùng việc chia phase để bỏ gate. |
| Số quota và versions trong plan | Là baseline tài liệu, không phải xác nhận tài khoản/metadata hiện tại của lần review. P0-02/03/05/06 phải xác minh; nếu không đạt báo bằng chứng trước đổi HOW/chi phí/BR. |

Không phát hiện tính năng sau V1 được giao triển khai trong các phase V1. Không có mâu thuẫn phạm vi/dependency phát hiện qua review còn chưa được ghi nhận. Những điểm mở trên không yêu cầu chọn lại 20 quyết định để hoàn thành ticket tài liệu này.

## 6. Đầu vào thiếu hoặc chưa kiểm chứng

“Thiếu” ở đây là thiếu bằng chứng/cấu hình trong baseline, không khẳng định tài khoản hoặc tài nguyên ngoài repository không tồn tại. Không yêu cầu gửi secret qua chat; chỉ ghi tên loại cấu hình và đặt secret trực tiếp đúng service khi đến ticket sở hữu.

| Đầu vào cần có | Hiện trạng | Nơi xử lý |
| --- | --- | --- |
| Node/pnpm đúng baseline, peers/engines, port local, lockfile | Chưa kiểm chứng; workspace chưa scaffold | P0-02 |
| GitHub repository private/default branch, quyền Actions, tổng usage/budget | Có tài khoản theo 20B; chưa có bằng chứng cấu hình | P0-03/06 |
| Vercel project/domain thật, quyền quản trị, eligibility Hobby, API base URL, Clerk publishable key/server secret đúng scope | Chưa kiểm chứng | P0-03 |
| Render service ID/URL, Singapore/tier, build/start/health/PORT, origin frontend chính xác | Chưa kiểm chứng | P0-03 |
| Atlas project/cluster/database, tier/region, URI, users tối thiểu quyền, network API/runner, replica set | Chưa kiểm chứng | P0-03/04/06 |
| Clerk development instance, issuer/keys/signing secret, Google/email/username/recovery, authorizedParties, delivery inbox | Chưa kiểm chứng | P0-03/04; P1-03/04/05 |
| Cloudinary cloud name/key/secret, preset/ràng buộc, authenticated original/derived, eager MP3, quota | Chưa kiểm chứng | P0-03/05 |
| Resend sandbox API key/địa chỉ nhận được phép | Chưa kiểm chứng; auth email vẫn do Clerk | P0-03 |
| Fixture MP3/M4A/WAV hợp lệ/sai MIME/codec/size/duration; account/quyền lớp test | Chưa có fixture trong workspace | P0-04/05 |
| Backup credentials, đường mạng runner, khóa mã hóa và bản khóa khôi phục riêng, DB restore riêng, dump nhất quán khi đang ghi | Chưa kiểm chứng | P0-06 |
| Nội dung/audio thật của giáo viên, lớp và tài khoản test có vai trò rõ | Chưa có bằng chứng đầu vào trong repository | P2-01/03/04/05; P5-02 |
| Thiết bị/browser thật, đặc biệt Safari iPhone; phiên bản/OS/viewport, dataset/network và 30 session | Chưa kiểm chứng; phải phân biệt emulation | P0-05; P5-02/03 |
| Domain sở hữu/gửi mail xác minh, Google production credentials, keys/dữ liệu production, điều kiện tier, người phụ trách vận hành | Chưa kiểm chứng; không cần để hoàn thành P0-01 | P6-01/02/03 |

## 7. Gate bắt buộc giữ lại

**Media — P0-05 → P0-07, rồi P2-04/QA:** xác nhận đồng thời size/duration, MIME/codec/audio-only, MP3 phát được; bảo vệ original và derived, không có đường URL bỏ qua quyền. Kiểm tra lớp đúng/pending/lớp khác, grant hết hạn khi pause/seek, gia hạn giữ vị trí, HTTP Range/tua và request mới ngay sau thu hồi. Ghi browser/device thực, bytes buffer, bandwidth/quota và cold start. Không đổi private thành public hoặc mặc định premium. Chưa có `private-audio-spike.md`; **Chưa kiểm chứng**, Phase 0 chưa qua gate.

**Backup — P0-06 → P0-07, rồi P5-04/P6-03:** GitHub private, mã hóa trước upload, checksum/manifest, khóa riêng, retention 7 bản thành công, restore DB riêng cả nội dung/indexes/attempt-ledger nhất quán. Thử file hỏng/sai khóa/job lỗi, chạy bù/lấy khóa, quyền mạng runner và dump trong lúc ghi. Đo tổng storage artifact/runtime với quota tài khoản; không tự giảm retention/bật phí. Lịch hằng ngày/độ mới, RPO 24 giờ/RTO 4 giờ phải đo ở rollout/drill, không là SLA đã đạt. Atlas dump chỉ có metadata/tham chiếu, không backup được file Cloudinary hoặc identity Clerk; cần giữ nguồn audio phù hợp. Chưa có `backup-restore-spike.md`; **Chưa kiểm chứng**, Phase 0 chưa qua gate.

P0-07 cần P0-01…06 Done và bằng chứng runtime/auth/DB/media/restore, không có thay đổi BR/phạm vi/chi phí chưa giải quyết. P5-05 là nghiệm thu preview, P6-03 mới là phát hành V1 chính thức. Không AC sản phẩm nào được đánh dấu đạt từ báo cáo P0-01.

## 8. Nghiệm thu P0-01

| Điều kiện ticket | Bằng chứng review | Kết quả |
| --- | --- | --- |
| Manifest, đối chiếu PRD locked/20 quyết định/ticket | Mục 1–5 | Đạt ở mức tài liệu |
| Không có mâu thuẫn phạm vi/dependency chưa ghi nhận | Review 36 ticket và exit gates; sổ điểm lệch mục 5 | Đạt ở mức tài liệu |
| Local + một preview, 0 USD, 30 người đồng thời rõ ràng | Mục 2–3 | Đạt ở mức tài liệu |
| Gate media/backup và quyết định khác kết quả đo | Mục 3, 6–7; các tích hợp đều Chưa kiểm chứng | Đạt ở mức tài liệu |
| Đầu vào thiếu và liên hệ BR/AC với phase/ticket | Mục 4 và 6 | Đạt ở mức tài liệu |
| Tính năng sau V1 không trong thực thi V1 | Đối chiếu PRD §3/5/6/7, plan §10, kanban §3–11 | Đạt ở mức tài liệu |

Kiểm tra đã thực hiện: đọc AGENTS/PRD/plan/kanban hiện tại; đối chiếu 20 dòng quyết định, các FR/BR/AC, toàn bộ dependency và exit gate; kiểm tra inventory/Git status và hash nguồn. Không chạy test ứng dụng vì ticket quy định review tài liệu; không kiểm tra live provider, cài package, tạo resource, scaffold hoặc deploy.

Thay đổi thuộc P0-01: tạo báo cáo này; cập nhật trạng thái P0-01, liên kết bằng chứng và các câu tổng quan tiến độ lỗi thời trong kanban. Giữ nguyên AGENTS/PRD/plan/research và nội dung/trạng thái tất cả ticket khác.

Kết luận nghiệm thu: đủ điều kiện Done của P0-01 ở mức tài liệu. P0-02 là ticket kế tiếp đủ dependency sau P0-01; vẫn giữ Backlog, chưa thực thi hoặc kiểm chứng runtime. Các đầu vào môi trường và gate tích hợp còn mở được bàn giao đúng ticket, không được coi là đã đạt khi P0-01 Done.
