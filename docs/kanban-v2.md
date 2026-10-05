# Phase + Ticket list — V2 Weekly Challenge và Leaderboard trong lớp

Phiên bản: 1.2. Rà soát trạng thái: 2026-10-05 (phạm vi xác nhận 2026-10-01).

[Rà soát V2 và chuẩn bị V3](./validation/v2-audit-v3-preparation-2026-10-05.md) ghi kết quả kiểm tra mới, blocker còn lại và giới hạn nhánh xuất bản tài liệu; không thay trạng thái Done/Blocked của ticket. [Board V3](./kanban-v3.md) chỉ là kế hoạch, chưa triển khai.

**Phạm vi:** người dùng xác nhận Weekly Challenge + Leaderboard trong lớp ngày 2026-10-01. Nguồn WHAT: [PRD](./prd.md) §3.2, BR-01 → BR-08, FR-11 và AC-07/08 được giữ cho sau V1. Nguồn HOW: [plan](./plan.md), phần V2 chi tiết cần chốt ở V2-P0-02.

**Trạng thái:** đã lập 17 ticket; 13 ticket V2-P0/V2-P1/V2-P2/V2-P3 **Done**; V2-P3-02, V2-P3-04, V2-P4-01 và V2-P4-02 **Blocked**. [Kanban V1](./kanban.md) giữ lịch sử V1; [review trước V2](./validation/v2-document-review.md) ghi mâu thuẫn/bằng chứng còn thiếu.

## 1. Cách thực hiện

**Ghi chú thiết kế 2026-10-03:** [Mơ & Kem](./design-guidelines.md) là hướng thị giác đã được người dùng chọn cho toàn app, gồm các màn V2 hiện có: cam đào/nền kem, Nunito Sans/Noto Sans SC, sidebar desktop và điều hướng đáy mobile theo quyền. UI đã được giao riêng, triển khai và kiểm tra local theo [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md). Giữ BR-07/08, phạm vi, dependency, trạng thái ticket và evidence đã ghi; không khởi động ticket mới hoặc coi kiểm tra thị giác là nghiệm thu toàn bộ nghiệp vụ V2.

**Ghi chú tinh chỉnh UI & Audio 2026-10-04:** Bổ sung khối trình phát nhạc nền (BGM) trên top header neo góc phải cạnh Khối Streak; height `h-10` khớp Streak; hover xổ sang trái; tối ưu mobile đưa vào dropdown menu avatar; điều phối âm thanh (`audioCoordinator`) tự động tạm dừng BGM khi nghe audio bài học/luyện tập. Box Thử thách tuần học sinh được cố định chiều cao đồng bộ danh sách bài học, phân trang ghim đáy, ẩn tag UTC+7; trang cá nhân tinh gọn nút Cài đặt bảo mật; tối ưu tốc độ và làm tròn số nguyên cho CountUp. Kiểm tra local đạt typecheck và test unit.

- Chỉ thực hiện ticket được người dùng giao; không tự mở ticket tiếp theo. Dependency Done, exit gate phase trước đạt và đầu vào đủ mới chuyển Ready.
- Trạng thái: Backlog → Ready → In Progress → In Review → Done; Blocked phải có blocker cụ thể. Tạo ticket chưa là triển khai.
- Không thay BR/AC V1 đã LOCKED. Weekly Challenge áp dụng BR-07/08 đã đồng ý; luyện tập V1 vẫn áp dụng lựa chọn đầu tiên/feedback ngay, độc lập với câu trả lời cuối của thử thách.
- Giữ stack và phiên bản baseline trong plan; không thêm provider/dependency hoặc kích hoạt tier trả phí vì board này.
- Ngoài V2 này: OTP login, game nghe/chọn đáp án mới, game sắp xếp câu, chế độ game thời gian/lỗi, nói/viết/ghi âm/ảnh viết tay, TTS, Excel/CSV import. Bảng hạng toàn nền tảng và nhiều giáo viên độc lập vẫn ngoài phạm vi sản phẩm hiện tại.
- Không bổ sung thông báo/email thi đua, anti-cheat mới, random đề/câu, thưởng thứ hạng, XP bảng hạng, tự nộp khi hết hạn hoặc lượt thi lại.
- Evidence mới tại `docs/validation/V2-Px-yy-progress.md` và artifacts liên quan; ghi nguồn FR/BR/AC, file sửa, môi trường, kiểm tra thực, phần chưa kiểm chứng, blocker và bước tiếp theo. Không lưu secret/token/đáp án riêng trong báo cáo công khai.
- Các nghi vấn V1 trong review là dependency kiểm chứng. Giữ trạng thái nghiệm thu lịch sử; không suy rằng P6 Done chứng minh domain/Clerk production/hiệu năng/backup production đã đạt.

## 2. Các Phase

| Phase | Mục tiêu | Điều kiện kết thúc |
| --- | --- | --- |
| V2-P0 | Xác minh baseline, thiết kế V2 và nguồn tài liệu. | V2-P0-03 thông qua phạm vi, plan V2, đầu vào và xử lý/ghi quyết định cho mâu thuẫn liên quan. |
| V2-P1 | Backend soạn đề, lượt duy nhất và nộp có thưởng nguyên tử. | 4 ticket Done; Atlas chứng minh khóa đề, một lượt, sửa trước nộp, deadline, không lộ kết quả và thưởng 10 XP đúng một lần. |
| V2-P2 | Công bố/xếp hạng và luồng giáo viên/học sinh hoàn chỉnh. | 4 ticket Done; một lớp chạy từ soạn đề → bắt đầu/resume → nộp → công bố/bảng hạng theo BR-07/08. |
| V2-P3 | QA, tải, browser/device và backup trên preview đã xác minh. | V2-P3-04 thông qua AC-07/08, regression V1, 18A, quyền dữ liệu và restore V2; không bỏ qua fail hoặc evidence thiếu. |
| V2-P4 | Phát hành và bàn giao trên production đã xác minh. | V2-P4-02 đạt QA production, tài khoản/nội dung thật, backup đúng nguồn và hướng dẫn có người phụ trách. |

Mỗi ticket phase sau phụ thuộc **toàn bộ exit gate phase trước**, cộng dependency riêng dưới đây. Có thể làm local/preview khi baseline xác minh tương ứng; phát hành chính thức luôn cần điều kiện production của plan §7.2/7.3. Không dùng dữ liệu Clerk development để kết luận học sinh production đã hoạt động.

## 3. Phase 0 — baseline và thiết kế

V2-P0-01: **Done** (xem [nghiệm thu V2-P0-01](./validation/V2-P0-01-progress.md)). V2-P0-02: **Done** (xem [nghiệm thu V2-P0-02](./validation/V2-P0-02-progress.md)). V2-P0-03: **Done** (xem [nghiệm thu V2-P0-03](./validation/V2-P0-03-progress.md)).

### V2-P0-01 — Xác minh baseline V1 và đầu vào V2

**Trạng thái:** Done (xem [nghiệm thu V2-P0-01](./validation/V2-P0-01-progress.md)). **Dependency:** review tài liệu này; nghiệm thu V1 đã ghi, gồm P5-05 và P6-01 → P6-03, phải đọc evidence gốc.

**Nguồn:** PRD BR-02/03/04/06; plan §7.2 → §7.5; review D-03 → D-07.

**Phạm vi:** xác định deployment/commit, DB namespace, Clerk issuer/environment, domain/tier thực và luồng mail đang dùng. Đối chiếu bằng chứng P5/P6; kiểm chứng lại phần mà assertion cũ chưa đủ: bài xuất bản thật, audio Range, hoàn thành/thưởng/streak, privacy, browser coverage và backup runner/artifact. Tách môi trường đã chạy thật khỏi cấu hình/hướng dẫn dự kiến.

**Hoàn thành khi:** có manifest không chứa secrets; có evidence đủ để chọn môi trường local/preview V2; các mâu thuẫn với plan đã được báo và có quyết định khi ảnh hưởng thiết kế. Điều kiện production/tải/device/backup còn thiếu phải ghi thành đầu vào gate cụ thể, không dùng PASS giả. Không tự nâng tier hoặc thay architecture để giải quyết.

**Kiểm tra/evidence:** probe đúng namespace/account; audio thực trả 206 và Range headers; đo delta XP/streak của lượt mới + replay thay vì đếm ≥0; nguồn/lần chạy backup thực. Ghi giới hạn và phần chờ quyết định tại `V2-P0-01-progress.md`.

### V2-P0-02 — Chốt HOW V2 và liên kết tài liệu

**Trạng thái:** Done (xem [nghiệm thu V2-P0-02](./validation/V2-P0-02-progress.md)). **Dependency:** V2-P0-01.

**Nguồn:** PRD §3.2, BR-01 → BR-08, AC-07/08; plan §2.3/4/10; review D-02.

**Phạm vi:** cập nhật các nguồn hiện có để xác định WHAT/HOW V2 và điều hướng cho agent; các trạng thái mô tả đã lỗi thời phải có dẫn evidence khi sửa.

**Đầu ra:** bổ sung mục phạm vi phát hành V2/FR-11 và diễn đạt AC-07/08 từ BR đã có vào [docs/prd.md](./prd.md); bổ sung phần kỹ thuật V2 vào [docs/plan.md](./plan.md), gồm API/schema, khóa đề, concurrency, deadline, reward, ranking, privacy, migration, backup và rollback; cập nhật [AGENTS.md](../AGENTS.md) về board V1/V2 và điều kiện giao ticket. Giữ nguyên BR và AC V1 đã khóa. Phạm vi này được quản lý trong PRD/plan hiện có, không cần tạo PRD/plan độc lập.

Thiết kế phải xác định: WeeklyChallenge/câu hỏi riêng và version; ChallengeAttempt/lựa chọn sửa được; unique class + tuần Việt Nam và user + challenge; schedule trong cùng tuần; khóa đề/luật sau lượt bắt đầu đầu tiên; contract teacher/student tách trường bí mật; mutation operation keys/fingerprints/revisions cho race; server timestamps/deadline và thời điểm nộp được ghi nhận; transaction nộp + XP + daily activity; công bố sau hạn; score chưa làm tròn/time/rank trước phân trang; media privacy; index/migration/backup và rollback tương thích V1.

**Hoàn thành khi:** HOW đủ để triển khai ticket sau, không còn quyết định thiết kế quan trọng bị để agent tự đoán; ma trận endpoint/schema → BR/AC và trạng thái kiểm chứng rõ. Những hành vi chưa được BR xác định (ví dụ sửa lịch trước lượt đầu, xử lý save đồng thời) phải được giải quyết ở thiết kế; nếu ảnh hưởng nghiệp vụ cần người dùng quyết định.

**Kiểm tra/evidence:** review contract không nhận score/XP/time/rank từ client; mô tả response trước/sau hạn không lộ đáp án; phân biệt kế hoạch với kết quả runtime. Không viết tính năng trong ticket tài liệu này.

### V2-P0-03 — Review thiết kế và exit gate V2-P0

**Trạng thái:** Done (xem [nghiệm thu V2-P0-03](./validation/V2-P0-03-progress.md)). **Dependency:** V2-P0-01, V2-P0-02.

**Phạm vi:** đối chiếu thiết kế với BR-07/08, bảo mật lớp, thời gian Việt Nam, contract/reward V1 và mâu thuẫn baseline. Kiểm tra dependency/đầu vào của các ticket V2 còn lại.

**Hoàn thành khi:** phạm vi V2/stack rõ; thiết kế đủ; không còn mâu thuẫn ảnh hưởng implementation chưa có quyết định. Điều kiện chỉ dành production còn thiếu được giữ thành gate V2-P4, không giả định đã đạt.

**Kiểm tra/evidence:** báo cáo `V2-P0-03-progress.md` ghi đạt/chưa đạt từng gate và ticket đủ điều kiện Ready. Không tự triển khai V2-P1.

**Exit gate Phase 0:** **ĐẠT** ngày 2026-10-01 (xem [nghiệm thu V2-P0-03](./validation/V2-P0-03-progress.md)). V2-P0-03 thông qua phạm vi, plan V2, đầu vào và xử lý/ghi quyết định cho mâu thuẫn liên quan.

## 4. Phase 1 — Backend thử thách và nộp

V2-P1-01: **Done** (xem [nghiệm thu V2-P1-01](./validation/V2-P1-01-progress.md)). V2-P1-02: **Done** (xem [nghiệm thu V2-P1-02](./validation/V2-P1-02-progress.md)). V2-P1-03: **Done** (xem [nghiệm thu V2-P1-03](./validation/V2-P1-03-progress.md)). V2-P1-04: **Done** (xem [nghiệm thu V2-P1-04](./validation/V2-P1-04-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| V2-P1-01 | **Schema/index và API soạn/xuất bản thử thách.** schema/repository/index và teacher API cho đề riêng của lớp, câu chọn đáp án/giải thích/audio nếu có, lịch mở/hạn cùng tuần Việt Nam và xuất bản. Bảo đảm một thử thách tính hạng/lớp/tuần, cùng đề/thang điểm; không lấy nguyên câu luyện đã công khai lời giải. Học sinh không đọc nháp hoặc trường đáp án trước công bố.<br>**Nguồn:** BR-04/05/07; plan V2 sau V2-P0-02. | không có | index thật chặn race tạo hai kỳ cùng lớp/tuần; không xuất bản đề rỗng/thiếu đáp án/giải thích/audio bắt buộc/lịch sai; chỉ giáo viên sở hữu có quyền sửa. Version/khóa đề được chuẩn bị đúng thiết kế cho lượt đầu ở V2-P1-03. | **Done** |
| V2-P1-02 | **UI giáo viên soạn, xem trước và lên lịch.** trong không gian giáo viên chọn lớp/tuần, soạn đề riêng, audio theo khả năng plan V2, xem trước, đặt giờ mở/hạn và xuất bản. Hiển thị một kỳ đã có và trạng thái đề bị khóa sau người đầu tiên bắt đầu.<br>**Nguồn:** FR-11, FR-14, BR-05/07, AC-09. | V2-P1-01 | thao tác lưu/xuất bản thật, dữ liệu sai/lịch trùng có lỗi rõ; UI VI/EN, loading/empty/saving/error đúng; không báo thành công nếu API chưa ghi nhận. Trạng thái khóa server được UI phản ánh, không chỉ disable nút. | **Done** |
| V2-P1-03 | **Start/resume một lượt và lưu lựa chọn trước nộp.** API start/read/save cho ChallengeAttempt riêng. Một lượt/học sinh/thử thách kể cả key mới, hai tab hoặc hai thiết bị. Lựa chọn sửa được trước nộp; lưu/resume không đổi thời điểm bắt đầu; thời gian tính cả mất mạng. Start đầu tiên khóa nguyên tử đề/đáp án/luật theo thiết kế.<br>**Nguồn:** BR-04/06/07; AC-07. | V2-P1-01 | chỉ approved member đúng lớp bắt đầu đúng cửa sổ; ownership kiểm tra server; không reset đồng hồ/tạo lượt hai; save đồng thời không overwrite lựa chọn mới bằng retry cũ. Trước hạn không trả correctAnswer/isCorrect/score/rank/giải thích qua bất kỳ DTO/SSR/cache/endpoint nào. | **Done** |
| V2-P1-04 | **Nộp, chấm bộ cuối và thưởng trong transaction.** kiểm tra đủ mọi câu, quyền hiện tại, thời hạn server và chấm câu trả lời cuối theo đề khóa. Ghi kết quả/time/submitted và đúng một XP event 10 + daily activity/streak trong transaction. Trước hạn response chỉ báo đã nộp/thời điểm công bố và trạng thái ghi nhận thưởng; không score/rank/đáp án.<br>**Nguồn:** BR-01/02/03/06/07/08; AC-05/06/07/10. | V2-P1-03 | trước hạn hợp lệ nhận thưởng ngay; đúng/sau hạn chưa nộp thì không score/rank/XP, không lượt thứ hai và không tự nộp. Replay lượt đã ghi nhận hợp lệ trả trạng thái cũ kể cả response đầu mất hoặc retry sau hạn, không sửa thời gian/đáp án/thưởng. Không tin time/score/XP client; rollback không để thưởng hoặc trạng thái nộp dở dang. | **Done** |

**Kiểm tra/evidence V2-P1-01:** Atlas index/unique race; payload/role/class sai; tuần Chủ nhật/thứ Hai và lịch ngoài tuần; projection đề riêng không đi qua API public/luyện tập.

**Kiểm tra/evidence V2-P1-02:** browser teacher trên phone/desktop, bàn phím/chạm; publish đề thực; reload giữ dữ liệu; khóa sau lượt đầu nghiệm thu tích hợp ở V2-P2-04.

**Kiểm tra/evidence V2-P1-03:** unique race start/start, start/sửa đề, save/save và key/payload conflict; resume qua reload/thiết bị; member pending/revoked/outside bị chặn; payload không có trường chấm bí mật.

**Kiểm tra/evidence V2-P1-04:** deadline −1 ms/đúng hạn/+1 ms với clock kiểm soát; commit/rollback theo HOW đã chốt; submit/submit, save/submit, revoke/submit, sửa đề/submit; 17/20 = 85.00, sửa trước nộp tính bộ cuối; delta XP = 10 rồi 0, streak đúng ngày Việt Nam.

**Exit gate Phase 1:** **ĐẠT** ngày 2026-10-03 (xem [nghiệm thu V2-P1-04](./validation/V2-P1-04-progress.md)). 4 ticket Done; Atlas chứng minh khóa đề, một lượt, sửa trước nộp, deadline, không lộ kết quả và thưởng 10 XP đúng một lần.

## 5. Phase 2 — Công bố, bảng hạng và UI học sinh

V2-P2-01 → V2-P2-04: **Done**.

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| V2-P2-01 | **API công bố kết quả và xếp hạng lớp.** công bố theo deadline server, bảng hạng chỉ lượt nộp hợp lệ của thành viên hiện approved. Điểm chưa làm tròn giảm dần; thời gian từ start đến submit tăng dần; bằng cả hai đồng hạng 1, 1, 3. Xếp hạng toàn tập trước phân trang; tie order cho phân trang không thay đồng hạng.<br>**Nguồn:** BR-01/04/07/08; AC-08. | không có (kế thừa exit gate V2-P1) | trước hạn không kết quả/đáp án qua API/history/export/cache; đến sau hạn đúng BR-08 mới hiện score và giải thích cho lớp có quyền. Không tính XP/streak/luyện tập vào hạng; không có email/credentials/đáp án học sinh khác trên bảng hạng; người rời/bị loại bị loại khỏi tập xếp hạng và mất quyền đề. (xem [nghiệm thu V2-P2-01](./validation/V2-P2-01-progress.md)) | **Done** |
| V2-P2-02 | **UI học sinh xem luật, làm bài, resume và nộp.** tìm thử thách lớp, đọc luật một lượt/hạn/thời gian cả mất mạng trước start; chọn/sửa đáp án, chỉ báo saved khi lưu thật; resume; nộp đủ câu; trạng thái đã nộp chờ công bố hoặc hết hạn chưa nộp. Giữ trang học ưu tiên nội dung học như PRD.<br>**Nguồn:** FR-11/14, BR-06/07/08; AC-07/09/10. | V2-P2-01 | không feedback đúng/sai trước công bố; không reset đồng hồ khi reload; retry giữ cùng lượt; lỗi mạng phân biệt đã/chưa lưu/nộp; UI không tuyên bố deadline dựa riêng clock client. Audio đề thi nếu có chỉ phát cho người có quyền, không lộ nội dung riêng qua URL public. (xem [nghiệm thu V2-P2-02](./validation/V2-P2-02-progress.md)) | **Done** |
| V2-P2-03 | **UI kết quả, đáp án và bảng hạng lớp.** trước hạn hiện chờ công bố; sau hạn hiện điểm hai chữ số, thời gian/hạng, lời giải và bảng lớp theo quyền. Học sinh biết kết quả của mình; giáo viên xem bảng lớp phụ trách. Empty chưa có bài nộp hoặc mất quyền hiển thị trung thực.<br>**Nguồn:** FR-11/14, BR-04/08; AC-08/09. | V2-P2-01, V2-P2-02 | UI theo rank server, không sort điểm đã làm tròn, không đưa XP/email vào bảng; tên hiển thị được escape; đổi locale không đổi đề/điểm; revoked member không xem tiếp nội dung từ response/cache mới. (xem [nghiệm thu V2-P2-03](./validation/V2-P2-03-progress.md)) | **Done** |
| V2-P2-04 | **Kiểm chứng luồng lớp và quyền xuyên suốt.** một lớp/đề riêng chạy thật từ teacher authoring đến deadline/công bố. Kiểm tra thu hồi quyền trong lúc làm/sau nộp/sau công bố; draft/version/đáp án/audio/history và teacher role. Không thêm trang quản trị ngoài yêu cầu.<br>**Nguồn:** BR-04/05/06/07/08; AC-02/07/08/10. | V2-P2-01, V2-P2-02, V2-P2-03 | approved được thi; pending/rejected/revoked/ngoài lớp/guest không vượt quyền; đề giữ nguyên sau start; XP/lịch sử cá nhân đã hợp lệ được giữ nhưng không lộ đề riêng khi mất quyền. Quyền bảng hạng dựa membership hiện tại, không chỉ snapshot lúc nộp. (xem [nghiệm thu V2-P2-04](./validation/V2-P2-04-progress.md)) | **Done** |

**Kiểm tra/evidence V2-P2-01:** 1,1,3; cùng điểm thời gian khác; hai điểm hiển thị làm tròn bằng nhau nhưng điểm thật khác; page boundary qua nhóm đồng hạng; revoke/reapprove, lớp khác, guest, cache trước/sau hạn. Không phụ thuộc job chạy đúng hạn trên backend ngủ.

**Kiểm tra/evidence V2-P2-02:** hai tab/thiết bị, mạng lỗi lúc save/submit, retry sau hạn, VI/EN, touch/keyboard, reload ở trạng thái đang làm/đã nộp/hết hạn.

**Kiểm tra/evidence V2-P2-03:** browser trước/sau hạn, đồng hạng/phân trang, không nộp hợp lệ, lớp không có bài nộp, trạng thái quyền thay đổi, VI/EN và keyboard.

**Kiểm tra/evidence V2-P2-04:** fixture nhiều tài khoản/lớp cách ly; API và browser cùng kiểm tra; delta nộp/XP/streak và ảnh trước/sau công bố; kết luận exit gate V2-P2 theo dữ liệu đã lưu thật.

**Exit gate Phase 2:** **ĐẠT** ngày 2026-10-04 (xem [nghiệm thu V2-P2-04](./validation/V2-P2-04-progress.md)). 4 ticket Done; API và Chrome với Clerk/Atlas/Cloudinary thật chứng minh một lớp từ soạn/publish → start/save/edit/resume → submit nhận đúng 10 XP/streak → deadline gốc → công bố/bảng hạng. Thu hồi quyền giữa lượt/sau nộp/sau công bố chặn nội dung riêng, giữ XP/lịch sử hợp lệ và cập nhật hạng theo membership hiện tại. Bằng chứng local/development, chưa kết luận production hoặc QA Phase 3.

## 6. Phase 3 — QA preview và vận hành

V2-P3-01: **Done**; V2-P3-02: **Blocked** ([QA và handoff](./validation/V2-P3-02-progress.md)); V2-P3-03: **Done**; V2-P3-04: **Blocked** ([review gate và handoff](./validation/V2-P3-04-progress.md)).

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| V2-P3-01 | **Regression V1 và kiểm thử thời gian/race/privacy V2.** tests có assertion hành vi thực cho một lượt, khóa đề, sửa lựa chọn, nộp đủ/trễ, replay, clock/tuần Việt Nam, publication, rank và thu hồi quyền. Regression luyện tập vẫn first-answer/feedback ngay, hai lượt thật nhận 20 XP; auth/lớp/audio/version/history giữ đúng V1.<br>**Nguồn:** AC-01 → AC-06, AC-07/08/09/10; BR-01 → BR-08. | không có | ma trận AC có test/evidence gắn đúng yêu cầu; không true hằng, đếm ≥0 hoặc 404 để PASS audio; crash/rollback/race chứng minh không mất lượt/trùng thưởng/lộ kết quả. Tests transaction/index tích hợp chạy trên replica set, không suy từ mock. (xem [ma trận và nghiệm thu V2-P3-01](./validation/V2-P3-01-progress.md)) | **Done** |
| V2-P3-02 | **QA preview, tải 30 session và browser/device.** triển khai preview V2 được xác minh theo plan, QA hành trình thật và burst 30 học sinh start/save/submit/retry gần hạn; audio/leaderboard nếu có. Ma trận Chrome/Edge desktop, Chrome Android/Safari iPhone theo plan; ghi phiên bản/OS/device/emulation và cold start riêng.<br>**Nguồn:** FR-14, AC-07/08/09/10; plan §7.4/7.5 (16A/18A), review D-05/06. | V2-P3-01 | báo dataset, tài khoản/session thật, network, sample counts, phân vị, error/quota; không duplicate lượt/XP. So với 18A: LCP p75 ≤2,5s, chấm/lưu p95 ≤1,5s, audio p95 ≤2s, INP ≤200ms, CLS ≤0,1 dưới điều kiện plan. Nếu thiếu device hoặc vượt ngưỡng, ghi chưa đạt và quyết định/khắc phục trong phạm vi trước gate; không coi giả lập là thiết bị thật hay nâng tier đã thực hiện. | **Blocked** |
| V2-P3-03 | **Backup/restore dữ liệu V2 từ runner tái lập được.** theo HOW đã chốt, bảo đảm công cụ backup/restore có trong checkout sạch hoặc nguồn tái lập rõ; workflow nguồn DB đúng môi trường. Bổ sung collections/index V2, đáp án riêng/attempt/reward vào artifact mã hóa; kiểm chứng runner, retention 7 bản thành công và độ mới ≤24h; restore namespace cách ly.<br>**Nguồn:** plan §7.4/7.5 (15A/19A); review D-07. | V2-P3-01 | GitHub Actions tạo artifact thực từ checkout sạch, restore đủ records/types/indexes và quan hệ challenge → attempt → XP, kết quả xếp hạng khôi phục đúng. RPO mục tiêu ≤24h, RTO ≤4h theo phép đo; backup không công khai đáp án/token. Không suy `retention-days: 7` tương đương 7 bản thành công; metadata Atlas không thay backup binary Cloudinary hoặc danh tính Clerk. | **Done** |
| V2-P3-04 | **Nghiệm thu preview V2 và gate phát hành.** tổng hợp từng AC-07/08 và regression V1; review privacy, race/time, UI/device, ngưỡng 18A và backup/restore; checklist production với deployment/domain/Clerk/DB/email/tier được xác minh. | V2-P3-01, V2-P3-02, V2-P3-03 | gate preview đạt với evidence phù hợp; không có fail về lượt/điểm/thưởng/hạn/quyền hoặc mục tiêu được bỏ qua. Chỉ cập nhật kế hoạch/ngoại lệ khi người dùng chấp thuận và ghi nguồn quyết định; không tự sửa ngưỡng. Thiếu điều kiện production vẫn chặn V2-P4-01, không coi QA preview là phát hành. | **Blocked** |

**Kiểm tra/evidence V2-P3-01:** [ma trận AC, kết quả regression/coverage, Atlas evidence và giới hạn](./validation/V2-P3-01-progress.md); frozen install/typecheck/build; fixture namespace được drop an toàn.

**Kiểm tra/evidence V2-P3-02:** [QA/handoff và ma trận chưa đạt](./validation/V2-P3-02-progress.md), [400 HTTP samples sau sửa audio](./validation/V2-P3-02-load-v2p302_mutpnyhw_eb2351.json), [phân vị/rates mới](./validation/V2-P3-02-performance-v2p302_mutpnyhw_eb2351.json). Signed authenticated CDN chỉ dùng nội bộ proxy; rerun 30 user/session thật: 0 lỗi ngoài dự kiến/400, audio 30/30 Range 206, 28 nộp/280 XP, 0 duplicate. Operator báo reload mất đáp án và nút Resume bị navigation che: đã tái hiện PATCH một câu ghi đè draft, sửa frontend f63d388/full snapshot/serialized revision; 14 tests đạt, [API thật](./validation/V2-P3-02-autosave-preview-evidence.json) và [IAB 390×844](./validation/V2-P3-02-resume-ui-evidence.json) giữ 3 câu sau reload/resume, nút không bị che, nộp 1 thưởng. Người dùng đồng ý cập nhật alias; Vercel rebuild 8GrKaQhW9 READY/26s ở ka-zhen.vercel.app. **Blocked:** save p95 1532,39ms/chấm 4852,33ms vượt 1500ms; `playing`, Web Vitals/cold và điều kiện 30 browser/4G chưa đo. Operator chỉ có iPhone iOS 27.0/Safari/Viettel 4G; báo đạt tổng quát rồi báo lỗi vé audio/draft/UI. Fixture đầu cleanup quá sớm; fixture mới giữ nguyên nhưng hạn 18:35 đã qua. Android/hai major versions chưa đủ; emulation không thay QA thật. Giữ raw failure cũ; không miễn ngưỡng, chưa Done.

**Bổ sung evidence V2-P3-02 (2026-10-04):** người dùng xác nhận chưa có thêm thiết bị/người QA. [Diagnostic DB indexed burst](./validation/V2-P3-02-db-burst-muts086y_b334f7.json) có 540 find/0 lỗi, 30 actors×11 reads p95 2435,70ms; namespace đã drop, không phải HTTP/browser/4G gate. [Atlas dashboard](./validation/V2-P3-02-atlas-dashboard-diagnostic.json) xác minh Free/Hong Kong; chart throttling trống, không kết luận nguyên nhân từng request hay nâng tier đã thực hiện. Giữ **Blocked**, chưa Done; ngưỡng và ma trận gốc không được miễn.

**Kiểm tra/evidence V2-P3-03:** [nghiệm thu và runbook](./validation/V2-P3-03-progress.md), [main clean-runner restore](./validation/V2-P3-03-actions-drill.json), [12 real backup jobs/scheduled run/prune](./validation/V2-P3-03-actions-runs.json), [7 authenticated retained artifacts cuối](./validation/V2-P3-03-final-retention-evidence.json). **Done 2026-10-05:** PR #1 merge 9162c81; main run 37204317369 và daily tự nhiên 37233516776 PASS. Preview kazhen_dev: 20 collections/274 records/61 indexes; snapshot concurrent submit nhất quán, restore rank/retry/unique/BSON/index options đạt. Latest snapshot age 8.06h <=24h; preview RTO 24.140s <=4h. Namespace drill đã cleanup. Ghi rõ Cloudinary binary/Clerk identity ngoài dump Atlas. Vercel tự deploy ngoài dự kiến; [rollback được user phê duyệt](./validation/V2-P3-03-deployment-preservation.json) khôi phục alias về f63d388 và tạm ngăn auto-promote; Render vẫn e95bc7b. Không đổi gate/ticket khác.

**Kiểm tra/evidence V2-P3-04 (review cập nhật 2026-10-05):** [gate/handoff](./validation/V2-P3-04-progress.md) và [artifact truy vết nguồn](./validation/V2-P3-04-gate-evidence.json) tổng hợp AC-07/08/regression V1, privacy/race/time, UI/device/18A, restore và checklist production/rollback. **P3-03 đã đạt:** main clean runner, 7 artifact xác thực và restore V2/RPO/RTO có evidence. Audio HTTP mới 30/30 Range 206, autosave/resume đã sửa f63d388; giữ failure lịch sử. **Blocked:** P3-02 save p95 1532,39ms/chấm 4852,33ms >1500ms; ma trận thật/hai majors/30 browser/4G/playing/Web Vitals/cold còn thiếu. GitHub read-only mới trả 404, không coi đó là backup đã mất hoặc báo storage hiện thời đã xác minh. Không miễn tiêu chí, chưa Done; chỉ review gate, không làm thay dependency hoặc phát hành.

**Exit gate Phase 3:** **Chưa đạt** theo [review V2-P3-04 cập nhật ngày 2026-10-05](./validation/V2-P3-04-progress.md). Restore V2 đã đạt theo P3-03; P3-02 vẫn vượt ngưỡng lưu/chấm và thiếu device/hai majors/30 browser/4G/playing/cold/Web Vitals. Gate cần thông qua AC-07/08, regression V1, 18A, quyền dữ liệu và restore V2; không bỏ qua fail hoặc evidence thiếu. Checklist production còn thiếu đầu vào đã xác minh; V2-P4-01 tiếp tục Backlog, không phát hành.

## 7. Phase 4 — Production và bàn giao

V2-P4-01 và V2-P4-02: **Blocked**.

| Ticket | Phạm vi | Dependency trong phase | Điều kiện hoàn thành | Trạng thái |
| --- | --- | --- | --- | :---: |
| V2-P4-01 | **Phát hành và QA production V2.** deploy bản đã nghiệm thu, đúng domain/keys/issuer/DB/tier production được xác nhận; additive migration/index và rollback theo plan V2. QA vòng thử thách đầy đủ trên tài khoản/học liệu thật, regression V1 và artifact backup đúng nguồn production.<br>**Nguồn:** AC-01 → AC-10 theo phạm vi V2; plan §7.2 → §7.5; review D-03 → D-07. | điều kiện production V2-P3-04 đầy đủ | deployment commit và môi trường thực có evidence; giáo viên soạn lớp/đề, học sinh start/resume/nộp nhận 10 XP một lần, sau hạn score/rank đúng; thu hồi quyền đúng. Production conditions trong plan được đáp ứng; không dùng domain mẫu, keys hướng dẫn hoặc dữ liệu `kazhen_dev` để PASS. Backup/restore production được xác minh với namespace drill an toàn; có rollback không làm mất bài nộp. | **Blocked** |
| V2-P4-02 | **Hướng dẫn thi đua và nghiệm thu V2.** bổ sung cẩm nang giáo viên: soạn đề riêng, lịch tuần Việt Nam, kiểm tra trước publish, luật khóa đề/một lượt, nộp/mất mạng, công bố/đồng hạng, membership, hỗ trợ lỗi và backup/restore. Cập nhật điều hướng/trạng thái docs theo evidence; bàn giao người phụ trách từ ma trận vận hành hiện có sau xác nhận.<br>**Nguồn:** FR-11, BR-04/07/08, AC-07/08; plan vận hành/backup. | V2-P4-01 | giáo viên thực hiện được luồng V2 qua hướng dẫn; AC-07/08 và regression V1 có kết luận kiểm chứng, production/backup đúng môi trường; không còn blocker phát hành. Board mới chuyển các ticket tương ứng Done theo evidence và tuyên bố exit gate V2 có ngày thực tế, không ghi sẵn. | **Blocked** |

**Kiểm tra/evidence V2-P4-01 (preflight 2026-10-05):** [blocker/checklist/handoff](./validation/V2-P4-01-progress.md), [manifest preflight không chứa secrets](./validation/V2-P4-01-preflight-evidence.json). **Blocked, chưa Done:** dependency V2-P3-04 Blocked/exit gate Phase 3 chưa đạt; save/chấm vượt 18A và thiếu device/4G/playing/Web Vitals/cold. Chưa có release snapshot được nghiệm thu, domain/Clerk live keys/issuer/DB/indexes/tier/email production hoặc backup/restore đúng nguồn production đã xác minh. Workflow hiện chỉ backup preview `kazhen_dev`; schema V2 `autoIndex: false` và foundation bootstrap không tạo indexes V2, cần migration/index verification trên nguồn được xác nhận. Chỉ đối chiếu tài liệu/code đã lưu; chưa deploy, đổi provider, chạy migration hoặc QA ghi dữ liệu production. Smoke/QA phải có assertion thực, deploy/artifact IDs và AC matrix; không tự mua domain/nâng gói, miễn gate hoặc làm ticket khác.

**Kiểm tra/evidence V2-P4-02 (2026-10-05):** [cẩm nang V2](./teacher-operations-manual.md#8-thử-thách-tuần-và-bảng-xếp-hạng-trong-lớp-v2), [checklist/phân công](./teacher-operations-manual.md#9-checklist-thực-hành-và-bàn-giao-v2), [biên bản/handoff](./validation/V2-P4-02-progress.md), [artifact truy vết](./validation/V2-P4-02-handoff-evidence.json). Người dùng đổi đầu mối sang **giáo viên**, áp dụng năm nhóm vận hành hiện có; chưa xác nhận thực hành/nhận bàn giao production. Đã đối chiếu thao tác với UI/code, sửa chỉ dẫn XP luyện theo BR-02 và restore namespace cách ly theo runner hiện hành, cập nhật README. **Blocked, chưa Done:** dependency P4-01 Blocked; chưa có QA AC-07/08/regression V1/backup đúng nguồn production và buổi giáo viên thực hiện theo cẩm nang. Không deploy, làm dependency, miễn gate hoặc tuyên bố exit gate V2 đạt.

**Exit gate Phase 4:** Chưa đạt. V2-P4-02 đạt QA production, tài khoản/nội dung thật, backup đúng nguồn và hướng dẫn có người phụ trách.

## 8. Ma trận truy vết yêu cầu

| Yêu cầu | Ticket chính | Bằng chứng nghiệm thu |
| --- | --- | --- |
| FR-11; BR-07: lớp/tuần, đề riêng, cùng thang, khóa sau start | V2-P1-01/02/03, V2-P2-04 | Authoring UI/API, unique/index/race và version |
| BR-07; AC-07: một lượt, sửa trước nộp, resume, deadline/thời gian | V2-P1-03/04, V2-P2-02, V2-P3-01 | Clock boundaries, dual device/tab, rollback/retry |
| BR-01/08; AC-08: công bố, điểm thật/time, đồng hạng | V2-P2-01/03, V2-P3-01 | Response trước/sau hạn, ranking toàn tập/phân trang |
| BR-02/03/06; AC-05/06/10: XP/streak/ghi nhận đúng một lần | V2-P1-04, V2-P3-01/03 | Transaction/delta XP + daily activity, replay/restore |
| BR-04/05; AC-02/03/10: lớp/role/draft/audio/đáp án riêng | V2-P1-01/03, V2-P2-01/04, V2-P3-01 | Membership hiện tại, leak probes, media và cache |
| FR-14; AC-09: VI/EN, phone/desktop, lỗi/chạm/bàn phím | V2-P1-02, V2-P2-02/03, V2-P3-02 | Browser/device matrix có giới hạn thật/giả lập |
| V1 regression và plan 18A/15A/19A | V2-P3-01/02/03/04, V2-P4-01/02 | Suites, load percentiles, online artifact/restore và production manifest |

AC-07/08 giữ nguyên mã của PRD; mô tả trong board là chia nhỏ BR đã đồng ý để kiểm chứng, không tự tạo AC thay thế. **V2-P2-04 đã Done theo evidence ngày 2026-10-04; không tự triển khai ticket khác.**

## 9. Quy tắc nghiệm thu ticket

Trước khi chuyển Done, ghi:

1. Ticket ID và phạm vi đã làm.
2. File/thành phần thay đổi và contract/FR/BR/AC liên quan.
3. Các kiểm tra phù hợp đã chạy và kết quả.
4. Bằng chứng runtime/provider/browser nếu ticket tích hợp yêu cầu; phân biệt môi trường và thiết bị thật/giả lập.
5. Hạn chế, đầu vào còn thiếu, blocker và ticket tiếp theo đủ dependency.

Không ghi In Progress/Done chỉ vì ticket đã được tạo. Các exit gate cần kết luận theo bằng chứng thực tế; ticket đủ dependency vẫn chỉ thực thi khi người dùng giao rõ ràng.
