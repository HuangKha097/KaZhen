# PRD — Nền tảng học và luyện tập tiếng Trung

Baseline 2.2 · Cập nhật 2026-12-04 · Bản gốc V1 ngày 2026-09-29.

V1 B đã nghiệm thu theo phạm vi khóa. V2 giữ phạm vi đã duyệt và còn chốt phát hành bị Blocked. Luồng nộp bài và chấm rubric V3 đã có code, đang In Review. Mục 3.6 ghi phần bổ sung đã triển khai trong bản làm việc hiện tại. [Kanban V1](./kanban.md) · [V2](./kanban-v2.md) · [V3](./kanban-v3.md)
Nguồn: [research.md](./research.md). Research ghi nhận tầm nhìn sản phẩm; PRD xác định phần sẽ phát hành.
Tài liệu kỹ thuật và thứ tự triển khai: [plan.md](./plan.md) (kỹ thuật V1 đã hoàn thành; V2 quy định tại mục 10).

## 1. Vấn đề và mục tiêu

Học sinh mới bắt đầu cần một nơi để học bài của giáo viên, luyện tập, nhận phản hồi và hình thành thói quen học tiếng Trung. Giáo viên cần đưa nội dung của mình lên nền tảng và tổ chức thi đua công bằng trong lớp.

V1 cần hoàn thành một vòng học thực tế: chọn bài → đọc/nghe → luyện hoặc chơi game → nhận điểm và phản hồi → ghi nhận XP/streak → quay lại luyện. Thử thách tuần và bảng hạng được hoãn để tập trung phát hành vòng học này trước.

Trải nghiệm chính là học và thực hành. Chức năng giáo viên chỉ phục vụ nội dung và lớp; trang đầu của học sinh ưu tiên bài học và thao tác bắt đầu luyện.

Quyết định thị giác ngày 2026-10-03: người dùng chọn **Mơ & Kem**, chấp nhận cách tổ chức dạng dashboard với sidebar desktop và điều hướng đáy mobile. Cách tổ chức này vẫn phục vụ vòng học và các chức năng hiện có; không mở rộng thành sản phẩm quản trị hoặc bổ sung quyền/tính năng. Chi tiết tại [định hướng giao diện](./design-guidelines.md); triển khai và kiểm tra local được ghi riêng tại [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md), không thay FR/BR/AC.

## 2. Người dùng và ràng buộc

| Nội dung | Yêu cầu |
| --- | --- |
| Người học | Từ 18 tuổi, bắt đầu từ số 0. |
| Ngôn ngữ học | Tiếng Trung phổ thông, chữ giản thể, pinyin. |
| Giáo trình | Bài/chủ đề riêng của giáo viên, không bắt buộc theo HSK. |
| Giáo viên | Một giáo viên, nhiều lớp; 51–200 học sinh tổng cộng ban đầu. |
| Thiết bị | Điện thoại và máy tính có đầy đủ các luồng học thuộc V1. |
| Giao diện | Việt/Anh, hướng Mơ & Kem: cam đào/nền kem, bo tròn có tiết chế; Nunito Sans cho Việt/Anh/pinyin, Noto Sans SC cho chữ Hán. Sidebar desktop và điều hướng đáy mobile theo [định hướng đã chọn](./design-guidelines.md). Hiển thị đúng chữ Hán và dấu pinyin/tiếng Việt; phạm vi kiểm tra font/glyph/tương phản local tại [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md). |
| Chi phí | Miễn phí cho học sinh; ưu tiên hạ tầng miễn phí. |
| Ràng buộc đã yêu cầu | Next.js và Tailwind CSS. Cách sử dụng chúng thuộc plan.md. |

Khách xem học liệu công khai. Học sinh đăng nhập để lưu kết quả và tham gia lớp. Giáo viên soạn bài, cung cấp audio và duyệt thành viên. Đăng ký tài khoản học sinh không cấp quyền giáo viên.

## 3. Phạm vi phát hành V1

### 3.1. Phương án B đã chốt — học và một game

| Nhóm | Có trong V1 | Giá trị mang lại |
| --- | --- | --- |
| Tài khoản | Đăng ký, đăng nhập email hoặc username + mật khẩu, Google, đăng xuất và khôi phục truy cập. | Lưu tiến độ học của cùng một học sinh. |
| Bài học | Chủ đề, nội dung chữ Hán/pinyin/nghĩa, audio; tự chọn bài có quyền xem. | Học đúng giáo trình của giáo viên. |
| Luyện tập | Câu chọn một đáp án về từ vựng, đọc và nghe; phản hồi ngay. | Luyện kiến thức và hiểu lỗi sai. |
| Game | Ghép chữ Hán với nghĩa hoặc pinyin; chỉ chế độ thoải mái. | Thêm một cách luyện từ vựng dễ tiếp cận. |
| Động lực | Điểm thang 100, XP, lịch sử lượt làm và streak có bảo vệ ngày nghỉ. | Theo dõi kết quả và duy trì thói quen. |
| Lớp | Mã tham gia, giáo viên duyệt; bài công khai hoặc riêng theo lớp. | Đưa đúng học liệu đến đúng nhóm học sinh. |
| Công cụ giáo viên | Soạn trực tiếp, tải audio, xem trước và xuất bản bài/câu hỏi; tạo lớp, duyệt thành viên. | Giáo viên tự đưa nội dung vào sử dụng. |
| UI | Việt/Anh, sử dụng đầy đủ trên điện thoại/máy tính. | Học được trên thiết bị thường dùng. |

V1 không có Weekly Challenge hoặc Leaderboard. FR-11, BR-07/08 và AC-07/08 được giữ cho V2.

### 3.2. Phạm vi phát hành V2 — Weekly Challenge và Leaderboard trong lớp

V2 bổ sung tính năng thi đua có kiểm soát trong từng lớp học theo yêu cầu người dùng xác nhận ngày 2026-10-01, hiện thực hóa FR-11 và AC-07/08 trên nền tảng BR-07 và BR-08 đã được đồng ý từ trước:

| Nhóm | Có trong V2 | Giá trị mang lại |
| --- | --- | --- |
| Thử thách tuần | Một thử thách tính hạng/lớp/tuần lịch Việt Nam (thứ Hai đến Chủ nhật). Giáo viên soạn câu chọn đáp án riêng; đặt giờ mở và hạn nộp trong tuần; tự động khóa đề ngay khi có lượt bắt đầu đầu tiên. | Tổ chức thi đua định kỳ có kiểm soát, đề thi công bằng và bất biến. |
| Lượt thi duy nhất | Đúng một lượt/học sinh/thử thách. Cho phép sửa câu trả lời trước khi nộp; không hiện đúng/sai hoặc giải thích trước hạn; tiếp tục (resume) giữ nguyên mốc bắt đầu, không đặt lại đồng hồ. | Tránh gian lận thử đi thử lại; bảo vệ tính công bằng giữa các thành viên. |
| Nộp bài & Phần thưởng | Trả lời đủ 100% số câu và được server ghi nhận trước hạn; đúng hạn từ chối nộp mới. Nộp hợp lệ nhận ngay 10 XP và kích hoạt streak trong ngày; gửi lại cùng lượt không cộng trùng. | Ghi nhận nỗ lực học sinh tức thì, tích hợp tự nhiên với sổ cái XP và streak V1. |
| Bảng xếp hạng trong lớp | Trước hạn chỉ hiện trạng thái đã nộp; sau hạn công bố toàn lớp: điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng chuẩn 1, 1, 3. Chỉ hiện tên hiển thị/điểm/thời gian/hạng của thành viên đã duyệt; bảo mật tuyệt đối email/danh tính. | Thi đua minh bạch trong lớp, tuân thủ nghiêm ngặt bảo mật thông tin cá nhân. |

### 3.3. Phạm vi chuẩn bị V3 — bài nói/viết và giáo viên chấm

Ngày 2026-10-05, người dùng duyệt phạm vi bài nói/viết, ghi âm web hoặc upload, giáo viên chấm theo rubric và phản hồi. Ngày 2026-10-07, người dùng giao rà soát và sửa các luồng này. Upload, lưu nháp, nộp và chấm đã có code, đang In Review theo board V3. Bài viết gõ chữ Hán hoặc dùng ảnh viết tay. Streak ghi nhận khi nộp hợp lệ theo BR-03 và quyết định V3. [Kết quả rà soát V3](./validation/V3-open-work-repair-progress.md)

| Nhóm | Phạm vi V3 | Điều kiện còn phải chốt |
| --- | --- | --- |
| Bài nói | Ghi âm microphone trên web hoặc upload một audio; nghe trước nộp, fallback upload/lỗi rõ. | MIME/codec, thời lượng/dung lượng theo cấu hình D06 bản đầu; device/provider gates còn chờ |
| Bài viết | Chữ Hán, ảnh hoặc kết hợp theo đề; xem lại trước nộp. | Caps bản đầu theo D06; runtime còn cần xác minh |
| Giáo viên | Rubric tùy đề, weighted score 100; chấm nháp/công bố riêng, regrade có audit theo D01/D04 đã duyệt. Pending không 0 giả. | Runtime/score oracle còn phải chứng minh |
| Ghi nhận | Version bất biến, teacher reopen trong lịch; valid submit streak ngay, +10 XP lần đầu mỗi bài giao × học sinh theo D03/D05/D08 đã duyệt. Không vào leaderboard. | Transaction/retry/clock/ledger runtime còn phải chứng minh |
| Quyền riêng tư đã duyệt | Owner/current teacher đúng lớp; own submitted history sau leave, không mở lại đề/nháp/write lớp. | Runtime privacy/quota/binary recovery và phần D07 cuối |

**V3-P0-02, ngày 2026-10-05:** Người dùng trả lời “Đồng ý nhóm A”, “Đồng ý nhóm B”, “Đồng ý nhóm C, XP +10” cho [bộ đề xuất đã trình](./validation/V3-P0-02-decision-proposal.md). D01/D02/D03/D04/D05/D08, placement và quyền history dưới đây đã duyệt; D06 mới duyệt đầu vào spike, D07 mới duyệt chính sách retention/quota/mục tiêu recovery, chưa chọn numeric limits sản phẩm hoặc phương án binary storage cuối. [Biên bản quyết định](./validation/V3-P0-02-progress.md) giữ nguồn user và các phần còn mở. Không thay BR-01 → BR-08/AC V1/V2.

#### Quyết định WHAT V3 đã duyệt trong V3-P0-02

| Mã | Hành vi đã duyệt | Phần còn chờ |
| --- | --- | --- |
| D01 | Rubric tùy bài do giáo viên soạn: tiêu chí có ID/tên/mô tả/điểm tối đa dương/trọng số dương; điểm hữu hạn trong 0…max. Điểm tổng `100 × Σ(weight × score / max) / Σ(weight)` tính server, giữ raw total; hiển thị hai chữ số thập phân half-up, không làm tròn từng tiêu chí trước cộng. Rubric/đề snapshot cùng phiên bản. | Implementation và oracle thực thuộc P1/P3/P4; không AI chấm |
| D02 | Nói: đúng một audio đã upload/confirm ready và có bytes/thời lượng thực dương, decode được. Viết: text, ảnh hoặc kết hợp theo phương thức giáo viên chọn ở đề; phải có ít nhất một phương thức được phép, text không chỉ khoảng trắng, ảnh thực decode được. Chất lượng nội dung do giáo viên chấm; không OCR. | MIME/codec/count/bytes/duration/dimensions/text caps cuối theo D06 |
| D03 | Sửa nháp trước nộp; mỗi submission revision đã nộp bất biến. Chỉ giáo viên chủ lớp mở lại khi còn nhận bài; một lần mở cho một revision kế tiếp, giữ cùng đề/rubric đã pin, không tự chuyển version. Giữ lịch sử bài/điểm cũ; nộp bản mới chuyển current sang chờ chấm bản mới. | Race/receipt/OCC thực phải chứng minh |
| D04 | Lưu chấm nháp rồi công bố riêng; đủ tiêu chí và nhận xét tổng không rỗng mới công bố, nhận xét từng tiêu chí tùy chọn. Chưa công bố không có điểm/feedback nháp hoặc 0 giả. Sửa điểm tạo revision có người/thời điểm/lý do, bản công bố trước giữ đến khi bản mới công bố; chủ bài đọc lịch sử các bản đã công bố. | Không email/push tự động; audit/publication runtime chưa kiểm chứng |
| D05 | Lịch mở/hạn tùy chọn, server cho nộp từ opensAt và trước deadline; đúng/sau hạn từ chối, không late/auto-submit. Đổi đề/rubric/phương thức/lịch sau có nháp tạo version mới cho người chưa bắt đầu; nháp đã pin giữ version/lịch cũ. Muốn giao thêm thời gian cho slot đã hết hạn phải tạo bài giao mới. Archive chặn bắt đầu/sửa nháp/intent/nộp mới, giữ bài cũ và cho chấm/công bố. | Boundary/concurrency phải chứng minh |
| D06 bản đầu | User ủy quyền agent chọn2026-10-05: audio đúng1 ready≤5MiB/60s; MP3/WAV/M4A/MP4/WebM theo codec allowlist. Ảnh JPEG/PNG/WebP≤3 file, mỗi file≤2MiB/4096px cạnh/16MP; không HEIC bản đầu. Text NFC≤5.000 code points. | [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); trusted codec/decode metadata và boundary phải kiểm ở P1/P2/P4; chưa kiểm chứng không PASS |
| D07 bản đầu | Không TTL/delete history/drafts/media; orphan24h/ref/holds/fence; quota thiếu/chưa xác minh chặn intent. Dataset binary V3 ceiling50MiB; giữ7 encrypted full backups, mục tiêu RPO24h/RTO4h. | [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); HOW: private GitHub artifacts scope V3, retained budget ceiling500MiB/expiry90d; quota thực/full restore chưa kiểm chứng |
| D08 | **+10 XP ở lần nộp hợp lệ đầu đã commit mỗi bài giao × học sinh**; retry/nộp lại/đổi version cùng bài/chấm lại/công bố không thêm XP. Valid submit tính streak ngay ngày Việt Nam, cùng ngày không tăng trùng; điểm rubric không vào leaderboard V2. | Ledger/transaction/delta thực thuộc P1/P2/P4; không dùng mặc định XP schema V1 thay luật này |

**Placement/ngôn ngữ đã duyệt:** Bài giao trong lớp, liên kết học liệu tùy chọn; nội dung đề/rubric/feedback do giáo viên nhập, không bắt buộc song ngữ hoặc dịch tự động. UI vẫn VI/EN.

**Quyền/history đã duyệt:** Bài nộp/media/điểm/feedback riêng cho chủ bài và giáo viên có role hiện hành quản lý đúng lớp. Bạn cùng lớp, lớp khác, khách và giáo viên khác không truy cập originals/derived/thumbnail/Range. Sau leave/revoke, chủ bài mất đề/học liệu/nháp và mọi write lớp, vẫn đọc nội dung/media của own submitted revisions và điểm/feedback đã công bố, không kèm nội dung lớp đã mất quyền. Giáo viên hiện quản lý lớp vẫn chấm bài đã nộp của người rời lớp; teacher mất role/ownership mất quyền ngay. History riêng này không mở lại quyền bài lớp theo BR-04.

Các quyết định này không xác nhận runtime hoặc cho phép triển khai ticket chưa giao. P0-02/03 đã đóng theo [ngoại lệ user](./validation/V3-P0-02-03-waiver.md); D06/D07 bản đầu đã khóa theo [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); P0 implementation readiness theo waiver+policy. Release V2/V3 chưa đạt; ngoại lệ không đổi BR/AC hay chứng nhận các phép thử chưa đo.

### 3.4. Sau V3

Các tính năng dưới đây vẫn thuộc tầm nhìn sản phẩm, ngoài kế hoạch V3 này:

- OTP email, gồm nhập username để nhận OTP ở email liên kết.
- Game nghe/chọn đáp án và game sắp xếp câu. Bài luyện nghe dạng câu hỏi thông thường vẫn có trong V1.
- Chế độ game có giới hạn thời gian/số lần sai.
- TTS và luồng giáo viên nghe duyệt audio được tạo.
- Nhập Excel/CSV.
- Bảng xếp hạng toàn nền tảng hoặc thi đua liên lớp (chỉ giữ bảng hạng riêng trong từng lớp).

### 3.5. Ngoài phạm vi sản phẩm hiện tại

Nhiều giáo viên độc lập, bảng hạng toàn nền tảng, thanh toán học sinh, AI chấm nói/viết, nhận dạng chữ viết, chat và lớp trực tuyến.

### 3.6. Luyện tập và tạo bài từ PDF trong bản làm việc hiện tại

| Luồng | Hành vi hiện có |
| --- | --- |
| Giáo viên tạo bài từ PDF | Chọn dạng luyện, số mục và tài liệu. AI tạo bản nháp có căn cứ theo tệp/trang. Giáo viên sửa, bỏ mục, bổ sung audio nếu cần, rồi lưu để xuất bản theo quyền của bài. |
| Học sinh luyện tập | Có trắc nghiệm, ghép từ, xếp câu, nghe phản xạ và lật thẻ. Các dạng chấm đúng/sai dùng câu trả lời đầu tiên để tính điểm. Lật thẻ ghi nhận **Đã nhớ** hoặc **Ôn lại** và không có điểm thang 100. |
| Bài ôn trong lớp | Giáo viên có thể đặt lịch mở/đóng lượt mới và xem kết quả đã hoàn thành của các dạng có chấm điểm. Ngưỡng điểm tùy chọn dùng để đọc kết quả trắc nghiệm. |
| Động viên trong lượt | Mascot có thể xuất hiện cạnh đề. Sau phản hồi, màn ăn mừng mở ở mốc 3, 5, 10… câu đúng liên tiếp, và màn động viên mở khi sai hai câu liên tiếp. Lật thẻ dùng chuỗi tự đánh giá tương ứng. Đây là phản hồi trong lượt học, riêng với chuỗi ngày học và XP. |
| Ôn lại tài liệu | Màn động viên hiển thị **Ôn lại bài ngay** khi lượt luyện có PDF gốc đã lưu và người học còn quyền. Mở PDF trong cùng tab, câu đã nộp được giữ lại. Khi quay lại, bài mở câu chưa trả lời của đúng lượt. |

Xếp câu và nghe phản xạ ở đây là dạng luyện thường. Phạm vi phát hành V1/V2/V3, BR và tiêu chí nghiệm thu bên dưới vẫn theo quyết định đã chốt. [Thiết kế màn luyện](./design-guidelines.md#reader-và-luyện-tập) · [Kết quả kiểm thử](./validation/practice-pdf-2026-12-04.md)

## 4. Hành trình sử dụng

### 4.1. Học sinh

1. Xem bài công khai hoặc đăng nhập để lưu kết quả.
2. Nhập mã lớp nếu cần học bài riêng; thấy trạng thái chờ/được duyệt.
3. Tự chọn bài được phép xem, đọc chữ Hán/pinyin/nghĩa và nghe audio.
4. Từ bài học, mở hoạt động ở màn luyện riêng. Tiến độ ở đầu trang, câu hỏi hoặc thẻ ở giữa và phản hồi/hành động ở cuối. Ghép cặp phản hồi khi chọn đủ hai thẻ. Lịch sử mở lại đúng lượt đã lưu.
5. Hoàn thành lượt, xem điểm, XP và streak; có thể luyện lại.

### 4.2. Giáo viên

1. Tạo lớp, cấp mã và duyệt học sinh thực tế.
2. Soạn bài, tải audio và kiểm tra nội dung. Có thể tạo bản nháp từ PDF rồi duyệt từng mục theo luồng ở mục 3.6.
3. Chọn công khai hoặc lớp được truy cập; xem trước và xuất bản.

Nội dung nháp chưa xuất hiện cho học sinh. Cập nhật học liệu không thay đổi kết quả các lượt đã hoàn thành.

## 5. Yêu cầu chức năng V1/V2 và phạm vi dự thảo V3

Giữ các mã FR để đối chiếu. FR-06/07/08 thuộc V3, với luồng chính còn In Review. FR-11 thuộc V2.

| Mã | User story | Hành vi bắt buộc |
| --- | --- | --- |
| FR-01 | Là học sinh, tôi muốn đăng nhập và quay lại đúng dữ liệu của mình. | Hỗ trợ các phương thức trong mục 3.1. Username duy nhất; Google và mật khẩu đã liên kết dùng cùng hồ sơ. Liên kết phải xác minh quyền sở hữu. Có lỗi đăng nhập, đăng xuất và khôi phục truy cập rõ ràng. OTP ở phiên bản sau. |
| FR-02 | Tôi muốn vào đúng lớp và biết trạng thái duyệt. | Nhập mã → chờ duyệt → được duyệt/từ chối. Chỉ thành viên được duyệt xem bài riêng. Giáo viên xác nhận một tài khoản hợp lệ cho mỗi học sinh thực tế. |
| FR-03 | Tôi muốn tự chọn bài và nghe nội dung mẫu. | Chọn bất kỳ bài đã xuất bản có quyền xem, không mở khóa tuần tự. Bài có nội dung chữ Hán/pinyin/nghĩa và audio khi cần luyện nghe. Khách chỉ xem bài công khai; muốn lưu kết quả cần đăng nhập. |
| FR-04 | Tôi muốn biết câu mình làm đúng/sai và vì sao. | V1 dùng câu chọn một đáp án. Sau mỗi câu luyện: đáp án đúng, kết quả và giải thích. Kết quả lượt làm được lưu để xem lại. |
| FR-05 | Tôi muốn luyện từ vựng qua game ghép cặp. | Ghép Hanzi với nghĩa hoặc pinyin, không đếm ngược/giới hạn lỗi. Có hướng dẫn, phản hồi từng cặp và kết quả cuối; dùng được bằng chạm và bàn phím. Các game/chế độ còn lại ở phiên bản sau. |
| FR-09 | Tôi muốn xem điểm và XP sau mỗi lượt học. | Điểm/XP là hai đại lượng riêng. Mỗi lượt hoàn thành hợp lệ nhận XP, kể cả luyện lại; gửi lại cùng lượt không cộng trùng. |
| FR-06 | Tôi muốn nộp bài nói để giáo viên phản hồi. | V3: ghi âm trên web hoặc upload audio, nghe kiểm tra và nộp; tách nháp/chưa lưu/đã nộp/chờ chấm. Chi tiết hợp lệ theo D02/D06. |
| FR-07 | Tôi muốn nộp bài viết bằng chữ Hán hoặc ảnh viết tay. | V3: soạn, xem lại, lưu và nộp nội dung; không tự OCR hoặc chấm AI. Chi tiết hợp lệ theo D02/D06. |
| FR-08 | Tôi muốn nhận điểm rubric và nhận xét của giáo viên. | V3: chấm rubric snapshot, server tính điểm 100, công bố riêng/nhận xét tổng, regrade có audit và own history theo D01/03/04/05/08 đã duyệt tại §3.3. D06/D07 bản đầu đã khóa theo ủy quyền; runtime luồng chấm/nộp chưa kiểm chứng. |
| FR-10 | Tôi muốn duy trì streak và được bảo vệ một ngày nghỉ mỗi tuần. | Tính theo ngày Việt Nam, một lần tăng mỗi ngày; tự bảo vệ tối đa một ngày nghỉ mỗi tuần lịch. Ngày bảo vệ không tăng streak. |
| FR-11 | Là học sinh, tôi muốn tham gia thử thách tuần trong lớp và xem bảng xếp hạng công bằng. | V2: Một thử thách tính hạng/lớp/tuần Việt Nam; giáo viên soạn câu chọn đáp án riêng, đặt lịch mở/hạn trong tuần; tự động khóa đề sau khi có người bắt đầu; một lượt duy nhất/học sinh, sửa được trước nộp, không lộ kết quả trước hạn; nộp đủ câu và ghi nhận trước hạn nhận ngay 10 XP và streak; sau hạn công bố điểm, bảng hạng (xếp theo điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng 1, 1, 3) và đáp án/giải thích; chỉ thành viên được duyệt xuất hiện với tên hiển thị. |
| FR-12 | Là giáo viên, tôi muốn tự đưa bài vào sử dụng. | Soạn trực tiếp bài, câu hỏi, đáp án và giải thích; chọn quyền xem; xem trước rồi xuất bản. Câu nghe phải có audio, câu tự chấm có đáp án/giải thích. Chưa có import. |
| FR-13 | Tôi muốn đưa audio của mình vào bài học. | Giáo viên tải audio và nghe kiểm tra trước xuất bản; học sinh phát lại được từ bài. TTS và ghi âm trực tiếp ở phiên bản sau. |
| FR-14 | Tôi muốn học dễ dàng trên điện thoại/máy tính với UI Việt/Anh. | Giữ lựa chọn ngôn ngữ; chuyển UI không đổi đề/điểm. Có loading, empty, error và kết quả đúng trạng thái. Đúng/sai không chỉ dùng màu; font đọc được chữ Hán và dấu tiếng Việt/pinyin. |

## 6. Business Rules đã chốt

Bộ BR-01 → BR-08 đã được người dùng đồng ý ngày 2026-09-29, thay thế các D-xx của PRD 1.0. BR-01 → BR-06 áp dụng cho các chức năng trong V1. Những nội dung về thi đua trong BR-01/02/04 và toàn bộ BR-07/08 được chấp thuận cho phiên bản sau, không mở rộng phạm vi V1.

### BR-01 — Hoàn thành và chấm luyện tập

- Bài luyện/game hoàn thành khi đã trả lời toàn bộ câu/cặp bắt buộc và ứng dụng ghi nhận thành công; không có ngưỡng điểm đạt.
- Bỏ dở hoặc nộp thất bại chưa là hoàn thành.
- Một câu chọn đáp án hoặc một cặp ghép là một đơn vị chấm. Đúng nhận một đơn vị; sai nhận 0; không điểm từng phần.
- Điểm = 100 × số đơn vị đúng / tổng đơn vị, tổng > 0. Ví dụ 17/20 = 85/100.
- Dùng câu trả lời đầu tiên của từng đơn vị để tính điểm luyện. Sửa sau feedback giúp học nhưng không đổi điểm đó.
- Hiển thị hai chữ số thập phân. Sau V1, khi có bảng hạng, dùng điểm chưa làm tròn để xếp hạng.
- Luyện lại tạo một lượt mới. Game thoải mái không kết thúc sớm vì hết thời gian/lượt sai.

### BR-02 — XP

- Mỗi lượt luyện hoàn thành nhận 10 XP, kể cả lượt lặp lại cùng bài/game; không giới hạn số lượt một ngày.
- Gửi lại/mở lại cùng lượt đã hoàn thành không nhận XP lần hai.
- Sau V1, khi có thử thách tuần, nộp hợp lệ nhận 10 XP và tính hoạt động streak; thời điểm công bố điểm không làm chậm việc ghi nhận.
- XP thể hiện hoạt động, không phải chứng nhận trình độ. Khi có bảng hạng ở phiên bản sau, XP không cộng vào bảng hạng.

### BR-03 — Streak

- Ngày theo Asia/Ho_Chi_Minh, đổi lúc 00:00; tuần từ thứ Hai đến Chủ nhật.
- Ngày đầu hoàn thành hợp lệ: streak 1. Các lượt khác cùng ngày không tăng thêm.
- Một ngày đã kết thúc không có hoạt động, khi chuỗi còn hiệu lực và tuần chưa dùng bảo vệ, được tự bảo vệ: giữ streak, không tăng.
- Ngày nghỉ tiếp theo trong cùng tuần làm đứt chuỗi; lần hoạt động tiếp theo bắt đầu lại từ 1.
- Ngày hiện tại chưa kết thúc chỉ hiện cần luyện hôm nay, chưa coi là bỏ lỡ.
- Nghỉ Chủ nhật và thứ Hai có thể dùng một lượt bảo vệ ở mỗi tuần lịch nếu chuỗi còn hiệu lực.
- Ví dụ: thứ Hai luyện = 1; thứ Ba nghỉ được bảo vệ = 1; thứ Tư luyện = 2; thứ Năm nghỉ lần hai = 0; thứ Sáu luyện = 1.

Quy tắc bài nói/viết được tính streak ngay khi nộp hợp lệ vẫn là yêu cầu cho phiên bản có bài mở; V1 chưa có luồng nộp đó.

### BR-04 — Quyền nội dung và lớp

- Bài công khai: khách/học sinh xem được. Bài riêng: chỉ giáo viên và thành viên đã duyệt của lớp được xem.
- Thành viên chờ duyệt chưa được xem bài riêng.
- Rời/bị loại khỏi lớp mất quyền bài riêng; giữ lịch sử học/XP của chính mình.
- Các quy tắc thi đua đã đồng ý cho sau V1: thành viên chờ duyệt không dự thi; người rời/bị loại mất quyền thử thách của lớp; chỉ thành viên hiện được duyệt xuất hiện trong bảng hạng.
- Khi triển khai bảng hạng ở phiên bản sau, chỉ hiện tên hiển thị, điểm, thời gian và hạng; không công khai email/thông tin xác thực.
- Khi có thi đua, giáo viên duyệt tài khoản thực tế là biện pháp giảm smurf; sản phẩm không tuyên bố ngăn được mọi tài khoản phụ hoặc hỗ trợ bên ngoài.

### BR-05 — Xuất bản học liệu

- Bài có nháp, đã xuất bản và đã lưu trữ. Học sinh chỉ bắt đầu được nội dung đã xuất bản.
- Thiếu đáp án/giải thích hoặc audio bắt buộc thì không xuất bản hoạt động đó.
- Chỉnh sửa không thay kết quả/học liệu đã ghi nhận trong lượt cũ. Bài lưu trữ không mở lượt mới; lịch sử đã học vẫn xem lại trong phạm vi quyền còn hiệu lực.
- UI Việt/Anh không đồng nghĩa tự dịch nội dung: giáo viên cung cấp nghĩa/giải thích; giữ nguyên nội dung tiếng Trung khi đổi ngôn ngữ giao diện.

### BR-06 — Ghi nhận hoạt động

- Chỉ hiển thị đã lưu/hoàn thành khi dữ liệu được ghi nhận thành công.
- Tải lại hoặc đăng nhập thiết bị khác đọc được kết quả đã lưu.
- Khi lỗi, chỉ rõ phần đã lưu/chưa lưu và cho thử lại; không cộng trùng hoặc xóa nội dung chỉ vì gửi lại thất bại.

### BR-07 — Thử thách tuần (đã đồng ý, sau V1)

- Mỗi lớp có một thử thách tính hạng trong một tuần lịch; giáo viên đặt giờ mở/hết hạn trong tuần.
- Cùng bộ câu và thang điểm cho các thành viên; dùng câu chọn đáp án, không đưa game hoặc bài nói/viết vào điểm thi.
- Bộ câu thử thách được soạn riêng, chưa công bố đáp án trong bài luyện; không lấy nguyên câu đã có lời giải công khai.
- Một lượt duy nhất/học sinh/thử thách. Trước nộp có thể sửa lựa chọn, không hiện đúng/sai; chấm bộ câu trả lời cuối.
- Phải trả lời đủ các câu và được ghi nhận trước giờ hết hạn để nộp hợp lệ. Đúng thời điểm hết hạn đã không còn nhận nộp.
- Thời gian tính từ bắt đầu đến nộp được ghi nhận, bao gồm mất mạng. Tải lại/quay lại tiếp tục lượt đó, không đặt lại đồng hồ.
- Hết hạn chưa nộp hợp lệ: không có điểm/hạng/XP cho thử thách đó và không mở lượt thứ hai.
- Đề/luật giữ nguyên sau khi có người bắt đầu. Không thay đổi câu hoặc đáp án giữa các học sinh trong cùng kỳ.

### BR-08 — Công bố và xếp hạng (đã đồng ý, sau V1)

- Trước hạn: hiển thị trạng thái đã nộp và thời điểm công bố, chưa hiện điểm/hạng/đáp án.
- Sau hạn: công bố điểm, bảng hạng và đáp án/giải thích cho lớp.
- Điểm cao hơn đứng trước; cùng điểm thì thời gian ngắn hơn đứng trước.
- Bằng cả điểm/thời gian: đồng hạng kiểu 1, 1, 3. Ví dụ hai người cùng hạng 1, người tiếp theo hạng 3.
- Lượt luyện tập, XP và streak không ảnh hưởng thứ hạng; gửi lại lượt đã nộp không sửa thời gian hoàn thành.
- Luật thời gian/mất mạng và hạn nộp phải được học sinh thấy trước khi bắt đầu.

## 7. Tiêu chí nghiệm thu phát hành

Đây là điều kiện cần chứng minh khi sản phẩm được xây dựng, chưa phải kết quả kiểm thử.

### 7.1. Tiêu chí nghiệm thu V1 (Phương án B — Đã khóa)

| Mã | Kịch bản và kết quả bắt buộc |
| --- | --- |
| AC-01 | Đăng ký, email/username + mật khẩu, Google, liên kết, đăng xuất và khôi phục truy cập hoạt động thật; các phương thức đã liên kết đọc cùng lịch sử/XP/streak. |
| AC-02 | Mã lớp → chờ → được duyệt. Tài khoản chưa duyệt/lớp khác không xem bài riêng; học sinh không có quyền giáo viên. |
| AC-03 | Giáo viên soạn, tải/nghe audio, preview và xuất bản bài thật; nháp/thiếu nội dung bắt buộc chưa hiển thị cho học sinh. Chọn tự do các bài có quyền, không khóa tuần tự. |
| AC-04 | Bài từ vựng/đọc/nghe và game ghép cặp phản hồi ngay; điểm đúng theo BR-01, ví dụ 17/20 = 85. Sửa sau feedback không tăng điểm của lượt hiện tại. |
| AC-05 | Hai lượt hoàn thành thật đều nhận 10 XP; gửi lại/mở lại cùng lượt không nhận trùng. Bỏ dở/nộp lỗi không nhận thưởng. |
| AC-06 | Streak đúng ngày Việt Nam, nhiều lượt/ngày, một ngày bảo vệ/tuần, ngày nghỉ thứ hai và ranh giới Chủ nhật/thứ Hai theo BR-03. |
| AC-09 | UI Việt/Anh, font, audio, form và game dùng được trên điện thoại/máy tính. Có phản hồi khi lỗi, điều khiển bàn phím/chạm, phân biệt đúng/sai bằng chữ/ký hiệu cùng màu. |
| AC-10 | Kết quả thật còn sau reload/đăng nhập thiết bị khác. Gửi lỗi/thử lại không báo thành công giả, không tạo lượt luyện hoặc thưởng trùng, không cho xem dữ liệu người khác. |

### 7.2. Tiêu chí nghiệm thu V2 (Weekly Challenge và Leaderboard trong lớp)

AC-07/08 được chính thức diễn đạt chi tiết từ BR-07 và BR-08 đã được đồng ý:

| Mã | Kịch bản và kết quả bắt buộc V2 |
| --- | --- |
| AC-07 | Thử thách tuần: Một thử thách/lớp/tuần Việt Nam (Asia/Ho_Chi_Minh). Đúng một lượt làm/học sinh/thử thách. Cho phép sửa câu trả lời trước khi nộp, không thấy đúng/sai hay giải thích. Đề/luật bị khóa bất biến ngay khi có học sinh đầu tiên bắt đầu. Bắt buộc trả lời đủ 100% câu hỏi và được server ghi nhận trước deadline; sau deadline server từ chối nộp mới. Nộp hợp lệ nhận ngay 10 XP và kích hoạt streak trong ngày; gửi lại/retry không cộng trùng XP. |
| AC-08 | Bảng xếp hạng trong lớp: Trước hạn hiển thị trạng thái đã nộp và hẹn giờ công bố, tuyệt đối không lộ điểm/hạng/đáp án. Đúng/sau hạn công bố điểm và bảng hạng cho cả lớp: xếp theo điểm chưa làm tròn giảm dần, thời gian tăng dần (tính từ bắt đầu đến lúc nộp được ghi nhận, kể cả mất mạng), đồng hạng kiểu 1, 1, 3. Chỉ thành viên hiện được duyệt của lớp xuất hiện trên bảng hạng; chỉ hiển thị tên hiển thị, điểm, thời gian và hạng; bảo mật tuyệt đối email/danh tính. |

V1 và V2 chỉ hoàn thành khi vòng học và thi đua được sử dụng với tài khoản, nội dung và kết quả lưu thật. Bằng chứng bằng màn hình mock hoặc state chỉ tồn tại trong một trình duyệt không đủ để nghiệm thu.

### 7.3. Dự thảo tiêu chí nghiệm thu V3

Các tiêu chí dưới đây đã có quyết định WHAT D01/02/03/04/05/08 và privacy/placement từ V3-P0-02; D06/D07 bản đầu đã khóa theo [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); **chưa PASS sản phẩm đầy đủ**, còn runtime/gates của các ticket triển khai. Không sửa AC-01 → AC-10 hay BR-01 → BR-08 của V1/V2. Truy vết fields/routes/roles/oracle tại [contract V3](./v3-contract.md).

| Mã | Kịch bản phải chứng minh | Quyết định phụ thuộc |
| --- | --- | --- |
| V3-AC-01 | Giáo viên soạn, preview, xuất bản đề nói/viết và rubric hợp lệ; nháp không lộ; sửa nội dung không làm đổi phiên bản bài đã nộp/chấm. | D01/D02/D05 |
| V3-AC-02 | Học sinh ghi âm hoặc upload, nghe lại và nộp bài nói; xử lý từ chối microphone, codec không hỗ trợ, gián đoạn và upload lỗi trên thiết bị thật. | D02/D06 |
| V3-AC-03 | Gõ chữ Hán/IME hoặc upload ảnh, xem lại và nộp bài viết trên điện thoại/máy tính; báo đúng phần đã lưu khi mất mạng. | D02/D06 |
| V3-AC-04 | Tải lại/resume giữ nháp đã lưu; conflict nhiều tab không ghi đè âm thầm; nộp/retry cùng operation không tạo bài hoặc ghi nhận trùng. Bản nộp bất biến theo chính sách đã duyệt. | D02/D03/D05 |
| V3-AC-05 | Giáo viên chấm đủ tiêu chí, server tính điểm thang 100 từ rubric hợp lệ, lưu phản hồi và lịch sử; pending không là 0; học sinh xem đúng bản được công bố. | D01/D04 |
| V3-AC-06 | Chủ bài và giáo viên quản lý lớp có quyền xem bản nộp; bạn cùng lớp, lớp khác, khách không truy cập bài/media qua API/grant/original/derived/thumbnail/Range. Sau leave/revoke, own submitted history/media/điểm công bố còn đọc được, đề/học liệu/nháp/write bị chặn; đổi role/teacher ownership và race quyền phải được kiểm. | D03/D04/D05/D07; history đã duyệt |
| V3-AC-07 | Valid submit đã commit ghi streak ngày Việt Nam ngay; lần nộp hợp lệ đầu mỗi bài giao × học sinh nhận đúng 10 XP. Retry/nộp lại/đổi version cùng bài/chấm lại/công bố không thưởng trùng. V1/V2 và Weekly Challenge/leaderboard giữ nguyên. | D02/D03/D08 đã duyệt |
| V3-AC-08 | QA thiết bị/browser thật, hiệu năng theo plan, index/backup/restore gồm tham chiếu và file, quota, rollback và giáo viên thực hành bàn giao đạt đầy đủ gate. | D06/D07; V2 chưa hoàn tất gate |

## 8. Đo giá trị V1

Sau khi có sản phẩm, theo dõi: số học sinh hoàn thành lượt học, tỷ lệ quay lại luyện, tỷ lệ hoàn thành so với bắt đầu, lỗi nghe/nộp/đăng nhập và kết quả tự chấm. Chỉ số tham gia thử thách được bổ sung khi có thi đua ở phiên bản sau.

Chưa có baseline để cam kết một tỷ lệ tăng trưởng hay hiệu quả học tập. Việc đo không yêu cầu xây dashboard phân tích trong V1.

## 9. Xác nhận khóa và quản lý thay đổi

Người dùng đã xác nhận ngày 2026-09-29:

| Quyết định | Nội dung xác nhận | Trạng thái |
| --- | --- | --- |
| Phạm vi phát hành | B: hoãn Weekly Challenge + Leaderboard sang phiên bản sau; giữ các phần còn lại của V1 thu gọn. | LOCKED. |
| Quy tắc nghiệp vụ | Đồng ý BR-01 → BR-08. BR-01 → BR-06 áp dụng theo phạm vi V1; quy tắc thi đua và BR-07/08 được giữ cho sau V1. | Đã xác nhận. |

Không còn câu hỏi mở về phạm vi phát hành và bộ Business Rules của V1. Đồng ý BR-07/08 không đưa FR-11 hoặc AC-07/08 trở lại phạm vi V1.

Locked nghĩa là phạm vi và hành vi V1 đã xác định đủ để lập kế hoạch/tiêu chí kiểm tra. Không cần chọn tên bảng, API, nhà cung cấp, thư viện hoặc thứ tự code để khóa PRD; những quyết định đó thuộc plan.md. Giáo viên cung cấp nội dung/audio mẫu là đầu vào triển khai, không phải lý do để giữ mơ hồ phạm vi sản phẩm.

Sau khi khóa, thay đổi tính năng hoặc quy tắc cần cập nhật phiên bản/phạm vi và tiêu chí nghiệm thu. Không tự đưa backlog vào V1.

## 10. Thay đổi so với PRD 1.0 và đối chiếu research

- Bỏ giả định mọi tính năng trong research đều phải phát hành ở V1.
- V1 đã khóa theo B: nghe/đọc, bài tự chấm, một game, điểm/XP/streak và lớp/học liệu; bốn kỹ năng đầy đủ vẫn là mục tiêu sản phẩm sau V1.
- Hoãn Weekly Challenge/Leaderboard, OTP, hai game, chế độ giới hạn, bài nói/viết, TTS và import.
- Chuyển mô hình dữ liệu, schema import, dịch vụ, lưu trữ và thứ tự triển khai sang plan.md.
- Thay nhóm D-xx/O-xx của bản cũ bằng bộ BR-01 → BR-08 đã được đồng ý và biên bản khóa tại mục 9.
- Quy tắc thử thách nộp hợp lệ nhận XP/streak đã được đồng ý cho phiên bản có thử thách; không áp dụng ở V1.

Research vẫn giữ các lựa chọn gốc, gồm 33A (luyện lại nhận XP), R1-B (thi tuần trong lớp), 34B (hòa điểm xét thời gian), 30A (tuần/ngày Việt Nam) và yêu cầu miễn phí cho học sinh. Quyết định B trong PRD xác định lịch phát hành mới: R1-B/34B giữ cho sau V1, không sửa lịch sử hỏi đáp trong research.


**Cập nhật D06/D072026-10-05:** User nói “tự chọn”/“Giao bạn chọn cấu hình ban đầu” cho V3-P1-01; [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md) khóa policy bản đầu theo ủy quyền. Các note chờ D06/D07 ở trên là lịch sử trước quyết định này; P0 readiness implementation được chấp nhận theo waiver+policy, không full acceptance/runtime hoặc release. BR/AC V1/V2 không đổi.

**Tầng dữ liệu V3-P1-01:** schema/version/index/migration đã triển khai, kiểm Atlas và rollback tại [evidence V3-P1-01](./validation/V3-P1-01-progress.md). FR-06/07/08 và V3-AC sản phẩm chưa được nghiệm thu từ kết quả tầng dữ liệu này.
