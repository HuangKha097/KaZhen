# Đặc tả đề xuất: làm mới giao diện V1

Ngày lập: 2026-10-02. Cập nhật **2026-10-03 — Mơ & Kem đã được người dùng chọn và giao triển khai**. Người dùng chấp nhận cách tổ chức dạng dashboard, sidebar desktop và điều hướng đáy mobile. [Design guidelines](./design-guidelines.md) là nguồn thị giác hiện hành, thay palette xanh/Poppins và ràng buộc sao chép bố cục Figma cũ. Tài liệu này vẫn là **đặc tả áp dụng và kế hoạch kiểm tra V1**; phần đã triển khai và kiểm tra local được ghi trong [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md). Không suy ra toàn bộ checklist bên dưới đã được nghiệm thu.

Bố cục luyện tập và các màn mascot sau đợt làm mới V1 được cập nhật trong [thiết kế hiện hành](./design-guidelines.md#reader-và-luyện-tập) và [kiểm thử ngày 2026-12-04](./validation/practice-pdf-2026-12-04.md).

## 1. Mục tiêu và ranh giới

Tăng chiều sâu thị giác, chuyển động có ý nghĩa và khả năng tìm thấy tác vụ chính trên giao diện V1 của học sinh, giáo viên và màn luyện tập. Giữ nguyên hành vi sản phẩm trong [PRD](./prd.md) §3.1, §4, FR-01–05/09–10/12–14, BR-01–06, AC-01–06/09–10; giữ kiến trúc và luồng `/practice` trong [plan](./plan.md) §2.2. Tài liệu này không sửa các yêu cầu đã khóa, API, quyền nội dung, logic chấm điểm, XP hoặc streak.

Phạm vi: shell và điều hướng, danh sách lớp/bài học, trình đọc bài, audio, trắc nghiệm, ghép cặp, kết quả/lịch sử, hồ sơ và trang xác thực Clerk, khu giáo viên soạn học liệu/quản lý lớp/audio. Tab **Thử thách tuần** đang cùng `TeacherHome` là V2: không thiết kế lại nội dung tab đó trong đợt V1. Không đưa leaderboard, bài mở, game mới, TTS hoặc nội dung Figma mẫu thành tính năng V1.

## 2. Bằng chứng hiện trạng

Đây là **snapshot đánh giá ngày 2026-10-02** từ mã và bằng chứng lưu trong repo, **chưa kiểm chứng giao diện live sau thay đổi `/practice` ngày đó**. Bảng dưới không mô tả trạng thái live sau quyết định Mơ & Kem. [Ảnh QA P5-02](./validation/P5-02-progress.md) có trước các thay đổi đó: ở ảnh mobile, header/menu và hero gần chiếm hết khung nhìn đầu, phần lớp học mới bắt đầu ở mép dưới. Không dùng ảnh này để kết luận màn luyện tập hiện tại đã hoặc chưa đạt thiết kế mới.

| Khu vực | Hiện trạng đã kiểm tra | Vấn đề UX cần xử lý trong bản cập nhật |
| --- | --- | --- |
| Shell và trang học sinh | `apps/web/app/learning-shell.tsx`: header hai tầng, menu mobile, hero + streak/XP, tiếp theo lớp, bài học, panel hồ sơ và ba panel thông tin bên cạnh. | Nội dung phụ tranh vị trí với chọn bài/bắt đầu học; trang dài, ưu tiên thị giác còn phẳng. Giữ skip link và trạng thái hồ sơ/language save hiện có. |
| Tokens và nút | `apps/web/app/globals.css`: xanh/bo tròn, một `--shadow-card`, `.primary`, `.secondary`, `.nav-link`, `.badge`; chủ yếu transition màu. | Chưa có tầng bề mặt, trạng thái hover/press/focus nhất quán hoặc ngữ pháp chuyển động. Không bỏ tương phản và outline `:focus-visible`. |
| Lớp và học liệu | `student-classes.tsx`, `student-lessons.tsx`, `teacher-classes.tsx`, `teacher-lessons.tsx`: form, bộ lọc, card, danh sách, editor dài và nhiều trạng thái cục bộ. | Nhóm tác vụ theo ngữ cảnh; tránh đẩy danh sách chính xuống dưới các khối giới thiệu hoặc dồn form dài vào một trang. Giữ mã lớp, quyền duyệt, nháp/xuất bản và lọc hiện có. |
| Trình đọc/audio | `student-lessons.tsx` có `LessonReaderView` với pinyin/dịch bật tắt, nội dung, audio, hoạt động; `audio-player.tsx` có cấp quyền phát, play/pause, time range/seek. | Tách nội dung học và hành động luyện tập rõ hơn; loading cấp quyền audio khác tiến độ phát. Không dùng progress mạng giả cho audio. |
| Trắc nghiệm | `quiz-practice.tsx`: header điểm/tiến độ phân đoạn, câu hỏi + A–D, sidebar feedback, action bar; phím 1–4/A–D; trạng thái lưu/chấm và thử lại. | Tăng tập trung vào một câu, làm feedback dễ thấy mà không đẩy action ra xa; giữ câu trả lời đầu tiên làm điểm và chỉ mở lời giải sau phản hồi API. |
| Ghép cặp | `matching-practice.tsx`: hai cột thẻ, chọn rồi xác nhận, phản hồi, sidebar và tiến độ từng cặp; `animate-shake` được gắn cho cặp sai nhưng không có keyframe tương ứng trong `globals.css`. | Cần xác minh hiệu lực animation này khi triển khai; dùng motion ngắn, rõ và không gây rung kéo dài. Giữ thao tác chạm/bàn phím, cặp sai được ghép lại nhưng không đổi điểm lần đầu. |
| Hoàn thành/lịch sử | `practice-completion.tsx` chỉ hiện kết quả sau xác nhận backend; `student-lessons.tsx` dùng dialog lịch sử thủ công, phân trang “Xem thêm lượt”. | Hiệu ứng ghi nhận/XP chỉ chạy sau server xác nhận; dialog cần quản lý focus, Escape, scroll và chuyển trạng thái tải/lỗi tốt hơn. |
| Loading/error/profile/auth | `loading.tsx` là dòng trạng thái; các trang dùng skeleton `animate-pulse`, spinner hoặc text riêng; `error.tsx` có retry; `profile/profile-view.tsx` bọc Clerk `UserProfile`; sign-in/sign-up dùng Clerk. | Loading **đã tồn tại nhưng thiếu chuẩn dùng chung**. Áp cùng hệ trạng thái vào trang và nút, không che lỗi/empty. Chỉ theme phần Clerk mà SDK cho phép, giữ luồng xác thực. |

Nguồn đối chiếu lịch sử cho luyện tập: [UI Figma V1](./validation/V1-practice-figma-ui-2026-10-02.md) và [định tuyến tab riêng](./validation/V1-practice-navigation-2026-10-02.md). Hai biên bản ghi rõ browser có dữ liệu học sinh, trạng thái đúng/sai, resume và màn hẹp **chưa kiểm chứng** sau đợt sửa. Hai frame `9:381`/`9:5` nay là tham khảo lịch sử, không ràng buộc layout/màu/font mới. [Plan](./plan.md) §2.2 vẫn giữ route `/practice?activityId=…&lessonId=…`, `attemptId` cho lượt cũ và liên kết về `/?lessonId=…`.

### Tham khảo giao diện hiện đại trên internet

Các nguồn dưới đây là **tham khảo thiết kế**, không phải bằng chứng KaZhen đã triển khai hoặc yêu cầu nghiệp vụ mới. Chỉ lấy nguyên tắc có thể áp dụng cho V1; không sao chép hình ảnh, thương hiệu, thứ tự bài học hay tính năng của sản phẩm khác.

| Nguồn trực tiếp | Quan sát có nguồn | Áp dụng đề xuất cho KaZhen |
| --- | --- | --- |
| [Duolingo — Core Tabs Redesign](https://blog.duolingo.com/core-tabs-redesign/) | Bản làm mới nêu vấn đề header, phân cấp chữ và spacing thiếu nhất quán; dùng hệ kích thước header theo mục đích từng tab và tiết chế khung chứa. | Một bộ token dùng chung cho shell, reader, practice và teacher; hero nhỏ trên mobile, chỉ dùng card khi cần nhóm nội dung hoặc thể hiện trạng thái. Đây là suy luận thiết kế từ nguồn, chưa kiểm chứng với người dùng KaZhen. |
| [Khan Academy — Classroom Experience](https://blog.khanacademy.org/meet-the-new-khan-academy-classroom-experience/) | Dashboard học sinh làm rõ việc cần làm tiếp; khu giáo viên tổ chức quanh tác vụ thường dùng; nội dung bài học vẫn có phản hồi tức thì. | Đưa chọn bài/trạng thái lớp và hành động của giáo viên lên trước các panel phụ. Giữ bài học và phản hồi V1, không thêm queue, gợi ý bài bắt buộc hoặc giới hạn quyền tự chọn bài. |
| [Khan Academy — Color System](https://blog.khanacademy.org/how-we-rebuilt-khan-academys-color-system-from-the-ground-up/) | Hệ token phân vai trò nền, viền, chữ và bóng; nhóm trạng thái theo ngữ nghĩa và kiểm tra tương phản. | Phân vai trò surface/elevation/status trên palette Mơ & Kem đã chọn; không chọn màu chỉ để làm đẹp một màn riêng. Các giá trị cuối phải được kiểm tương phản trong triển khai. |
| [Material Design — Understanding Motion](https://m2.material.io/design/motion/understanding-motion/) | Motion dùng để chỉ quan hệ, trạng thái thao tác và kết quả; nên tập trung sự chú ý vào nội dung quan trọng. | Chuyển động dẫn từ chọn → đang lưu → phản hồi → câu tiếp theo, không thêm nền chuyển động liên tục. Đây là suy luận ứng dụng cho luồng luyện tập KaZhen. |

Điểm không áp dụng: các học liệu/đơn vị của Duolingo có thể xếp thành đường học tuần tự, còn V1 KaZhen theo FR-03 cho phép **tự chọn bất kỳ bài đã xuất bản có quyền xem**. Tham khảo hình thức ưu tiên nội dung, không chuyển sang khóa bài hoặc gợi ý lộ trình bắt buộc.

## 3. Nguyên tắc bố cục

1. Ở khung nhìn đầu, người dùng thấy **mục đích trang và bước chính tiếp theo**: học sinh thấy chọn/tiếp tục bài; giáo viên thấy danh sách hoặc tạo học liệu; trang luyện tập thấy câu/cặp hiện tại và cách xác nhận. Hero chỉ đủ cho định hướng, không chiếm cả màn điện thoại.
2. Đưa thông tin phụ vào khu/tab, accordion hoặc dialog đúng ngữ cảnh: mẹo học, tài khoản, chi tiết lớp, giải thích đã mở, lịch sử. Không giấu lỗi, quyền truy cập, trạng thái lưu hoặc hành động chính trong accordion. Trang Bài học ưu tiên học; Lớp học có khu riêng, thông báo ngắn dẫn tới lớp khi cần xử lý. Panel truyền cảm hứng không lặp lại cạnh các hành động.
3. Không đặt giới hạn chiều cao cứng hoặc inner scroll cho câu hỏi dài, lời giải, văn bản Hán/pinyin hay biểu mẫu cần đọc bằng bàn phím/screen reader. Trang có thể cuộn tự nhiên khi nội dung dài. Giảm chiều dài bằng phân nhóm và điều hướng, không cắt nội dung.
4. Desktop luyện tập có thể giữ header tiến độ/action trong vùng nhìn khi không che nội dung. Mobile xếp sidebar xuống sau tác vụ chính; sticky action chỉ dùng nếu không che câu trả lời, phím ảo hoặc vùng safe area. Kiểm tra cả chiều cao thấp và nội dung bản dịch dài.
5. Giữ tab riêng cho từng hoạt động từ trình đọc và lịch sử như hiện tại. Không biến bài học và bài luyện thành một luồng cuộn vô hạn. Điều hướng về đúng bài/lượt dựa trên URL đã có; backend tiếp tục xác thực ID/quyền.

### Bố cục đề xuất theo màn

| Màn | Khung nhìn đầu | Nội dung thứ cấp |
| --- | --- | --- |
| `/` học sinh | Shell Mơ & Kem, lời chào ngắn, banner tĩnh có nút **Học ngay**, tìm kiếm/bộ lọc gọn và danh sách bài có nút mở bài. | XP/streak cạnh avatar; Lớp học có điểm vào riêng, Hồ sơ chỉ hiện khi đăng nhập. Tab sidebar nối cùng nền nội dung; hover chỉ đổi màu chữ. Bố cục card và phân trang theo [định hướng UI hiện hành](./design-guidelines.md#danh-sách-bài-học-và-phân-trang). |
| `/teacher` | Tiêu đề ngắn, điều hướng Học liệu/Lớp/Audio, tác vụ chính theo tab. | Soạn bài tổ chức thành các phần metadata → nội dung → hoạt động → preview/xuất bản; checklist xuất bản theo ngữ cảnh, không làm form dài thêm. Phần V2 ngoài phạm vi. |
| Reader | Tên bài, quyền xem, nội dung đọc/nghe chính và CTA mở bài luyện. | Pinyin/dịch và hoạt động khác vẫn truy cập dễ; audio nằm gần đoạn liên quan. Bài dài chia đoạn có tiêu đề, không ẩn nội dung giáo viên. |
| Quiz | Header tiến độ/điểm gọn; một câu và lựa chọn; nút xác nhận ở gần lựa chọn. | Feedback/giải thích liền sau câu ở mobile, bên cạnh ở desktop; chỉ xuất hiện sau phản hồi hợp lệ. Thanh điều hướng câu giữ vai trò phụ. |
| Matching | Hướng dẫn ngắn, hai tập thẻ và nút xác nhận; tiến độ/điểm gọn. | Trạng thái cặp đang chọn/đã ghép/phản hồi luôn đọc được bằng chữ; sidebar dưới bảng trên mobile. Không kéo thả bắt buộc. |
| Kết quả/lịch sử | Điểm và trạng thái xác nhận, hành động quay bài học/luyện lại; lịch sử có hàng tóm tắt. | Chi tiết từng đơn vị, XP/streak và lượt cũ mở khi cần; phân trang hiện có vẫn hoạt động. |
| Hồ sơ/auth | Danh tính/tác vụ bảo mật rõ ràng, tránh thêm lớp trang trí quanh biểu mẫu Clerk. | Lỗi xác thực, recovery, trạng thái tải và đường quay lại luôn nhìn thấy. |

### Bản vẽ cấu trúc nội dung cho từng luồng

Các thứ tự dưới đây là **thứ tự thông tin đề xuất**, không tự đổi quyền, dữ liệu hoặc địa chỉ trang. “Đầu trang” nghĩa là vùng người dùng thấy trước khi phải cuộn trong trường hợp nội dung thông thường; câu hỏi và lời giải dài vẫn được cuộn tự nhiên.

| Luồng | Desktop | Điện thoại | Trạng thái bắt buộc giữ dễ thấy |
| --- | --- | --- | --- |
| Shell `learning-shell.tsx` | Sidebar brand + Bài học/Lớp học/Hồ sơ; header gọn cho tài khoản/ngôn ngữ. Khu giáo viên dùng mục theo quyền hiện có. | Header brand/tài khoản gọn + điều hướng đáy học sinh ba mục có nhãn; Sheet chỉ cho tác vụ phụ khi cần. Bù safe area/chiều cao bar để không che nội dung. | Trang hiện tại, role giáo viên, trạng thái đang lưu/lỗi locale, skip link và focus. |
| Trang học sinh `/` | Dải chào ngắn, bài nổi bật nếu có dữ liệu phù hợp, CTA và bộ lọc/danh sách bài; lớp có khu riêng. | Nút học và lựa chọn bài xuất hiện sớm; minh họa thấp, XP/streak phụ; bỏ các panel lời nhắc lặp. “Tiếp tục học” chỉ khi lượt dở dang/đích resume hợp lệ, nếu không dùng “Mở bài”. | Khách thấy bài công khai; thông báo dẫn tới trạng thái lớp khi cần; bài không có quyền không lộ. |
| Danh sách bài và lớp | Bộ lọc cạnh tiêu đề danh sách; card có nhãn quyền, tiêu đề, mô tả ngắn, hành động mở bài. Form nhập mã nằm trong khối lớp đúng ngữ cảnh. | Bộ lọc xuống 1–2 hàng, không tràn ngang; card một cột; lớp cần phản hồi hiện trước phần giải thích dài. | Loading, rỗng thật, không khớp bộ lọc, lỗi/tải lại, bài archived và trạng thái membership. |
| Reader `LessonReaderView` | Nội dung chữ Hán/pinyin/nghĩa/nghe ở cột chính; danh sách hoạt động luyện tập trong khối rõ ở cạnh hoặc ngay sau nội dung. | Tên bài, đọc/nghe và thao tác mở bài luyện theo thứ tự; pinyin/dịch vẫn có nút bật tắt nhìn thấy. | Audio thiếu/lỗi quyền, bài archived, quyền lớp, liên kết tab riêng và quay đúng bài. |
| Quiz `/practice` | Header tiến độ/điểm gọn; câu hỏi + lựa chọn là vùng lớn nhất; feedback ở sidebar sau khi API trả; thanh câu/điều hướng là phụ. | Một câu → audio nếu có → A–D → xác nhận → feedback/lời giải → tiếp tục. Tiến độ luôn đọc được, CTA gần câu trả lời; không che phím ảo. | Chưa chọn, đã chọn, đang gửi, đã lưu, lưu lỗi, đúng/sai, retry học tập, completed/resume. |
| Matching `/practice` | Header gọn; hai cột thẻ cùng mức ưu tiên, vùng “cặp đang chọn + xác nhận” sát bảng; feedback/ghi nhớ cạnh bảng. | Giữ hai tập thẻ dễ phân biệt; nếu thiếu ngang, xếp dọc với nhãn cột còn nhìn thấy và vùng xác nhận ở sau thẻ. Không cần drag. | Chưa chọn/đang chọn/đang kiểm tra/đúng/sai/đã giải/lưu lỗi; phím 1–9, A–I, Enter, Esc. |
| Kết quả/lịch sử | Điểm, trạng thái hoàn thành thật, XP/streak và hành động chính ở đầu; chi tiết từng câu/cặp trong [Accordion](https://animate-ui.com/docs/components/radix/accordion) có tiêu đề dễ quét. Lịch sử mở trong [Dialog](https://animate-ui.com/docs/components/radix/dialog). | Tóm tắt một cột, chi tiết mở từng mục; dialog lịch sử có chiều cao theo viewport, vùng cuộn chỉ bên trong danh sách dài và hành động đóng rõ. | Chờ backend xác nhận, retry completion, lượt cũ bị hạn chế nội dung, phân trang, không cộng XP trùng. |
| Giáo viên `/teacher` | Sidebar các khu V1 Học liệu/Lớp/Audio; danh sách và tác vụ chính theo khu. Editor: thông tin bài → nội dung → hoạt động → preview/xuất bản, với chỉ dẫn vị trí hiện tại. | Điều hướng gọn có nhãn đọc được; form một cột, nhóm theo tiêu đề, CTA lưu/xuất bản gần vùng đang làm. Không giấu validation/lỗi hoặc reset dữ liệu form khi chuyển khu. | Nháp/đã xuất bản/lưu trữ, lớp và học sinh chờ duyệt, audio đang tải/lỗi, quyền chỉ giáo viên. Điểm vào V2 hiện có giữ nguyên nghiệp vụ. |
| Hồ sơ/Clerk | Shell gọn quanh component Clerk, nhấn mạnh tác vụ hồ sơ hiện tại. | Giữ chiều rộng đọc được và đủ chỗ cho bàn phím ảo; không phủ form bằng CTA nổi. | Loading, lỗi, retry, recovery và thông báo của Clerk; không tự tạo UI xác thực riêng. |

**Bố cục luyện tập ưu tiên:** khung tập trung theo Mơ & Kem, không bắt buộc sidebar toàn app. Desktop có tiến độ/điểm, câu/bảng ghép làm trọng tâm, xác nhận sát tương tác và feedback cạnh hoặc dưới nội dung. Mobile: `[tiến độ] → [nội dung + lựa chọn/thẻ] → [xác nhận] → [feedback] → [điều hướng]`; nếu feedback chưa hợp lệ thì không dành khoảng trống lớn cho vùng đó. Figma cũ chỉ tham khảo lịch sử; giữ scroll tự nhiên để văn bản Hán, bản dịch và phóng chữ không bị cắt.

### Quy tắc chiều sâu thị giác và độ dài trang

| Token/nhóm | Đặc tả đề xuất để thử | Giới hạn |
| --- | --- | --- |
| Bề mặt | `canvas` kem `#FFF8F2`, `surface` trắng, accent cam đào `#DF783F`, peach `#FFE5CF`, chữ cocoa `#332D29` theo [design guidelines](./design-guidelines.md); token đặt tên theo vai trò. | Không đặt mọi khối trong card trắng giống nhau. Tương phản chưa kiểm chứng; cam cho CTA/text cần biến thể đậm hơn khi đo yêu cầu. |
| Viền và bóng | Viền 1 px cho nhóm tĩnh; bóng nhỏ cho card tương tác, bóng rõ hơn cho overlay. Hover chỉ tăng một cấp chiều sâu, không phóng toàn bộ card gây xô bố cục. | Các giá trị CSS cuối là đề xuất triển khai, cần so trên thiết bị và kiểm tương phản. |
| Khoảng cách | Nhịp 4/8 px cho control; 16/24/32 px cho nhóm; giới hạn độ dài dòng đọc thay vì để văn bản chạy hết chiều rộng desktop. | Không cố ép toàn bộ bài học vào một viewport. |
| Chữ và trạng thái | Cấp tiêu đề trang/section/card rõ ràng; Nunito Sans cho VI/EN/pinyin, Noto Sans SC cho Hanzi; trạng thái đúng/sai có chữ + ký hiệu + màu. | Font loading/glyph chưa kiểm chứng. Không giảm cỡ chữ nội dung để “bớt dài”; kiểm tra VI/EN, dấu pinyin và zoom 200%. |
| Mật độ đầu trang | Chỉ một hành động chính trong vùng ưu tiên; thông tin phụ dùng nhóm mở khi cần. | Không ẩn câu hỏi, lỗi, trạng thái lưu hoặc CTA hoàn thành trong tab/accordion. |

## 4. Hệ component đề xuất

[Animate UI Components](https://animate-ui.com/docs/components) là danh mục tham chiếu. Bảng dưới là **lựa chọn prototype V1 cần đánh giá**, không yêu cầu cài thư viện hoặc thay kiến trúc; việc dùng thật còn phụ thuộc kiểm thử API, keyboard và build. Danh mục đã kiểm tra trong đợt lập spec **không có Card, Navbar, Input, Select, audio player hoặc upload tổng quát** phù hợp cho các khối đó. Có thể dùng wrapper ứng dụng và [Motion for React](https://motion.dev/docs/react) cho các khối custom nếu cần. Snapshot package lúc lập spec chưa có `motion`/Animate UI; phải kiểm lại package/peer/bundle trong ticket triển khai, không coi đây là xác nhận thư viện đã chạy.

| Thành phần hiện có | Đề xuất | Quy tắc tích hợp |
| --- | --- | --- |
| `.primary`/`.secondary`, CTA, nút phát/kiểm tra/tiếp tục | [Animate UI Button](https://animate-ui.com/docs/components/buttons/button) với biến thể phù hợp. | Dùng cùng kích thước, disabled/busy, focus ring và hit area ≥44 px; nút “Kiểm tra” không nhảy vị trí khi hiện spinner/nhãn bận. Không dùng [Icon Button](https://animate-ui.com/docs/components/buttons/icon) mặc định cho thao tác thường xuyên vì hiệu ứng hạt khi click sẽ gây nhiễu. |
| Sidebar/header/điều hướng đáy | `<nav>` theo ứng dụng cho sidebar desktop và bar mobile. [Animate UI Radix Sheet](https://animate-ui.com/docs/components/radix/sheet) chỉ là lựa chọn cho menu phụ. | Giữ `aria-current`, skip link, quyền teacher và nhãn; bar không che nội dung/safe area. Nếu dùng Sheet, đóng sau điều hướng/trả focus đúng trigger. |
| Locale và bộ lọc một lựa chọn | [Animate UI Radix Toggle Group](https://animate-ui.com/docs/components/radix/toggle-group) ở chế độ một lựa chọn cho VI/EN, kỹ năng, phạm vi bài. | Không cho trạng thái không chọn; locale chỉ đổi sau logic lưu hiện có, lỗi lưu vẫn có thể retry; filter không đổi danh sách gốc/quyền. |
| Card lớp/bài/chỉ số | Card hiện có + Motion `whileHover`/layout ngắn, tầng shadow/border/surface token. | Không biến card không click thành control. Chỉ chuyển động card có affordance; hiển thị trạng thái public/class/pending/archived bằng chữ/ký hiệu. |
| Khu giáo viên | Sidebar các khu có quyền; Tabs chỉ dùng cho nhóm nội dung cục bộ phù hợp, không là điều hướng chính bắt buộc. | Dùng link/nav hoặc tab/tabpanel đúng semantics thực tế; giữ focus và form chưa lưu, không reset khi remount. Điểm vào V2 không đổi nghiệp vụ. |
| Chi tiết phụ và tổng kết dài | [Animate UI Radix Accordion](https://animate-ui.com/docs/components/radix/accordion) cho hướng dẫn phụ, chi tiết từng câu/cặp đã chấm và nhóm editor không hoạt động. | Không ẩn lỗi, chưa lưu, quyền bị từ chối, CTA chính hoặc giải thích mà AC-04 yêu cầu sau phản hồi. Mở/đóng bằng bàn phím. |
| Lịch sử và modal tạo bài đang có | [Animate UI Radix Dialog](https://animate-ui.com/docs/components/radix/dialog). | Quản lý focus, Escape, scroll và trả focus; lịch sử giữ phân trang/đường tiếp tục/xem lại đúng lượt. Không đưa form editor toàn bộ vào dialog quá hẹp. |
| Xác nhận thao tác có hậu quả, nếu luồng V1 hiện có yêu cầu | [Animate UI Radix Alert Dialog](https://animate-ui.com/docs/components/radix/alert-dialog). | Chỉ thay trình bày xác nhận hiện có; không tự thêm bước xác nhận vào tác vụ an toàn như tạm dừng luyện tập. |
| Đáp án A–D trắc nghiệm | [Animate UI Radix Radio Group](https://animate-ui.com/docs/components/radix/radio-group) cho chọn một đáp án; card lựa chọn bên trong vẫn giữ nhãn A–D. | Phải kiểm thử phím 1–4/A–D, focus và thao tác retry; selection trước API không phải kết quả đúng/sai, first answer vẫn do backend khóa. Nếu primitives cản hành vi đã nghiệm thu, giữ button/radio custom. |
| Thẻ ghép cặp | Button/card custom + [Motion](https://motion.dev/docs/react) cho trạng thái chọn và feedback. | Hai tập thẻ giữ phím 1–9/A–I, Enter/Esc, không cần kéo thả; motion không thay thông báo bằng chữ. |
| Form field, search, select | Giữ input/select có label hiện có trong lớp, lọc bài và editor; tạo wrapper ứng dụng cho label, hint, error, busy. | Animate UI index đã kiểm tra không liệt kê input/select tổng quát. Motion chỉ cho lỗi/trợ giúp xuất hiện nhẹ; không animate giá trị đang nhập, không làm mất focus hoặc validation. |
| Chọn file/audio upload | Giữ input file hiện có ở `teacher-audio.tsx`, bọc bằng kiểu form chung; danh mục Animate UI đã kiểm tra chưa có component chuyên cho upload. | Giữ accept/type/size và luồng upload/confirm đang có; thông báo tên file, lỗi, trạng thái bận. Không báo phần trăm nếu API hiện tại không cung cấp tiến độ thật. |
| Checkbox trong editor giáo viên | [Animate UI Radix Checkbox](https://animate-ui.com/docs/components/radix/checkbox) cho trường checkbox đang có. | Label, checked/disabled và dữ liệu submit giữ như form gốc; kiểm bằng bàn phím. |
| Badge trạng thái | Wrapper badge ứng dụng cho public/private, pending/approved/rejected, draft/published/archived, đúng/sai. | Giữ chữ/ký hiệu và màu; [Motion](https://motion.dev/docs/react) chỉ ở lúc trạng thái đổi sau API, không làm badge nhấp nháy. |
| Empty, error, notices | Panel ứng dụng thống nhất cho trạng thái rỗng/lỗi/thử lại và thông báo lưu. | Mã hiện có dùng `role="alert"`/`role="status"`, chưa thấy hệ toast dùng chung; không mặc định thay bằng toast tự biến mất. Lỗi nghiệp vụ quan trọng ở lại đến khi xử lý. |
| Audio controls | Giữ `AudioPlayer` và native audio/range, thêm phản hồi play/pause/buffer theo state thật. | Không thay seek bằng Radix Progress vì seek là control chỉnh thời gian; quyền nghe/expiry/thu hồi do backend quyết định. |
| Footer và điều hướng phụ | Wrapper ứng dụng cho footer/link “quay lại”, breadcrumb nếu thật sự cần trong reader/editor. | Animate UI catalog không có footer/navbar tổng quát. Footer ngắn, không nhân thêm CTA; liên kết vẫn là liên kết và giữ đích route hiện có. |
| Gợi ý phím tắt hiện có | [Animate UI Radix Tooltip](https://animate-ui.com/docs/components/radix/tooltip) chỉ để mở rộng nhãn trợ giúp đã nhìn thấy. | Không đặt thông tin bắt buộc hoặc đáp án chưa được trả về trong tooltip; dùng được bằng focus, không phụ thuộc hover. |
| Loading/tiến độ | Shared loading ở §6; [Animate UI Radix Progress](https://animate-ui.com/docs/components/radix/progress) có giá trị thật khi biết tỷ lệ, hoặc indeterminate khi wrapper hỗ trợ và được kiểm chứng. | Không dựng phần trăm giả. Tiến độ từng câu/cặp giữ trạng thái đúng/sai/câu hiện tại; bar tổng không thay thế thông tin từng đơn vị. |

Không dùng nền animation liên tục, confetti hoặc hiệu ứng “thưởng” tại trạng thái chưa lưu. Chiều sâu thị giác đến từ bề mặt, border nhẹ, bóng có tiết chế và phân cấp chữ/khoảng trắng của Mơ & Kem theo [design guidelines](./design-guidelines.md); giữ hành vi VI/EN/thiết bị trong [AC-09](./prd.md). Không biến thay đổi giao diện thành thay đổi nội dung tiếng Trung do giáo viên nhập.

## 5. Motion và trạng thái nghiệp vụ

Đề xuất hệ thống motion dùng [Motion for React](https://motion.dev/docs/react) với `motion/react`, `AnimatePresence` cho panel/feedback vào-ra, `layout` khi card hoặc khối đổi kích thước. Thời lượng mục tiêu để thử trong prototype: phản hồi nút 100–160 ms, panel/feedback 180–240 ms, đổi phần đọc 220–300 ms; di chuyển nhỏ (khoảng 4–8 px), opacity/transform là chính. Đây là **thông số thiết kế cần kiểm tra**, không phải kết quả hiệu năng đã đo. Motion dẫn quan hệ thao tác và kết quả theo [Material Design](https://m2.material.io/design/motion/understanding-motion/); không tạo chuyển động chỉ để trang trông “sôi động”.

| Sự kiện | Motion mong muốn | Điều kiện dữ liệu |
| --- | --- | --- |
| Mở menu/tab/dialog | Panel vào/ra nhẹ, backdrop rõ, không đổi vị trí focus bất ngờ. | Theo trạng thái UI hiện có; đóng/hủy không gửi yêu cầu nghiệp vụ. |
| Chọn đáp án/thẻ | Viền/bề mặt và press phản hồi ngay, layout không xô các lựa chọn khác. | Chỉ biểu thị “đã chọn”; chưa hiện đúng/sai trước khi API trả về. |
| Chấm quiz/ghép cặp | Trạng thái đang kiểm tra → feedback đúng/sai hiện một lần; sai có thể lắc rất ngắn nếu reduced motion tắt. | Đúng/sai/giải thích từ API. Retry ôn tập không sửa điểm câu/cặp đầu tiên (BR-01). |
| Sang câu/cặp và resume | Crossfade/slide nhỏ theo nội dung, tiến độ chuyển theo dữ liệu đã lưu. | Không reset lượt hoặc tạo lượt mới vì animation remount; reload giữ trạng thái thật. |
| Hoàn thành | Chờ xác nhận → card kết quả/XP xuất hiện có chủ đích. | `PracticeCompletionGate` đã nhận `attempt.status === "completed"` từ backend; không animate `+10 XP` khi đang gửi, lỗi hoặc retry chưa xác nhận. |
| Audio | Play/pause phản hồi trực quan ngắn, loading quyền phát có thông báo. | Không giả định đã phát khi `play()` lỗi; seek bar phản ánh thời gian audio thật. |

Tôn trọng `prefers-reduced-motion`; [hướng dẫn accessibility của Motion](https://motion.dev/docs/react-accessibility) và CSS hiện có trong `globals.css` là nền. Khi giảm chuyển động, bỏ translate/scale/shake và animation lặp; trạng thái vẫn đổi tức thì bằng chữ, icon, border. Không tự động chuyển focus hay cuộn khi đang đọc câu. Motion không làm trì hoãn phản hồi API hoặc khóa bàn phím. Kiểm tra INP/CLS theo mục tiêu [plan](./plan.md) §7.5; chưa có số đo cho thiết kế đề xuất.

### Bảng token và choreography cần thử

| Tình huống | Initial → final đề xuất | Thời lượng thử | Reduced motion / điều kiện dừng |
| --- | --- | --- | --- |
| Nút chính, card có thể mở | `scale: 1 → 0.98 → 1` khi press; hover chỉ đổi border/shadow hoặc nhấc tối đa 2 px. | 100–160 ms | Không scale/nhấc khi giảm chuyển động; disabled/busy không animate như có thể bấm. |
| Sheet/Dialog/Accordion | Opacity và dịch tối đa 8 px, nội dung mở đúng từ trigger; backdrop không che focus. | 180–240 ms | Giảm thành đổi opacity/ngay lập tức; đóng trả focus theo primitive. |
| Đổi câu quiz | Câu cũ mờ rồi câu mới vào nhẹ; progress riêng cập nhật từ `answeredCount`, không từ timeout animation. | 180–240 ms | Chuyển ngay khi giảm chuyển động; không chặn phím tắt hay giữ câu cũ trên screen reader. |
| Chọn thẻ ghép | Border/ring xuất hiện ngay; cặp sai có thể dịch ngang rất nhỏ một lần rồi dừng. | 100–220 ms | Bỏ shake khi giảm chuyển động; chữ “Chưa đúng” vẫn hiển thị. |
| Hoàn thành đã xác nhận | Điểm/XP hiện một lần sau `completed` từ backend; card kết quả vào bằng opacity/scale rất nhỏ. | 220–300 ms | Không chạy lại khi reload kết quả cũ; không hiện hiệu ứng ở trạng thái saving/error. |

Với Animate UI, thử `MotionConfig reducedMotion="user"` ở client provider theo [hướng dẫn accessibility chính thức](https://animate-ui.com/docs/accessibility), sau đó kiểm lại CSS `prefers-reduced-motion` hiện có. Các giá trị token là đề xuất để prototype; người triển khai phải ghi điều chỉnh sau kiểm thử màn nhỏ và dữ liệu thực.

## 6. Loading dùng chung

Thiết kế một `LoadingState` dùng chung cho route/section/action với biến thể `page`, `section`, `action` và trạng thái `indeterminate`/`determinate`. Tên này là **đề xuất**, không phải component đã tồn tại. Mọi biến thể có nhãn Việt/Anh, `role="status"` hoặc thông báo thích hợp, `aria-busy` tại vùng đang cập nhật; không gắn nhiều live region cùng đọc một tác vụ. Skeleton chỉ mô phỏng cấu trúc thật và không che thông báo lỗi/empty.

| Hợp đồng đề xuất | Ý nghĩa | Quy tắc |
| --- | --- | --- |
| `scope: page | section | action` | Chọn diện tích loader và vị trí thông báo. | `page` giữ khung trang, `section` giữ chiều cao danh sách/card, `action` giữ chiều rộng nút; không phủ toàn trang khi chỉ một nút bận. |
| `labelVi`, `labelEn` hoặc khóa từ `t()` | Nói rõ “đang tải bài”, “đang lưu câu”, “đang xác nhận hoàn thành”. | Dùng nhãn theo tác vụ; một vùng thông báo sống cho một thao tác. |
| `value`, `max` nếu biết số thật | Tiến độ xác định được. | Chỉ nhận dữ liệu của thao tác đang hiển thị; clamp 0…max, `max > 0`; đọc được `x/y`, không suy phần trăm từ thời gian chờ. |
| `state: loading | error | empty | success` ở wrapper màn | Quy định khi nào tháo loader. | `error` giữ retry và dữ liệu đã lưu; `empty` chỉ khi request thành công mà không có dữ liệu; `success` chỉ khi backend xác nhận với thao tác ghi. |

**Mẫu hiển thị:**

1. Tải route, profile, danh sách hoặc quyền audio: skeleton có hình dạng nội dung thật + nhãn cụ thể. Nếu dùng [Animate UI Radix Progress](https://animate-ui.com/docs/components/radix/progress) cho trạng thái không xác định, truyền trạng thái indeterminate (`value=null` theo [Radix Progress API](https://www.radix-ui.com/primitives/docs/components/progress)) và kiểm tra animation/ARIA của wrapper khi triển khai; không hiện `%`.
2. Bài quiz/ghép có `answeredCount/totalCount` hoặc `solvedCount/totalCount`: progress có giá trị thật và nhãn `x/y`; vẫn thể hiện từng đơn vị đúng/sai/hiện tại, không bắt buộc sao chép thanh trong frame Figma. Animate UI Progress là lựa chọn prototype.
3. Gửi câu, xác nhận cặp, completion, upload audio: loading gắn vào nút hoặc vùng thao tác. Khi không biết byte upload, không diễn tiến 0→100 giả. Khi lỗi, thay loader bằng thông báo và retry; phần đã lưu vẫn được nêu rõ.
4. Không dùng một loader cho trạng thái audio đang phát: thanh seek của `AudioPlayer` là input thời gian media, không phải progress tải API.

Điểm thay thế từng bước: `loading.tsx`, `error.tsx`, skeleton trong `student-classes.tsx`/`student-lessons.tsx`/quiz/matching, spinner `teacher-audio.tsx`/`audio-player.tsx` và loading `/practice`. Chuyển riêng từng màn sang cùng hợp đồng; không đổi payload API chỉ để tạo phần trăm tải.

## 7. Tiêu chí kiểm tra cho ticket triển khai sau

Các mục dưới đây là **gate thiết kế đề xuất**, không phải AC mới của PRD và không xác nhận đã đạt.

1. Ở 320, 390, 768 và 1280 px, trang học sinh/giáo viên/reader/practice hiển thị mục đích và tác vụ chính trong khung đầu khi nội dung bình thường; không tràn ngang, cắt câu dài hoặc che nút bởi sticky bar/phím ảo. Kiểm tra thêm text tiếng Việt/Anh dài và phóng chữ 200%.
2. Mọi trạng thái card, button, tab, dialog, filter, audio, quiz/matching và hoàn thành có nhãn/trạng thái focus rõ; touch target ít nhất 44 px; bàn phím, Enter/Escape, skip link và screen reader đi qua được. Đúng/sai có chữ/ký hiệu ngoài màu.
3. Quiz/matching giữ route tab riêng, phản hồi API, đáp án/cặp đầu tiên tính điểm, retry để học không sửa điểm, tiến độ từng đơn vị, resume/lịch sử và quyền nội dung. Layout dùng Mơ & Kem, Figma là tham khảo lịch sử. Không lộ giải thích/đáp án trước thời điểm hợp lệ.
4. Loading không báo phần trăm giả; lỗi/retry phân biệt đã lưu và chưa lưu; animation XP chỉ xuất hiện sau backend xác nhận. Gửi lại cùng lượt không cộng trùng, luyện lại thật tạo lượt mới theo BR-01/02/06.
5. `prefers-reduced-motion` tắt hiệu ứng dịch chuyển/lắc/lặp mà không mất thông tin. Đo Web Vitals và kích thước bundle trước/sau trên môi trường/thiết bị xác định; so với mục tiêu plan, không khẳng định đạt khi chưa đo.
6. Chạy typecheck/build web, kiểm tra thư viện/peer và kiểm thử trình duyệt có tài khoản học sinh/giáo viên với dữ liệu thật cho loading, error, quiz đúng/sai, ghép đúng/sai, hoàn thành, resume, mobile/desktop. Ghi ảnh và kết quả vào validation của ticket được giao khi triển khai.

### Ma trận nghiệm thu trực quan cần ghi bằng chứng

| Vai trò/màn | Kịch bản kiểm tra | Kỳ vọng quan sát được |
| --- | --- | --- |
| Khách `/`, mobile | Vào trang, đổi VI/EN, mở menu, tìm bài công khai. | Chọn bài/CTA xuất hiện trước các panel phụ; menu đóng và focus trở lại hợp lý; không lộ bài riêng, không tràn ngang. |
| Học sinh `/`, mobile và desktop | Chờ duyệt lớp, được duyệt, lọc bài, mở reader; kiểm tra rỗng/lỗi. | Trạng thái lớp và bộ lọc dễ tìm; card và nhãn quyền rõ; empty khác lỗi; chọn bài vẫn tự do. |
| Reader/audio | Nội dung Hán dài, bật/tắt pinyin/dịch, nghe audio, grant lỗi/expired, mở bài luyện. | Không cắt chữ ở zoom 200%; audio báo đúng trạng thái; mở tab `/practice` đúng ID và quay về đúng bài. |
| Quiz | Chọn bằng chạm và phím, gửi đúng/sai, retry học tập, lỗi lưu, reload và tiếp tục. | Chọn chỉ biểu thị selection; feedback đến sau API; đúng/sai có chữ/ký hiệu; điểm first choice và lưu thật giữ nguyên; CTA không bị che trên mobile. |
| Matching | Chọn mỗi cột bằng chạm/phím, Enter/Esc, ghép sai rồi ghép lại, reload. | Vị trí chọn rõ, animation sai ngắn và dừng; cặp được giải vẫn phân biệt được; first choice không đổi điểm. |
| Kết quả/lịch sử | Hoàn thành khi mạng tốt, thử lại khi lỗi, xem lượt cũ/content restricted. | Chỉ hiện completion/XP sau backend xác nhận; lịch sử mở đúng lượt; Dialog trả focus; không lộ học liệu đã mất quyền. |
| Giáo viên Học liệu/Lớp/Audio | Đổi tab, soạn form dài, validation lỗi, preview/xuất bản, duyệt lớp và tải audio. | Không mất dữ liệu form vì animation/remount; phần lỗi hiện gần trường; trạng thái bận không giả %; quyền xuất bản/duyệt giữ nguyên. |
| Tất cả màn | Bàn phím, reduced motion, zoom 200%, VI/EN dài; 320/390/768/1280 px. | Focus có viền, không thông tin chỉ nhờ màu/motion, không nested scroll khó dùng; hành động chính và thông báo lỗi dễ tìm. |

## 8. Thứ tự thực hiện đề xuất

| Đợt | Công việc | Điều kiện chốt trước khi sang đợt kế |
| --- | --- | --- |
| 1. Thiết kế nền | Chụp baseline live theo vai trò/kích thước; thống nhất surface, shadow, spacing, typography và motion token của Mơ & Kem; đánh giá component hiện có, chỉ thử Animate UI/Motion nếu cần. | Có bản so sánh trực quan, build và reduced-motion; nếu thêm thư viện thì đo bundle; ghi rõ điều gì chưa kiểm chứng. |
| 2. Shell và danh sách | Sidebar desktop/bar mobile theo Mơ & Kem, bài học trước, lớp ở khu riêng; card/button/filter/dialog; giáo viên các khu V1. | Luồng vào lớp, chọn bài, soạn/xuất bản và auth không đổi; mobile không dài do các panel phụ. |
| 3. Reader và practice | Reader/audio; khung tập trung theo Mơ & Kem; chuyển trạng thái quiz/matching/feedback, giữ route và nghiệp vụ hiện có. | Browser kiểm tra bằng lượt thật, BR-01/04/05 và AC-04/09/10 đạt. |
| 4. Loading và hoàn tất | Shared loading, error/empty, completion/history/profile; kiểm tra accessibility/performance. | Không có false success/XP; regression và bằng chứng thiết bị/role được lưu. |

### Bản đồ file cho ticket triển khai sau

| File hiện có | Phần cần xử lý khi được giao | Rủi ro cần kiểm chứng |
| --- | --- | --- |
| `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/app/ui-provider.tsx` | Surface/type/spacing/motion token Mơ & Kem, font loader và reduced motion; provider thư viện chỉ khi được chọn sau đánh giá. | SSR/client boundary, CSS focus và font Hán/Việt. |
| `apps/web/app/learning-shell.tsx` | Sidebar desktop, header gọn/bar mobile, hero thấp, status XP/streak phụ, điều hướng giáo viên theo quyền. | Keyboard/focus/safe area, quyền giáo viên, locale save và điểm vào V2 không bị đổi nội dung. |
| `apps/web/app/student-classes.tsx`, `apps/web/app/student-lessons.tsx` | Thứ tự lớp/bài, card/filter, history Dialog, reader và trạng thái loading. | Quyền lớp, bài archived, `lessonId` khi quay lại và lịch sử `attemptId`. |
| `apps/web/app/quiz-practice.tsx`, `apps/web/app/matching-practice.tsx` | Choice/card feedback, tiến độ từng đơn vị, chỗ đặt xác nhận và motion từng trạng thái theo Mơ & Kem. | First choice, phím tắt, resume, phản hồi API; không hardcode dữ liệu mockup/Figma. |
| `apps/web/app/practice-completion.tsx`, `apps/web/app/practice/practice-page-content.tsx` | Loading xác nhận, kết quả, XP và thông báo lỗi/retry. | Chỉ hiện thành công sau backend; không cộng trùng hoặc mất lượt. |
| `apps/web/app/audio-player.tsx`, `apps/web/app/teacher-audio.tsx` | Nút phát, trạng thái grant/upload, input/range dễ dùng. | Grant hết hạn, tải lên không có phần trăm thật, audio vẫn phát theo quyền. |
| `apps/web/app/teacher-lessons.tsx`, `apps/web/app/teacher-classes.tsx` | Nhóm editor, form/Checkbox, lớp và member, dialog/alert theo thao tác sẵn có. | Dữ liệu form chưa lưu, validation, publish và quyền duyệt. |
| `apps/web/app/loading.tsx`, `apps/web/app/error.tsx`, `apps/web/app/profile/profile-view.tsx` | Dùng lại LoadingState/notice, giữ retry và theme phần Clerk cho phép. | Loading khác empty/error; auth/recovery của Clerk không đổi. |

Tên/path của shared UI component mới chỉ nên chốt trong ticket triển khai, đánh giá khả năng dùng component hiện có trước khi chọn thư viện và đo chi phí bundle nếu thêm. Không thêm dependency hoặc code trong giai đoạn cập nhật tài liệu này.

Chỉ bắt đầu các đợt khi có ticket V1 được người dùng giao. [Kanban V1](./kanban.md) là lịch sử nghiệm thu, không tự đổi trạng thái các ticket đã Done; [kanban V2](./kanban-v2.md) không bị thay đổi bởi đề xuất này.
