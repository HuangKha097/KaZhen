# Product Requirements Document (PRD) — KaZhen

> **Trạng thái nguồn chuẩn:** Tài liệu này quản lý toàn bộ yêu cầu sản phẩm, user stories, quy tắc nghiệp vụ (Business Rules), yêu cầu chức năng (FR), yêu cầu phi chức năng (NFR), tiêu chí nghiệm thu (AC) và trạng thái thực tế của tính năng.
> **Tham chiếu liên quan:** Thiết kế kỹ thuật tại [DESIGN.md](./DESIGN.md) · Kiến trúc hệ thống tại [ARCHITECTURE.md](./ARCHITECTURE.md) · Lịch sử quyết định tại [ADR.md](./ADR.md).

---

## 1. Mục tiêu sản phẩm & Người dùng mục tiêu

KaZhen là nền tảng học và luyện tập tiếng Trung tích hợp AI, kết nối người học và giáo viên trong một không gian học tập có kiểm soát theo lớp, phản hồi tức thì và duy trì thói quen học hằng ngày.

### 1.1. Ràng buộc & Đối tượng sử dụng

| Hạng mục | Quy định sản phẩm |
| --- | --- |
| **Người học mục tiêu** | Từ 18 tuổi trở lên, bắt đầu học tiếng Trung từ con số 0. |
| **Ngôn ngữ giảng dạy** | Tiếng Trung phổ thông (Mandarin), chữ Hán giản thể (Simplified Chinese) và Pinyin. |
| **Giáo trình** | Học liệu và chủ đề riêng do giáo viên biên soạn; không bắt buộc đóng khung theo cấp độ HSK cố định. |
| **Quy mô lớp học** | Mô hình một giáo viên phụ trách nhiều lớp (quy mô mục tiêu ban đầu: 51–200 học sinh, tải đồng thời mục tiêu QA: 30 học sinh). |
| **Ngôn ngữ giao diện** | Song ngữ Tiếng Việt (`vi`) và Tiếng Anh (`en`); chuyển ngôn ngữ UI không tự dịch hay làm thay đổi nội dung đề/điểm. |
| **Thiết bị ưu tiên** | Điện thoại thông minh và máy tính để bàn được ưu tiên ngang nhau cho mọi luồng học tập cốt lõi. |
| **Mô hình chi phí** | Miễn phí cho học sinh ở luồng học cốt lõi; ưu tiên hạ tầng miễn phí và Local AI tự chủ chi phí. |

### 1.2. Vai trò & Quyền hạn sản phẩm

Hệ thống vận hành với **hai vai trò tài khoản trong cơ sở dữ liệu** (`student`, `teacher`) cùng trạng thái khách (`guest`) và **tầng capability quản trị độc lập** (`admin_principals`):

- **Guest (Khách chưa đăng nhập):** Xem danh sách bài học công khai, đọc nội dung bài học công khai và xem danh mục gói nâng cấp tham khảo (`/upgrade-plans`), trang giới thiệu (`/about`). Muốn lưu tiến độ, luyện tập có ghi nhận hoặc vào lớp phải đăng nhập.
- **Student (Học sinh — mặc định khi đăng ký mới):** Tự chọn học mọi bài công khai hoặc bài riêng của lớp đã được duyệt; làm 5 dạng bài luyện tập; nhận điểm, XP và streak; tham gia Thử thách tuần (V2); nộp bài nói/viết (V3); sử dụng trợ lý ứng dụng & AI Tutor theo hạn mức; nộp hồ sơ đăng ký trở thành giảng viên.
- **Teacher (Giáo viên):** Tạo và quản lý lớp học, duyệt/từ chối/thu hồi thành viên; soạn bài nghe/đọc, tải audio, tạo bản nháp bài ôn từ PDF bằng AI, xem kết quả bài ôn lớp; tổ chức Thử thách tuần (V2); giao bài nói/viết và chấm điểm theo rubric kèm phản hồi (V3).
- **Admin Principal (Quản trị viên hệ thống — capability tách biệt):** Không phải một `users.role` thứ ba trong DB, mà lưu riêng tại `admin_principals` với 6 vai trò quản trị (`super_admin`, `ops_admin`, `teacher_reviewer`, `content_moderator`, `support`, `auditor`) ánh xạ sang permission hạt mịn, bắt buộc bật MFA trên Clerk và chịu giới hạn `ADMIN_IP_ALLOWLIST`. Tuyệt đối không có cơ chế break-glass để đọc bài nộp, rubric, nội dung chat, PDF hoặc media riêng tư của lớp học. Biến `TEACHER_REVIEWER_CLERK_IDS` được duy trì song song trong giai đoạn chuyển tiếp trước khi loại bỏ hoàn toàn.

---

## 2. Hành trình người dùng cốt lõi (User Journeys)

### 2.1. Hành trình học sinh
1. **Khám phá & Đăng nhập:** Xem bài công khai hoặc đăng nhập qua Clerk (Email/Username + mật khẩu, Google OAuth) để đồng bộ hồ sơ duy nhất.
2. **Gia nhập lớp học:** Nhập mã lớp 6 ký tự → trạng thái `pending` (chưa xem được bài riêng) → được giáo viên duyệt `approved` → mở quyền học liệu, thử thách và bài tập mở của lớp.
3. **Vòng học & Luyện tập (V1 + Multi-Mode):** Chọn tự do bất kỳ bài xuất bản nào có quyền xem (không khóa tuần tự) → đọc chữ Hán/Pinyin/nghĩa, nghe audio (tự tạm dừng nhạc nền BGM) → luyện tập (Trắc nghiệm, Ghép từ, Xếp câu, Nghe phản xạ, Lật thẻ) → xem mascot phản hồi, ôn lại PDF gốc (nếu có) và hỏi gợi ý từ KaZhen AI → hoàn thành lượt để nhận điểm, +10 XP và streak ngày Việt Nam.
4. **Thi đua Thử thách tuần (V2):** Đọc quy chế → bắt đầu lượt thi duy nhất trong tuần → chọn/sửa đáp án trước khi nộp (autosave có kiểm soát xung đột, không lộ đúng/sai trước hạn) → nộp đủ 100% câu trước deadline để nhận ngay +10 XP và streak → xem điểm, đáp án, lời giải và bảng xếp hạng lớp sau deadline.
5. **Nộp bài Nói & Viết (V3):** Mở đề nói/viết trong lớp → ghi âm trực tiếp trên trình duyệt (hoặc tải file audio) / gõ chữ Hán IME hoặc đính kèm ảnh viết tay → lưu nháp, xem/nghe kiểm tra trước khi nộp → nộp trước hạn để ghi nhận streak ngay và +10 XP ở lần nộp đầu tiên của bài → nhận điểm rubric và nhận xét khi giáo viên công bố.

### 2.2. Hành trình giáo viên
1. **Quản lý lớp:** Tạo lớp, cấp mã lớp 6 ký tự, duyệt đúng tài khoản học sinh thực tế và thu hồi quyền khi học sinh nghỉ/chuyển lớp.
2. **Biên soạn học liệu & Tạo đề từ PDF:** Soạn bài trực tiếp hoặc tải 1–3 file PDF để Local AI trích xuất văn bản/OCR và sinh bản nháp câu hỏi có dẫn chứng trang nguồn; cắt ảnh minh họa từ trang PDF, gắn audio, xem trước và xuất bản (`public` hoặc `class`).
3. **Tổ chức Thử thách tuần (V2):** Soạn bộ câu hỏi riêng cho lớp theo tuần lịch Việt Nam, đặt giờ mở và deadline trong tuần, xem trước và xuất bản (đề tự động khóa bất biến ngay khi có học sinh đầu tiên bắt đầu làm bài).
4. **Giao & Chấm bài mở theo Rubric (V3):** Soạn đề nói/viết kèm tiêu chí rubric và trọng số, xuất bản phiên bản đề bất biến; nghe audio / xem bài viết trong hàng đợi lớp, lưu nháp chấm, nhập nhận xét tổng bắt buộc rồi công bố điểm (hoặc mở lại lượt nộp / chấm lại có lý do kiểm toán).

---

## 3. Yêu cầu chức năng (Functional Requirements & User Stories)

| Mã | User Story | Hành vi bắt buộc | Phiên bản / Nhóm |
| --- | --- | --- | --- |
| **FR-01** | Là học sinh, tôi muốn đăng nhập và quay lại đúng dữ liệu học tập của mình. | Hỗ trợ Email/Username + mật khẩu và Google OAuth qua Clerk; username duy nhất; các phương thức đã liên kết xác minh quyền sở hữu trỏ về cùng một hồ sơ, lịch sử, XP và streak; hỗ trợ đăng xuất và quên mật khẩu qua mã xác minh email. | V1 B |
| **FR-02** | Là học sinh, tôi muốn vào đúng lớp và biết rõ trạng thái xét duyệt. | Nhập mã lớp → `pending` → giáo viên `approved` / `rejected` / `revoked`. Chỉ thành viên `approved` hiện hành mới xem được bài riêng, thử thách và bài giao của lớp. | V1 B |
| **FR-03** | Là học sinh, tôi muốn tự chọn bài học và nghe audio mẫu. | Tự chọn bất kỳ bài đã xuất bản trong phạm vi có quyền xem (**không khóa tuần tự**). Hiển thị chữ Hán, Pinyin/nghĩa bật tắt và trình phát audio hỗ trợ phát/tạm dừng/tua. Khách chỉ xem bài công khai. | V1 B |
| **FR-04** | Là học sinh, tôi muốn biết câu mình làm đúng/sai và lời giải thích. | Câu luyện tập tự chấm phản hồi ngay sau khi kiểm tra câu: kết quả đúng/sai, đáp án đúng và giải thích. Lưu tiến độ và kết quả lượt làm để tiếp tục (resume) hoặc xem lại trong lịch sử. | V1 B |
| **FR-05** | Là học sinh, tôi muốn luyện từ vựng qua game ghép cặp thoải mái. | Ghép chữ Hán với nghĩa hoặc Pinyin ở chế độ thoải mái (không đếm ngược, không giới hạn số lần sai); hỗ trợ thao tác chạm và bàn phím; tính điểm theo lần ghép đầu tiên của từng cặp. | V1 B |
| **FR-06** | Là học sinh, tôi muốn nộp bài nói để giáo viên đánh giá và phản hồi. | Ghi âm microphone trên web (trần 60s) hoặc tải lên 1 file audio theo D02/D06; nghe kiểm tra trước khi nộp; phân tách rõ trạng thái bản local / nháp đã lưu / đã nộp / chờ chấm / đã công bố. | V3 |
| **FR-07** | Là học sinh, tôi muốn nộp bài viết bằng chữ Hán hoặc ảnh viết tay. | Soạn chữ Hán hỗ trợ bộ gõ IME (chuẩn hóa NFC, không tự nộp khi nhấn Enter giữa composition) và/hoặc tải lên tối đa 3 ảnh viết tay theo `methodPolicy` của đề (D02/D06); không tự OCR hay chấm bằng AI. | V3 |
| **FR-08** | Là học sinh, tôi muốn nhận điểm rubric minh bạch và nhận xét từ giáo viên. | Giáo viên chấm trên snapshot rubric của phiên bản đề đã pin; server tính điểm thang 100 theo trọng số (D01); tách chấm nháp và công bố (D04); hỗ trợ chấm lại có lý do audit và giữ lịch sử bản đã công bố. | V3 |
| **FR-09** | Là học sinh, tôi muốn xem điểm bài làm và tích lũy XP riêng biệt. | Điểm bài làm (thang 100) và XP là hai đại lượng độc lập. Mỗi lượt luyện hoàn thành hợp lệ nhận +10 XP (kể cả luyện lại lượt mới); retry cùng một lượt không cộng trùng. | V1 B |
| **FR-10** | Là học sinh, tôi muốn duy trì chuỗi ngày học (streak) có bảo vệ ngày nghỉ. | Tính theo múi giờ `Asia/Ho_Chi_Minh` (đổi ngày lúc `00:00`, tuần Thứ Hai–Chủ Nhật); tăng tối đa 1 lần/ngày; tự động bảo vệ tối đa 1 ngày nghỉ đã qua mỗi tuần lịch khi chuỗi còn hiệu lực (giữ chuỗi, không tăng số ngày). | V1 B |
| **FR-11** | Là học sinh, tôi muốn tham gia Thử thách tuần công bằng trong lớp. | Đúng 1 thử thách tính hạng/lớp/tuần Việt Nam; câu chọn một đáp án soạn riêng; khóa đề ngay khi có lượt bắt đầu đầu tiên; 1 lượt duy nhất/học sinh, sửa được trước nộp, ẩn kết quả trước hạn; nộp đủ 100% câu trước hạn nhận ngay +10 XP & streak; sau hạn công bố bảng hạng lớp (điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng `1, 1, 3`). | V2 |
| **FR-12** | Là giáo viên, tôi muốn tự biên soạn, xem trước và xuất bản học liệu. | Soạn bài, câu hỏi, đáp án, giải thích; chọn phạm vi `public` hoặc `class`, lịch mở/đóng tùy chọn; bắt buộc đủ đáp án/giải thích/audio khi xuất bản; lưu nháp và xem trước không lộ cho học sinh. | V1 B |
| **FR-13** | Là giáo viên, tôi muốn tải lên và bảo vệ audio bài học của lớp. | Tải audio (MP3/M4A/WAV ≤ 20 MB, ≤ 5 phút), nghe thử trước khi xuất bản; audio bài riêng chỉ phát cho thành viên có quyền qua luồng kiểm quyền của backend. | V1 B |
| **FR-14** | Là người dùng, tôi muốn trải nghiệm nhất quán bằng Tiếng Việt/Tiếng Anh trên cả điện thoại và máy tính. | Lưu tùy chọn ngôn ngữ `vi`/`en`; hiển thị rõ trạng thái `loading`, `empty`, `saving`, `error`; phân biệt đúng/sai bằng chữ + biểu tượng kèm màu sắc; hiển thị rõ dấu Tiếng Việt, Pinyin và Hán tự. | V1 B |
| **FR-15** | Là giáo viên và học sinh, tôi muốn tạo bài ôn từ PDF bằng AI và luyện đa dạng dạng bài. | Giáo viên tải 1–3 PDF (≤ 25 MiB/file) để Local AI tạo nháp 5 dạng luyện (`quiz`, `matching`, `sentence_order`, `dictation`/nghe phản xạ, `flashcard`), duyệt/cắt ảnh trang nguồn và lưu PDF gốc có xác thực. Học sinh luyện 5 dạng bài với phản hồi mascot và mở xem lại PDF gốc khi cần ôn tập. | Mở rộng trên V1/AI |
| **FR-16** | Là người dùng, tôi muốn có trợ lý hướng dẫn và AI Tutor hỗ trợ theo ngữ cảnh trang đang học. | Hỗ trợ FAQ thao tác hệ thống theo vai trò (không trừ lượt Tutor) và AI Tutor giải đáp/gợi ý bài học, câu đang luyện theo hạn mức gói (`Free` 5 lượt dùng thử một lần, `Student Plus` / `Teacher Pro` theo hạn mức tháng UTC); tuyệt đối không làm lộ đáp án câu chưa trả lời hoặc đề thi chưa công bố. | Mở rộng AI |
| **FR-17** | Là người dùng, tôi muốn nộp hồ sơ đăng ký làm giảng viên để được xét duyệt minh bạch. | Tài khoản `student` đủ điều kiện hồ sơ Clerk điền thông tin chuyên môn và đính kèm 1–3 minh chứng (PDF/JPG/PNG ≤ 2 MiB/tệp); reviewer được phân quyền duyệt/từ chối/yêu cầu bổ sung/đình chỉ nguyên tử kèm thông báo email qua outbox. | Mở rộng Vận hành |
| **FR-18** | Là quản trị viên vận hành, tôi muốn quản trị người dùng, nội dung công khai, AI Tutor, hàng đợi hệ thống và kiểm toán an toàn mà không xâm phạm dữ liệu học tập riêng tư. | Mọi API `/api/v1/admin/*` yêu cầu IP allowlist, MFA step-up (`fva` L1/L2/L3), phiên console riêng (idle 15p/tối đa 8h), Action Intent cho thao tác L3 (luật 4 mắt khi cấp quyền admin), che PII mặc định, ghi nhật ký kiểm toán chuỗi băm (hash-chain) lưu 365 ngày trong cùng giao dịch và xuất luồng `.xlsx` trực tiếp về máy. | Admin Console |
| **FR-19** | Là hệ thống và quản trị viên an ninh, tôi muốn phát hiện sớm spam/lạm dụng API và áp dụng biện pháp bảo vệ đảo ngược được. | Giới hạn tần suất toàn cục theo nhóm route; thu thập tín hiệu hành vi bất thường (không lưu nội dung chat/PII thô); tự động áp dụng hạn chế tạm thời có thời hạn (kèm thông báo chung trên `/me` và email gom lô, không lộ luật phát hiện); việc tạm khóa tài khoản (`suspended`) bắt buộc do quản trị viên quyết định ở mức `L2`. | Security & Abuse Defense |

---

## 4. Quy tắc nghiệp vụ cốt lõi (Business Rules — Locked)

### 4.1. Bộ quy tắc nền tảng V1 & V2 (`BR-01` → `BR-08`)

- **BR-01 (Hoàn thành & Chấm điểm luyện tập):**
  - Lượt luyện hoàn thành khi trả lời đủ toàn bộ đơn vị bắt buộc và được server ghi nhận thành công; không đặt ngưỡng điểm tối thiểu để chặn hoàn thành.
  - Công thức chấm cho các dạng có đáp án đúng/sai: $\text{Điểm} = 100 \times \frac{\text{Số đơn vị đúng}}{\text{Tổng số đơn vị}}$ ($\text{Tổng} > 0$), tính theo **lựa chọn đầu tiên** của mỗi đơn vị trong lượt luyện (sửa lại sau phản hồi không đổi điểm lượt đó). Dạng `flashcard` ghi nhận tự đánh giá (`remembered` / `review`) với điểm `null`.
  - Hiển thị điểm làm tròn 2 chữ số thập phân; khi xếp hạng thi đua (V2) bắt buộc dùng giá trị thực chưa làm tròn.
- **BR-02 (Sổ cái XP):**
  - Mỗi lượt luyện tập hoàn thành hợp lệ nhận **+10 XP**, kể cả khi tạo lượt mới luyện lại cùng bài; không giới hạn số lượt mới trong ngày.
  - Gửi lại (retry) hoặc mở lại cùng một lượt đã hoàn thành không cộng XP lần hai.
  - Nộp hợp lệ Thử thách tuần (V2) nhận ngay **+10 XP** (không chờ đến giờ công bố bảng hạng). XP phản ánh mức độ chuyên cần, không cộng vào điểm xếp hạng lớp.
- **BR-03 (Chuỗi ngày học — Streak & Bảo vệ ngày nghỉ):**
  - Múi giờ chuẩn: `Asia/Ho_Chi_Minh` (UTC+7), chuyển ngày lúc `00:00:00`, tuần lịch tính từ Thứ Hai đến Chủ Nhật.
  - Ngày đầu tiên có hoạt động hoàn thành/nộp hợp lệ đạt `streak = 1`; nhiều hoạt động trong cùng một ngày chỉ tăng tối đa 1 ngày streak.
  - Một ngày đã khép lại không có hoạt động, nếu chuỗi đang hiệu lực và tuần lịch đó chưa dùng quyền bảo vệ, được tự động kích hoạt **Streak Freeze** (giữ nguyên chuỗi, không cộng thêm ngày). Nghỉ ngày thứ hai trong cùng tuần làm đứt chuỗi về `0` (hoạt động kế tiếp bắt đầu lại từ `1`).
- **BR-04 (Quyền truy cập học liệu, lớp học & Bảo mật danh tính):**
  - Học liệu `public`: khách và mọi học sinh xem được. Học liệu `class`: chỉ giáo viên chủ lớp và thành viên có trạng thái `approved` hiện tại được truy cập.
  - Thành viên `pending`, `rejected`, `left`, `revoked` bị chặn ngay lập tức khỏi đề riêng, audio riêng và thử thách của lớp; lịch sử học và tổng XP cá nhân đã ghi nhận hợp lệ trước đó vẫn được bảo toàn.
  - Bảng xếp hạng lớp chỉ chứa thành viên đang `approved` tại thời điểm truy vấn và chỉ hiển thị `displayName`, điểm, thời gian làm bài và thứ hạng — tuyệt đối không lộ email, Clerk ID, số điện thoại hay bài làm riêng của học sinh khác.
- **BR-05 (Vòng đời xuất bản học liệu):**
  - Trạng thái học liệu gồm `draft`, `published`, `archived`. Học sinh chỉ nhìn thấy và bắt đầu lượt mới trên bản `published`.
  - Không cho phép xuất bản hoạt động thiếu đáp án, thiếu lời giải bắt buộc hoặc gắn audio chưa sẵn sàng.
  - Mọi chỉnh sửa học liệu về sau không làm thay đổi kết quả hoặc bản chụp của các lượt đã ghi nhận; `archived` chặn mở lượt mới nhưng giữ quyền xem lịch sử hợp lệ.
- **BR-06 (Tính trung thực khi ghi nhận trạng thái):**
  - Giao diện chỉ hiển thị "Đã lưu", "Đã nộp" hoặc cộng thưởng sau khi backend xác nhận giao dịch bền vững.
  - Tải lại trang hoặc đăng nhập trên thiết bị khác đọc lại đúng dữ liệu đã lưu; khi mạng lỗi phải phân biệt rõ phần đã lưu trên server với bản sửa cục bộ và cho phép thử lại idempotent mà không nhân đôi bản ghi hay xóa mất dữ liệu.
- **BR-07 (Thử thách tuần — V2):**
  - Đúng **1 thử thách tính hạng / lớp / tuần lịch Việt Nam**, lịch mở (`startAt`) và hạn nộp (`deadline`) nằm trong cùng tuần đó (`startAt < deadline`).
  - Dùng bộ câu hỏi trắc nghiệm một đáp án soạn riêng cho kỳ thi (không dùng lại nguyên câu đã công khai đáp án, không gộp game hay bài nói/viết chấm tay).
  - Đúng **1 lượt duy nhất / học sinh / thử thách**. Trước khi nộp được phép sửa đáp án và không hiển thị đúng/sai; reload/resume giữ nguyên mốc `startedAt` ban đầu (thời gian làm bài tính cả khoảng mất mạng).
  - Phải trả lời đủ **100% câu hỏi** và được server ghi nhận **nghiêm ngặt trước `deadline`** (`now < deadline`). Đúng hoặc sau `deadline` từ chối nộp mới, không tự động nộp bài dở dang và không mở lượt thi lại.
  - Ngay khi có học sinh đầu tiên bắt đầu làm bài, toàn bộ đề, đáp án, quy tắc và lịch thi bị **khóa bất biến (`isLocked = true`)**.
- **BR-08 (Công bố kết quả & Xếp hạng đồng hạng — V2):**
  - Trước `deadline`: học sinh chỉ thấy biên nhận đã nộp và thời điểm hẹn công bố; tuyệt đối không trả điểm, thứ hạng hay đáp án qua API.
  - Từ `deadline` trở đi: công bố điểm, lời giải và bảng xếp hạng cho lớp theo thứ tự **điểm chưa làm tròn giảm dần**, tiếp theo **thời gian hoàn thành (`durationSeconds`) tăng dần**.
  - Nếu bằng cả điểm chưa làm tròn lẫn thời gian, áp dụng quy tắc đồng hạng cạnh tranh chuẩn **`1, 1, 3`** (hai người đồng hạng 1 thì người kế tiếp xếp hạng 3), tính trên toàn tập bài nộp hợp lệ của thành viên đang `approved` trước khi phân trang.

### 4.2. Chính sách nghiệp vụ Bài mở & Rubric V3 (`D01` → `D08`, đã phê duyệt)

| Mã | Quy tắc nghiệp vụ V3 đã khóa |
| --- | --- |
| **D01** | **Rubric & Công thức điểm:** Giáo viên định nghĩa danh sách tiêu chí có `maxScore > 0` và `weight > 0`. Server tính điểm tổng $\text{totalRaw} = 100 \times \frac{\sum (\text{weight}_i \times \text{score}_i / \text{maxScore}_i)}{\sum \text{weight}_i}$ (không làm tròn từng tiêu chí trước khi cộng); lưu cả `totalRaw` và chuỗi hiển thị làm tròn half-up 2 chữ số thập phân (`displayTotal`). |
| **D02** | **Điều kiện nội dung hợp lệ:** Bài nói yêu cầu đúng 1 audio đã xác nhận `ready` (decode được codec & thời lượng dương). Bài viết theo `methodPolicy` của đề (`text`, `image`, hoặc `text_image`): văn bản chuẩn hóa NFC không chỉ chứa khoảng trắng; ảnh thực đã decode kích thước hợp lệ. |
| **D03** | **Bất biến bản nộp & Mở lại có kiểm soát:** Học sinh sửa nháp tự do trước khi nộp; mỗi `submissionRevision` đã nộp là bất biến. Chỉ giáo viên chủ lớp mới được cấp `reopenPermit` (khi lớp còn `active` và lịch còn hiệu lực) cho đúng 1 revision kế tiếp trên cùng phiên bản đề đã pin. |
| **D04** | **Tách chấm nháp & Công bố:** Giáo viên lưu nháp chấm riêng (học sinh không thấy nháp, bài chờ chấm không hiển thị điểm `0` giả). Chỉ công bố khi chấm đủ mọi tiêu chí và có `overallFeedback` không rỗng. Chấm lại (regrade) tạo `assessmentRevision` mới bắt buộc kèm `regradeReason`, giữ nguyên các bản công bố trước trong lịch sử. |
| **D05** | **Lịch mở/đóng & Pin phiên bản đề:** Nộp hợp lệ khi `opensAt <= now < deadline` (nếu có đặt lịch). Sửa đề sau khi đã có học sinh tạo slot sẽ sinh `openActivityVersions` mới cho người chưa bắt đầu, trong khi slot đã mở giữ nguyên phiên bản đề đã pin. Lưu trữ (`archived`) chặn mọi thao tác ghi mới của học sinh nhưng vẫn cho phép giáo viên chấm và công bố bài đã nộp. |
| **D06** | **Giới hạn định lượng bản đầu (`v3-initial-2026-10-05`):** Audio: đúng 1 file ≤ `5 MiB`, ≤ `60 giây` (allowlist container/codec được xác minh thực tế từ file/provider). Ảnh: tối đa 3 file JPEG/PNG/WebP, mỗi file ≤ `2 MiB`, cạnh ≤ `4096 px`, ≤ `16 MP` (chưa hỗ trợ HEIC). Văn bản NFC ≤ `5.000 code points`; JSON body V3 ≤ `128 KiB`; upload intent TTL `15 phút`; media grant TTL `60 giây`. |
| **D07** | **Lưu trữ, Dọn file mồ côi & Mục tiêu khôi phục:** Không đặt TTL tự xóa lịch sử bài nộp/nháp/điểm; chỉ dọn asset mồ côi sau `24 giờ` khi `0 references` và không có `backupHolds`. Khi thiếu hoặc không xác minh được quota phải chặn cấp upload intent mới. Mục tiêu sao lưu binary V3: 7 bản mã hóa riêng tư, RPO ≤ 24h, RTO ≤ 4h, trần policy `50 MiB` dataset / `500 MiB` lưu giữ. |
| **D08** | **Phần thưởng V3 độc lập:** Ghi nhận ngày hoạt động streak Việt Nam ngay khi commit bài nộp hợp lệ. Thưởng **+10 XP duy nhất ở lần nộp hợp lệ đầu tiên** cho mỗi cặp `(activityId, userId)` trong sổ cái riêng `openRewardEvents` (cộng gộp vào tổng XP hiển thị nhưng không sửa sổ cái V1/V2; nộp lại sau reopen hay chấm lại nhận `+0 XP`; không tính vào Leaderboard V2). |
| **Nhóm C** | **Quyền riêng tư sau khi rời lớp:** Bài nộp, media và điểm chỉ thuộc chủ bài và giáo viên hiện đang quản lý lớp. Khi học sinh rời lớp hoặc bị thu hồi quyền (`left`/`revoked`), học sinh mất quyền xem đề, học liệu lớp, nháp và mọi quyền ghi, nhưng **vẫn xem lại được nội dung/media bài mình đã nộp cùng điểm và nhận xét đã công bố** (projection an toàn đã lược bỏ tiêu đề/hướng dẫn/học liệu của lớp). |

---

## 5. Yêu cầu phi chức năng (Non-Functional Requirements)

- **NFR-01 — Hiệu năng & Ngưỡng đo (Quyết định 18A):** Dưới điều kiện tải mục tiêu 30 phiên học sinh đồng thời trên mạng 4G ổn định và backend đã khởi động ấm (warm):
  - Hiển thị nội dung chính `LCP ≤ 2,5 giây` (p75), `INP ≤ 200 ms`, `CLS ≤ 0,1`.
  - Phản hồi API chấm/lưu `≤ 1,5 giây` (p95); thời gian bắt đầu phát audio `≤ 2,0 giây` (p95).
  - Cold start trên gói Render Free được đo tách biệt; UI phải hiển thị trạng thái kết nối/chờ và cho phép thử lại an toàn mà không báo thành công giả.
- **NFR-02 — Bảo mật & Phân quyền:**
  - Mọi quyết định phân quyền, chấm điểm, tính thời gian và cộng thưởng thực hiện tại NestJS backend; không tin `userId`, `role`, `score`, `xp` hoặc đồng hồ từ phía client.
  - CORS chỉ chấp nhận danh sách origin tường minh (cấm wildcard `*.vercel.app`). Mọi tài liệu/media riêng tư trả `Cache-Control: no-store` và thu hồi quyền truy cập ngay khi membership bị hủy.
  - Không ghi log mật khẩu, token, mã xác minh, vé media grant hay nội dung bài làm riêng tư.
- **NFR-03 — Độ tin cậy & Khôi phục thảm họa (Quyết định 15A/19A):**
  - Sử dụng giao dịch đa tài liệu (MongoDB Replica Set snapshot/majority) kết hợp unique indexes và idempotency keys để chống ghi trùng khi mạng chập chờn hoặc gửi đồng thời.
  - Sao lưu cơ sở dữ liệu hằng ngày dạng mã hóa `AES-256-GCM` kèm checksum `SHA-256`, giữ 7 bản thành công gần nhất; mục tiêu vận hành `RPO ≤ 24 giờ` và `RTO ≤ 4 giờ`.
- **NFR-04 — Khả năng tiếp cận & Tương thích thiết bị (Quyết định 17A):**
  - Ma trận trình duyệt mục tiêu: Chrome/Edge trên máy tính, Chrome trên Android và Safari trên iPhone (2 phiên bản chính gần nhất), đáp ứng chiều rộng từ `320 px` đến `1280+ px` và phóng đại `200%`.
  - Vùng chạm tương tác chính `≥ 44 px`, điều hướng được bằng bàn phím, tôn trọng `prefers-reduced-motion` và đạt độ tương phản chữ theo chuẩn hệ thiết kế.
- **NFR-05 — Ràng buộc ngân sách (Quyết định 4A):**
  - Ưu tiên vận hành ở mức ngân sách `0 USD/tháng` cho giai đoạn phát triển/preview và tự chủ suy luận bằng Local AI; khi chạm ngưỡng quota dịch vụ phải trả mã lỗi rõ ràng, không tự động nâng gói trả phí.

---

## 6. Tiêu chí nghiệm thu (Acceptance Criteria)

### 6.1. Tiêu chí V1 B (`AC-01`..`AC-06`, `AC-09`, `AC-10`) & V2 (`AC-07`, `AC-08`)

| Mã | Điều kiện nghiệm thu bắt buộc |
| --- | --- |
| **AC-01** | Đăng ký, đăng nhập Email/Username + mật khẩu, Google OAuth, liên kết tài khoản, đăng xuất và khôi phục mật khẩu hoạt động thật; các phương thức liên kết truy xuất cùng một hồ sơ/XP/streak. |
| **AC-02** | Luồng nhập mã lớp → `pending` → `approved` vận hành đúng; tài khoản chưa duyệt, bị thu hồi hoặc thuộc lớp khác bị chặn 403/404 khỏi học liệu riêng; học sinh không gọi được API giáo viên. |
| **AC-03** | Giáo viên soạn, tải/nghe audio, xem trước và xuất bản bài thật; bản nháp hoặc bài thiếu dữ liệu bắt buộc không xuất hiện với học sinh; học sinh tự do chọn bài có quyền mà không bị khóa tuần tự. |
| **AC-04** | Bài luyện tập và game ghép cặp phản hồi ngay; tính điểm chính xác theo lựa chọn đầu tiên của từng đơn vị (BR-01); sửa lại sau phản hồi không làm tăng điểm lượt đang làm. |
| **AC-05** | Hai lượt luyện độc lập hoàn thành thật nhận tổng +20 XP; retry/reload cùng một lượt nhận +0 XP; lượt bỏ dở hoặc lỗi mạng chưa hoàn thành không phát sinh thưởng. |
| **AC-06** | Streak tính đúng theo ngày Việt Nam, tối đa 1 lần tăng/ngày, tự động bảo vệ 1 ngày nghỉ/tuần lịch và reset đúng khi nghỉ quá giới hạn theo BR-03. |
| **AC-07** | **Thử thách tuần (V2):** 1 kỳ/lớp/tuần Việt Nam; 1 lượt/học sinh; sửa đáp án trước nộp không lộ kết quả; tự khóa đề ngay khi có lượt bắt đầu đầu tiên; nộp đủ 100% câu trước `deadline` nhận ngay +10 XP & streak (retry không cộng trùng); từ chối nộp mới tại và sau `deadline`. |
| **AC-08** | **Bảng xếp hạng lớp (V2):** Ẩn điểm/hạng/đáp án trước `deadline`; công bố sau `deadline` đúng thứ tự điểm chưa làm tròn giảm dần → thời gian tăng dần → đồng hạng `1, 1, 3`; chỉ hiện thành viên đang `approved` với `displayName`, không rò rỉ PII. |
| **AC-09** | Giao diện `vi`/`en`, font chữ Hán/Pinyin/Việt, trình phát audio, biểu mẫu và bài luyện thao tác tốt bằng cảm ứng và bàn phím trên cả điện thoại và máy tính; trạng thái đúng/sai không chỉ dựa vào màu sắc. |
| **AC-10** | Dữ liệu tiến độ/kết quả bền vững sau khi reload hoặc đổi thiết bị; lỗi mạng không tạo thông báo thành công giả, không nhân đôi lượt làm/XP và không rò rỉ dữ liệu người dùng khác. |

### 6.2. Tiêu chí Bài mở & Rubric V3 (`V3-AC-01`..`V3-AC-08`)

| Mã | Điều kiện nghiệm thu bắt buộc |
| --- | --- |
| **V3-AC-01** | Giáo viên soạn, xem trước, xuất bản và lưu trữ đề nói/viết kèm rubric hợp lệ; chỉnh sửa đề tạo phiên bản mới mà không làm biến đổi snapshot của các bài đã pin/nộp/chấm. |
| **V3-AC-02** | Học sinh ghi âm web hoặc tải file audio, nghe lại và nộp bài nói; xử lý rõ lỗi từ chối mic, thiết bị bận, sai codec/giới hạn D06 và luôn có đường upload dự phòng. |
| **V3-AC-03** | Học sinh gõ chữ Hán qua IME (không bị submit nhầm khi đang gõ tổ hợp phím) và/hoặc tải ảnh viết tay đúng `methodPolicy`, lưu nháp và khôi phục chính xác sau khi tải lại trang. |
| **V3-AC-04** | Lưu nháp kiểm soát xung đột đa tab bằng OCC (`409` kèm `currentRevision` để hợp nhất, không ghi đè âm thầm); nộp bài và retry cùng `operationKey` trả đúng biên nhận bất biến. |
| **V3-AC-05** | Giáo viên chấm đủ tiêu chí, server tính đúng công thức trọng số D01, ẩn nháp chấm và không hiển thị điểm `0` giả khi chờ chấm; chấm lại bắt buộc lý do và giữ nguyên lịch sử bản đã công bố. |
| **V3-AC-06** | Bảo mật tuyệt đối bài nộp và media riêng tư (kể cả bản gốc, phái sinh, thumbnail và HTTP Range) cho đúng chủ bài và giáo viên chủ lớp hiện hành; áp dụng đúng projection lịch sử cá nhân sau khi rời lớp (Nhóm C). |
| **V3-AC-07** | Nộp bài mở hợp lệ ghi nhận ngay ngày hoạt động streak Việt Nam và cộng +10 XP duy nhất ở lần nộp đầu tiên của mỗi `activityId × userId` (D08); bảo toàn nguyên vẹn sổ cái V1/V2. |
| **V3-AC-08** | Vượt qua đầy đủ kiểm thử thiết bị vật lý, tải 30 người trên 4G, ngưỡng hiệu năng, sao lưu & diễn tập khôi phục cả database lẫn binary media riêng tư trên môi trường production trước khi phát hành chính thức. |

---

### 6.3. Ưu đãi và thanh toán

- Admin có quyền vận hành được cấp hoặc thu hồi ưu đãi theo tài khoản, đúng gói của vai trò hiện có. Thời hạn 7, 15, 30 hoặc 90 ngày, hoặc tùy chỉnh từ 1 đến 365 ngày. Cấp lại cần xác nhận và lý do.
- Ưu đãi hết hạn hoặc được thu hồi thì quyền lợi trở về gói hợp lệ đang có. Người dùng giữ dữ liệu học tập. Gói trả phí đang hoạt động được bảo toàn và chặn cấp chồng ưu đãi. Cấp ưu đãi không tạo đơn, giao dịch hay doanh thu.
- Khách hàng xem giá chuẩn theo tháng hoặc năm, mua gói qua VietQR và xem lịch sử ở **Hồ sơ → Thanh toán**. Đơn đã tạo và thời hạn quyền lợi cũ được giữ theo dữ liệu đã lưu.
- Số điện thoại là thông tin cá nhân tùy chọn. Người dùng có thể thêm, sửa hoặc xóa mà vẫn đăng nhập, mua gói và nhận ưu đãi.

## 7. Trạng thái tính năng thực tế (Feature Status)

> **Nguyên tắc minh bạch:** Bảng dưới phản ánh chính xác trạng thái mã nguồn và mức độ kiểm chứng thực tế tính đến hiện tại; không đồng nhất việc đã có code hay chạy preview với việc đã nghiệm thu production.

| Nhóm tính năng | Trạng thái mã nguồn | Mức độ kiểm chứng & Chốt còn mở |
| --- | --- | --- |
| **Hybrid AI Engine v2.2** | **In Review — internal trial sau feature flag** | Teacher Free 2 PDF/tổng 50 trang; Teacher Pro 4 PDF/tổng 150 trang. Knowledge Base, Gemini draft + Local validator. Credit PDF có ước tính, tạm giữ, quyết toán và lịch sử, tách lượt Tutor. Admin đối soát và điều chỉnh có audit. Production Gemini bị khóa; benchmark A/B/C, chuyên gia tiếng Trung, provider thật/Free Tier và allowance production **Chưa kiểm chứng/chưa chốt**. [Thiết kế và checkpoint](./DESIGN.md#54-hybrid-ai-engine-v22--internal-trial-in-review). |
| **V1 B — Tài khoản, Lớp, Bài Nghe/Đọc, Trắc nghiệm, Ghép từ, Audio riêng, XP & Streak** | **Đã triển khai** | **Đã nghiệm thu phạm vi V1 B.** Đang vận hành trên môi trường preview (`kazhen_dev` / Clerk development). Mở rộng vận hành chính thức cho học sinh thật vẫn cần custom domain, Clerk production instance và DB `kazhen_prod` độc lập. |
| **Mở rộng Luyện tập (5 dạng bài) & Tạo bài ôn từ PDF bằng Local AI** | **Đã triển khai** | **Đã kiểm chứng cục bộ** (API contract, trình duyệt desktop/mobile viewport, Docker Compose với `Qwen3.5-4B` và `PaddleOCR-VL-1.6` thật). Chưa kiểm chứng tải đồng thời nhiều giáo viên tạo đề PDF trên hosting từ xa. |
| **V2 — Weekly Challenge & Leaderboard trong lớp** | **Đã triển khai** | **13/17 hạng mục hoàn tất** (logic khóa đề, 1 lượt, autosave OCC, atomic submit +10 XP, xếp hạng `1, 1, 3`, backup/restore preview `kazhen_dev` đạt RTO ~24,1s). **Đang bị chặn (Blocked) ở chốt phát hành:** độ trễ save/submit dưới burst 30 người trên free tier vượt ngưỡng 1,5s; thiếu thiết bị vật lý đầy đủ (Android + 2 major versions) và cấu hình/backup nguồn `kazhen_prod`. |
| **V3 — Bài Nói/Viết & Giáo viên chấm Rubric (`open-work`)** | **Đã triển khai** | **Đang rà soát (In Review).** Đã hoàn thành migration 10 collections/15 indexes trên Atlas, 25 API routes, UI ghi âm/IME/upload ảnh và chấm rubric. **Chưa nghiệm thu phát hành:** còn chờ kiểm thử ma trận quyền riêng tư/TOCTOU đầy đủ, thiết bị di động thật với phiên Clerk thật, tải 30 người và workflow sao lưu/khôi phục file nhị phân V3. |
| **Notification Center — Phase 1–3** | **Đang rà soát (In Review)** | Người dùng đọc thông báo trong 7 ngày từ chuông trên thanh điều hướng. Admin quản lý bản nháp, xem trước nhóm, gửi, thu hồi và theo dõi lượt đọc. Sự kiện từ Billing, tài khoản và lớp phát thông báo theo quyền người nhận. Nghiệm thu phát hành với phiên Clerk thật và tải gửi toàn hệ thống chưa kiểm chứng. |
| **Refund Management** | **Đang rà soát (In Review)** | Yêu cầu theo giao dịch đã kích hoạt, hoàn toàn bộ tiền thực thu, Admin chỉ duyệt/từ chối; duyệt chưa đồng nghĩa đã hoàn. Hold theo kỳ, đối soát snapshot và tiền ra thủ công, thu hồi đúng kỳ, giữ các kỳ hợp lệ khác và dữ liệu học tập. Không đặt cửa sổ hoàn tiền hoặc ngưỡng usage mới. Legacy thiếu lineage cần hỗ trợ; usage không xác minh được hiển thị thiếu dữ liệu. Ngân hàng/hoàn tiền thật và phiên Clerk thật **Chưa kiểm chứng**. [Chi tiết nghiệp vụ và hợp đồng](./DESIGN.md#311-refund-management). |
| **Trợ lý ứng dụng, AI Tutor, Kho kiến thức & Gói nâng cấp (`/upgrade-plans`)** | **Đã triển khai** | Student Plus 89.000đ/tháng hoặc 890.000đ/năm. Teacher Pro 199.000đ/tháng hoặc 1.990.000đ/năm. Ưu đãi cấp thủ công theo §6.3. SePay có VietQR, webhook HMAC, gia hạn thủ công và Admin đối soát. Đã kiểm tra probe ký HMAC qua Ngrok. **Chưa kiểm chứng thanh toán thật hoặc production.** Xem [DESIGN.md §3.1](./DESIGN.md#31-sepay-payment--billing). |
| **Đăng ký & Xét duyệt hồ sơ giảng viên** | **Đã triển khai** | **Đã kiểm chứng cục bộ** (lưu minh chứng nhị phân, duyệt nguyên tử nâng quyền `teacher`, hàng đợi mail outbox). Gửi mail thực tế qua Resend phụ thuộc domain gửi thư đã xác minh trên môi trường chạy. |
| **Admin Console (`/admin` & `/api/v1/admin/*`) & Chống lạm dụng theo hành vi (`AdminModule`)** | **Đã triển khai** | **Backend đã kiểm chứng API contract, guard chain, audit hash-chain, xuất `.xlsx` và tích hợp Replica Set; Frontend `/admin` (Status board + List & Detail, 12 phân khu, Light/Dark, Clerk `useReverification`, Action Intent 4 mắt, banner hạn chế `/me`) đã vượt qua `typecheck`, `next build` và test known-totals.** Kiểm chứng trình duyệt thật với phiên Clerk MFA (`fva`), screenshot QA đa độ rộng với dữ liệu thật và `ADMIN_IP_ALLOWLIST` trên Render production: **Chưa kiểm chứng**. Cờ siết bắt buộc `AUTH_REQUIRE_AZP=true`: **Chưa áp dụng** (đang ở giai đoạn thu thập số liệu). |
| **Ngoài phạm vi hiện tại (Chưa triển khai)** | **Chưa triển khai** | Hệ thống người dùng báo cáo vi phạm bài học công khai; đăng nhập OTP email; Text-to-Speech (TTS); nhập học liệu từ Excel/CSV; chế độ game đếm ngược/giới hạn lượt sai; AI tự động chấm điểm/OCR bài nói & bài viết của học sinh; cổng thanh toán tự động; bảng xếp hạng toàn nền tảng/liên lớp. |
