# Nghiệm thu V2-P0-02 — Chốt HOW V2 và Liên Kết Tài Liệu

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **V2-P0-02** — Chốt HOW V2 và liên kết tài liệu.  
Tham chiếu yêu cầu: [kanban-v2.md](../kanban-v2.md) Mục 3; [v2-document-review.md](./v2-document-review.md) (Phát hiện D-02); [prd.md](../prd.md) (§3.2, §3.3, §5 FR-11, §6 BR-01 → BR-08, §7.2 AC-07/08); [plan.md](../plan.md) (§1, §10.1 → §10.10); [AGENTS.md](../../AGENTS.md) (§1, §2, §4, §5).  

---

## 1. Tổng quan mục tiêu và điều kiện hoàn thành

- **Mục tiêu:** Hoàn thiện toàn bộ thiết kế kỹ thuật chi tiết (HOW) cho giai đoạn V2 (Weekly Challenge và Classroom Leaderboard), liên kết chặt chẽ yêu cầu nghiệp vụ (WHAT từ PRD) với kiến trúc hệ thống (HOW trong Plan), đồng thời cập nhật quy chuẩn điều hướng tại `AGENTS.md` để các coding agent ở các phase triển khai sau (V2-P1 → V2-P4) có căn cứ kỹ thuật chính xác, tuyệt đối không phải tự suy đoán.
- **Ràng buộc hoàn thành bắt buộc (Kanban V2):**
  1. **HOW đủ để triển khai ticket sau:** Xác định chi tiết mô hình dữ liệu (MongoDB schemas, unique indexes), hợp đồng API (REST endpoints, DTOs, guards), cơ chế khóa đề bất biến, xử lý tranh chấp đồng thời (concurrency / race conditions), quy tắc thời gian server authoritative, giao dịch nộp bài nguyên tử, và thuật toán xếp hạng đồng hạng 1, 1, 3 trước phân trang.
  2. **Bổ sung mục phạm vi V2 / FR-11 và diễn đạt AC-07/08 vào `docs/prd.md`:** Giữ nguyên vẹn toàn bộ Business Rules (BR-01 → BR-08) và Acceptance Criteria của V1 đã LOCKED.
  3. **Cập nhật `AGENTS.md`:** Phân định rõ trách nhiệm giữa `kanban.md` (lịch sử V1) và `kanban-v2.md` (điều phối V2), cập nhật kỷ luật phạm vi và thứ tự đọc tài liệu.
  4. **Giải quyết phát hiện D-02 từ review tài liệu:** Đồng bộ hóa các trạng thái mô tả đã lỗi thời trong `docs/plan.md` và `docs/prd.md`, dẫn chiếu bằng chứng nghiệm thu thực tế từ V1 và V2-P0-01.
  5. **Kỷ luật ticket tài liệu:** Tuyệt đối không viết mã nguồn tính năng (code implementation) trong ticket này.

---

## 2. Ma trận Ánh xạ Nghiệp vụ (WHAT) sang Kỹ thuật (HOW)

| Mã yêu cầu | Nội dung nghiệp vụ (PRD & BR) | Hiện thực hóa kỹ thuật trong `docs/plan.md` (§10) | Trạng thái thiết kế |
| :--- | :--- | :--- | :---: |
| **BR-07 / FR-11 / AC-07** | Một thử thách tính hạng/lớp/tuần lịch Việt Nam (thứ Hai đến Chủ nhật). | Unique Compound Index: `{ classId: 1, weekNumber: 1, year: 1 }` trên collection `weeklyChallenges`. Ràng buộc ngày `startAt >= Thứ Hai 00:00:00 UTC+7` và `deadline <= Chủ nhật 23:59:59 UTC+7`. | **ĐÃ CHỐT** (§10.1) |
| **BR-07 / FR-11 / AC-07** | Đề thi soạn riêng, câu chọn đáp án, tự động khóa đề khi có lượt bắt đầu đầu tiên. | Collection `weeklyChallenges.questions` (1..50 câu). Thuộc tính `isLocked: boolean` tự động chuyển `true` qua lệnh atomic update khi có học sinh đầu tiên gọi `POST /challenges/:id/start`. Chặn mọi `PATCH` đề thi với HTTP 409 Conflict. | **ĐÃ CHỐT** (§10.1, §10.3) |
| **BR-07 / FR-11 / AC-07** | Một lượt làm duy nhất/học sinh/thử thách. Cho phép sửa câu trả lời trước khi nộp. | Unique Compound Index: `{ challengeId: 1, userId: 1 }` trên `challengeAttempts`. Endpoint `PATCH /challenges/:id/attempt` cho phép autosave danh sách câu trả lời nhiều lần khi `status === 'in_progress'`. | **ĐÃ CHỐT** (§10.1, §10.2) |
| **BR-07 / FR-11 / AC-07** | Tiếp tục làm bài (Resume) không được đặt lại đồng hồ thời gian. | Endpoint `POST /challenges/:id/start` tìm kiếm attempt đang `in_progress` và trả về bản ghi hiện tại kèm `startedAt` ban đầu. Tổng thời gian `durationSeconds = Math.round((submittedAt - startedAt)/1000)` tính cả thời gian mất mạng. | **ĐÃ CHỐT** (§10.2, §10.5) |
| **BR-07 / FR-11 / AC-07** | Trả lời đủ 100% câu hỏi và nộp trước deadline. Sau hạn đóng cổng nộp. | Endpoint `POST /challenges/:id/submit` kiểm tra: (1) `now <= deadline` theo đồng hồ server; (2) `answers.length === questions.length`. Quá hạn ném lỗi HTTP 400 `SUBMISSION_DEADLINE_PASSED`. | **ĐÃ CHỐT** (§10.2, §10.5) |
| **BR-02 / BR-03 / AC-07** | Nộp hợp lệ nhận ngay 10 XP và streak trong ngày (Asia/Ho_Chi_Minh). Replay không cộng trùng. | Thực thi MongoDB Session Transaction nguyên tử: Cập nhật `challengeAttempts.status = 'submitted'`, ghi nhận `xpEvents` (`amount: 10`, `type: 'challenge_completion'`), cập nhật `dailyActivities` theo ngày UTC+7. Bảo vệ idempotency bằng `operationKey`. | **ĐÃ CHỐT** (§10.4, §10.6) |
| **BR-08 / FR-11 / AC-08** | Trước hạn chỉ hiện trạng thái đã nộp; tuyệt đối không lộ điểm, hạng hoặc đáp án. | `StudentChallengeResponseDto` loại bỏ hoàn toàn `correctIndex` và `explanation`. `GET /challenges/:id/leaderboard` trả về trạng thái `"pending_deadline"` khi `now < deadline`. | **ĐÃ CHỐT** (§10.2, §10.8) |
| **BR-08 / FR-11 / AC-08** | Sau hạn công bố bảng hạng: Điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng kiểu 1, 1, 3. | Thuật toán xếp hạng toàn tập (Full set ranking trước khi phân trang): Sắp xếp `score: -1`, `durationSeconds: 1`. Gán thứ hạng chuẩn Standard Competition Ranking ("1224"). | **ĐÃ CHỐT** (§10.7) |
| **BR-04 / AC-08** | Bảng xếp hạng chỉ hiển thị thành viên đã duyệt; chỉ hiện tên hiển thị, điểm, thời gian, hạng; bảo mật email/danh tính. | Query lọc `memberships.status === 'approved'`. DTO Leaderboard chỉ serialize: `displayName`, `score` (làm tròn 2 chữ số trên UI), `durationSeconds`, `rank`. Tuyệt đối không trả về `email`, `clerkId`. | **ĐÃ CHỐT** (§10.7, §10.8) |

---

## 3. Bảng Kiểm Tra An Toàn Kiến Trúc (Architecture & Security Checks)

Căn cứ quy định kiểm tra của Kanban V2, các nguyên tắc an toàn đã được tích hợp dứt khoát vào thiết kế:
1. **Contract không nhận dữ liệu tính toán từ client:**
   - DTO `SubmitChallengeDto` chỉ nhận `{ operationKey: string, answers: [{ questionId, selectedIndex }] }`.
   - Tuyệt đối không cho phép client gửi `score`, `correctCount`, `xp`, `durationSeconds`, hay `rank`. Toàn bộ các giá trị này do backend tính toán độc quyền.
2. **Kiểm soát xung đột lưu tạm (Optimistic Concurrency Control):**
   - Áp dụng trường `revision: number` đơn điệu trên `challengeAttempts`.
   - Endpoint autosave `PATCH /challenges/:id/attempt` chỉ cập nhật khi `revision === clientRevision` và tăng `revision: N + 1`. Nếu conflict, server trả về `409 Conflict` kèm revision mới nhất để client hợp nhất, tránh mất bài khi học sinh mở nhiều tab.
3. **Phân định rõ ràng giữa Kế hoạch và Runtime:**
   - Cập nhật phần mở đầu của `docs/plan.md`: Khẳng định V1 đã nghiệm thu thực tế với 14/14 checks PASS tại `V2-P0-01-progress.md`, trong khi thiết kế V2 tại Mục 10 là **đặc tả kiến trúc chuẩn bị cho triển khai**, không coi là đã chạy trước khi có code ở V2-P1.

---

## 4. Các Tệp Tài Liệu Đã Cập Nhật

1. [`docs/prd.md`](../prd.md):
   - Cập nhật header: Phiên bản 2.0; xác nhận phạm vi V2 ngày 2026-10-01 trên nền tảng BR-01 → BR-08 đã đồng ý.
   - Thêm Mục `3.2. Phạm vi phát hành V2 — Weekly Challenge và Leaderboard trong lớp`.
   - Điều chỉnh Mục `3.3. Sau V2` và `3.4. Ngoài phạm vi sản phẩm hiện tại`.
   - Bổ sung `FR-11` vào Bảng yêu cầu chức năng (Mục 5).
   - Diễn đạt chính thức `AC-07` và `AC-08` trong Bảng tiêu chí nghiệm thu (Mục 7.2), giữ nguyên vẹn toàn bộ AC V1.
2. [`docs/plan.md`](../plan.md):
   - Cập nhật header & Mục 1: Đồng bộ trạng thái V1 đã nghiệm thu và dẫn chứng manifest môi trường `V2-P0-01-environment-manifest.md`.
   - Thay thế Mục 10 thành bản đặc tả kỹ thuật toàn diện `10. Kỹ thuật V2 — Weekly Challenge và Leaderboard trong lớp` gồm 10 tiểu mục:
     - 10.1. Mô hình dữ liệu V2 (MongoDB Atlas Collections & Schemas).
     - 10.2. Contract API V2 (REST dưới `/api/v1`).
     - 10.3. Cơ chế Khóa đề & Bất biến (Immutability Gate).
     - 10.4. Xử lý Tranh chấp Concurrency & Race Mitigation.
     - 10.5. Quản lý Thời gian, Mất mạng & Ranh giới Deadline.
     - 10.6. Giao dịch Nộp bài & Phần thưởng Nguyên tử.
     - 10.7. Thuật toán Xếp hạng & Đồng hạng (Tie-breaking Algorithm).
     - 10.8. Bảo mật Dữ liệu, Quyền riêng tư & Media Audio.
     - 10.9. Di chuyển dữ liệu, Backup & Rollback tương thích V1.
     - 10.10. Sau V2.
3. [`AGENTS.md`](../../AGENTS.md):
   - Mục 1: Bổ sung phạm vi V2 vào mục đích repository.
   - Mục 2.1: Phân định rõ trách nhiệm giữa `kanban.md` (lịch sử V1) và `kanban-v2.md` (thực thi V2).
   - Mục 4: Bổ sung điều hướng đọc ticket từ `docs/kanban-v2.md` và kỹ thuật V2 tại `plan.md` mục 10.
   - Mục 5: Cập nhật danh mục tính năng thuộc V2 và danh mục tính năng tiếp tục ngoài V2.

---

## 5. Kết luận Nghiệm thu & Chuyển giao V2-P0-03

- Ticket **`V2-P0-02`** đã hoàn thành 100% các tiêu chuẩn và điều kiện hoàn thành tại [kanban-v2.md](../kanban-v2.md).
- Toàn bộ thiết kế kỹ thuật HOW đã rõ ràng, không còn quyết định thiết kế quan trọng bị bỏ ngỏ.
- Không có bất kỳ dòng mã nguồn tính năng nào bị viết trước trong ticket tài liệu này.
- Ticket tiếp theo **`V2-P0-03`** ("*Review thiết kế và exit gate V2-P0*") đã hội đủ dependency và sẵn sàng chuyển sang trạng thái **Ready**.
