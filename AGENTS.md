# AGENTS.md

## 1. Mục đích

Repository này dùng để triển khai nền tảng học và luyện tập tiếng Trung:
- Phiên bản V1 B: Vòng học luyện tập, audio bài học và game ghép cặp (đã hoàn thành nghiệm thu).
- Phiên bản V2: Weekly Challenge và Leaderboard trong lớp (đang triển khai theo `docs/kanban-v2.md`).
- Phiên bản V3: bài nói/viết và giáo viên chấm rubric đã có code theo ticket được giao; các phần upload/save/submit/chấm đang In Review theo `docs/kanban-v3.md`, chưa nghiệm thu hoặc phát hành toàn bộ V3.

File này quy định cách mọi coding agent phải làm việc trong repository.

Đây KHÔNG phải tài liệu yêu cầu sản phẩm.

Không được tự bịa yêu cầu, tính năng, quyết định kỹ thuật hoặc trạng thái
triển khai nếu các nguồn chính thức bên dưới không xác nhận.

---

## 2. Nguồn sự thật

Mỗi tài liệu có một trách nhiệm riêng.

### 1. `kanban.md`, `kanban-v2.md` và `kanban-v3.md`

Dùng để xác định:

- ticket hiện tại;
- phạm vi ticket;
- dependency;
- trạng thái;
- điều kiện hoàn thành;
- exit gate của phase.

Phân định nguồn:
- `docs/kanban.md`: Lưu lịch sử thực thi và biên bản nghiệm thu của V1 B (P0-01 → P6-03).
- `docs/kanban-v2.md`: Board điều phối và thực thi chính thức của V2 (Weekly Challenge và Leaderboard trong lớp). Agent làm việc trên V2 phải đọc đúng ticket trong `kanban-v2.md`.
- `docs/kanban-v3.md`: Board thực thi V3; dùng trạng thái cập nhật và evidence của đúng ticket, không dùng snapshot Backlog ban đầu. Chỉ triển khai ticket được giao sau khi đạt dependency và chốt quyết định cần thiết. PRD xác định phạm vi; `docs/plan.md` mục 11 và `docs/v3-design.md` xác định thiết kế, phần chưa kiểm chứng phải giữ nguyên giới hạn.

Chỉ thực hiện ticket mà người dùng giao rõ ràng.

Không tự động bắt đầu ticket tiếp theo.

---

### 2. `prd.md`

Dùng để xác định:

- sản phẩm phải làm GÌ;
- phạm vi V1;
- FR;
- BR;
- AC;
- hành vi nghiệp vụ.

Phạm vi V1 và Business Rules đang LOCKED.

Không được:

- tự thay đổi BR;
- tự sửa AC;
- thêm tính năng ngoài V1;
- diễn giải lại yêu cầu chỉ để code dễ hơn.

---

### 3. `plan.md`

Dùng để xác định:

- sản phẩm được xây NHƯ THẾ NÀO;
- stack;
- versions;
- kiến trúc;
- API;
- schema;
- auth;
- media;
- environment;
- hosting;
- backup;
- quy tắc kỹ thuật.

Nếu một nội dung trong plan ghi là:

- chưa kiểm chứng;
- dự kiến;
- cần test;
- cần xác minh;

thì không được tuyên bố nội dung đó đã hoạt động thật.

---

### 4. `docs/validation/`

Dùng để lưu bằng chứng từ các ticket đã hoàn thành.

Nếu ticket hiện tại phụ thuộc ticket trước,
phải đọc validation output liên quan trước khi triển khai.

Bằng chứng runtime thực tế có giá trị cao hơn giả định kỹ thuật chưa kiểm chứng.

Nếu bằng chứng thực tế mâu thuẫn với plan:

- không tự sửa yêu cầu;
- không tự chọn cách khác;
- ghi rõ mâu thuẫn;
- báo cho người dùng.

---

### 5. `research.md`

Chỉ dùng làm:

- lịch sử research;
- lý do quyết định;
- tham khảo nguồn ban đầu.

Không dùng `research.md` để chọn stack hiện tại nếu nó khác `plan.md`.

Ví dụ các lựa chọn cũ như:

- Better Auth;
- PostgreSQL;
- Supabase Storage;
- Netlify;

không được dùng thay cho stack đã chốt trong `plan.md`.

Chỉ đọc `research.md` khi thực sự cần tra cứu lịch sử hoặc lý do quyết định.

---

## 3. Quy tắc khi tài liệu mâu thuẫn

Nếu các tài liệu có vẻ mâu thuẫn:

### Hành vi sản phẩm / phạm vi
`prd.md` là nguồn chính.

### Ticket / thứ tự / dependency
`kanban.md` là nguồn chính.

### Kỹ thuật / kiến trúc
`plan.md` là nguồn chính.

### Research cũ
không được ghi đè quyết định trong `plan.md`.

### Runtime thực tế
nếu test thực tế khác với giả định trong plan:

1. ghi bằng chứng;
2. báo mâu thuẫn;
3. không tự thay đổi PRD hoặc plan;
4. chờ quyết định nếu thay đổi ảnh hưởng thiết kế.

Không được tự đoán để giải quyết mâu thuẫn.

---

## 4. Cách đọc tài liệu để tiết kiệm context

Không được đọc toàn bộ mọi tài liệu cho mỗi ticket.

Mỗi ticket thực hiện theo thứ tự:

1. Đọc `AGENTS.md`.
2. Đọc đúng ticket được giao trong `docs/kanban-v2.md`, `docs/kanban-v3.md` hoặc `docs/kanban.md` nếu xử lý bảo trì V1.
3. Xác định FR / BR / AC liên quan.
4. Đọc đúng phần liên quan trong `prd.md`.
5. Đọc đúng phần kỹ thuật liên quan trong `plan.md` (mục 10 cho V2, mục 11 và `v3-design.md` cho V3).
6. Đọc validation output từ dependency nếu có.
7. Chỉ đọc `research.md` khi thực sự cần.

Ngoại lệ:

`P0-01` và `V2-P0-01` được phép đọc rộng hơn vì mục tiêu của ticket là đối chiếu baseline
của toàn project.

---

## 5. Kỷ luật phạm vi

Chỉ thực hiện ticket đang được giao.

Không được:

- làm trước ticket tương lai;
- làm luôn ticket kế tiếp;
- thêm chức năng phase sau;
- thêm chức năng "để dùng sau";
- refactor phần không liên quan;
- thay đổi architecture ngoài phạm vi ticket;
- thêm dependency không cần thiết;
- chuẩn bị tính năng sau V2 khi chưa có ticket;
- thay đổi provider vì thấy provider khác tốt hơn.

Phạm vi V2 bao gồm:
- Weekly Challenge (một thử thách tính hạng/lớp/tuần Việt Nam, một lượt duy nhất, sửa trước nộp, nộp đủ câu trước hạn nhận 10 XP và streak).
- Leaderboard trong lớp (công bố sau hạn, điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng 1, 1, 3, bảo mật danh tính).

Các tính năng sau tiếp tục NGOÀI phạm vi V2:

- Bảng xếp hạng toàn trường / toàn nền tảng / liên lớp;
- OTP login;
- hai game còn lại (game nghe/chọn đáp án mới, game sắp xếp câu);
- game challenge mode (thời gian/lượt sai);
- speaking / ghi âm trực tiếp;
- writing / nộp ảnh viết tay / chấm rubric;
- TTS;
- Excel/CSV import;
- Anti-cheat AI / camera / giám sát;
- Thưởng thứ hạng / tiền mặt;
- Tự động nộp bài khi hết hạn;
- Lượt thi lại (chỉ cho phép đúng 1 lượt duy nhất).

Không triển khai các phần này nếu chưa có ticket phiên bản sau.

Yêu cầu ban đầu ngày 2026-10-05 chỉ giao **chuẩn bị tài liệu V3**: bài nói ghi âm web hoặc upload, bài viết gõ chữ Hán/ảnh, giáo viên chấm rubric và phản hồi. Ngày 2026-10-07 người dùng giao rà soát/sửa luồng đó, tiếp tục chỉnh nhạc nền, rồi dọn code và push main. Phạm vi đã thực hiện và bằng chứng nằm trong `docs/validation/V3-open-work-repair-progress.md`; trạng thái ticket và quyết định đã duyệt nằm trong `docs/kanban-v3.md` và PRD. Không tự mở backlog tiếp theo hoặc tự chọn quyết định còn chưa chốt. V2 còn Blocked không được đánh dấu Done vì thiếu thiết bị/30 người thật hoặc vì đã triển khai code V3.

---

## 6. Không được bịa hoặc giả định

Không được tự tạo hoặc giả định:

- API key;
- secret;
- token;
- project ID;
- database URL;
- domain;
- deployed URL;
- environment value;
- quota;
- paid plan;
- provider resource;
- tài khoản service;
- test result;
- performance result;
- browser compatibility;
- backup thành công;
- deployment thành công.

Nếu chưa kiểm chứng thì ghi rõ:

`Chưa kiểm chứng`.

Không được biến:

`Đã chọn Cloudinary`

thành:

`Cloudinary đã hoạt động`.

Không được biến:

`Đã chọn MongoDB Atlas`

thành:

`Database đã được cấu hình`.

---

## 7. Kiến trúc hiện tại

Stack hiện tại:

- Frontend: Next.js + Tailwind CSS
- Backend: NestJS
- Database: MongoDB Atlas
- Auth: Clerk
- Media: Cloudinary
- Email: Resend
- Frontend hosting: Vercel
- Backend hosting: Render
- Package manager: pnpm workspace
- API: REST/JSON dưới `/api/v1`

Cấu trúc repository mục tiêu:

```text
apps/
├── web
└── api
```

## Handoff giữa các agent

Nếu ticket chưa hoàn thành mà phiên làm việc sắp kết thúc:

- cập nhật trạng thái ticket;
- ghi phần đã làm;
- ghi file đã thay đổi;
- ghi validation đã chạy;
- ghi validation còn thiếu;
- ghi blocker;
- ghi bước tiếp theo;

vào file progress/evidence của ticket.

Agent tiếp theo phải đọc file handoff này trước khi tiếp tục.
