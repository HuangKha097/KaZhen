# Báo cáo tiến độ & nghiệm thu P2-06

## 1. Thông tin ticket

- **Mã ticket:** P2-06
- **Tên ticket:** Danh sách/chủ đề và màn hình đọc/nghe bài của học sinh/khách.
- **Trạng thái:** Done
- **Phụ thuộc:** P2-01 (Done), P2-03 (Done), P2-04 (Done)
- **Tài liệu tham chiếu:** `docs/kanban.md` (Phase 2), `docs/prd.md` (FR-03, FR-13, FR-14, BR-04, BR-05, AC-03), `docs/plan.md` (§2.3, §5, §9.1).

---

## 2. Yêu cầu & Điều kiện hoàn thành

Theo `kanban.md`, `prd.md` và `plan.md`:
1. **Tự do chọn bài học (FR-03 Freedom of Choice):**
   - Học sinh và khách vãng lai được tự do chọn bất kỳ bài học nào đã xuất bản mà mình có quyền xem, **không áp đặt mở khóa tuần tự** (không bắt buộc phải hoàn thành Bài 1 mới mở được Bài 2).
   - Khách chỉ xem được bài công khai; muốn lưu kết quả, điểm số, XP và streak cần đăng nhập.
2. **Kiểm soát phân quyền theo phạm vi bài học (BR-04 Scope Access Control):**
   - **Bài công khai (`scope: "public"`):** Khách vãng lai và mọi học sinh đều có quyền xem danh sách, mở đọc nội dung và nghe audio mẫu.
   - **Bài riêng lớp (`scope: "class"`):** Chỉ giáo viên tạo bài và thành viên đã được phê duyệt (`status: "approved"`) của lớp đó mới được xem trong danh sách và truy cập chi tiết.
   - Thành viên chờ duyệt (`pending`), bị từ chối (`rejected`), bị thu hồi (`revoked`), đã rời lớp (`left`), học sinh ngoài lớp và khách vãng lai hoàn toàn không thấy bài riêng trong danh sách và bị chặn với HTTP 403 Forbidden khi truy cập trực tiếp.
3. **Màn hình Đọc & Nghe bài học (Reading & Listening View):**
   - **Nội dung đọc:** Hiển thị rõ ràng chữ Hán (Hanzi) kích thước lớn chuẩn font Noto Sans SC, phiên âm Pinyin chuẩn ngữ điệu, và bản dịch nghĩa tiếng Việt với các nút bật/tắt (toggle) trợ giúp tự kiểm tra kiến thức.
   - **Trình phát âm thanh bài học:** Tích hợp [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx) kết nối trực tiếp với Backend Streaming Proxy qua vé phát 300s TTL (`POST /api/v1/media/:assetId/grant`), hỗ trợ HTTP Range 206 Partial Content (tua/seek, phát lại, tải phân đoạn). Cho phép khách nghe audio bài công khai mà không bắt buộc đăng nhập trước.
   - **Tổng quan hoạt động luyện tập:** Liệt kê các hoạt động trắc nghiệm (`quiz`) và ghép cặp (`matching`) có trong phiên bản xuất bản này, kèm số lượng câu hỏi/cặp ghép và thông báo trạng thái sẵn sàng cho Phase 3.
4. **Xử lý bài học đã lưu trữ (Archived Lessons - BR-05):**
   - Bài học đã lưu trữ (`status: "archived"`) được loại bỏ khỏi danh sách bài học xuất bản thông thường của học sinh.
   - Khi truy cập bài học đã lưu trữ theo đường dẫn hoặc lịch sử, hệ thống hiển thị huy hiệu và biểu ngữ cảnh báo rõ ràng: *"Bài học này đã được lưu trữ và không mở lượt luyện tập mới (BR-05)"*. Nút bắt đầu luyện tập bị khóa vô hiệu hóa.
5. **Phase 2 Exit Gate (Điều kiện đóng Phase 2):**
   - Toàn bộ các ticket từ `P2-01 → P2-06` hoàn thành (Done).
   - Kiểm chứng thực tế: một bài public và một bài private được tạo, xuất bản, đọc và nghe audio qua luồng thật trên MongoDB Atlas và Cloudinary CDN.

---

## 3. Các thành phần đã triển khai

### 3.1. Giao diện Khám phá & Đọc bài học học sinh (`apps/web/app/student-lessons.tsx`)
- Component [`StudentLessonsSection`](file:///C:/Projects/KaZhen/apps/web/app/student-lessons.tsx):
  - Bộ lọc kỹ năng: Tất cả bài học / Đọc hiểu / Nghe / Từ vựng.
  - Bộ lọc phạm vi: Tất cả / Công khai / Lớp học của tôi.
  - Ô tìm kiếm tức thì theo tiêu đề hoặc mô tả bài học.
  - Huy hiệu "Tự do chọn bài" (🔓 Open access) khẳng định không có khóa tuần tự (FR-03).
  - Biểu ngữ nhắc nhở khách: Đăng nhập để tham gia lớp và lưu tiến độ, XP, streak.
  - Xử lý đầy đủ các trạng thái loading skeleton, empty state thân thiện, và thông báo lỗi có nút thử lại (FR-14).
  - Thẻ bài học hiển thị huy hiệu phạm vi (`Công khai` / `Lớp học`), số phiên bản xuất bản (`v1`), huy hiệu `Đã lưu trữ` nếu có, và nút "Mở bài học" (touch target $\ge 44\text{px}$).
- Component [`LessonReaderView`](file:///C:/Projects/KaZhen/apps/web/app/student-lessons.tsx):
  - Nút điều hướng quay lại danh sách bài học.
  - Tiêu đề, mô tả, thông tin lớp và phiên bản.
  - Biểu ngữ cảnh báo bài học đã lưu trữ (BR-05) hoặc thông báo học viên khách (FR-03).
  - Khung bài đọc hội thoại: Hán tự lớn (24px, chuẩn sắc nét), pinyin có dấu thanh điệu, dịch nghĩa tiếng Việt kèm các nút chuyển đổi (Toggle Pinyin / Toggle Nghĩa Việt).
  - Khung nghe audio: Tích hợp [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx) kết nối Backend Streaming Proxy.
  - Khung tổng quan hoạt động luyện tập: Danh sách trắc nghiệm và ghép cặp, số lượng đơn vị câu hỏi, chỉ báo câu hỏi nghe âm thanh, và nút luyện tập sẵn sàng kết nối Phase 3.

### 3.2. Cập nhật API Client (`apps/web/app/lessons-api.ts` & `audio-player.tsx`)
- Bổ sung tham số `allowAnonymous: boolean` vào hàm `apiRequest` để hỗ trợ các endpoint mở cho khách vãng lai (`GET /lessons`, `GET /lessons/:id`, `POST /media/:assetId/grant` cho asset công khai).
- Thêm hàm client:
  - `fetchAvailableLessons(token: string | null, classId?: string)`
  - `fetchStudentLessonDetail(token: string | null, lessonId: string)`
  - Cập nhật `grantAudioAccess(token: string | null, assetId: string, userId?: string)` mặc định `userId: "guest"` khi chưa đăng nhập.
- Cập nhật [`AudioPlayer`](file:///C:/Projects/KaZhen/apps/web/app/audio-player.tsx): Cho phép khách vãng lai lấy grant ticket phát audio cho bài công khai mà không bị chặn bắt đăng nhập.

### 3.3. Tích hợp Backend API (`apps/api/src/lessons/`)
- [`LessonsRepository`](file:///C:/Projects/KaZhen/apps/api/src/lessons/lessons.repository.ts): Bổ sung hỗ trợ tham số lọc `filterClassId` trong `findPublishedAvailable(enrolledClassIds, filterClassId)` để lọc chính xác bài học thuộc lớp khi học sinh yêu cầu.
- [`LessonsService`](file:///C:/Projects/KaZhen/apps/api/src/lessons/lessons.service.ts):
  - `listLessons`: Truyền `classId` xuống repository để lọc chính xác bài học theo lớp.
  - `getLesson`: Hỗ trợ học sinh và khách vãng lai xem lại bài học đã lưu trữ (`lesson.status === "archived"`) theo quy định BR-05, trong khi các bản nháp (`status === "draft"`) tiếp tục bị ẩn hoàn toàn (HTTP 404 Not Found theo AC-03).

### 3.4. Nhúng vào không gian học tập (`apps/web/app/learning-shell.tsx`)
- Nhúng `<StudentLessonsSection />` trực tiếp vào vị trí `#lessons` trong [`LearningHome`](file:///C:/Projects/KaZhen/apps/web/app/learning-shell.tsx), thay thế khối placeholder tạm trước đây.

---

## 4. Kết quả kiểm thử & Bằng chứng nghiệm thu

### 4.1. Bộ kiểm thử tự động P2-06 (`apps/api/test/student-lessons.test.mjs`)
Bộ kiểm thử gồm 11 kịch bản kiểm tra toàn diện, chạy thành công 100%:

```text
▶ P2-06 Student & Guest lesson listing, scope access, reading & listening view (FR-03, BR-04, BR-05)
  ✔ 1. Unauthenticated Guest lists lessons: sees only public published lessons (4.3017ms)
  ✔ 2. Approved member student lists lessons: sees both public and enrolled class lessons (2.6236ms)
  ✔ 3. Non-member and pending students see ONLY public lessons, never private class lessons (6.0865ms)
  ✔ 4. FR-03 Freedom of choice: Student or guest can freely open any accessible lesson without sequential unlocking (3.1637ms)
  ✔ 5. Audio streaming grant for Guest on Public lesson succeeds and allows Range streaming (HTTP 206) (15.1363ms)
  ✔ 6. BR-04 Private class lesson access: Guest and Non-member get 403 Forbidden; Approved member gets 200 OK (10.7371ms)
  ✔ 7. Audio grant for private class audio: Approved student succeeds; Outsider/Pending/Guest rejected with 403 (13.8511ms)
  ✔ 8. Revoked membership rejects access to private class lesson and audio stream immediately (8.9673ms)
  ✔ 9. BR-05 Archived lesson: Can be read with status archived, but no new practice attempts allowed (8.9271ms)
  ✔ 10. Filter lessons by classId query: returns only class lessons for member; rejects non-member with 403 (6.2417ms)
✔ P2-06 Student & Guest lesson listing, scope access, reading & listening view (FR-03, BR-04, BR-05) (448.7012ms)
ℹ tests 11, pass 11, fail 0
```

### 4.2. Kiểm chứng Phase 2 Exit Gate trên MongoDB Atlas & Cloudinary thật (`.tools/p206-student-reader.mjs`)
Script kiểm chứng chạy trực tiếp trên cụm MongoDB Atlas replica set và Cloudinary CDN authenticated audio:
1. Tạo tài khoản Giáo viên, Học sinh đã duyệt lớp (`studentEnrolled`), và Học sinh ngoài lớp (`studentOutsider`).
2. Giáo viên tạo lớp học và phê duyệt học sinh `studentEnrolled`.
3. Tải lên 2 file âm thanh WAV thật lên Cloudinary (`kazhen_audio_phase2_exit/`), kiểm tra mã hóa authenticated và eager MP3.
4. Giáo viên tạo và xuất bản **1 bài học công khai (Public Lesson)**:
   - Bài học: *"Bài 1: Chào hỏi và Làm quen (问候与相识)"*
   - Nội dung đọc: *"你好！很高兴认识你。我是李老师。"*
   - Hoạt động: Trắc nghiệm (có giải thích) + Ghép cặp (3 cặp).
   - Xuất bản thành công: `publishedVersion: 1`.
5. Giáo viên tạo và xuất bản **1 bài học riêng lớp (Private Class Lesson)**:
   - Bài học: *"Bài riêng lớp: Chuyên đề Đại từ & Xưng hô"*
   - Nội dung đọc: *"我们都是同一个班级的学生。"*
   - Hoạt động: Trắc nghiệm + Ghép cặp.
   - Xuất bản thành công: `publishedVersion: 1`.
6. **Khách vãng lai (Guest flow - FR-03, FR-13):**
   - Lấy danh sách bài học: Thấy bài công khai, không thấy bài lớp riêng.
   - Đọc chi tiết bài công khai: Đọc đầy đủ chữ Hán, pinyin, dịch nghĩa và 2 hoạt động.
   - Nhận vé phát âm thanh: `grant_guest_...` (300s TTL).
   - Truyền luồng âm thanh HTTP Range `bytes=0-100`: Phản hồi **HTTP 206 Partial Content**, nhận đủ 101 bytes.
   - Thử truy cập bài lớp riêng: Bị từ chối với HTTP 403 Forbidden.
7. **Học sinh trong lớp (Enrolled Student flow - BR-04, 14A):**
   - Lấy danh sách bài học: Thấy cả bài công khai và bài lớp riêng.
   - Đọc chi tiết bài lớp riêng: Đọc đầy đủ chữ Hán, pinyin, dịch nghĩa và hoạt động.
   - Nhận vé phát âm thanh lớp riêng: `grant_student_...` (300s TTL).
   - Truyền luồng âm thanh HTTP Range: Phản hồi **HTTP 206 Partial Content**, nhận đủ 101 bytes.
8. **Học sinh ngoài lớp (Outsider flow - BR-04):**
   - Không thấy bài lớp riêng trong danh sách và bị chặn HTTP 403 khi xin vé nghe audio lớp riêng.
9. **Bài học đã lưu trữ (Archived lesson flow - BR-05):**
   - Giáo viên lưu trữ bài học: Bài học biến mất khỏi danh sách xuất bản của học sinh.
   - Đọc lại bài lưu trữ: Vẫn đọc được nội dung để ôn tập, trạng thái `archived`, chặn mở lượt luyện tập mới hoặc xuất bản lại.
10. **Dọn dẹp môi trường:**
    - Xóa toàn bộ file audio thử nghiệm trên Cloudinary.
    - Drop database thử nghiệm `kazhen_test_p206_...` trên Atlas, không để lại rác dữ liệu.
    - Toàn bộ bằng chứng được ghi nhận tại file [`docs/validation/P2-06-reader-evidence.json`](file:///C:/Projects/KaZhen/docs/validation/P2-06-reader-evidence.json).

### 4.3. Kiểm tra Build & Typecheck toàn Workspace
- `pnpm -r build`: Exit code 0 trên cả `@kazhen/api` và `@kazhen/web` (Next.js 16.3.6 Turbopack).
- Toàn bộ các suite kiểm thử regression backend (contract, classes, lessons, media, authoring, student-lessons) đều pass 100%.

---

## 5. Kết luận & Exit Gate Phase 2

- **Ticket P2-06:** ĐÃ HOÀN THÀNH (Done).
- **Exit Gate Phase 2:** **ĐẠT (PASSED) ngày 2026-09-30.**
  - P2-01 → P2-06: Hoàn thành toàn bộ (100% Done).
  - Một bài public và một bài private đã được tạo, xuất bản, đọc và nghe audio qua luồng thật trên Atlas và Cloudinary CDN.
  - Phase 3 chuyển sang trạng thái sẵn sàng mở theo quy định của dự án.
