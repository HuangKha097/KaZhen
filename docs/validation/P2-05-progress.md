# Báo cáo tiến độ & nghiệm thu P2-05

## 1. Thông tin ticket

- **Mã ticket:** P2-05
- **Tên ticket:** Giáo viên soạn bài/câu/cặp ghép, tải/nghe audio, preview và publish/archive.
- **Trạng thái:** Done
- **Phụ thuộc:** P2-03 (Done), P2-04 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 2), `docs/prd.md` (FR-12, FR-13, BR-04, BR-05, AC-03), `docs/plan.md` (§2.3, §4, §5).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` và `plan.md`:
1. **Soạn bài học & Hoạt động bằng UI (AC-03, FR-12):**
   - Giáo viên tạo bài học mới với tiêu đề, mô tả, phạm vi (`public` hoặc `class`). Nếu chọn `class`, bắt buộc chọn lớp học hợp lệ do chính giáo viên sở hữu.
   - Soạn nội dung bài đọc / hội thoại mẫu: chữ Hán (Hanzi), phiên âm (Pinyin), dịch nghĩa tiếng Việt và gắn mã file audio Cloudinary.
   - Thêm hoạt động trắc nghiệm (`quiz`): đề bài (`prompt`), pinyin, dịch nghĩa, các lựa chọn trả lời (tối thiểu 2 lựa chọn), chọn đáp án đúng, gắn file âm thanh cho câu nghe (`requiresAudio`), và **bắt buộc phải có lời giải thích chi tiết** (`explanation`) theo BR-05 / FR-12.
   - Thêm hoạt động ghép cặp (`matching`): hướng dẫn làm bài và danh sách các cặp ghép từ vựng (tối thiểu 2 cặp ghép hoàn chỉnh theo BR-05).
2. **Tải lên & Nghe thử Audio (FR-13, 14A):**
   - Tab "Audio" trong không gian giáo viên (`/teacher`): hỗ trợ chọn và tải lên file âm thanh chuẩn MP3, WAV, M4A ($\le 20\text{ MB}$, $\le 300\text{ s}$).
   - Kiểm tra định dạng và dung lượng file ngay tại trình duyệt trước khi tải lên.
   - Tải lên Cloudinary với chế độ bảo vệ `type: "authenticated"`.
   - Trình phát âm thanh [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx) tích hợp sẵn: tự động xin vé phát tạm thời 300s TTL (`POST /media/:assetId/grant`), truyền luồng an toàn qua Backend Streaming Proxy kèm HTTP Range requests (tua/seek), và nút sao chép mã Asset ID để gắn vào câu hỏi.
3. **Màn hình Xem trước (Interactive Preview) & Pre-Publish Validation Checklist (BR-05, FR-12, AC-03):**
   - Modal xem trước cho phép giáo viên trải nghiệm chính xác giao diện của học sinh: đọc chữ Hán/pinyin/nghĩa, nghe audio, bấm chọn thử các đáp án trắc nghiệm (hiện ngay phản hồi và giải thích), ghép thử các thẻ từ vựng.
   - **Hộp kiểm tra tính sẵn sàng xuất bản (Pre-publish Validation Checklist):**
     1. ✓ Có ít nhất 1 hoạt động luyện tập.
     2. ✓ Trắc nghiệm: Đầy đủ đề bài, $\ge 2$ lựa chọn và đáp án đúng.
     3. ✓ Trắc nghiệm: Bắt buộc có lời giải thích chi tiết (BR-05).
     4. ✓ Câu hỏi nghe: Bắt buộc gắn file audio hợp lệ (FR-12).
     5. ✓ Ghép cặp: Có ít nhất 2 cặp ghép hoàn chỉnh (BR-05).
     6. ✓ Phạm vi lớp: Đã chọn lớp học hợp lệ thuộc sở hữu giáo viên.
   - Nút "Xuất bản bài học" (Publish Lesson) chỉ kích hoạt khi tất cả 6 tiêu chí đều đạt; nếu còn thiếu, hệ thống liệt kê rõ ràng các mục cần hoàn thiện.
4. **Tính bất biến của phiên bản đã xuất bản (Version Immutability - BR-05):**
   - Khi xuất bản, bài học chuyển sang trạng thái `published` kèm thời điểm `publishedAt`.
   - Phiên bản đã xuất bản là bất biến, không cho phép chỉnh sửa trực tiếp (chặn qua HTTP 400 `VALIDATION_ERROR`).
   - Khi muốn cập nhật bài học, giáo viên bấm "Tạo bản nháp mới (v+1)": hệ thống nhân bản toàn bộ hoạt động sang phiên bản nháp mới để giáo viên chỉnh sửa, trong khi học sinh vẫn tiếp tục học trên phiên bản cũ nguyên vẹn.
   - Lưu trữ bài học (`archive`): chuyển sang trạng thái `archived`, không mở lượt luyện tập mới.
5. **Bảo mật bản nháp (AC-03: Nháp không lộ cho học sinh/khách):**
   - Học sinh và khách vãng lai khi truy cập danh sách hoặc chi tiết bài học tuyệt đối không nhìn thấy các bài nháp (`status: "draft"`).
   - Truy cập trực tiếp bài nháp trả về HTTP 404 Not Found.
   - Học sinh chỉ tiếp cận các bài học đã xuất bản (`published`) và thuộc quyền xem.

---

## 3. Các thành phần đã triển khai

### 3.1. Thư viện API Client & Checklist Validator (`apps/web/app/lessons-api.ts`)
- TypeScript interfaces: [`Lesson`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts), [`LessonDetail`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts), [`Activity`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts), [`ActivityUnit`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts), [`PrePublishChecklist`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts).
- Hàm kiểm tra hợp lệ client-side: [`evaluatePublishChecklist`](file:///C:/Projects/KaZhen/apps/web/app/lessons-api.ts) kiểm tra 6 tiêu chí xuất bản để phản hồi tức thì cho giáo viên trước khi gửi request lên server.
- Các hàm gọi API backend: `fetchTeacherLessons`, `fetchLessonDetail`, `createLesson`, `updateLesson`, `createDraftVersion`, `addActivity`, `updateActivity`, `deleteActivity`, `publishLesson`, `archiveLesson`, `uploadAudio`, `grantAudioAccess`.
- Định dạng lỗi song ngữ VI/EN thân thiện: `formatLessonError`.

### 3.2. Trình phát âm thanh bảo mật (`apps/web/app/audio-player.tsx`)
- Component [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx):
  - Lấy vé phát 300s TTL qua `grantAudioAccess` với danh tính người dùng hiện tại.
  - Xây dựng URL stream bảo mật qua endpoint backend proxy.
  - Giao diện phát/tạm dừng trực quan, hiển thị thời gian phát / tổng thời lượng, thanh trượt tua thời gian (`Range`), nhãn định dạng MP3.
  - Tự động bắt lỗi vé phát hết hạn hoặc quyền bị thu hồi và cung cấp nút thử lại.

### 3.3. Khu vực quản lý Audio (`apps/web/app/teacher-audio.tsx`)
- Component [`TeacherAudioSection`](file:///C:/Projects/KaZhen/apps/web/app/teacher-audio.tsx):
  - Form chọn file với kiểm tra định dạng `.mp3, .wav, .m4a` và dung lượng $\le 20\text{ MB}$.
  - Chọn phạm vi truy cập: Công khai hoặc Lớp riêng (gắn với lớp giáo viên sở hữu).
  - Trạng thái loading và thông báo lỗi/thành công rõ ràng.
  - Danh sách audio vừa tải lên trong phiên kèm trình nghe thử [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx) và nút sao chép nhanh mã Asset ID.

### 3.4. Khu vực soạn bài & quản lý học liệu (`apps/web/app/teacher-lessons.tsx`)
- Component [`TeacherLessonsSection`](file:///C:/Projects/KaZhen/apps/web/app/teacher-lessons.tsx):
  - **Màn hình danh sách (List View):** Lọc theo trạng thái (Tất cả, Bản nháp, Đã xuất bản, Đã lưu trữ), thẻ bài học hiển thị huy hiệu trạng thái, phiên bản (`v1`, `v2`), phạm vi (Công khai / Lớp riêng), các nút thao tác Sửa, Xem & Quản lý, Lưu trữ.
  - **Màn hình chỉnh sửa bài học (Editor View):**
    - Sửa thông tin cơ bản: tiêu đề, mô tả, phạm vi (public/class).
    - Soạn nội dung bài đọc giới thiệu: chữ Hán, phiên âm, dịch nghĩa, gắn audio ID (kèm nghe thử).
    - Danh sách hoạt động hiện có kèm câu hỏi trắc nghiệm và cặp ghép từ vựng.
    - Form thêm hoạt động mới: chuyển đổi linh hoạt giữa Trắc nghiệm (`quiz`) và Ghép cặp (`matching`).
    - Builder câu hỏi trắc nghiệm: đề bài, pinyin, dịch nghĩa, cờ câu hỏi nghe (`requiresAudio`), danh sách lựa chọn (tối thiểu 2), chọn đáp án đúng, và textarea giải thích bắt buộc (BR-05).
    - Builder cặp ghép từ vựng: động thêm/bớt cặp ghép (tối thiểu 2 cặp).
  - **Modal Xem trước & Pre-Publish Checklist:**
    - Hộp checklist hiển thị trực quan trạng thái đạt/chưa đạt của từng tiêu chí.
    - Mô phỏng giao diện học sinh tương tác: thử chọn đáp án trắc nghiệm (hiện ngay feedback & giải thích), thử ghép các thẻ từ vựng, nghe audio bài học.
    - Nút "Xuất bản bài học ngay" với validation guard an toàn.

### 3.5. Tích hợp Shell không gian giáo viên (`apps/web/app/learning-shell.tsx`)
- Kết nối tab 0 ("Học liệu") với [`TeacherLessonsSection`](file:///C:/Projects/KaZhen/apps/web/app/teacher-lessons.tsx).
- Kết nối tab 1 ("Lớp học") với [`TeacherClassesSection`](file:///C:/Projects/KaZhen/apps/web/app/teacher-classes.tsx).
- Kết nối tab 2 ("Audio") với [`TeacherAudioSection`](file:///C:/Projects/KaZhen/apps/web/app/teacher-audio.tsx).

---

## 4. Kết quả kiểm thử & Bằng chứng thực nghiệm

### 4.1. Kiểm thử Contract & Nghiệp vụ (`apps/api/test/teacher-authoring.test.mjs`)
Toàn bộ **10/10 tests đạt 100%**:
1. Giáo viên tạo bài học nháp và tải lên audio bài đọc thành công.
2. Giáo viên thêm hoạt động trắc nghiệm đầy đủ các trường, options, đáp án đúng và lời giải thích (BR-05).
3. Giáo viên thêm hoạt động ghép cặp với ít nhất 2 cặp từ vựng hoàn chỉnh.
4. Kiểm chứng các điều kiện xuất bản (BR-05 & FR-12): từ chối xuất bản bài thiếu giải thích trắc nghiệm hoặc thiếu audio cho câu nghe với HTTP 400 `VALIDATION_ERROR`.
5. Xuất bản bài học hợp lệ thành công: trạng thái chuyển sang `published`, ghi nhận `publishedVersion: 1` và `publishedAt`.
6. Tính bất biến của phiên bản đã xuất bản: chặn sửa trực tiếp bài đã xuất bản với HTTP 400 `VALIDATION_ERROR`.
7. Giáo viên tạo phiên bản nháp v2: tự động nhân bản toàn bộ hoạt động từ v1, phiên bản v1 vẫn giữ nguyên `published` cho học sinh, bản nháp v2 cho phép chỉnh sửa.
8. Tiêu chuẩn AC-03: Bài nháp và phiên bản nháp không bao giờ bị lộ cho học sinh hoặc khách vãng lai (không xuất hiện trong danh sách `GET /lessons`, truy cập trực tiếp trả về HTTP 404 Not Found, học sinh chỉ nhìn thấy phiên bản đã xuất bản v1).
9. Giáo viên lưu trữ bài học (`archived`): bài học lưu trữ không thể xuất bản lại.

### 4.2. Kiểm thử Tích hợp Thực tế trên MongoDB Atlas (`.tools/p205-teacher-authoring.mjs`)
- Dữ liệu bằng chứng được lưu tại: [`docs/validation/P2-05-authoring-evidence.json`](file:///C:/Projects/KaZhen/docs/validation/P2-05-authoring-evidence.json).
- Tạo lớp học thật, asset audio thật trên Cloudinary authenticated, bài học nháp, câu trắc nghiệm có audio & giải thích, bài ghép cặp 3 cặp từ vựng.
- Kiểm tra toàn bộ 6/6 điều kiện trong pre-publish checklist -> `canPublish: true`.
- Xuất bản thật trên Atlas -> `status: "published"`, `publishedVersion: 1`.
- Nhân bản sang draft v2 thật trên Atlas -> v1 giữ nguyên, v2 có đầy đủ hoạt động được clone.
- Kiểm chứng AC-03: bản nháp bí mật bị ẩn hoàn toàn khỏi danh sách học sinh và học sinh chỉ đọc phiên bản đã xuất bản v1.
- Lưu trữ bài học thành công và dọn dẹp sạch namespace test.
- Kết quả kiểm chứng: **`Success = true`**.

### 4.3. Kiểm thử Toàn diện Hệ thống
- `pnpm -r build`: Exit code 0 (Next.js web và NestJS api đều biên dịch thành công).
- `pnpm -r typecheck`: Exit code 0 (Toàn bộ workspace không có lỗi TypeScript).
- Toàn bộ các test suites trong Phase 1 và Phase 2 đều pass:
  - `test:contract`: 10/10 pass
  - `test:classes`: 15/15 pass
  - `test:lessons`: 12/12 pass
  - `test:media`: 8/8 pass
  - `test:teacher-authoring`: 10/10 pass
  - Tổng cộng: **55/55 contract tests pass**.

---

## 5. Kết luận

Ticket **P2-05** đã hoàn thành đầy đủ tất cả các điều kiện nghiệm thu trong `kanban.md`, tuân thủ triệt để `AGENTS.md`, `prd.md` (FR-12, FR-13, BR-04, BR-05, AC-03) và `plan.md`.
Không tự ý kích hoạt hoặc triển khai các tính năng ngoài phạm vi hoặc ticket tiếp theo.
