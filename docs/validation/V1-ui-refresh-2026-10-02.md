# Bảo trì V1 — làm mới frontend

Ngày: 2026-10-02. Theo yêu cầu trực tiếp của người dùng: đọc và triển khai [đặc tả UI V1](../v1-ui-refresh-spec.md), áp dụng skill `ck:frontend-development`.

**Đã triển khai.** Build, typecheck và các kiểm tra ghi dưới đây đạt. Chưa nghiệm thu toàn bộ ma trận §7 của đặc tả; các giới hạn được liệt kê riêng.

## Thay đổi

- Shell một hàng; menu mobile dạng Sheet có focus trap, Escape, khóa cuộn và trả focus. Trang hiện tại, locale save/error và skip link được giữ.
- Trang học sinh: hero ngắn, XP/streak gọn; danh sách bài học toàn chiều rộng, ba cột trên desktop; panel phụ chuyển thành phần mở rộng. Lớp đang chờ/từ chối/thu hồi vẫn hiện ở phần tóm tắt; nhập mã và quản lý toàn bộ lớp mở theo nhu cầu. Lỗi và trạng thái ghi nhận không bị giấu.
- Reader mở vào vùng đọc riêng, thu gọn nội dung trang chủ phía trên; dòng đọc có giới hạn chiều rộng, Hán/pinyin/dịch giữ nội dung giáo viên. Control audio/seek có hit area 44 px.
- Quiz: xác nhận ngay sau lựa chọn và trước feedback; điều hướng tiếp tục ở dưới feedback. Sidebar hướng dẫn chưa có kết quả được ẩn trên mobile. Chuyển câu và feedback có motion ngắn; tổng kết câu dùng disclosure.
- Matching: nút xác nhận có trạng thái bận dùng chung; thẻ có `aria-pressed`, nội dung dài xuống dòng; thêm keyframe lắc 200 ms, một lần. Điểm/lượt/API và keyboard handlers cũ được giữ.
- Dialog lịch sử, tạo bài và xem trước dùng chung primitive; lịch sử giữ phân trang và URL chứa `attemptId`.
- Teacher Tabs có semantics/arrow keys; tab đã mở giữ mount để bảo toàn form chưa lưu. Các khu giáo viên được lazy load. Editor có điều hướng đến thông tin/nội dung, hoạt động và preview. Nội dung tab Weekly Challenge thuộc V2 không sửa.
- Shared `LoadingState`: page/section/action; hỗ trợ số tiến độ thật, clamp hợp lệ; tác vụ chưa biết tỷ lệ dùng indeterminate. Completion chỉ hiển thị kết quả sau xác nhận backend như luồng cũ.
- Surface/shadow/focus/disabled tokens, reduced motion, error page, profile loader và theme Clerk được thống nhất. Hàm dịch `t` ổn định theo locale để các effect không chạy lại chỉ vì provider render.

## Tích hợp và phạm vi file

- `apps/web/app/ui/`: loading, modal/sheet, animated button và license nguồn.
- `globals.css`, `ui-provider.tsx`, `learning-shell.tsx`.
- Student classes/lessons, quiz/matching/completion, audio, teacher classes/lessons/audio.
- Route loading/error, profile và loading trong `practice/practice-page-content.tsx`.
- `apps/web/package.json`, `pnpm-lock.yaml`: thêm exact versions `motion@13.5.0`, `@radix-ui/react-dialog@1.1.23`, `@radix-ui/react-tabs@1.1.21`.

Modal và button áp dụng pattern từ [Animate UI Dialog](https://animate-ui.com/docs/components/radix/dialog) / [Button](https://animate-ui.com/docs/components/buttons/button), rút chuyển động về 8 px/120–220 ms theo đặc tả. License nguồn MIT + Commons Clause được giữ trong `app/ui/ANIMATE-UI-LICENSE.txt`. Provider dùng [Motion reduced motion](https://motion.dev/docs/react-accessibility). Tabs dùng Radix trực tiếp với panel giữ mount; disclosure và các trường nhập dùng control native hiện có.

Skill được áp dụng theo stack Next.js/Tailwind trong plan: typed props, lazy loading/Suspense, cleanup effect, callback ổn định. Không thay router/data layer bằng mẫu MUI/TanStack của skill.

Working tree trước khi bắt đầu đã có thay đổi backend/V2, UI practice, route practice và tài liệu. Biên bản này chỉ ghi phần refresh. Không đổi PRD/BR/AC, plan, trạng thái ticket V1 đã Done hoặc board V2.

## Kiểm tra đã thực hiện

Môi trường: local production build tại `http://localhost:3000`, backend local `http://localhost:3001`, Chrome headless trên Windows, tài khoản QA phát triển hiện có `maven` và `student_kz`. Không đổi role tài khoản. Node thực tế là 26.7.0, khác baseline Node 24.x của plan; không sửa baseline kỹ thuật.

- `pnpm --filter @kazhen/web typecheck`: đạt.
- `pnpm --filter @kazhen/web build`: đạt; các route cũ được tạo.
- `node --test apps/web/test/practice-api.test.mjs apps/web/test/challenges-api.test.mjs`: 4/4 đạt.
- `git diff --check -- apps/web pnpm-lock.yaml`: đạt.
- 320/390/768/1280 px: kiểm tra trang khách, học sinh, lớp mở rộng, teacher, audio teacher, reader, quiz và sign-in. Các lượt đo ghi trong JSON không có tràn ngang hoặc control được đo thấp hơn 44 px.
- Menu/preview/history: focus nằm trong dialog, Escape đóng và trả về trigger sau khi animation kết thúc.
- Form nháp giáo viên: nhập mô tả chưa lưu → tab Lớp → tab Học liệu; nội dung giữ nguyên. Reload để bỏ nội dung thử, không gửi cập nhật bài.
- Quiz bằng phím B/Enter: đáp án sai được backend ghi nhận; retry A/Enter trả đúng nhưng điểm vẫn 0.00 theo lần đầu. Mở practice từ reader thực sự tạo tab mới.
- Completion: tổng XP từ 90 thành 100; reload kết quả, gọi lại completion và đọc API tiến độ vẫn 100. Không thưởng thêm.
- History: tải thêm 20 → 40 liên kết; tất cả giữ tab mới và tham số lesson/attempt.
- Reader: tắt/bật pinyin không đổi nội dung Hán; đổi VI/EN và chờ dữ liệu tải xong giữ nội dung giáo viên.
- Audio thật: media duration 94.302 giây, thời gian phát tăng, pause dừng được.
- Reduced-motion media bật; CSS shake/spinner có animation `none`, transition `0s`. Kiểm tra zoom bằng CSS 200% tại viewport 1280 px không tràn ngang.
- Axe trên các màn được ghi bằng chứng: không còn violation sau sửa semantics danh sách và cấp heading lớp.

[Log browser](./V1-ui-refresh-browser-evidence.json) giữ cả quan sát trung gian: focus vẫn ở nút đóng trong exit animation; kiểm tra locale lấy mẫu lúc reader đang tải lại; hai lỗi accessibility đã sửa. Các lượt đo cuối tương ứng đạt. Đây không phải log chứng minh mọi trạng thái của toàn ứng dụng.

## Ảnh và số đo

| Màn | Bằng chứng |
| --- | --- |
| Khách desktop | [Trước](./V1-ui-refresh-before-desktop.png) · [Sau](./V1-ui-refresh-after-desktop.png) |
| Khách mobile | [Trước](./V1-ui-refresh-before-mobile.png) · [Sau](./V1-ui-refresh-after-mobile.png) |
| Học sinh / reader | [Trang học](./V1-ui-refresh-student-mobile.png) · [Reader](./V1-ui-refresh-reader-mobile.png) · [Reader EN](./V1-ui-refresh-reader-english-desktop.png) |
| Quiz / completion | [Feedback](./V1-ui-refresh-quiz-feedback-desktop.png) · [Retry](./V1-ui-refresh-quiz-retry-mobile.png) · [Kết quả](./V1-ui-refresh-completion-mobile.png) |
| Teacher / history / auth | [Teacher](./V1-ui-refresh-teacher-mobile.png) · [Audio](./V1-ui-refresh-teacher-audio-desktop.png) · [History](./V1-ui-refresh-history-desktop.png) · [Sign-in](./V1-ui-refresh-sign-in-mobile.png) |

[Bundle trước/sau](./V1-ui-refresh-bundle.json) đo tổng JS trong `.next/static`, gzip từng file; đây không phải dung lượng tải đầu của một route. Chi phí tổng tăng khi thêm Motion/Radix, các khu giáo viên được chia chunk.

Mẫu baseline guest: LCP 1540 ms, CLS 0.12, INP chưa có. [Mẫu sau](./V1-ui-refresh-vitals-after.json): LCP 724 ms, CLS 0.04, INP chưa có. Cache, trạng thái API và viewport trong phiên khác nhau, nên **không dùng hai mẫu này để kết luận cải thiện hiệu năng hay đạt gate production**.

## Kiểm tra còn thiếu

- Matching đúng/sai/resume với dữ liệu thật: **Chưa kiểm chứng**. Hoạt động matching duy nhất tìm được trong dữ liệu QA là bài `Test` đã archived; hai tài khoản QA không có lịch sử matching cho bài đó. Không mở lượt mới trái quyền archived. Cần một bài matching QA đã xuất bản để chạy tiếp.
- Upload mới, publish/archive, phê duyệt membership, thu hồi audio, recovery Clerk và các lỗi mạng ghi từng bước: chưa chạy lại end-to-end trong đợt này. Loader/error/retry được giữ theo flow hiện có.
- Thiết bị điện thoại vật lý, browser khác Chrome, screen reader thật, zoom browser native 200%, INP/CLS/LCP production và đo tải đầu từng route: **Chưa kiểm chứng**.
- Bước QA tiếp theo là bổ sung các trường hợp trên; không tự chuyển ticket V2 hoặc công bố nghiệm thu đầy đủ §7.
