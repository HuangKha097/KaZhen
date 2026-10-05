# Research — Nền tảng học và luyện tập tiếng Trung

Trạng thái: Hoàn tất giai đoạn research yêu cầu và khả thi; sẵn sàng làm đầu vào cho PRD.
Ngày tổng hợp: 2026-09-29.

Tài liệu ghi nhận quyết định từ các vòng hỏi đáp, kết quả kiểm tra tài liệu chính thức và những chi tiết cần thiết kế trong PRD. Hoàn tất research không có nghĩa ứng dụng đã được lập trình, tích hợp hay kiểm thử. Công nghệ ngoài Next.js/Tailwind CSS còn là đề xuất.

Hình “Workflow for AI Coding.png” cung cấp ngữ cảnh về các giai đoạn. Yêu cầu hiện tại là hoàn thành research.md; những bước Prototype, PRD, Kanban, Implementation và QA trong hình không phải lệnh thực hiện ở giai đoạn này.

## 1. Mục tiêu, người học và phạm vi

Xây dựng nền tảng học và luyện tập tiếng Trung thực tế cho học sinh của một giáo viên. Trải nghiệm chính là chọn bài, học, làm bài tập và chơi game; các chức năng soạn bài, duyệt lớp và chấm bài phục vụ trải nghiệm đó.

| Nội dung | Quyết định đã chốt |
| --- | --- |
| Ngôn ngữ học | Chỉ tiếng Trung phổ thông, chữ giản thể và pinyin. |
| Người học | Người từ 18 tuổi trở lên, bắt đầu từ số 0. |
| Nội dung | Bài học/chủ đề riêng của giáo viên; không bắt buộc theo HSK. |
| Phạm vi giáo viên | Một giáo viên, có thể phụ trách nhiều lớp. |
| Quy mô ban đầu | 51–200 học sinh tổng cộng; chưa phải cam kết tải đồng thời. |
| Truy cập bài | Tự chọn bài đã xuất bản trong phạm vi được quyền xem; không mở khóa tuần tự. |
| Giá sử dụng | Miễn phí cho học sinh; ưu tiên hạ tầng miễn phí. |
| Thiết bị | Điện thoại và máy tính được ưu tiên ngang nhau. |
| Giao diện | Cho chọn tiếng Việt hoặc tiếng Anh; xanh lá chủ đạo, góc/viền bo tròn, font Poppins. |
| Công nghệ yêu cầu | Next.js và Tailwind CSS. |

## 2. Trải nghiệm học và game

### 2.1. Bốn kỹ năng

| Kỹ năng | Hành vi đã chốt |
| --- | --- |
| Nghe | Audio mẫu và câu có đáp án cố định; luyện nghe qua game chọn từ/câu đúng. |
| Đọc | Nội dung/câu hỏi đọc hiểu và từ vựng; có bài tự động chấm. |
| Nói | Ghi âm bài nói để nộp; giáo viên chấm theo tiêu chí, có điểm tổng và nhận xét. |
| Viết | Gõ chữ Hán trực tiếp hoặc gửi ảnh viết tay; giáo viên chấm theo tiêu chí, có điểm tổng và nhận xét. |

Câu luyện tập có đáp án cố định hiện đáp án và giải thích ngay sau mỗi câu. Nói/viết mở có phản hồi từ giáo viên sau khi chấm. Dạng câu hỏi chi tiết, tiêu chí/trọng số rubric và cách nộp lại thuộc PRD.

### 2.2. Ba game

- Ghép chữ Hán với nghĩa hoặc pinyin.
- Nghe audio và chọn từ/câu đúng.
- Sắp xếp từ thành câu đúng.

Mỗi game có chế độ thoải mái và chế độ thử thách. Chế độ thoải mái không đếm ngược/không giới hạn số lần sai; chế độ thử thách có đếm ngược và giới hạn số lần sai. Thông số cụ thể cần thiết kế. Kết quả game tự chọn không cộng vào bảng hạng tuần.

### 2.3. Audio mẫu và học liệu

Hỗ trợ giáo viên ghi âm/tải audio lên và tạo audio từ văn bản bằng TTS. Giáo viên nghe duyệt trước khi xuất bản. TTS dùng để tạo học liệu, không đồng nghĩa ứng dụng có AI chấm phát âm, nhận dạng chữ viết hoặc tự chấm bài mở.

Giao diện Việt/Anh đã được chốt; cách cung cấp bản dịch nghĩa/giải thích trong từng bài học cần thiết kế. Không mặc định dịch tự động toàn bộ học liệu.

## 3. Điểm bài làm, XP và xếp hạng

Ba đại lượng có mục đích riêng:

| Đại lượng | Quy tắc đã chốt |
| --- | --- |
| Điểm bài làm | Thang 100. Mỗi câu tự động chấm có trọng số bằng nhau. Bài nói/viết có điểm tổng từ rubric giáo viên. |
| XP cá nhân | Mỗi lượt luyện tập hoàn thành đều được cộng XP, gồm lượt làm lại. Không giới hạn một lần/ngày theo lựa chọn 33A. |
| Điểm xếp hạng | Chỉ lấy từ thử thách chung hằng tuần trong lớp; không lấy tổng XP hay tổng điểm luyện tập tự chọn. |

Đề xuất công thức cho bài gồm n câu tự chấm, n > 0:

`Điểm bài = 100 × số câu đúng / tổng số câu`

Ví dụ: đúng 17/20 câu tương ứng 85/100. Công thức cụ thể cho điểm từng phần trong game, quy tắc làm tròn và mức XP mỗi lượt cần chốt trong PRD. Không dùng công thức tỷ lệ câu đúng cho bài nói/viết mở; bài chưa chấm phải có trạng thái chờ chấm.

33A cho phép học sinh tích lũy nhiều XP từ việc luyện lại. Vì vậy XP thể hiện hoạt động luyện tập, không được trình bày như chứng nhận trình độ và không tác động thứ hạng tuần. Nộp lại cùng một lượt do lỗi mạng phải được phân biệt với một lượt luyện tập mới để tránh cộng XP hai lần ngoài ý muốn.

### 3.1. Thử thách tuần

- Chỉ xếp hạng học sinh trong cùng lớp đã được giáo viên duyệt.
- Cùng phạm vi kiến thức và thang điểm cho lớp trong kỳ thử thách.
- Mỗi học sinh có một lượt tính hạng cho mỗi thử thách tuần.
- Chỉ gồm câu có đáp án cố định về từ vựng, đọc và nghe; tự động chấm.
- Đáp án và giải thích được công bố sau khi hết hạn thử thách cho cả lớp.
- Xếp điểm cao hơn trước; nếu hòa điểm, người hoàn thành nhanh hơn xếp trên (34B).

Chính sách đo thời gian, mất kết nối, tiếp tục lượt đang làm và trường hợp bằng cả điểm lẫn thời gian cần chốt trong PRD. Việc hoàn thành nhanh chỉ là tiêu chí phụ sau điểm số.

### 3.2. Lo ngại smurf/farm điểm

Người dùng đã nêu rủi ro người giỏi dùng tài khoản mới và cày bài dễ để chiếm bảng hạng. Quyết định thay thế bảng hạng chung là thử thách tuần trong lớp (R1-B), tách khỏi XP cá nhân và có một lượt tính hạng.

Mô hình này giảm cơ hội farm điểm luyện tập vào bảng hạng; không chứng minh đã loại bỏ việc tạo tài khoản phụ, chia sẻ đáp án hay nhận trợ giúp bên ngoài. Giáo viên cần xác nhận tài khoản học sinh; thiết kế đề và xử lý thời gian cần được kiểm thử.

## 4. Streak

- Hoàn thành ít nhất một bài tập hoặc một lượt game trong ngày để duy trì streak.
- Ngày được tính theo Asia/Ho_Chi_Minh, chuyển ngày lúc 00:00; tuần từ thứ Hai đến Chủ nhật.
- Tự động bảo vệ tối đa một ngày nghỉ mỗi tuần; ngày được bảo vệ giữ chuỗi nhưng không tăng số ngày streak.
- Bài nói/viết nộp hợp lệ và lưu thành công được tính hoạt động ngày ngay, không cần chờ giáo viên chấm.
- Số lượt luyện tập trong cùng ngày không làm tăng streak nhiều lần.

PRD cần nêu thuật toán khởi tạo/reset streak, xử lý ngày nghỉ vượt lượt bảo vệ, ranh giới hai tuần và điều kiện bài nộp hợp lệ. Không coi chỉ nhấn nút nộp hoặc file chưa lưu thành công là hoạt động hoàn thành.

## 5. Tài khoản, lớp và quyền truy cập

- Email hoặc username có thể đăng nhập bằng mật khẩu hoặc OTP gửi tới email đã liên kết.
- Có thêm đăng nhập Google.
- Các phương thức đăng nhập phải quy về hồ sơ học sinh để tránh tạo nhiều suất dự thi ngoài ý muốn; cơ chế liên kết cần thiết kế.
- Học sinh nhập mã lớp, giáo viên duyệt trước khi được tham gia thi đua.
- Giáo viên chọn bài công khai cho mọi người xem hoặc bài riêng cho từng lớp.
- Học sinh tự chọn bài trong phạm vi được quyền xem.

Đề xuất triển khai: bài nói/viết, ghi âm và ảnh bài nộp chỉ chủ sở hữu và giáo viên được xem; quyền đọc/chấm/nộp/cấp URL file phải kiểm tra trên server. Quyền xem bài riêng trước khi duyệt lớp, hồ sơ hiện trên bảng hạng, đổi/rời lớp và khôi phục tài khoản được thiết kế trong PRD.

## 6. Công việc của giáo viên

- Soạn bài và câu hỏi trực tiếp trên website.
- Nhập Excel/CSV theo mẫu quy định.
- Cung cấp/duyệt audio mẫu, kể cả audio TTS.
- Chọn phạm vi công khai hoặc riêng theo lớp của học liệu.
- Duyệt học sinh vào lớp và xác nhận tài khoản tham gia thi đua.
- Tạo thử thách tuần với phạm vi/thang điểm chung.
- Chấm nói/viết theo tiêu chí; tính điểm tổng và gửi nhận xét.

Đề xuất hành trình nội dung để thiết kế trong PRD: soạn hoặc nhập → kiểm tra dữ liệu/học liệu → xem trước → xuất bản. Trạng thái nháp/xuất bản, mẫu import, cách liên kết media và xử lý phiên bản bài đã có lượt làm chưa được chốt.

Một giáo viên với 51–200 học sinh cần cân nhắc số bài nói/viết được giao và khối lượng chấm; chưa có cam kết chấm tức thời.

## 7. Định hướng UI và kiến trúc đề xuất

Yêu cầu UI đã chốt: quen thuộc, xanh lá chủ đạo, bo tròn, Poppins, giao diện Việt/Anh, ưu tiên điện thoại/máy tính ngang nhau. Trọng tâm là bài học, bài tập và game.

Các đề xuất kỹ thuật dưới đây chưa phải lựa chọn công nghệ được người dùng xác nhận:

| Thành phần | Đề xuất |
| --- | --- |
| Ứng dụng | Next.js App Router, Tailwind CSS; các chức năng xử lý dữ liệu trên server của ứng dụng. |
| Cơ sở dữ liệu | PostgreSQL cho tài khoản, lớp, membership, bài, lượt làm, điểm và lịch sử hoạt động. |
| Xác thực | Better Auth với username/mật khẩu, OTP email và Google; xử lý thêm username → email cho OTP. |
| Media | Object storage; Supabase Storage là ứng viên, lưu riêng bài nộp và học liệu riêng theo lớp. |
| Email | Dịch vụ gửi email OTP/xác minh/khôi phục; Resend là ứng viên cần kiểm tra hạn mức và cấu hình gửi. |
| TTS | Google Cloud Text-to-Speech là ứng viên cần thử giọng và kiểm tra billing/hạn mức. |
| Hosting | Netlify là ứng viên; kiểm tra hỗ trợ, credits và tích hợp trước khi chọn. |
| Font chữ Hán | Giữ Poppins cho glyph hỗ trợ, bổ sung Noto Sans SC hoặc font phù hợp; kiểm tra dấu tiếng Việt/pinyin và hiển thị chữ Hán. |

Đề xuất luồng lưu dữ liệu: client gửi câu trả lời/bài nộp → server kiểm tra session, quyền và dữ liệu → lưu lượt làm/media thành công → chấm hoặc ghi chờ chấm → cập nhật điểm/XP/streak. Không lấy điểm hay thời gian do client tự báo làm dữ liệu có thẩm quyền cho bảng hạng.

Các đề xuất này được hỗ trợ ở mức tài liệu trong mục 8. Chưa có cài đặt, cấu hình dịch vụ, prototype, kiểm thử trình duyệt, đo tải hoặc deployment.

## 8. Nghiên cứu khả thi và nguồn sơ cấp

### Font hiển thị chữ Hán — kiểm tra ngày 2026-09-29

- Metadata chính thức của Google Fonts liệt kê các subset của Poppins là Devanagari, Latin, Latin Extended và menu; không có subset tiếng Trung. Vì vậy không dùng riêng Poppins để hiển thị chữ Hán.
- Metadata Noto Sans SC có subset Chinese Simplified và Vietnamese. Đây là một ứng viên font bổ sung phù hợp với lựa chọn chữ giản thể ở câu 9A; font cụ thể chưa được chốt và không thay thế yêu cầu Poppins.
- Poppins cũng không được liệt kê subset Vietnamese trong metadata này. Cần kiểm tra đủ dấu tiếng Việt và pinyin có dấu thanh khi triển khai, rồi dùng font bổ sung cho glyph thiếu nếu cần.
- Định hướng kỹ thuật để thảo luận: giữ Poppins cho phần chữ mà font hỗ trợ, bổ sung font cho chữ Hán giản thể và glyph thiếu. Font cụ thể cần kiểm tra trực quan trong trình duyệt.

Nguồn sơ cấp:

- [Google Fonts — Poppins metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/METADATA.pb).
- [Google Fonts — Noto Sans SC metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/METADATA.pb).

### Khả thi đăng nhập — kiểm tra tài liệu chính thức ngày 2026-09-29

- Better Auth có hướng dẫn tích hợp Next.js, plugin username/mật khẩu, plugin OTP email và provider Google. Đây là một ứng viên đáp ứng các phương thức ở 22C, chưa phải lựa chọn thư viện đã được người dùng chốt. [Next.js integration](https://better-auth.com/docs/integrations/next), [Username](https://better-auth.com/docs/plugins/username), [Email OTP](https://better-auth.com/docs/plugins/email-otp), [Google](https://better-auth.com/docs/authentication/google).
- Điểm cần xử lý riêng: endpoint OTP nhận email, không nhận username. Suy luận triển khai: server tra email đã xác minh của username rồi gọi luồng OTP; không trả email đầy đủ ra client, dùng thông báo chung và giới hạn yêu cầu gửi mã. Phần ánh xạ này là mã của ứng dụng cần thiết kế/kiểm thử, không phải tính năng username-OTP được tài liệu xác nhận sẵn. [Email OTP API](https://better-auth.com/docs/plugins/email-otp).
- Plugin OTP yêu cầu hàm gửi email do ứng dụng cung cấp; cần dịch vụ email, cấu hình gửi và thử nghiệm nhận mã thực tế. Google cần OAuth client và callback đúng domain. Có tài liệu không chứng minh đã gửi email hoặc đăng nhập Google thành công. [Email OTP](https://better-auth.com/docs/plugins/email-otp), [Google](https://better-auth.com/docs/authentication/google).
- Quyền giáo viên/học sinh và membership lớp phải được kiểm tra trên server khi đọc học liệu riêng, chấm bài, nộp thử thách và cấp quyền xem file. Chuyển hướng hoặc ẩn nút trên giao diện không thay thế kiểm tra quyền. [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication).

### Ghi âm và lưu bài nộp — kiểm tra tài liệu chính thức ngày 2026-09-29

- Ghi âm trên web dùng microphone qua getUserMedia, cần sự cho phép của người dùng và secure context; triển khai thật dùng HTTPS. [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
- MediaRecorder.isTypeSupported kiểm tra MIME hỗ trợ; không mặc định mọi trình duyệt ghi cùng định dạng. Cần chọn định dạng theo khả năng thiết bị và kiểm tra thu, nghe lại, gửi và giáo viên phát được audio trên điện thoại/máy tính. API trả hỗ trợ không bảo đảm ghi thành công trong mọi điều kiện. [MDN MediaRecorder.isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static).
- Supabase Storage có bucket private và signed URL hết hạn. Đây là một ứng viên lưu audio/ảnh bài nộp và media riêng theo lớp; file trong bucket public có thể được tải bởi người có URL. [Supabase Storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals).
- Đề xuất thiết kế: bài nộp mặc định private, chỉ học sinh sở hữu và giáo viên được phép xem. Kiểm tra quyền trước khi cấp URL; không đưa khóa bí mật storage cho trình duyệt. Nếu dùng Better Auth với Supabase Storage, cần lớp server kiểm tra session/quyền của Better Auth; không mặc định session này là JWT của Supabase Auth. Khóa dịch vụ có quyền cao phải ở server. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).
- Giới hạn thời lượng ghi âm, kích thước ảnh/audio, thời gian lưu và xử lý mất mạng là chi tiết thiết kế còn mở; không thể suy ra mức sử dụng chỉ từ tổng số 51–200 học sinh.

### Hướng kiến trúc đề xuất — chưa chốt công nghệ ngoài Next.js/Tailwind CSS

- Ứng viên: ứng dụng Next.js App Router với Tailwind CSS; các chức năng server cho bài học, bài nộp và điểm; PostgreSQL lưu dữ liệu quan hệ; Better Auth cho xác thực; object storage cho media và dịch vụ email cho OTP.
- PostgreSQL phù hợp về mô hình quan hệ lớp/membership/bài/attempt/điểm theo phân tích thiết kế của ứng dụng. Better Auth có adapter PostgreSQL; Supabase cung cấp PostgreSQL được quản lý và là một ứng viên hạ tầng, không bắt buộc dùng Supabase Auth. [Better Auth PostgreSQL](https://better-auth.com/docs/adapters/postgresql), [Supabase Database](https://supabase.com/docs/guides/database/overview).
- Đề xuất lưu điểm/streak/attempt trên server, ràng buộc một lượt thi tính hạng mỗi học sinh/thử thách và xử lý nộp lại do lỗi mạng theo cùng attempt. Đây là yêu cầu triển khai cần kiểm thử, không phải khả năng đã chạy được của sản phẩm.
- Bản research chỉ xác minh tài liệu của các thành phần; chưa cài thư viện, tạo database, cấu hình OAuth/email, tải file, đo tải hoặc triển khai. Hướng ngân sách đã rõ: miễn phí cho học sinh, ưu tiên hạ tầng miễn phí. Phương án hosting cụ thể vẫn là đề xuất.

### TTS và hạn mức hạ tầng — kiểm tra nguồn chính thức ngày 2026-09-29

| Thành phần / ứng viên | Thông tin xác minh | Hệ quả cho sản phẩm |
| --- | --- | --- |
| Google Cloud Text-to-Speech | Có giọng Mandarin Chinese mã cmn-CN; Standard/WaveNet có hạn mức miễn phí 4 triệu ký tự/tháng tại thời điểm kiểm tra. Phải bật billing; vượt hạn mức có thể bị tính phí. | Ứng viên TTS, không phải dịch vụ đã được chọn/kích hoạt. Không đồng nhất hạn mức miễn phí với không cần tài khoản billing. |
| Supabase Free | 500 MB database, 1 GB file storage, hạn mức egress; có thể tạm dừng sau một tuần không hoạt động. | Tổng số học sinh không đủ để kết luận audio/ảnh nằm trong hạn mức. Cần đo kích thước file, số lượt nộp, tải và thời gian lưu. |
| Resend Free | 3.000 email/tháng và 100 email/ngày. | OTP, xác minh email và khôi phục tài khoản dùng chung ngân sách gửi; 200 học sinh không thể đều nhận một email cùng ngày qua hạn mức này. Cần phương án thông báo hết hạn mức và Google/mật khẩu đã được chọn. |
| Netlify Free | 300 credits/tháng; tính credits cho deploy, compute, bandwidth và request. Có tài liệu hỗ trợ Next.js App Router, Server Actions và Route Handlers. | Một ứng viên hosting. Cần kiểm tra tích hợp thực tế và theo dõi credits, không cam kết đáp ứng toàn bộ lưu lượng ở gói miễn phí. |
| Vercel Hobby | Giới hạn personal/non-commercial theo tài liệu gói. | Không tự suy ra website không thu tiền học sinh thì đủ điều kiện dùng Hobby, vì bối cảnh lớp học của giáo viên chưa xác định tính chất thương mại. Chưa chọn hosting. |

Nguồn sơ cấp:

- [Google Cloud TTS — giọng hỗ trợ](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types), [giá và hạn mức](https://cloud.google.com/text-to-speech/pricing).
- [Supabase Pricing](https://supabase.com/pricing).
- [Resend Pricing](https://resend.com/pricing).
- [Netlify Pricing](https://www.netlify.com/pricing/), [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/).
- [Vercel Hobby](https://vercel.com/docs/plans/hobby).

Đề xuất để giữ chi phí thấp:

- Tạo TTS khi giáo viên soạn/sửa bài, nghe duyệt rồi lưu audio dùng lại; không gọi tạo giọng mới mỗi lần học sinh bấm nghe. Chỉ tạo lại khi văn bản/cấu hình giọng thay đổi.
- Nén ảnh bài viết, giới hạn thời lượng/kích thước audio và cấp quyền tải trực tiếp từ object storage sau kiểm tra quyền. Không bỏ kiểm tra quyền để tiết kiệm request.
- Hiển thị lỗi/hạn mức rõ ràng; không báo đã nộp khi file/record chưa được lưu. Khi TTS hết hạn mức, có luồng giáo viên tải audio đã được hỗ trợ ở 27C.
- Ưu tiên gói miễn phí, theo dõi hạn mức và không tự bật tính phí vượt mức. Nếu một tính năng cần billing hoặc nâng cấp, phải xác định lựa chọn vận hành trước khi kích hoạt, không coi ưu tiên miễn phí là chấp thuận mua dịch vụ.
- Giá/hạn mức có thể thay đổi; kiểm tra lại khi chọn dịch vụ và trước khi triển khai. Chưa có ước lượng tải hoặc xác nhận hệ thống vận hành hoàn toàn miễn phí.

### Phân tích rủi ro xếp hạng — lập luận thiết kế, chưa kiểm nghiệm

- Farm điểm: cộng điểm theo mọi lượt làm hoặc tổng nhiều bài tự chọn có thể ưu tiên số lượt/số bài dễ hơn chất lượng học. Ví dụ một người làm nhiều bài dễ có thể vượt người làm ít bài khó chỉ vì tổng điểm lớn hơn.
- Smurf: người có nền tảng tạo tài khoản mới hoặc vào nhóm mới bắt đầu có thể chiếm ưu thế. Đổi chu kỳ bảng xếp hạng hoặc giới hạn điểm hằng ngày không xác định được trình độ hay danh tính.
- Chia theo lớp tự nó không đủ chống farm; vẫn cần nội dung so sánh được và giới hạn số kết quả tính hạng.
- Đề xuất giảm farm: thử thách có cùng phạm vi đánh giá, cùng thang điểm, giới hạn một lượt tính hạng mỗi kỳ; XP từ luyện tập tự chọn không cộng vào điểm thi đua.
- Đề xuất giảm tài khoản phụ: giáo viên xác nhận một tài khoản tham gia xếp hạng cho mỗi học sinh trong danh sách lớp. Email/Google đăng nhập không tự bảo đảm một người chỉ có một tài khoản.
- Mỗi lớp cần danh sách tài khoản học sinh được giáo viên xác nhận; chưa có cách tự động bảo đảm một người chỉ sở hữu một tài khoản.
- Vẫn còn rủi ro chia sẻ đáp án và xem đề bằng tài khoản khác. Cần thiết kế ngân hàng câu hỏi và đề có độ khó tương đương. Thời điểm công bố đáp án đã chốt tại 17B: sau hạn thử thách cho cả lớp.
- Yêu cầu 8A về giải thích ngay sau mỗi câu luyện tập đã chốt. Thử thách tính hạng dùng ngoại lệ đã được người dùng chọn tại 17B, không áp dụng ngoại lệ này cho luyện tập thường.
- Nói/viết chấm tay không tham gia bảng hạng tuần theo lựa chọn 16A; đánh giá hai kỹ năng này phục vụ luyện tập cá nhân.

Các đề xuất trên giảm một số cơ hội lạm dụng, không chứng minh đã loại bỏ hoàn toàn smurf/gian lận. Chưa có triển khai hoặc thử nghiệm thực tế.

## 9. Chi tiết chuyển sang PRD

Các mục sau là công việc thiết kế còn mở, không phải câu trả lời bị bỏ sót trong vòng research:

| Chủ đề | Cần xác định trong PRD |
| --- | --- |
| Nội dung bài học | Cấu trúc bài/chủ đề, pinyin/gợi ý, mục tiêu từng bài, bản dịch nghĩa/giải thích và luồng nháp/xuất bản. |
| Import | Mẫu Excel/CSV, trường bắt buộc, đáp án, giải thích, tham chiếu audio/ảnh, kiểm tra lỗi và cập nhật phiên bản bài. |
| Chấm tự động | Đơn vị câu hỏi trong ba game, đáp án chấp nhận, điểm từng phần/bỏ trống, làm tròn, xử lý bài không có câu tự chấm. |
| XP | Mức XP cho mỗi loại lượt hoàn thành, điều kiện hoàn thành, bài mở chờ chấm, phiên bản bài và chống cộng lặp cùng attempt. Giữ nguyên 33A: lượt luyện lại thật vẫn nhận XP. |
| Chấm nói/viết | Rubric/tiêu chí, trọng số, thang điểm, nhận xét, nộp lại và trạng thái chờ chấm. |
| Game | Đếm ngược/số lần sai ở chế độ thử thách, cách kết thúc lượt và hành vi khi đổi chế độ. |
| Thử thách tuần | Giờ mở/hết hạn, đề/ngân hàng câu hỏi, bảo vệ đáp án trước hạn, lưu bản đề theo attempt và hiển thị bảng hạng. |
| Thời gian thi | Mốc thời gian từ server, mất mạng, tiếp tục attempt, hạn nộp và hòa cả điểm lẫn thời gian; không tạo lượt tính hạng mới khi retry. |
| Streak | Khởi tạo/reset, bảo vệ một ngày mỗi tuần, ranh giới tuần và bài nộp hợp lệ theo 31A. |
| Tài khoản/lớp | Đăng ký, username/email xác minh, liên kết Google/mật khẩu/OTP, khôi phục, duyệt một tài khoản mỗi học sinh, rời/chuyển lớp. |
| Media | Định dạng/thời lượng audio, kích thước/số ảnh, nghe lại, quyền truy cập, thời gian lưu/xóa và retry khi mất mạng. |
| Vận hành | Chọn dịch vụ, tài khoản OAuth/email/TTS, domain, hạn mức, phương án khi hết quota, sao lưu và đo tải đồng thời. Không coi ưu tiên miễn phí là cam kết không phát sinh chi phí. |

Các trường hợp cần kiểm tra khi triển khai:

- Chọn bài đúng quyền; học sinh lớp khác không xem học liệu/bài nộp riêng.
- Đăng nhập mật khẩu, OTP email/username và Google quy về đúng hồ sơ; xử lý gửi mã lỗi/hết hạn/hết quota.
- Ghi âm, nghe lại, nộp và giáo viên phát được audio trên điện thoại/máy tính; từ chối microphone hoặc lỗi tải phải có phản hồi rõ.
- Nộp bài viết gõ/ảnh, chấm rubric, nhận xét và lưu trạng thái; không báo nộp thành công khi chưa lưu đủ dữ liệu.
- Điểm tự chấm đúng, XP được cộng cho từng lượt hoàn thành thật và không bị cộng hai lần do retry.
- Streak đúng giờ Việt Nam, một hoạt động/ngày, bài chờ chấm và bảo vệ tối đa một ngày mỗi tuần.
- Thử thách chỉ một lượt tính hạng, chưa lộ đáp án trước hạn; hòa điểm xếp theo thời gian và xử lý mất mạng theo chính sách đã thiết kế.

Đây là danh sách đầu vào cho PRD/QA, không phải báo cáo kiểm thử đã chạy.

## 10. Bảng đối chiếu quyết định

Bảng dưới đây giữ mã câu hỏi để kiểm tra lại lựa chọn. Câu 11 và phương án xếp hạng theo tổng điểm luyện tập đã được thay bằng R1-B; câu 14 được giải quyết bằng phạm vi trong lớp. Không lấy các phương án cũ hoặc gợi ý của trợ lý làm yêu cầu.

| Câu | Lựa chọn | Quyết định |
| --- | --- | --- |
| 1 | A | Chỉ học tiếng Trung. |
| 2 | A | Ưu tiên người mới bắt đầu từ số 0. |
| 3 | B | Nội dung theo bài học và chủ đề riêng của giáo viên. |
| 4 | C | Giao diện cho chọn tiếng Việt hoặc tiếng Anh. |
| 5 | B | Tự chọn mọi bài học/chủ đề đã xuất bản. |
| 6 | C | Luyện bốn kỹ năng; có ghi âm và bài viết/gõ câu để giáo viên chấm. |
| 7 | A+B+C | Có đủ ba game ghép cặp, nghe chọn đáp án và sắp xếp câu. |
| 8 | A | Hiện đáp án và giải thích ngay sau mỗi câu có đáp án cố định. |
| 9 | A | Tiếng Trung phổ thông, chữ giản thể và pinyin. |
| 10 | C | Có điểm bài làm theo thang 100 và XP cá nhân, hiển thị riêng. |
| R1 | B | Xếp hạng trong lớp bằng thử thách chung hằng tuần; cùng phạm vi/thang điểm và một lượt tính hạng cho mỗi học sinh. |
| 12 | A | Hoàn thành ít nhất một bài tập hoặc một lượt game mỗi ngày để giữ streak. |
| 13 | B | Tự động bảo vệ tối đa một ngày nghỉ mỗi tuần; ngày nghỉ được bảo vệ không tăng streak. |
| 15 | B | Nhập mã lớp, giáo viên duyệt trước khi tham gia thi đua. |
| 16 | A | Thử thách tuần chỉ có từ vựng, đọc và nghe với đáp án cố định; tự động chấm. |
| 17 | B | Hiện đáp án/giải thích thử thách sau khi hết hạn cho cả lớp. |
| 18 | C | Soạn trực tiếp trên website và nhập Excel/CSV theo mẫu. |
| 19 | C | Giáo viên chấm nói/viết theo tiêu chí, có điểm tổng và nhận xét. |
| 20 | A | Phiên bản đầu phục vụ một giáo viên, có thể có nhiều lớp. |
| 21 | C | Bài viết hỗ trợ gõ chữ Hán trực tiếp và gửi ảnh viết tay. |
| 22 | C | Email/username với mật khẩu hoặc OTP qua email liên kết; có Google. |
| 23 | C | Giáo viên chọn bài công khai hoặc bài riêng theo lớp. |
| 24 | C | Ưu tiên điện thoại và máy tính ngang nhau. |
| 25 | C | Người học chính từ 18 tuổi trở lên. |
| 26 | B | Quy mô dự kiến ban đầu 51–200 học sinh, không phải số đồng thời. |
| 27 | C | Audio giáo viên cung cấp và TTS, giáo viên duyệt trước khi xuất bản. |
| 28 | C | Game có chế độ thoải mái và chế độ thử thách. |
| 29 | Làm rõ / hướng A | Miễn phí cho học sinh; ưu tiên hạ tầng miễn phí. |
| 30 | A | Giờ Việt Nam, tuần thứ Hai–Chủ nhật. |
| 31 | A | Nộp bài nói/viết hợp lệ được tính streak ngay, không chờ điểm. |
| 32 | A | Mỗi câu tự động chấm có trọng số bằng nhau. |
| 33 | A | Mỗi lượt luyện tập hoàn thành đều nhận XP, gồm lượt làm lại. |
| 34 | B | Hòa điểm thử thách: người hoàn thành nhanh hơn xếp trên. |

Lý do đã được người dùng nêu: tránh smurf/farm điểm ở bảng hạng chung; ứng dụng miễn phí cho học sinh và ưu tiên hạ tầng miễn phí. Câu trả lời cuối theo thứ tự 32–34 là A A B. Không tự suy diễn lý do cho các lựa chọn còn lại.

## 11. Đối chiếu chuẩn bị V3 — 2026-10-05

Người dùng giao rà soát V2, cập nhật tài liệu, lập kế hoạch chi tiết V3 và push; xác nhận: “Nộp bài nói/viết có thể thao tác ghi âm trên web hoặc upload, giáo viên chấm theo rubric và phản hồi”. Lựa chọn 19C/21C/31A ở trên là nguồn cho rubric/nhận xét, chữ Hán/ảnh viết tay và streak ngay khi nộp hợp lệ; không chờ giáo viên chấm. Bài mở không dùng công thức tỷ lệ câu đúng, không tham gia Weekly Challenge tự chấm. Mức/timing XP, nộp lại, sửa điểm, deadline, giới hạn file và retention chưa được xác nhận.

Các ứng viên kỹ thuật trong research cũ là lịch sử, **không phải stack hiện tại**. [Plan](./plan.md) giữ Next.js/Tailwind + NestJS/Atlas/Clerk/Cloudinary/Resend/Vercel/Render. [PRD](./prd.md), [thiết kế đề xuất](./v3-design.md) và [board V3](./kanban-v3.md) phân biệt phạm vi được yêu cầu với quyết định V3-D01 → D08 còn mở; chưa có implementation hoặc kết quả QA V3.

Nguồn sơ cấp tra cứu cho kế hoạch, không chứng minh tương thích thiết bị của app:

- [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia): yêu cầu secure context và quyền microphone; từ chối/thiếu thiết bị/lỗi đọc cần phản hồi và fallback upload.
- [MDN MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), [isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static): khả năng MIME được báo hỗ trợ vẫn có thể ghi thất bại; cần spike ghi → nghe → upload → phát/seek trên máy thật.
- [Cloudinary upload parameters](https://cloudinary.com/documentation/upload_parameters): audio dùng resource type `video`; delivery `authenticated` bảo vệ original và derived. Kiểm chứng tier/quyền/Range và chống truy cập URL công khai trước chốt thiết kế.

V2 vẫn còn các gate QA/hiệu năng/production/bàn giao; người dùng chưa có thêm thiết bị hoặc 30 người thật. Lập kế hoạch V3 không miễn các gate này. Trạng thái tại [audit V2/V3](./validation/v2-audit-v3-preparation-2026-10-05.md).
