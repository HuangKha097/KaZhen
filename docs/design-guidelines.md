# KaZhen — định hướng giao diện Mơ & Kem

Cập nhật **2026-12-04**. Mẫu **01 — Mơ & Kem** được chọn ngày 2026-10-03. Tài liệu ghi bố cục đang dùng cho workspace, bài học và màn luyện tập. [Kiểm thử nền giao diện](./validation/mo-kem-ui-2026-10-03.md) · [Kiểm thử màn luyện và ôn PDF](./validation/practice-pdf-2026-12-04.md)

## 1. Quyết định và nguồn áp dụng

![Mẫu Mơ & Kem đã chọn, desktop và mobile](./design/orange-redesign-2026-10-03/01-mo-kem.png)

Ảnh là tham chiếu thị giác cho tone màu, phân cấp, khoảng trắng, card và điều hướng. Font, bài học, hình minh họa và dữ liệu trong ảnh do công cụ tạo ảnh mô phỏng; không phải dữ liệu thật hoặc asset/font production. Chỉ **01 — Mơ & Kem** được chọn; 02/03 giữ làm lịch sử đề xuất, không ghép thành hệ nhận diện mới.

Tài liệu này là nguồn cho hướng thị giác hiện hành. [PRD](./prd.md) vẫn quyết định hành vi và phạm vi; [plan](./plan.md) quyết định stack/kiến trúc; [kanban V1](./kanban.md) và [kanban V2](./kanban-v2.md) quyết định ticket/dependency/trạng thái. [Đặc tả UI V1](./v1-ui-refresh-spec.md) mô tả cách áp dụng vào V1 và các kiểm tra cần thực hiện. Quyết định này không tạo ticket, thêm tính năng hoặc thay FR/BR/AC.

Hướng cam/kem và bố cục này thay lựa chọn xanh/Poppins cùng ràng buộc sao chép layout Figma trước đây. Các ảnh và biên bản nghiệm thu cũ giữ nguyên giá trị lịch sử của phiên bản đã kiểm tra. Cách tổ chức dashboard phù hợp với app học tiếng Trung; trang đầu vẫn ưu tiên bài học, đọc/nghe và luyện tập.

## 2. Hệ thị giác

| Vai trò | Giá trị định hướng | Cách dùng |
| --- | --- | --- |
| Canvas | `#FFF8F2` | Nền kem sáng toàn app. |
| Surface | `#FFFFFF` | Vùng đọc, card và form; không bọc mọi khối bằng card. |
| Accent | `#DF783F` | Cam đào làm điểm nhấn, trạng thái đang chọn và nhận diện. |
| Peach | `#FFE5CF` | Bề mặt nhẹ cho bài nổi bật, mục điều hướng đang chọn. |
| Chữ chính | `#332D29` | Chữ cocoa đậm trên nền sáng. |
| Font Việt/Anh/pinyin | **Nunito Sans** | Nội dung, tiêu đề, label và control; kiểm đủ dấu tiếng Việt/pinyin. |
| Font chữ Hán | **Noto Sans SC** | Chữ giản thể, ưu tiên nét rõ ở kích thước đọc bài. |

Accent nhạt dành cho nhận diện/bề mặt. Bản triển khai dùng nền nút chính `#B75022` với chữ trắng và chữ cam đậm `#A7441B` trên peach; đã sửa các lỗi tương phản tìm được bằng axe trong các màn local được kiểm tra. Đúng/sai, cảnh báo và lỗi dùng màu ngữ nghĩa kèm chữ/ký hiệu; không buộc mọi trạng thái thành cam. Không suy rộng kết quả này thành nghiệm thu toàn bộ trạng thái app.

Tiêu đề rõ, thân chữ dễ đọc, không thu chữ để ép nội dung vừa một màn. Nhịp khoảng cách 4/8 px ở control, 16/24/32 px giữa nhóm là gợi ý triển khai. Bo tròn mềm, viền nhẹ, bóng có tiết chế; không gradient/blur/animation lớn cạnh nội dung học. Minh họa chỉ hỗ trợ nội dung, giới hạn chiều cao trên mobile để nút học và lựa chọn bài xuất hiện sớm.

Nunito Sans được lưu trong app và nạp bằng `next/font/local`, kèm [nguồn và giấy phép](../apps/web/app/fonts/README.md); Noto Sans SC tiếp tục qua `next/font/google`. Browser Chrome local đã nạp font và hiển thị tiếng Việt/Hanzi/pinyin trong nội dung được kiểm tra. Chưa đo hiệu năng font hoặc kiểm tra đủ mọi glyph trên mọi browser.

## 3. Shell và điều hướng

### Học sinh và khách

- Desktop: brand bên trái, nhóm **Bài học / Lớp học / Hồ sơ** ở giữa và tiến độ/tài khoản bên phải. Mục **Hồ sơ** xuất hiện sau đăng nhập. Nền mục hiện tại lấy trạng thái theo URL và hiển thị bằng CSS.
- Shell được đặt một lần trong root `layout.tsx` bên trong `AppProviders`; các trang chỉ trả nội dung. Navbar/top bar giữ mounted khi điều hướng client giữa các trang workspace; cập nhật nhãn đang chọn theo URL. Auth và `/practice` giữ khung chuyên biệt hiện có.
- Top bar sticky ở `top: 0`. Nền trong suốt ở đầu trang và chuyển sang màu kem nhẹ khi cuộn để chữ dễ đọc. Dropdown giữ focus `preventScroll` để thao tác bàn phím không kéo trang khỏi vị trí đang đọc.
- Motion React dùng chung qua `PageMotion` ở root: fade chuyển route/tab, hiện các khối/card mới bằng dịch chuyển 8 px và opacity trong 180–220 ms; stagger tối đa 100 ms. Không key/remount children để tạo hiệu ứng. Navbar/avatar có hover/tap nhẹ; dropdown và dialog dùng Motion. `MotionConfig reducedMotion="user"` cùng `useReducedMotion` bỏ animation route/reveal/gesture khi thiết bị yêu cầu giảm chuyển động. CSS trạng thái/feedback hiện có tiếp tục hoạt động.
- Theo yêu cầu bổ sung ngày 2026-10-03 và 2026-10-04, nhóm hành động header (`workspace-header-actions`) được neo sát góc phải (`margin-left: auto`), bao gồm:
  - **Khối Trình phát Nhạc nền (BGM Player)** đặt ngay bên trái Khối Chuỗi học (Streak), có chiều cao `h-10` (`40px`) và bo góc `rounded-xl` (`12px`) đồng bộ hoàn toàn với Khối Streak.
    - *Trạng thái nghỉ (bình thường)*: hiển thị ô nhỏ `40px × 40px` với cụm sóng nhạc 4 vạch nhấp nhô màu xanh forest, bấm trực tiếp để bật/tắt nhạc.
    - *Khi rê chuột vào (Hover)*: neo mép phải (`right-0`) và **mở rộng sang bên trái** mượt mà, không làm dịch chuyển Khối Streak hay Avatar. Hiển thị tên bài hát (VI/EN), nút lùi bài `‹`, nút Play/Pause tròn `w-8 h-8`, nút tiến bài `›`, và biểu tượng loa với thanh trượt âm lượng ngang khi hover (âm lượng mặc định 60%).
    - *Tối ưu Mobile*: ẩn khỏi header trên màn hình hẹp (`< 640px`), chuyển thành thẻ điều khiển nhạc chuyên dụng (`BgmDropdownCard`) ở đầu menu dropdown của Avatar (`.account-dropdown`).
    - *Điều phối âm thanh (`audioCoordinator`)*: tự động tạm dừng nhạc nền khi học sinh nghe audio bài học/luyện tập và tự động phát tiếp ngay khi kết thúc.
  - **Khối Chuỗi học và Tổng EXP** hiển thị lửa, tia sét và số, dùng `/me/progress` hiện có. Nhãn trợ năng đọc đầy đủ đơn vị. Tải lỗi dùng dấu “—”. Số đếm tăng tốc mượt mà và chỉ làm mới theo phiên tài khoản hoặc sự kiện tiến độ.
  - Nút chuông mở bảng thông báo mẫu. **Đọc tất cả** cập nhật dấu chưa đọc trong bản xem trước cục bộ.
- Nút chat nổi mở bản xem trước có lời chào. Khung nhập hiện ở trạng thái chưa hỗ trợ gửi.
- Menu avatar là dropdown neo dưới avatar, không dùng dialog/backdrop; chỉ có **Trang cá nhân, About, Upgrade plans, Đăng xuất** (kèm thẻ BGM trên mobile) theo yêu cầu tiếp theo của người dùng. Đóng khi bấm ra ngoài, Tab/Escape hoặc đổi trang; hỗ trợ phím mũi tên/Home/End. `/about` giới thiệu sản phẩm hiện có; `/upgrade-plans` có trạng thái chưa có thông tin gói, không tự thêm giá, checkout hoặc quyền thuê bao.
- Mobile: header gọn với brand, tiến độ và tài khoản. Điều hướng chính nằm dưới, giữ biểu tượng, nhãn và nền riêng cho mục hiện tại. Khi cuộn, thanh dưới cách mép màn hình và bo hai đầu, có đệm cho vùng thao tác hệ thống.
- Nút **KaZhen AI** đổi từ Bot01 sang Bot02 khi rê chuột và hiện dấu ba chấm trước lời chào VI/EN. Bấm nút mở khung chat nổi tại góc phải. Ô soạn tin dùng để xem trước giao diện. **Về đầu trang** xuất hiện khi cuộn xuống. Trên mobile, hai nút nằm trên thanh điều hướng đáy.
- **Bài học** là nơi vào vòng học. Trang **Lớp học** dùng banner có linh vật và nút nhập mã. Tên lớp và nút **Vào lớp** nằm trên một mặt thẻ liền nền, với tre và núi sát góc phải dưới. Trạng thái chờ duyệt và lớp trước đây nằm dưới lớp đang học.
- **Thử thách tuần (học sinh)**: Khung danh sách có chiều cao cố định và thanh phân trang đính sát đáy (`sticky bottom-0`). Ẩn tag múi giờ UTC+7.
- **Trang cá nhân** có banner danh tính, ba ô thống kê và các mục **Tổng quan**, **Bài nói & viết**, **Bảo mật**. Nút **Vào lớp mới** dẫn tới Lớp học. Bảng bài đã nộp hiển thị loại bài, ngày nộp, trạng thái và điểm đã công bố. Chi tiết bài và phản hồi mở trên trang theo URL. Cơ chế **EXP & Streak** dùng hộp thoại.
- Mục đang chọn có nhãn/`aria-current` phù hợp. Skip link tới nội dung, thứ tự focus và nhãn accessible được giữ. Mục không có quyền không trở thành lối truy cập nhờ sidebar.

### Giáo viên

Sidebar tổ chức các khu đang có quyền: **Học liệu / Lớp / Audio**, và điểm vào **Thử thách tuần** thuộc V2 hiện có. Không tạo khu quản trị người dùng, analytics hoặc quyền mới từ hình thức dashboard. Trên mobile dùng điều hướng gọn với nhãn đọc được; không ép thêm mục vào bar ba mục của học sinh. Đổi khu phải giữ cảnh báo/dữ liệu form chưa lưu theo hành vi hiện có; không remount để làm hiệu ứng đẹp hơn.

### Danh sách bài học và phân trang

Trang bài học hiển thị một ảnh banner KaZhen tĩnh theo tỷ lệ gốc. Nút **Học ngay** dẫn xuống mục **Chọn bài học**. Trên màn hẹp, nút nằm dưới ảnh trong cùng khung banner để chừa chỗ cho chữ thư pháp. Nút có hiệu ứng nhấn sáng ngắn và tôn trọng chế độ giảm chuyển động.

Card đặt tiêu đề và mô tả bên trái, hình minh họa hòa vào nền phía phải. Bài đọc dùng cành trúc trên nền núi xanh, bài ghép dùng trúc và đá, bài nghe dùng mây sóng tông xanh lam, trắc nghiệm dùng thư pháp tông đào, bài kết hợp dùng hoa tông hồng và bài chưa có loại dùng cảnh chùa. Loại bài tập được lấy từ phiên bản đã xuất bản. Nút và nhãn dùng bảng màu chủ đạo KaZhen. Phạm vi và phiên bản ở hàng trên, **Xem nhanh** và **Mở bài** ở hàng dưới với vùng bấm cao ít nhất 44 px.

Danh sách bài học dùng hai cột trên desktop và một cột dưới 640 px. Viền và bóng đổ nằm ở từng card. Danh sách cuộn theo trang và thanh phân trang nằm ngay sau danh sách. Mobile hiển thị Trước, trang hiện tại và Sau.

Ô tìm kiếm dùng component `SearchField` với cùng kiểu nút xóa và một viền focus. Prop `size` chọn chiều cao phù hợp. **Lịch sử luyện tập** có trang riêng tại `/?tab=history`, với bộ lọc trạng thái, phân trang và liên kết tiếp tục hoặc xem kết quả.

### Reader và luyện tập

Khung ứng dụng dùng ảnh nền hoa đào và dãy núi do người dùng cung cấp. Màn đăng nhập và đăng ký dùng nền ShapeGrid của React Bits.

Reader có chế độ đọc tập trung, pinyin, bản dịch và audio. Người học mở lượt luyện từ hành động ở đầu bài hoặc từ card của từng dạng bài. `/practice` dùng khung riêng với thanh tiến độ ở trên, câu hỏi hoặc thẻ ở giữa và phản hồi/hành động ở cuối. Bảng câu hỏi trắc nghiệm mở từ tiêu đề bài. Nút thoát đưa về đúng bài học.

- **Trắc nghiệm:** chọn đáp án rồi kiểm tra. Phản hồi có nhãn, biểu tượng, đáp án đúng và lời giải đã được máy chủ cấp.
- **Ghép từ:** chọn một thẻ mỗi cột để nhận phản hồi. Có thể ghép lại cặp sai, với điểm vẫn theo lần đầu.
- **Xếp câu, nghe phản xạ, lật thẻ:** cùng bố cục nhưng giữ điều khiển riêng. Xếp câu dùng khay thẻ. Nghe phản xạ đặt bản thu cạnh vùng nhập, hỗ trợ tốc độ chậm. Lật thẻ hiện nghĩa khi lật và lưu lựa chọn **Đã nhớ** hoặc **Ôn lại**.

#### Mascot và màn chuyển câu

Mascot suy nghĩ thỉnh thoảng hiện cạnh đề hoặc hướng dẫn sau một nhịp chờ. Chỗ đặt ảnh đã được dành sẵn trên các câu được chọn để các đáp án không nhảy. Sau khi người học xem phản hồi và tiếp tục, mascot có màn riêng ở giữa trang để ăn mừng chuỗi đúng hoặc động viên sau hai câu sai liên tiếp.

Lời khen và lời động viên thay đổi theo lượt xuất hiện. Ảnh và chữ mờ dần khi vào và ra. Nền kem được giữ liền mạch qua đoạn chuyển, tránh lộ mảng trắng sau ảnh. Màn tự chuyển sau khoảng **2,8 giây**. Khi bật giảm chuyển động, mascot dùng ảnh tĩnh và thông điệp vẫn đọc được.

Nếu bài có PDF gốc, màn động viên có mục **Ôn lại bài ngay** và danh sách tên tệp. Màn chờ người học chọn PDF hoặc bấm **Tiếp tục**. Lỗi tải tệp hiện ngay dưới danh sách và cho phép thử lại. PDF mở trong cùng tab; quay lại dùng lượt đã lưu.

### Đăng nhập và đăng ký

Hai màn dùng ShapeGrid làm nền gần trắng `#FFFEFD`, với nét lưới cam nhạt trôi chéo phía sau nội dung và form Clerk. Lưới vẽ lại khi vùng nền đổi kích thước. Chế độ giảm chuyển động dùng lưới tĩnh. Vòng lặp dừng khi tab ẩn hoặc canvas khuất khỏi màn hình.

Theo yêu cầu tiếp theo, tiêu đề tiếng Việt cố định là **“HỆ THỐNG LUYỆN TẬP TIẾNG TRUNG”**. Nét chữ SVG trích từ font Nunito Sans local (weight 800) được Motion vẽ và tô từng chữ từ trái sang phải, bắt đầu ngay; mỗi chữ 180 ms, cách nhau 45 ms, hoàn tất khoảng 1,3 giây rồi giữ rõ, lặp toàn tiêu đề sau 5,5 giây. Subtitle lật luân phiên ba câu sau mỗi 4,5 giây, dành sẵn chiều cao để form không nhảy. Có tiêu đề ngữ nghĩa cho screen reader và phiên bản tiếng Anh theo locale. Cả desktop/mobile đều hiển thị slogan; reduced motion dùng chữ tô đầy và subtitle đầu tiên tĩnh, tab ẩn dừng vòng chuyển động.

### Màn hẹp và khả năng tiếp cận

Thiết kế phải kiểm tra 320/390/768/1280 px, chiều cao thấp, VI/EN dài và zoom 200%. Bottom bar/action cần khoảng đệm nội dung và safe area; không che lựa chọn cuối, lỗi, bàn phím ảo hoặc control audio. Không tạo inner scroll cho câu hỏi/bài đọc chỉ để giữ card thấp. Hit area mục tiêu ≥44 px, focus rõ, dùng được bằng bàn phím. Sticky chỉ áp dụng nếu không che nội dung; reduced motion không làm mất thông tin. Đã kiểm tra các viewport này, 320×568, VI/EN, CSS zoom 200%, reduced motion và focus dialog trên Chrome local; bàn phím ảo/safe area trên thiết bị thật và browser zoom thật vẫn chưa kiểm chứng.

## 4. Áp dụng theo khu hiện có

| Khu | Tổ chức đã chọn | Ràng buộc giữ nguyên |
| --- | --- | --- |
| Bài học | Lời chào ngắn, banner tĩnh có nút **Học ngay**, tìm kiếm gọn và danh sách/card bài có nút mở bài. | Tự chọn bất kỳ bài xuất bản có quyền xem; không khóa tuần tự. Banner không đại diện dữ liệu tiến độ. |
| CTA học | **Tiếp tục học** khi có lượt dở dang thật và đích resume hợp lệ; nếu không có, dùng **Mở bài** hoặc hành động chọn bài phù hợp. | Nút không tự tạo lượt/resume dựa trên bài minh họa trong ảnh. |
| Đọc/nghe | Hanzi lớn, pinyin/dịch bật tắt, audio gần nội dung; hoạt động dễ tìm sau phần đọc hoặc khu cạnh. | Nội dung giáo viên, quyền nghe và lỗi grant giữ nguyên; không thêm TTS/ghi âm. |
| Màn luyện | Khung dùng chung cho năm dạng bài, với tiến độ, vùng bài tập và phản hồi tách rõ. | Chạm và bàn phím theo từng dạng; điểm, lời giải và trạng thái lưu theo phản hồi của API. |
| Kết quả/lịch sử | Điểm rõ, XP/streak phụ; quay bài/luyện lại phân cấp, lịch sử dễ đọc. | Thành công/thưởng chỉ sau backend xác nhận; lịch sử mở đúng lượt và theo quyền hiện tại. |
| Lớp học sinh | Danh sách lớp, mã tham gia và trạng thái membership trong khu Lớp học. | Pending/rejected/revoked có nhãn; không thay quy tắc duyệt/quyền học liệu. |
| Giáo viên | Danh sách học liệu/lớp/audio trước; editor chia nhóm thông tin, nội dung, hoạt động và preview. | Draft/publish/archive, upload và quyền giáo viên giữ nguyên; lỗi gần trường. |
| Weekly Challenge/bảng hạng | Cùng palette/font/phân cấp; luật và trạng thái lưu/nộp/công bố dễ thấy trong khu lớp. | Giữ BR-07/08, một lượt, hạn server, sửa trước nộp, công bố sau hạn và bảo mật danh tính. Không áp feedback ngay của V1 vào thử thách. |
| Hồ sơ/auth | Shell gọn, theme phần Clerk SDK hỗ trợ. | Không tạo auth mới; giữ lỗi, recovery và hành vi lưu locale. |

## 5. Icons, loading và motion

35 PNG thật trong [bộ icon hiện có](../apps/web/public/images/icons/README.md) tiếp tục dùng ở control/trạng thái; bộ này vẫn có màu xanh/mint, chưa được tạo lại. Sidebar/bar mobile dùng icon SVG nét đơn theo màu chữ để khớp mẫu. Ảnh sách ở màn xác thực có [thông tin nguồn](../apps/web/public/images/mo-kem/manifest.json). Chọn icon đúng ý nghĩa và có nhãn.

Favicon dùng `app/icon.svg` 32×32, cùng ba đường nét và màu với `BrandMark` quyển vở cam trong sidebar/auth. Áp dụng chung các route bằng metadata file của Next.js; không thêm bộ logo mới khác thiết kế đang dùng.

Theo yêu cầu custom cursor, app dùng [hai SVG tự vẽ](../apps/web/public/images/cursors/README.md) 32×32 px: mũi tên cam cho trạng thái thường, bàn tay kem viền cam cho link/nút/select/checkbox/radio và summary. CSS áp dụng khi thiết bị có hover và pointer fine, có hotspot và fallback native. Ô nhập giữ con trỏ text, disabled/busy giữ trạng thái riêng, banner giữ grab/grabbing; không có overlay JS hoặc hiệu ứng đuổi chuột. [Kiểm tra cursor local](./validation/svg-cursors-2026-10-03.md).

Loading theo tác vụ, không phần trăm giả; empty khác lỗi; thông báo lưu/hoàn thành dựa trên API. Motion ngắn để phản hồi thao tác, không trang trí liên tục. Animate UI/Motion trong đặc tả V1 là **lựa chọn prototype cần đánh giá**, không yêu cầu thêm dependency hoặc thay kiến trúc vì quyết định này.

## 6. Kết quả kiểm tra

Bản giao diện nền được kiểm trên build local. Màn luyện mới được kiểm trên Edge với viewport điện thoại và máy tính, dữ liệu giả lập, bàn phím, giảm chuyển động và trạng thái lỗi khi tải PDF. Kết quả theo từng trường hợp và các giới hạn được ghi trong [bằng chứng giao diện nền](./validation/mo-kem-ui-2026-10-03.md) và [kết quả luyện tập/PDF](./validation/practice-pdf-2026-12-04.md).

Tham chiếu: [bộ đề xuất và quyết định chọn mẫu](./design/orange-redesign-2026-10-03/README.md), [brief tạo ảnh](./design/orange-redesign-2026-10-03/prompts.md), [đặc tả UI V1](./v1-ui-refresh-spec.md).
