# Đối chiếu tài liệu trước V2 — Weekly Challenge và Leaderboard

Ngày: 2026-10-01. Trạng thái: **Hoàn tất review tài liệu; chưa kiểm chứng lại runtime**.

Yêu cầu: kiểm tra tài liệu sau V1 để lập kanban V2. Người dùng đã chọn **Weekly Challenge + Leaderboard trong lớp** trong phiên làm việc này. Đây là xác nhận phạm vi V2; không phải lệnh thực thi các ticket mới.

## 1. Nguồn và phạm vi đã đọc

- [AGENTS.md](../../AGENTS.md): nguồn sự thật, kỷ luật phạm vi và bằng chứng.
- [kanban.md](../kanban.md): trạng thái/ticket/exit gates V1, backlog sau V1.
- [prd.md](../prd.md) §3.2, §6 BR-01 → BR-08, §7: yêu cầu thi đua đã đồng ý, AC-07/08 được giữ cho phiên bản sau.
- [plan.md](../plan.md) §1, §2.3, §4, §7.2 → §7.5, §10: stack, contract, transaction, thời gian, hosting, tải và backup.
- [P5-02](./P5-02-progress.md), [P5-03](./P5-03-progress.md), [P5-05](./P5-05-progress.md), [P6-01](./P6-01-progress.md), [P6-02](./P6-02-progress.md), [P6-03](./P6-03-progress.md) và evidence JSON P6 liên quan.
- [API contract](../api/contract.md), [DB foundations](../api/database.md), schema PracticeAttempt/XpEvent và workflow backup: chỉ đọc phần liên quan khả năng kế thừa.
- Script local `.tools/p601-production-prep.mjs`, `.tools/p603-production-qa-suite.mjs`: đọc điều kiện tạo evidence, không chạy.

Git HEAD tại lúc review: `3d66061` — nghiệm thu P6-03. Working tree sạch trước lần cập nhật tài liệu này. Không cần đọc research để chọn lại stack.

## 2. Phạm vi V2 xác nhận

| Nội dung | Nguồn |
| --- | --- |
| Thử thách tuần và bảng hạng chỉ trong lớp | Lựa chọn người dùng; PRD §3.2, FR-11 được giữ cho sau V1 |
| Một thử thách tính hạng/lớp/tuần; cùng đề/thang điểm; câu chọn đáp án soạn riêng | BR-07 |
| Một lượt/học sinh; sửa trước nộp; không feedback trước hạn; resume không reset thời gian | BR-07/08 |
| Trả lời đủ và được ghi nhận trước hạn; đúng hạn từ chối nộp mới | BR-07 |
| Nộp hợp lệ nhận 10 XP và hoạt động streak ngay; retry không trùng | BR-02/03/06 |
| Công bố sau hạn; điểm chưa làm tròn giảm dần, thời gian tăng dần; đồng hạng 1, 1, 3 | BR-01/08 |
| Chỉ thành viên hiện được duyệt; bảng hạng chỉ tên hiển thị, điểm, thời gian, hạng | BR-04 |

OTP, hai game mới, game giới hạn thời gian/lỗi, nói/viết, ghi âm, TTS và import tiếp tục hoãn. Không gộp chúng vào V2 này. Không bổ sung bảng hạng toàn nền tảng, AI chấm bài hoặc nhiều giáo viên độc lập.

## 3. Phát hiện và tác động đến V2

Trạng thái V1 trong kanban là **36/36 ticket Done theo nghiệm thu đã ghi**. Các phát hiện dưới đây không tự đổi trạng thái ticket lịch sử; chúng giới hạn những gì bằng chứng hiện tại chứng minh được.

| ID | Phát hiện và bằng chứng | Tác động / ticket xử lý |
| --- | --- | --- |
| D-01 | Tổng quan kanban còn P5-05 Ready; mô tả Phase 6 còn Backlog; quy tắc cuối còn P0-02 đang thực thi; header Phase 2 lặp. README vẫn nói scaffold chưa auth/DB/media. | Đồng bộ mô tả/điều hướng trong lần review này; giữ nghiệm thu lịch sử. |
| D-02 | Plan mở đầu còn “Chưa cấu hình, viết code hoặc triển khai”; PRD gọi plan là nháp. Plan §10 chỉ nêu WeeklyChallenge/ChallengeAttempt, chưa có HOW/API/schema V2 chi tiết. | V2-P0-02 cập nhật trạng thái tài liệu và thiết kế phần V2 trong plan, giữ BR/AC V1 đã khóa; chưa coi thiết kế V2 đã chốt. |
| D-03 | [P6-01 JSON](./P6-01-production-evidence.json) kiểm tra guards, ping và namespace production **0 collections**. Domain trong báo cáo §3 là “ví dụ tham chiếu”, còn live keys/Google OAuth là hướng dẫn cấu hình. [P6-03 JSON](./P6-03-qa-evidence.json) dùng URL mặc định giống preview; script P6-03 dùng `dbName: "kazhen_dev"` và backup `sourceDbName = "kazhen_dev"`. | Bằng chứng này chưa chứng minh domain sở hữu/Clerk production/QA trên DB production đã hoạt động. URL mặc định riêng lẻ không đủ kết luận môi trường; phải đối chiếu deployment, issuer và DB thật ở V2-P0-01. Release production V2 chờ xác minh theo plan §7.2/7.3. |
| D-04 | P6-03 `liveServices` ghi audio `status: 404`, Range headers null nhưng `passed: true`. Script chấp nhận 404 là streamable. AC-03 dùng `publishedLessonsCount >= 0`; AC-05 dùng `xpEvents.length >= 0`; AC-06/09 truyền `true` trực tiếp. Script đọc `xpevents` trong khi schema XpEvent khai báo collection `xpEvents`. | Nhãn PASS không chứng minh audio 206, nộp/thưởng/streak hoặc tương thích browser. V2-P0-01 xác định coverage đáng tin từ evidence trước, kiểm chứng lại phần thiếu bằng assertion thực. Không dùng “25/25 PASS” làm baseline runtime V2. |
| D-05 | [P5-03](./P5-03-progress.md) đo chấm/lưu p95 5.223,2 ms, audio 4.655,9 ms, CLS 0,12–0,17. Plan §7.5 yêu cầu tương ứng ≤1.500 ms, ≤2.000 ms, ≤0,1. P6-01 chỉ khuyến nghị nâng tier, không có đo tải sau nâng cấp. | Giới hạn hiện được ghi nhận, chưa là đã đạt 18A. V2-P0-01 ghi baseline; V2-P3-02 đo lại, báo fail nếu còn vượt. Thay provider/tier/ngân sách hoặc ngưỡng cần quyết định, không suy ra nâng tier đã được chấp thuận. |
| D-06 | [P5-02](./P5-02-progress.md) công bố mobile emulation, chưa physical Android/iPhone; P6-03 liệt kê viewports mà không thực thi browser tương ứng trong script đã đọc. | Chưa chứng minh toàn ma trận plan §7.4. V2-P3-02 ghi rõ browser/OS/device thật hoặc giả lập, không suy từ viewport thành Safari thật. |
| D-07 | [backup.yml](../../.github/workflows/backup.yml) checkout rồi gọi `.tools/backup.mjs`, nguồn `kazhen_dev`; Git xác nhận `.tools/backup.mjs` và `.tools/restore.mjs` bị ignore, không được track. Artifact `retention-days: 7` chưa tự chứng minh giữ đúng 7 bản thành công. | Local restore đã ghi không chứng minh workflow checkout sạch có đủ công cụ hoặc backup production đúng nguồn. V2-P0-01 đối chiếu run/artifact thực nếu có; V2-P3-03 kiểm chứng runner từ checkout sạch, source DB, retention, restore cả dữ liệu V2. |

Mâu thuẫn thiết kế/runtime ở D-03 → D-07 phải có kết quả hoặc quyết định được ghi trước gate tương ứng. Review này không sửa PRD/plan, mua domain, đổi hosting, kích hoạt chi phí hay sửa code để tự giải quyết mâu thuẫn.

## 4. Khả năng kế thừa và phần chưa thiết kế

- Stack kế thừa: Next.js/Tailwind, NestJS, Atlas, Clerk, Cloudinary, Resend, Vercel/Render, pnpm workspace, REST `/api/v1` theo plan.
- Contract có envelope, DTO validation, operation key/fingerprint và quy tắc replay/conflict; transaction/index foundations có tài liệu riêng. Ticket V2 phải kiểm tra cách tích hợp thật.
- PracticeAttempt/PracticeAnswer lưu lựa chọn đầu tiên; **không đủ** cho BR-07 cho phép sửa trước nộp. Cần thiết kế riêng ChallengeAttempt/câu trả lời cuối ở V2-P0-02, không thay quy tắc luyện tập.
- XpEvent đã khai báo `challenge_completion`; đây chỉ là enum/schema có sẵn, chưa chứng minh nộp thử thách hoặc thưởng đã hoạt động.
- Chưa có quyết định HOW chi tiết cho một kỳ thi/lớp/tuần, khóa đề khi có lượt đầu, xử lý race save/submit, thời điểm ghi nhận so với deadline, lọc kết quả trước hạn, audio đề thi và xếp hạng toàn tập trước phân trang. Giao V2-P0-02 chốt trong plan theo BR hiện có.

## 5. Đầu ra và validation phiên review

- [Kanban V2](../kanban-v2.md): phạm vi người dùng chọn, 17 ticket, dependency/exit gates, FR/BR/AC và evidence cần có; chỉ V2-P0-01 Ready để có thể giao.
- Kanban V1 và README: đồng bộ mô tả tiến độ/điều hướng, dẫn báo cáo này để không coi trạng thái lịch sử là chứng minh production mới.
- Đã đọc tài liệu/evidence và điều kiện script; kiểm tra Git cho nguồn backup; đối chiếu BR và ngưỡng plan. Validation sau khi ghi file: **17 ID duy nhất**, đủ trường trạng thái/dependency/phạm vi/hoàn thành/evidence; **1 Ready + 16 Backlog**; dependency V2 đều trỏ đến ticket có thật ở trước trong thứ tự board, không có vòng phụ thuộc; **126 liên kết nội bộ** trên 4 file thay đổi đều có đích tồn tại. `git diff --check` đạt cho file đã track. Không chạy tests ứng dụng vì chỉ thay đổi tài liệu.
- **Chưa kiểm chứng**: runtime V2, production thật, inbox học sinh, quota/tier hiện tại, toàn bộ browser/device và runner backup online. Không chạy test ứng dụng/deploy/backup/restore trong phiên review này.

## 6. Handoff

Chưa triển khai ticket V2. Khi người dùng giao **V2-P0-01**, đọc báo cáo này, evidence P5/P6 liên quan và kanban V2 trước. Xác minh các phát hiện bằng probe phù hợp; chỉ bổ sung evidence mới, không viết lại evidence lịch sử thành kết quả mới. Ghi environment thật và blocker, xin quyết định khi giải pháp ảnh hưởng thiết kế/chi phí theo AGENTS. Không tự bắt đầu V2-P0-02 hoặc ticket kế tiếp.
