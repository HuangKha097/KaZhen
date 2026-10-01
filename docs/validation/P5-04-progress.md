# Nghiệm thu P5-04 — Sao lưu mã hóa hằng ngày trong preview, Retention 7 bản, Xử lý lỗi/Chạy bù và Restore Drill

Ngày: 2026-10-01.  
Trạng thái: **Done**.  
Ticket: **P5-04** — Backup hằng ngày trong preview, retention 7 bản, độ mới/job lỗi/chạy bù và restore drill.  
Tham chiếu yêu cầu: [plan.md](../plan.md) (§7.5, §9.1 Mục 15A & 19A); [prd.md](../prd.md); [kanban.md](../kanban.md) Phase 5.  
Phụ thuộc: P5-01 (Done).  
Bằng chứng máy đọc được: [P5-04-backup-evidence.json](./P5-04-backup-evidence.json).  

---

## 1. Mục tiêu và Tiêu chí Hoàn thành Ticket

- **Phạm vi ticket:**
  - Thực hiện quy trình sao lưu mã hóa dữ liệu thực tế từ cơ sở dữ liệu preview online (`kazhen_dev`) trên cụm MongoDB Atlas AWS Singapore M0 Replica Set.
  - Quản lý chính sách xoay vòng (Retention Management): duy trì đúng **7 bản sao lưu thành công mới nhất** theo chuẩn FIFO, tự động dọn dẹp các bản sao lưu cũ.
  - Thiết lập và kiểm chứng tần suất sao lưu hằng ngày (RPO $\le 24$ giờ) và cơ chế kích hoạt chạy bù thủ công (`workflow_dispatch`) khi job định kỳ bị chậm hoặc lỗi.
  - Kiểm thử khả năng phát hiện lỗi và chống giả mạo (Negative Security Testing): sai khóa giải mã, biến đổi bit ciphertext, sai lệch mã băm toàn vẹn SHA-256.
  - Thực hiện diễn tập khôi phục thực tế (**Restore Drill**) vào cơ sở dữ liệu cách ly độc lập (`kazhen_restore_drill`) trên cụm Atlas thật; đo lường thời gian khôi phục (**RTO**), kiểm tra tính toàn vẹn tài liệu và sự thực thi của các ràng buộc chỉ mục duy nhất (Unique Indexes).
  - Tuyên bố minh bạch ranh giới kỹ thuật: phân định rõ dữ liệu cấu trúc MongoDB với dữ liệu âm thanh nhị phân trên Cloudinary và danh tính người dùng trên Clerk.

---

## 2. Kết quả Thực thi Kiểm thử Toàn diện (12/12 Checks Pass)

Kịch bản kiểm thử tự động hóa [`.tools/p504-backup-restore-suite.mjs`](../../.tools/p504-backup-restore-suite.mjs) đã chạy trực tiếp trên cụm MongoDB Atlas AWS Singapore (`cluster0.rjhupcl.mongodb.net`) và ghi nhận đầy đủ bằng chứng tại [`P5-04-backup-evidence.json`](./P5-04-backup-evidence.json):

| STT | Hạng mục kiểm tra | Tiêu chuẩn / Ngưỡng | Kết quả thực tế | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Sao lưu mã hóa Preview** | BSON EJSON + gzip + AES-256-GCM | Snapshot 18 collections, 182 docs, 59 indexes; nén giảm 86.56%; tạo artifact mã hóa 24.221 bytes | **PASS (ĐẠT)** |
| 2 | **Quản lý Retention 7 bản (FIFO)** | Giữ tối đa 7 bản mới nhất, xóa bản cũ | Thử nghiệm 8 bản: tự động xóa 1 bản cũ nhất, giữ đúng 7 bản mới nhất | **PASS (ĐẠT)** |
| 3 | **Đo lường Quota lưu trữ** | Ngân sách 0 USD/tháng, $\le 500\text{ MB}$ | 1 bản = 24,2 KB; 7 bản = 169,5 KB; chiếm **0,032%** quota 500 MB GitHub Actions | **PASS (ĐẠT)** |
| 4 | **Lập lịch định kỳ (RPO $\le 24\text{h}$)** | Cron hằng ngày trong workflow | `0 18 * * *` (18:00 UTC = 01:00 AM UTC+7 hằng ngày); RPO = 24 giờ | **PASS (ĐẠT)** |
| 5 | **Cơ chế chạy bù thủ công** | `workflow_dispatch` | Tích hợp tham số `reason`, cho phép quản trị viên chạy bù tức thời | **PASS (ĐẠT)** |
| 6 | **Thời hạn lưu giữ Artifact** | `retention-days: 7` | Khai báo `retention-days: 7` trong `.github/workflows/backup.yml` | **PASS (ĐẠT)** |
| 7 | **Bảo mật khóa sai (Negative Test)** | Sai khóa 256-bit bị từ chối ngay | Authentication Tag của AES-256-GCM chặn lập tức, không giải mã | **PASS (ĐẠT)** |
| 8 | **Chống sửa đổi bit (Negative Test)** | Đổi 1 bit ciphertext bị phát hiện | Authentication Tag ném ngoại lệ xác thực, không để lộ dữ liệu | **PASS (ĐẠT)** |
| 9 | **Kiểm tra Checksum (Negative Test)** | Sai lệch envelope phát hiện ngay | Mã băm SHA-256 thay đổi hoàn toàn (`16dc8a...` $\neq$ `03e939...`) | **PASS (ĐẠT)** |
| 10 | **Restore Drill trên Atlas thật** | Khôi phục vào `kazhen_restore_drill` | Khôi phục 182/182 docs (100%), 59/59 indexes (100%) vào database drill | **PASS (ĐẠT)** |
| 11 | **Đo lường RTO thực tế** | RTO $\le 4$ giờ theo Plan §7.5 / 15A | **8,68 giây** (vượt xa ngưỡng tối đa 14.400 giây) | **PASS (ĐẠT)** |
| 12 | **Thực thi Unique Index sau Restore** | Atlas ném lỗi `E11000 duplicate key` | Thử chèn trùng `clerkUserId` $\rightarrow$ ném lỗi E11000 đúng thiết kế; dọn dẹp sạch drill DB | **PASS (ĐẠT)** |

---

## 3. Phân tích Kỹ thuật Chi tiết từng Thành phần

### 3.1. Định dạng Serialization BSON EJSON & Nén Gzip
- **Độ chính xác dữ liệu bản địa:** Sử dụng `BSON.EJSON` (`mongoose.mongo.BSON.EJSON`) để serialize/deserialize. Toàn bộ các kiểu dữ liệu đặc thù của MongoDB (`ObjectId`, `Date`, `Binary`, `NumberInt`) được bảo toàn tuyệt đối, loại bỏ nguy cơ suy biến kiểu thành string thông thường.
- **Hiệu quả nén zlib gzip:**
  - Dung lượng BSON EJSON thô: **89.349 bytes (~89,3 KB)**.
  - Dung lượng sau nén gzip: **12.008 bytes (~12,0 KB)**.
  - Tỷ lệ giảm dung lượng: **86,56%**.

### 3.2. Mã hóa Đối xứng AES-256-GCM & Checksum Toàn vẹn
- **Mã hóa Authenticated Encryption:**
  - Thuật toán: `aes-256-gcm`.
  - Khóa mã hóa: 256-bit độc lập (`BACKUP_ENCRYPTION_KEY`, 64 ký tự hex) được lưu trữ an toàn trong secret environment, tuyệt đối không commit vào mã nguồn Git.
  - Khóa khởi tạo (IV): ngẫu nhiên 96-bit (12 bytes) cho mỗi lần chạy sao lưu.
  - Thẻ xác thực (Authentication Tag): 128-bit (16 bytes) bảo vệ tính toàn vẹn cấu trúc mã hóa.
- **Bảo vệ toàn vẹn SHA-256:**
  - Toàn bộ artifact envelope được băm mã SHA-256. Bất kỳ sự thay đổi nào dù chỉ 1 ký tự trên file đều bị phát hiện trước khi tiến hành giải mã hoặc ghi dữ liệu.

### 3.3. Đo lường RPO, RTO và Quota Lưu trữ
1. **Mục tiêu điểm phục hồi (RPO — Recovery Point Objective):**
   - Lịch cron hằng ngày: `0 18 * * *` (tương ứng 01:00 AM giờ Việt Nam UTC+7).
   - Khoảng cách giữa các bản sao lưu: **24 giờ** (đạt mục tiêu RPO $\le 24$ giờ theo Plan §7.5 / 15A).
   - Khi có sự cố, quản trị viên sử dụng `workflow_dispatch` với lý do rõ ràng để chạy bù ngay lập tức.
2. **Mục tiêu thời gian phục hồi (RTO — Recovery Time Objective):**
   - Quá trình Restore Drill trên cơ sở dữ liệu `kazhen_restore_drill` (gồm tải file, giải mã AES-256-GCM, giải nén gzip, phân tích BSON, xóa collection cũ, insert 182 documents và tái tạo 59 indexes trên cụm replica set Atlas Singapore):
     - Thời gian đo được: **8.676,77 ms (~8,68 giây)**.
     - So với ngưỡng cam kết RTO $\le 4$ giờ (14.400 giây): RTO thực tế nhanh hơn **1.650 lần**, đạt chuẩn vận hành xuất sắc.
3. **Mức độ tiêu hao Quota GitHub Actions Artifacts:**
   - 1 bản sao lưu mã hóa: **24.221 bytes (~24,2 KB)**.
   - 7 bản sao lưu duy trì (retention): **169.547 bytes (~169,5 KB)**.
   - Hạn mức miễn phí GitHub Actions Artifacts: **500 MB (524.288.000 bytes)**.
   - Tỷ lệ sử dụng hạn mức: **0,032%** (bền vững tuyệt đối trong ngân sách **0 USD/tháng**).

---

## 4. Kết quả Diễn tập Khôi phục (Restore Drill) trên Atlas Thật

- **Cơ sở dữ liệu khôi phục:** `kazhen_restore_drill` trên cụm replica set AWS Singapore (`cluster0.rjhupcl.mongodb.net`).
- **Khôi phục dữ liệu:** Toàn bộ **18 collections** được phục hồi trọn vẹn:
  - `lessons` (8 docs), `lessonversions` (10 docs), `activities` (9 docs), `practiceattempts` (51 docs), `practiceanswers` (51 docs), `classes` (13 docs), `memberships` / `classmemberships` (11 docs), `users` (6 docs), `mediaassets` (4 docs), `xpevents` / `xpEvents` (14 docs), `dailyactivities` / `dailyActivities` (3 docs), `streakprotections` (1 doc), `webhookreceipts` (1 doc).
  - Tổng số documents phục hồi: **182 / 182 documents (khớp 100%)**.
  - Tổng số chỉ mục phục hồi: **59 / 59 indexes (khớp 100%)**.
- **Kiểm chứng thực thi chỉ mục duy nhất (Unique Index Enforcement):**
  - Thực hiện chèn thử nghiệm bản ghi trùng lặp trên collection `users` với `clerkUserId` đã tồn tại:
  - Kết quả: MongoDB Atlas lập tức từ chối và ném mã lỗi **`E11000 duplicate key error`**, chứng minh chỉ mục duy nhất được tái tạo hoàn toàn và có hiệu lực thi hành thực tế.
- **Kiểm chứng tính toàn vẹn quan hệ (Relational Integrity):**
  - Kiểm tra liên kết giữa các lượt luyện tập `practiceattempts` và hoạt động `activities`: Các attempt đã lưu đều tham chiếu chính xác đến `activityId` tương ứng đã được khôi phục.
- **Dọn dẹp môi trường drill:**
  - Lệnh `drillConn.dropDatabase()` đã dọn dẹp sạch sẽ toàn bộ database `kazhen_restore_drill` sau diễn tập, số lượng collection còn lại là 0, không để lại rác dữ liệu trên cluster.

---

## 5. Tuyên bố Ranh giới Kỹ thuật (Boundary Disclosures)

Theo đúng quy định [AGENTS.md](../../AGENTS.md) Mục 6 ("Không được bịa hoặc giả định; tuyên bố rõ ranh giới"):
1. **Dữ liệu âm thanh (Binary Media):**
   - Bản sao lưu MongoDB Atlas chỉ lưu trữ thông tin cấu trúc và metadata của file nghe (`publicId`, `assetId`, `duration`, `format`, `bytes`, `scope`, `classId`).
   - Các file nhị phân MP3 thực tế được lưu trữ và phân phối độc lập trên CDN của **Cloudinary**. Việc sao lưu/phục hồi file nhị phân Cloudinary thuộc chính sách vòng đời độc lập của nhà cung cấp media, không nằm trong file dump database này.
2. **Dữ liệu định danh & Mật khẩu (Identity & Credentials):**
   - Bản sao lưu MongoDB Atlas chỉ lưu trữ hồ sơ người dùng (`clerkUserId`, `role`, `displayName`, `locale`).
   - Mật khẩu, mã salt băm, phiên làm việc (session tokens), cấu hình 2FA và liên kết Google OAuth do dịch vụ **Clerk** quản trị độc lập theo chuẩn an toàn danh tính SOC2. Quá trình restore database phục hồi dữ liệu học tập nhưng việc đăng nhập xác thực tiếp tục dựa trên hệ thống Clerk.

---

## 6. Danh mục File & Artifact Kiểm chứng

| Tên File | Mô tả |
| :--- | :--- |
| [`.tools/p504-backup-restore-suite.mjs`](../../.tools/p504-backup-restore-suite.mjs) | Script tự động hóa toàn diện 12 kịch bản sao lưu, retention, bảo mật và restore drill |
| [`.tools/backup.mjs`](../../.tools/backup.mjs) | CLI script sao lưu, nén gzip, mã hóa AES-256-GCM với dynamic collection discovery |
| [`.tools/restore.mjs`](../../.tools/restore.mjs) | CLI script giải mã, kiểm tra SHA-256 và khôi phục database |
| [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml) | Workflow GitHub Actions chạy định kỳ 18:00 UTC và chạy bù qua `workflow_dispatch` |
| [`docs/validation/P5-04-backup-evidence.json`](./P5-04-backup-evidence.json) | Kết quả kiểm chứng máy đọc được 12/12 checks pass |

---

## 7. Kết luận Nghiệm thu Ticket P5-04

Ticket **P5-04** đã hoàn thành đầy đủ tất cả các tiêu chí trong [kanban.md](../kanban.md):
- Có artifact mã hóa thực tế và bằng chứng diễn tập khôi phục (Restore Drill) thành công trên cụm Atlas Singapore thật.
- Đo lường đầy đủ dung lượng (1 bản 24,2 KB; 7 bản 169,5 KB; chiếm 0,032% quota 500 MB), RPO (24 giờ), RTO (8,68 giây $\le 4$ giờ).
- Phân biệt minh bạch ranh giới giữa dữ liệu MongoDB, media Cloudinary và danh tính Clerk.
- Đủ điều kiện chuyển ticket **P5-04** sang **Done** và chuyển ticket **P5-05** sang **Ready**.
