# AGENTS.md

## 1. Mục đích

Repository này dùng để triển khai V1 B của nền tảng học và luyện tập tiếng Trung.

File này quy định cách mọi coding agent phải làm việc trong repository.

Đây KHÔNG phải tài liệu yêu cầu sản phẩm.

Không được tự bịa yêu cầu, tính năng, quyết định kỹ thuật hoặc trạng thái
triển khai nếu các nguồn chính thức bên dưới không xác nhận.

---

## 2. Nguồn sự thật

Mỗi tài liệu có một trách nhiệm riêng.

### 1. `kanban.md`

Dùng để xác định:

- ticket hiện tại;
- phạm vi ticket;
- dependency;
- trạng thái;
- điều kiện hoàn thành;
- exit gate của phase.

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
2. Đọc đúng ticket được giao trong `kanban.md`.
3. Xác định FR / BR / AC liên quan.
4. Đọc đúng phần liên quan trong `prd.md`.
5. Đọc đúng phần kỹ thuật liên quan trong `plan.md`.
6. Đọc validation output từ dependency nếu có.
7. Chỉ đọc `research.md` khi thực sự cần.

Ngoại lệ:

`P0-01` được phép đọc rộng hơn vì mục tiêu của ticket là đối chiếu baseline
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
- chuẩn bị tính năng sau V1 khi chưa có ticket;
- thay đổi provider vì thấy provider khác tốt hơn.

Các tính năng sau vẫn ngoài V1:

- Weekly Challenge;
- Leaderboard;
- OTP login;
- hai game còn lại;
- game challenge mode;
- speaking;
- writing;
- TTS;
- Excel/CSV import.

Không triển khai các phần này nếu chưa có ticket phiên bản sau.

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