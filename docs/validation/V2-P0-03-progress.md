# Nghiệm thu V2-P0-03 — Review Thiết Kế và Exit Gate Phase V2-P0

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **V2-P0-03** — Review thiết kế và exit gate V2-P0.  
Exit Gate Phase 0: **ĐẠT (PASS)** ngày 2026-10-01.  
Tham chiếu yêu cầu: [kanban-v2.md](../kanban-v2.md) Mục 2 & Mục 3; [v2-document-review.md](./v2-document-review.md); [prd.md](../prd.md) (v2.0, BR-01 → BR-08, FR-11, AC-07/08); [plan.md](../plan.md) (v2.0, Mục 10); [AGENTS.md](../../AGENTS.md).  
Các báo cáo phụ thuộc: [V2-P0-01-progress.md](./V2-P0-01-progress.md), [V2-P0-02-progress.md](./V2-P0-02-progress.md).  

---

## 1. Mục tiêu và Tiêu chí Đánh giá Exit Gate Phase 0

- **Mục tiêu:** Thực hiện rà soát toàn diện và độc lập bản thiết kế kỹ thuật V2 (Weekly Challenge và Leaderboard trong lớp), đối chiếu chéo giữa yêu cầu nghiệp vụ trong [docs/prd.md](../prd.md) với giải pháp kiến trúc trong [docs/plan.md](../plan.md), kiểm tra tính khả thi và chuỗi dependency của 14 ticket còn lại (từ V2-P1-01 đến V2-P4-02), xác nhận ranh giới an toàn cho các hạn chế hạ tầng (D-03 → D-07), và ra quyết định nghiệm thu chính thức cho **Exit Gate Phase V2-P0**.
- **Điều kiện kết thúc Phase V2-P0 (Exit Gate):**
  > *"V2-P0-03 thông qua phạm vi, plan V2, đầu vào và xử lý/ghi quyết định cho mâu thuẫn liên quan."*
- **Quy tắc kỷ luật:**
  1. Không được bỏ qua bất kỳ mâu thuẫn kỹ thuật nào chưa có quyết định xử lý.
  2. Các điều kiện chỉ dành riêng cho Production (tên miền riêng, live Clerk keys, tải 30 session, thiết bị di động vật lý) phải được chuyển giao thành gate kiểm tra cụ thể tại Phase V2-P3 và V2-P4; tuyệt đối không dùng PASS giả định.
  3. Không viết bất kỳ dòng mã nguồn tính năng nào trong ticket review này.

---

## 2. Bảng Đối Chiếu Toàn Diện Nghiệp Vụ (PRD) và Thiết Kế Kỹ Thuật (Plan)

| STT | Quy tắc nghiệp vụ (WHAT) | Thiết kế kỹ thuật chi tiết (HOW tại Plan §10) | Đánh giá | Ghi chú & Ranh giới |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Một kỳ thi/lớp/tuần Việt Nam** (BR-07) | Compound Unique Index: `{ classId: 1, weekNumber: 1, year: 1 }` trên `weeklyChallenges`. Ràng buộc `startAt` và `deadline` trong tuần lịch Asia/Ho_Chi_Minh. | **ĐẠT** | Chặn triệt để race condition khi 2 giáo viên hoặc 2 tab tạo trùng tuần. |
| 2 | **Đề thi chọn đáp án soạn riêng** (BR-07) | Collection subdocuments `questions` (1..50 câu). Có trường `audioAssetId` hỗ trợ câu nghe qua Cloudinary. Không tái sử dụng trực tiếp câu hỏi V1 đã công khai giải thích. | **ĐẠT** | Giữ đề thi độc lập và bảo mật. |
| 3 | **Tự động khóa đề bất biến** (BR-07) | Atomic update `isLocked = true` ngay khi có attempt đầu tiên gọi `POST /challenges/:id/start`. Chặn mọi `PATCH` hoặc xóa câu hỏi với `409 Conflict`. | **ĐẠT** | Bảo đảm 100% học sinh thi cùng 1 đề, cùng thang điểm và hạn nộp. |
| 4 | **Một lượt duy nhất/học sinh** (BR-07) | Compound Unique Index: `{ challengeId: 1, userId: 1 }` trên `challengeAttempts`. Cấm tạo attempt thứ hai dưới mọi hình thức. | **ĐẠT** | Chặn race condition khi học sinh mở 2 trình duyệt hoặc bấm start đồng thời. |
| 5 | **Sửa câu trả lời trước khi nộp** (BR-07) | Endpoint `PATCH /challenges/:id/attempt` autosave câu trả lời khi `status === 'in_progress'`. Hỗ trợ Optimistic Concurrency Control qua trường `revision`. | **ĐẠT** | Khắc phục giới hạn của PracticeAttempt V1 (chỉ lưu first answer). |
| 6 | **Resume không reset đồng hồ** (BR-07) | Gọi lại `POST /start` trả về attempt hiện tại với mốc `startedAt` ban đầu. Tổng thời gian `durationSeconds = Math.round((submittedAt - startedAt)/1000)` tính cả lúc mất mạng. | **ĐẠT** | Đồng hồ server authoritative, chống tua giờ trên client. |
| 7 | **Hạn chót và từ chối nộp trễ** (BR-07) | Server kiểm tra `now <= deadline` (NTP UTC). Đúng hoặc quá deadline ném lỗi HTTP 400 `SUBMISSION_DEADLINE_PASSED`; không tự động nộp bài dở dang. | **ĐẠT** | Ranh giới thời gian cứng rắn, minh bạch. |
| 8 | **Yêu cầu làm đủ 100% câu** (BR-07) | Submit kiểm tra `answers.length === questions.length`. Chưa làm đủ bị từ chối nộp với thông báo cụ thể các câu còn thiếu. | **ĐẠT** | Đảm bảo tính hoàn chỉnh trước khi nộp. |
| 9 | **Thưởng 10 XP & streak nguyên tử** (BR-02, BR-03) | MongoDB Session Transaction: Cập nhật attempt sang `submitted` + insert `xpEvents` (10 XP, `challenge_completion`) + ghi nhận `dailyActivities` (Asia/Ho_Chi_Minh). | **ĐẠT** | Cam kết nguyên tử (all-or-nothing); bảo vệ idempotency bằng `operationKey`. |
| 10 | **Bảo mật tuyệt đối trước hạn** (BR-08) | `StudentChallengeResponseDto` loại bỏ hoàn toàn `correctIndex` và `explanation`. `GET /leaderboard` trả về `pending_deadline`, không lộ điểm/hạng. | **ĐẠT** | Chống gian lận xem trước đáp án hoặc điểm của bạn học. |
| 11 | **Công bố và xếp hạng sau hạn** (BR-08) | Sau deadline, tính toán xếp hạng toàn tập (Full set ranking trước khi phân trang): Ưu tiên `score` chưa làm tròn giảm dần, `durationSeconds` tăng dần. | **ĐẠT** | Điểm số tính toán dạng float nguyên bản, công bằng tuyệt đối. |
| 12 | **Quy tắc đồng hạng 1, 1, 3** (BR-08) | Thuật toán Standard Competition Ranking ("1224"): Trùng cả điểm và thời gian thì cùng hạng $R$; thí sinh tiếp theo nhận hạng $R + K$. | **ĐẠT** | Hiện thực hóa chính xác ví dụ mẫu của PRD BR-08. |
| 13 | **Bảo mật danh tính trên bảng hạng** (BR-04) | Bảng xếp hạng chỉ hiển thị: `displayName`, `score`, `durationSeconds`, `rank`. Tuyệt đối không để lộ `email`, `clerkId`, hay số điện thoại. | **ĐẠT** | Tuân thủ tiêu chuẩn bảo vệ quyền riêng tư học sinh. |
| 14 | **Lọc thành viên hợp lệ** (BR-04) | Bảng xếp hạng và quyền dự thi chỉ áp dụng cho tài khoản có `memberships.status === 'approved'`. Người chờ duyệt hoặc bị loại bị chặn. | **ĐẠT** | Phòng chống tài khoản giả mạo (smurf/unapproved). |

---

## 3. Rà Soát Các Điểm Nghi Vấn Baseline & Ranh Giới Hạ Tầng (D-03 → D-07)

Các hạn chế hạ tầng phát hiện từ đợt kiểm chứng V2-P0-01 đã được phân định ranh giới và gán vào các Gate kiểm soát cụ thể như sau:

```
[Phase V2-P0: Baseline & Thiết kế] --> ĐẠT (Kiến trúc đã chuẩn hóa)
               │
               ▼
[Phase V2-P1 & V2-P2: Backend & Frontend Thi Đua] --> Môi trường Local & Preview Online (kazhen_dev)
               │
               ▼
[Exit Gate V2-P3-02]: Đo tải 30 session đồng thời & Kiểm thử thiết bị di động vật lý (Xử lý D-05, D-06)
               │
               ▼
[Exit Gate V2-P3-03]: Kiểm chứng Workflow GitHub Actions Backup tự động cho V2 (Xử lý D-07)
               │
               ▼
[Exit Gate V2-P4-01]: Triển khai Tên miền riêng & Cấu hình Clerk Production Live Keys (Xử lý D-03)
```

1. **D-03 (Tên miền sở hữu & Clerk Production):**
   - Thiết kế kỹ thuật V2 vận hành ổn định trên URL Preview (`https://ka-zhen.vercel.app` và `https://kazhen-api.onrender.com`).
   - Việc cấu hình tên miền `kazhen.edu.vn` và live keys Clerk được cố định là điều kiện bắt buộc của **Exit Gate Phase 4 (V2-P4-01)** khi khách hàng bàn giao domain.
2. **D-04 (Audio HTTP 206 & Delta XP):**
   - Đã được chứng minh 100% bằng runtime probe tại V2-P0-01 (Strict 206 Partial Content, Delta XP 10 / 0). Kế thừa nguyên vẹn cơ chế này vào các câu hỏi nghe của Weekly Challenge.
3. **D-05 (Khoảng cách Hiệu năng Free Tier & Chuẩn 18A):**
   - Tối ưu hóa triệt để các query bằng compound indexes và full-set ranking trong bộ nhớ.
   - Bàn giao kết quả đo tải xung 30 học sinh nộp bài vào **Exit Gate V2-P3-02**. Nếu p95 vượt 1.500ms, giải pháp kỹ thuật là kích hoạt gói Render Starter ($7/tháng) theo blueprint `render.prod.yaml`.
4. **D-06 (Phạm vi Trình duyệt & Thiết bị):**
   - Khai báo minh bạch: Các bước phát triển V2 kiểm thử trên Desktop Chrome thật và CDP Mobile Emulation. Yêu cầu kiểm thử trên điện thoại thật (cáp USB) được định vị tại **Exit Gate V2-P3-02**.
5. **D-07 (Quy trình Backup & Khôi phục Tự động):**
   - Bộ công cụ sao lưu `.tools/backup.mjs` đã sẵn sàng nhận diện 2 collections mới.
   - Nhiệm vụ tham số hóa workflow GitHub Actions để trỏ `kazhen_prod` được giao cho **Ticket V2-P3-03 / V2-P4-01**.

---

## 4. Kiểm Tra Chuỗi Dependency và Tính Sẵn Sàng Triển Khai (Phase 1 → Phase 4)

Đã rà soát toàn bộ 14 ticket còn lại trên board [kanban-v2.md](../kanban-v2.md):
- **Tính khả thi của Phase 1 (Backend Thử Thách và Nộp):**
  - **`V2-P1-01` (Schema/index và API soạn/xuất bản):** Không có dependency nội bộ trong phase; chỉ phụ thuộc Exit Gate Phase 0. Do Exit Gate Phase 0 đạt, ticket này **đủ điều kiện chuyển sang READY**.
  - **`V2-P1-02` (UI giáo viên soạn/xem trước/lên lịch):** Phụ thuộc V2-P1-01 -> Backlog.
  - **`V2-P1-03` (Start/resume và lưu câu trả lời):** Phụ thuộc V2-P1-01 -> Backlog.
  - **`V2-P1-04` (Nộp bài, chấm điểm và thưởng nguyên tử):** Phụ thuộc V2-P1-03 -> Backlog.
- **Tính khả thi của Phase 2 (Công bố, Xếp hạng và Luồng Hoàn Chỉnh):**
  - Gồm V2-P2-01 (API Bảng hạng/Công bố), V2-P2-02 (UI Học sinh làm bài/nộp bài), V2-P2-03 (UI Bảng xếp hạng lớp), V2-P2-04 (E2E Integration Test). Phụ thuộc toàn bộ Exit Gate Phase 1.
- **Tính khả thi của Phase 3 & 4 (QA Tải, Device, Backup & Production):**
  - Chuỗi dependency liền mạch, các tiêu chí nghiệm thu được phân định rõ ràng, không có mâu thuẫn vòng tròn (circular dependency).

---

## 5. Kết Luận Nghiệm Thu Exit Gate Phase V2-P0

1. **Nghiệm thu Ticket `V2-P0-03`:** Đạt 100% các tiêu chí yêu cầu; hoàn thành phân tích đối chiếu tài liệu và phê duyệt thiết kế kỹ thuật.
2. **Quyết định Exit Gate Phase V2-P0:** **CHÍNH THỨC THÔNG QUA (ĐẠT)** vào ngày 2026-10-01.
   - Tài liệu nghiệp vụ [docs/prd.md](../prd.md) (v2.0) và thiết kế kỹ thuật [docs/plan.md](../plan.md) (v2.0) đã đồng bộ hoàn hảo.
   - Các coding agent tiếp theo có đầy đủ cơ sở kỹ thuật chi tiết để triển khai Phase 1 mà không phải tự suy đoán.
3. **Kích hoạt Ticket Tiếp Theo:**
   - Ticket **`V2-P1-01`** ("*Schema/index và API soạn/xuất bản thử thách*") đã hội tụ 100% điều kiện tiên quyết và chính thức chuyển sang trạng thái **`Ready`** để người dùng giao việc.
   - Tuân thủ nghiêm ngặt **AGENTS.md**, coding agent dừng lại tại đây và không tự ý bắt đầu triển khai code của `V2-P1-01`.
