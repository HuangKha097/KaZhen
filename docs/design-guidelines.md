# KaZhen — định hướng giao diện Mơ & Kem

Cập nhật: **2026-10-03**. Người dùng chọn mẫu **01 — Mơ & Kem** và giao triển khai UI: sidebar trên desktop, điều hướng đáy trên mobile. **Đã triển khai và kiểm tra trên build production local**; phạm vi và giới hạn kiểm tra tại [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md).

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

- Desktop: sidebar nền kem sáng có brand, **Bài học / Lớp học** với icon và nhãn; chỉ thêm **Hồ sơ** khi Clerk xác nhận đã đăng nhập. Tab đang chọn dùng cùng màu với nền nội dung, nối sát mép sidebar qua hai đường cong lõm; icon/chữ cam và điểm nhấn nhỏ ở mép trái. Indicator chuyển theo URL bằng Motion dùng riêng cho desktop/mobile. Hover chỉ đổi màu chữ, không thêm nền hay đổi màu icon. Nội dung chính có độ rộng đọc phù hợp, header gọn.
- Shell được đặt một lần trong root `layout.tsx` bên trong `AppProviders`; các trang chỉ trả nội dung. Navbar/top bar giữ mounted khi điều hướng client giữa các trang workspace; cập nhật nhãn đang chọn theo URL. Auth và `/practice` giữ khung chuyên biệt hiện có.
- Top bar sticky ở `top: 0`, nền phủ toàn bộ chiều ngang vùng workspace sau sidebar. Nhóm bên trong giữ `max-width: 1160px` và padding cùng nội dung chính. Theo yêu cầu sau cùng, màu sắc/hình thức giữ nguyên khi cuộn, không thêm viền hoặc bóng đổ, không theo dõi scroll để đổi class. Dropdown dùng focus `preventScroll` để mở/đóng hoặc đổi mục bằng bàn phím không kéo trang khỏi vị trí đang đọc.
- Motion React dùng chung qua `PageMotion` ở root: fade chuyển route/tab, hiện các khối/card mới bằng dịch chuyển 8 px và opacity trong 180–220 ms; stagger tối đa 100 ms. Không key/remount children để tạo hiệu ứng. Navbar/avatar có hover/tap nhẹ; dropdown và dialog dùng Motion. `MotionConfig reducedMotion="user"` cùng `useReducedMotion` bỏ animation route/reveal/gesture khi thiết bị yêu cầu giảm chuyển động. CSS trạng thái/feedback hiện có tiếp tục hoạt động.
- Theo yêu cầu bổ sung ngày 2026-10-03 và 2026-10-04, nhóm hành động header (`workspace-header-actions`) được neo sát góc phải (`margin-left: auto`), bao gồm:
  - **Khối Trình phát Nhạc nền (BGM Player)** đặt ngay bên trái Khối Chuỗi học (Streak), có chiều cao `h-10` (`40px`) và bo góc `rounded-xl` (`12px`) đồng bộ hoàn toàn với Khối Streak.
    - *Trạng thái nghỉ (bình thường)*: hiển thị ô nhỏ `40px × 40px` với cụm sóng nhạc 4 vạch nhấp nhô màu xanh forest, bấm trực tiếp để bật/tắt nhạc.
    - *Khi rê chuột vào (Hover)*: neo mép phải (`right-0`) và **mở rộng sang bên trái** mượt mà, không làm dịch chuyển Khối Streak hay Avatar. Hiển thị tên bài hát (VI/EN), nút lùi bài `‹`, nút Play/Pause tròn `w-8 h-8`, nút tiến bài `›`, và biểu tượng loa với thanh trượt âm lượng ngang khi hover (âm lượng mặc định 60%).
    - *Tối ưu Mobile*: ẩn khỏi header trên màn hình hẹp (`< 640px`), chuyển thành thẻ điều khiển nhạc chuyên dụng (`BgmDropdownCard`) ở đầu menu dropdown của Avatar (`.account-dropdown`).
    - *Điều phối âm thanh (`audioCoordinator`)*: tự động tạm dừng nhạc nền khi học sinh nghe audio bài học/luyện tập và tự động phát tiếp ngay khi kết thúc.
  - **Khối Chuỗi học và Tổng EXP** cạnh avatar, dùng `/me/progress` hiện có; không tính thưởng ở client. Tải lỗi/chưa tải lần đầu dùng dấu “—”, không giả số 0. Số đếm tăng tốc mượt mà, không hiển thị số thập phân `.00`. Không gọi lại/reset chỉ vì đổi trang; làm mới khi đổi tài khoản hoặc quay lại cửa sổ/tab sau luyện tập. Nếu refresh nền lỗi, giữ số liệu đã xác nhận của đúng tài khoản. Mobile thu gọn nhãn/icon phụ; lựa chọn ngôn ngữ ở footer/hồ sơ để header không tràn.
- Menu avatar là dropdown neo dưới avatar, không dùng dialog/backdrop; chỉ có **Trang cá nhân, About, Upgrade plans, Đăng xuất** (kèm thẻ BGM trên mobile) theo yêu cầu tiếp theo của người dùng. Đóng khi bấm ra ngoài, Tab/Escape hoặc đổi trang; hỗ trợ phím mũi tên/Home/End. `/about` giới thiệu sản phẩm hiện có; `/upgrade-plans` có trạng thái chưa có thông tin gói, không tự thêm giá, checkout hoặc quyền thuê bao.
- Mobile: header brand/tài khoản ngắn, điều hướng đáy hai mục khi là khách, ba mục khi đã đăng nhập; mục hiện tại có nền cam mềm và indicator riêng. Sheet/menu chỉ dành cho hành động phụ khi cần, không thay điều hướng chính. Khách đi theo các luồng xác thực/quyền hiện có; không lộ học liệu riêng hoặc dữ liệu hồ sơ vì đổi shell.
- **Bài học** là nơi vào vòng học. Lớp học có khu riêng để nhập mã và xem trạng thái; nếu có việc cần xử lý, thông báo ngắn dẫn tới khu lớp thay vì đẩy toàn bộ khối lớp lên trước bài học.
- **Thử thách tuần (học sinh)**: Khung danh sách có chiều cao cố định đồng bộ với danh sách bài học; thanh phân trang đính sát đáy (`sticky bottom-0`); ẩn tag múi giờ UTC+7 để giao diện thoáng sạch.
- **Trang cá nhân**: Bỏ nút cài đặt thừa, thay nút "Bảo mật & Cài đặt Clerk" thành nút "Cài đặt bảo mật" tinh gọn.
- Mục đang chọn có nhãn/`aria-current` phù hợp. Skip link tới nội dung, thứ tự focus và nhãn accessible được giữ. Mục không có quyền không trở thành lối truy cập nhờ sidebar.

### Giáo viên

Sidebar tổ chức các khu đang có quyền: **Học liệu / Lớp / Audio**, và điểm vào **Thử thách tuần** thuộc V2 hiện có. Không tạo khu quản trị người dùng, analytics hoặc quyền mới từ hình thức dashboard. Trên mobile dùng điều hướng gọn với nhãn đọc được; không ép thêm mục vào bar ba mục của học sinh. Đổi khu phải giữ cảnh báo/dữ liệu form chưa lưu theo hành vi hiện có; không remount để làm hiệu ứng đẹp hơn.

### Danh sách bài học và phân trang

Theo yêu cầu React Bits và điều chỉnh banner tiếp theo, home dùng MorphSlider (melt nhẹ) làm banner ảnh toàn khung, không có chữ, CTA, mũi tên hoặc chấm chọn. Ba minh họa local Mơ & Kem tự chuyển sau 6 giây; hover/focus tạm dừng, vẫn có thể dùng phím trái/phải hoặc kéo để đổi ảnh. Reduced motion hoặc thiếu WebGL dùng ảnh tĩnh; phím trái/phải vẫn dùng được. Banner chỉ trang trí, không đại diện dữ liệu bài học hay đường resume; bài học và lịch sử/lượt đang làm vẫn nằm ở các khu/route hiện có.

Nút **Mở bài** trên card dùng trực tiếp class `primary` như **Mở lớp học**, không có màu nền/chữ/hover hoặc bo góc riêng. Mobile giữ nút icon gọn, hit area tối thiểu 44 px và aria-label đầy đủ, vẫn dùng nền primary.

Theo yêu cầu ngày 2026-10-03, danh sách bài học dùng khung cao cố định: 660 px trên desktop/tablet, 736 px trên mobile dưới 640 px. Thanh phân trang luôn nằm sát đáy khung, kể cả một trang, một bài, không có kết quả hoặc đang tải/lỗi; control không khả dụng được disable. Phần danh sách cuộn riêng khi vượt khung; đổi trang/bộ lọc đưa danh sách về đầu, không cuộn cả trang. Mobile hiển thị Trước / trang hiện tại / Sau để giữ control dễ bấm. Quy tắc cuộn này chỉ áp dụng danh sách, không áp dụng câu hỏi hoặc bài đọc.

### Reader và luyện tập

Reader có thể thu gọn shell để ưu tiên đọc/nghe. `/practice` dùng khung tập trung: câu hỏi/bảng ghép, tiến độ, xác nhận, feedback và đường về đúng bài. Không bắt buộc sidebar toàn app trong luyện tập. Giữ route/tab riêng, `activityId`, `lessonId`, `attemptId` và đường quay lại theo plan §2.2; không đưa đáp án/điểm/token vào URL.

Reader chỉ có nút bắt đầu trong từng card hoạt động, bỏ nhóm nút lặp ở cuối; nút trắc nghiệm không có emoji viết tay. Nhãn “Tiến độ câu hỏi” không có icon phụ. Feedback dùng “Đúng/Sai”, “Chính xác/Chưa chính xác”, “Lần đầu đúng/sai” thay thuật ngữ nội bộ “+1/0 đơn vị”; điểm vẫn theo BR-01 và câu trả lời đầu tiên, không đổi sang cộng 1 điểm cho từng câu.

### Đăng nhập và đăng ký

Hai màn dùng ShapeGrid làm nền trang trí gần trắng `#FFFEFD`, nét grid cam ở opacity 0,055 và lớp canvas opacity 0,55 theo yêu cầu làm sáng nền. Grid trôi chậm theo đường chéo phía sau story và form Clerk, không nhận pointer/focus, không che form hoặc nút quay lại. Bật reduced motion thì grid vẽ tĩnh; khi tab ẩn hoặc không thấy canvas thì dừng vòng animation. Luồng Clerk và chính sách đăng nhập/đăng ký không đổi.

Theo yêu cầu tiếp theo, tiêu đề tiếng Việt cố định là **“HỆ THỐNG LUYỆN TẬP TIẾNG TRUNG”**. Nét chữ SVG trích từ font Nunito Sans local (weight 800) được Motion vẽ và tô từng chữ từ trái sang phải, bắt đầu ngay; mỗi chữ 180 ms, cách nhau 45 ms, hoàn tất khoảng 1,3 giây rồi giữ rõ, lặp toàn tiêu đề sau 5,5 giây. Subtitle lật luân phiên ba câu sau mỗi 4,5 giây, dành sẵn chiều cao để form không nhảy. Có tiêu đề ngữ nghĩa cho screen reader và phiên bản tiếng Anh theo locale. Cả desktop/mobile đều hiển thị slogan; reduced motion dùng chữ tô đầy và subtitle đầu tiên tĩnh, tab ẩn dừng vòng chuyển động.

### Màn hẹp và khả năng tiếp cận

Thiết kế phải kiểm tra 320/390/768/1280 px, chiều cao thấp, VI/EN dài và zoom 200%. Bottom bar/action cần khoảng đệm nội dung và safe area; không che lựa chọn cuối, lỗi, bàn phím ảo hoặc control audio. Không tạo inner scroll cho câu hỏi/bài đọc chỉ để giữ card thấp. Hit area mục tiêu ≥44 px, focus rõ, dùng được bằng bàn phím. Sticky chỉ áp dụng nếu không che nội dung; reduced motion không làm mất thông tin. Đã kiểm tra các viewport này, 320×568, VI/EN, CSS zoom 200%, reduced motion và focus dialog trên Chrome local; bàn phím ảo/safe area trên thiết bị thật và browser zoom thật vẫn chưa kiểm chứng.

## 4. Áp dụng theo khu hiện có

| Khu | Tổ chức đã chọn | Ràng buộc giữ nguyên |
| --- | --- | --- |
| Bài học | Lời chào ngắn, banner minh họa toàn khung không chữ/nút, tìm kiếm gọn và danh sách/card bài có nút mở bài. | Tự chọn bất kỳ bài xuất bản có quyền xem; không khóa tuần tự. Banner không đại diện dữ liệu tiến độ. |
| CTA học | **Tiếp tục học** khi có lượt dở dang thật và đích resume hợp lệ; nếu không có, dùng **Mở bài** hoặc hành động chọn bài phù hợp. | Nút không tự tạo lượt/resume dựa trên bài minh họa trong ảnh. |
| Đọc/nghe | Hanzi lớn, pinyin/dịch bật tắt, audio gần nội dung; hoạt động dễ tìm sau phần đọc hoặc khu cạnh. | Nội dung giáo viên, quyền nghe và lỗi grant giữ nguyên; không thêm TTS/ghi âm. |
| Trắc nghiệm | Một câu làm trọng tâm, lựa chọn lớn, nút xác nhận gần câu; feedback cạnh hoặc dưới câu. | Chỉ hiển thị đúng/sai/lời giải khi API cho phép, tính điểm lựa chọn đầu như V1. |
| Ghép cặp | Hai nhóm thẻ rõ, vùng chọn/xác nhận sát bảng; trạng thái có chữ/ký hiệu. | Giữ chạm/phím và xác nhận; ghép lại để học không sửa điểm lần đầu. |
| Kết quả/lịch sử | Điểm rõ, XP/streak phụ; quay bài/luyện lại phân cấp, lịch sử dễ đọc. | Thành công/thưởng chỉ sau backend xác nhận; lịch sử mở đúng lượt và theo quyền hiện tại. |
| Lớp học sinh | Danh sách lớp, mã tham gia và trạng thái membership trong khu Lớp học. | Pending/rejected/revoked có nhãn; không thay quy tắc duyệt/quyền học liệu. |
| Giáo viên | Danh sách học liệu/lớp/audio trước; editor chia nhóm thông tin, nội dung, hoạt động và preview. | Draft/publish/archive, upload và quyền giáo viên giữ nguyên; lỗi gần trường. |
| Weekly Challenge/bảng hạng | Cùng palette/font/phân cấp; luật và trạng thái lưu/nộp/công bố dễ thấy trong khu lớp. | Giữ BR-07/08, một lượt, hạn server, sửa trước nộp, công bố sau hạn và bảo mật danh tính. Không áp feedback ngay của V1 vào thử thách. |
| Hồ sơ/auth | Shell gọn, theme phần Clerk SDK hỗ trợ. | Không tạo auth mới; giữ lỗi, recovery và hành vi lưu locale. |

## 5. Icons, loading và motion

35 PNG thật trong [bộ icon hiện có](../apps/web/public/images/icons/README.md) tiếp tục dùng ở control/trạng thái; bộ này vẫn có màu xanh/mint, chưa được tạo lại. Sidebar/bar mobile dùng icon SVG nét đơn theo màu chữ để khớp mẫu. Ba minh họa sách/cà phê/hội thoại đã được tạo riêng bằng image_gen, không cắt từ mockup; [nguồn asset](../apps/web/public/images/mo-kem/README.md). Chọn icon đúng ý nghĩa, có nhãn; không thêm tính năng vì hình minh họa.

Favicon dùng `app/icon.svg` 32×32, cùng ba đường nét và màu với `BrandMark` quyển vở cam trong sidebar/auth. Áp dụng chung các route bằng metadata file của Next.js; không thêm bộ logo mới khác thiết kế đang dùng.

Theo yêu cầu custom cursor, app dùng [hai SVG tự vẽ](../apps/web/public/images/cursors/README.md) 32×32 px: mũi tên cam cho trạng thái thường, bàn tay kem viền cam cho link/nút/select/checkbox/radio và summary. CSS áp dụng khi thiết bị có hover và pointer fine, có hotspot và fallback native. Ô nhập giữ con trỏ text, disabled/busy giữ trạng thái riêng, banner giữ grab/grabbing; không có overlay JS hoặc hiệu ứng đuổi chuột. [Kiểm tra cursor local](./validation/svg-cursors-2026-10-03.md).

Loading theo tác vụ, không phần trăm giả; empty khác lỗi; thông báo lưu/hoàn thành dựa trên API. Motion ngắn để phản hồi thao tác, không trang trí liên tục. Animate UI/Motion trong đặc tả V1 là **lựa chọn prototype cần đánh giá**, không yêu cầu thêm dependency hoặc thay kiến trúc vì quyết định này.

## 6. Tình trạng và bước triển khai

Đã triển khai theo yêu cầu trực tiếp: shell học sinh/giáo viên, trang bài học, khu lớp riêng tại `/classes`, hệ màu/font/control dùng chung, hồ sơ và khung xác thực. Reader/quiz/matching dùng theme chung và giữ logic luyện tập hiện có. Build/typecheck và 6 test API client đã qua; kiểm tra browser local có [bằng chứng riêng](./validation/mo-kem-ui-2026-10-03.md). Chưa deploy, chưa nghiệm thu thiết bị thật hoặc đo hiệu năng; không đổi trạng thái ticket V1/V2 hay lịch sử nghiệm thu cũ.

Tham chiếu: [bộ đề xuất và quyết định chọn mẫu](./design/orange-redesign-2026-10-03/README.md), [brief tạo ảnh](./design/orange-redesign-2026-10-03/prompts.md), [đặc tả UI V1](./v1-ui-refresh-spec.md).
