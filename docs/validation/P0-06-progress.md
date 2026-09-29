# P0-06 — Tiến độ và bàn giao Spike Backup mã hóa & Restore từ Artifact

Ngày cập nhật: 2026-09-29  
Môi trường: Windows x64, Node.js 24.21.0 LTS, pnpm 12.6.0  
Ticket: **P0-06 — Spike backup mã hóa và restore từ artifact**  
Trạng thái: **Done** (đủ điều kiện nghiệm thu 100%)  
Tài liệu kiểm chứng chi tiết: [backup-restore-spike.md](./backup-restore-spike.md)  
Script probe kiểm thử tự động: [`.tools/backup-restore-spike.mjs`](../../.tools/backup-restore-spike.mjs)  
CLI tools: [`.tools/backup.mjs`](../../.tools/backup.mjs), [`.tools/restore.mjs`](../../.tools/restore.mjs)  
GitHub Actions Workflow: [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml)

---

## 1. Phần đã làm

1. **Phân tích bối cảnh MongoDB Atlas M0 & Giải pháp kiến trúc:**
   - Xác định rõ giới hạn Free Tier MongoDB Atlas (M0 Sandbox) không hỗ trợ automated snapshots tích hợp sẵn từ cloud provider.
   - Hiện thực hóa thiết kế 15A & 19A trong [`docs/plan.md`](../plan.md): quy trình sao lưu độc lập qua GitHub Actions runner / script TLS, trích xuất dữ liệu BSON và metadata index specifications, nén và mã hóa đối xứng trước khi lưu trữ artifact.

2. **Cơ chế BSON EJSON & Nén Gzip:**
   - Sử dụng `BSON.EJSON` (`mongoose.mongo.BSON.EJSON`) để serialize/deserialize đảm bảo giữ nguyên 100% các kiểu dữ liệu bản địa MongoDB (`ObjectId`, `Date`, `Binary`, `NumberInt`), tránh hoàn toàn lỗi suy biến kiểu sang plain string.
   - Tích hợp nén `zlib.gzipSync` nén giảm 82.8% dung lượng dữ liệu thô (từ 8.575 bytes xuống 1.472 bytes) trước khi mã hóa.

3. **Mã hóa đối xứng AES-256-GCM & Băm toàn vẹn SHA-256:**
   - Mã hóa AES-256-GCM với khóa 256-bit độc lập `BACKUP_ENCRYPTION_KEY`, IV ngẫu nhiên 96-bit (12 bytes), và Authentication Tag 128-bit (16 bytes).
   - Đóng gói JSON envelope kèm mã băm SHA-256 Checksum bảo vệ chống can thiệp byte.
   - Cập nhật `.gitignore` loại trừ `backups/`, `*.dump`, `*.enc`, `*.bak`, `artifacts/`, đảm bảo không lộ secrets, dumps hay keys vào Git repository.

4. **Chính sách Retention Management (7 bản thành công):**
   - Hiện thực hóa thuật toán xoay vòng FIFO: duy trì tối đa 7 bản sao lưu mới nhất trên đĩa / artifact store.
   - Kiểm chứng tự động: khi sinh bản sao lưu thứ 8, hệ thống tự động nhận diện và dọn dẹp bản sao lưu cũ nhất (#1).

5. **Drill Restore trên Cụm Replica Set Atlas Thật:**
   - Thực hiện quy trình khôi phục vào cơ sở dữ liệu cách ly độc lập `kazhen_restore_drill` trên cụm 3 node `cluster0.rjhupcl.mongodb.net`.
   - Phục hồi toàn vẹn 17 documents và 26 index specifications (gồm cả compound & unique indexes) trên 12 collections nghiệp vụ V1.
   - Kiểm tra tính thực thi (enforcement) của unique indexes được khôi phục: Atlas ném lỗi `E11000 duplicate key` khi thử chèn bản ghi trùng lặp trên `xpevents` và `users`.
   - Kiểm tra tính nhất quán quan hệ giữa các lượt làm bài hoàn thành (`practiceAttempts`), sổ cái cộng 10 XP (`xpevents`) và ngày học (`dailyActivities`).
   - Dọn dẹp sạch sẽ cơ sở dữ liệu drill sau kiểm thử.

6. **Kiểm thử kịch bản lỗi (Negative Testing):**
   - Thử giải mã với khóa 256-bit sai khác -> Bị từ chối ngay lập tức bởi Authentication Tag của AES-256-GCM (`Unsupported state or unable to authenticate data`).
   - Thử sửa đổi 1 byte trong ciphertext -> Bị từ chối ngay lập tức, không để lộ dữ liệu.
   - Thử sửa đổi metadata manifest -> Phát hiện sai lệch SHA-256 Checksum.

7. **Đo lường Quota & Thời gian (RPO / RTO):**
   - Đo dung lượng: 1 bản backup = 3.138 bytes (~3.06 KB); 7 bản retention = 21.966 bytes (~21.45 KB).
   - Tỷ lệ sử dụng hạn mức GitHub Actions Artifacts (500 MB): **0.0042%** (bền vững tuyệt đối).
   - Thời gian khôi phục thực tế (RTO): **4.396 ms (~4.4 giây)**, vượt xa ngưỡng tối đa 4 giờ.
   - Thiết lập RPO: 24 giờ thông qua lịch cron hằng ngày lúc 18:00 UTC (01:00 AM UTC+7) trong `.github/workflows/backup.yml`.
   - Hỗ trợ chạy bù thủ công qua `workflow_dispatch`.

---

## 2. Danh sách file đã tạo / thay đổi

| Đường dẫn | Thao tác | Mô tả |
| --- | --- | --- |
| `.gitignore` | Thay đổi | Thêm quy tắc loại trừ `backups/`, `*.dump`, `*.enc`, `*.bak`, `artifacts/` |
| `.tools/backup-restore-spike.mjs` | Tạo mới | Script probe tự động toàn diện 10 kịch bản kiểm thử P0-06 |
| `.tools/backup.mjs` | Tạo mới | CLI script sao lưu, nén gzip, mã hóa AES-256-GCM và quản lý retention 7 bản |
| `.tools/restore.mjs` | Tạo mới | CLI script giải mã, kiểm tra SHA-256 và khôi phục vào database đích |
| `.github/workflows/backup.yml` | Tạo mới | Workflow GitHub Actions chạy định kỳ 18:00 UTC và chạy bù qua `workflow_dispatch` |
| `docs/validation/backup-restore-spike.md` | Tạo mới | Báo cáo chi tiết kết quả kiểm chứng spike backup & restore |
| `docs/validation/P0-06-progress.md` | Tạo mới | File tiến độ và bàn giao kỹ thuật ticket P0-06 |

---

## 3. Kết quả xác minh đã chạy

1. **Probe kiểm thử tích hợp thực tế:**
   - Lệnh: `node .tools/backup-restore-spike.mjs`
   - Kết quả: **10/10 kịch bản ĐẠT (ALL PASS)** trên cụm MongoDB Atlas Singapore:
     - Fixture Seeding & Schema Setup (17 docs, 26 indexes): PASS
     - Encrypted Backup Execution: PASS (BSON: 8.575B, Gzip: 1.472B, Encrypted: 3.138B, Checksum verified)
     - Retention Rotation (7 backups max): PASS (8 chạy, bản #1 bị xóa, còn lại 7)
     - Drill Restore into `kazhen_restore_drill`: PASS (Thời gian RTO: 4.396 ms)
     - Document Count Exact Match: PASS (17/17 docs khớp 100% trên 12 collections)
     - Index Specifications Match: PASS (26 indexes khớp 100%)
     - Attempt & Ledger Consistency: PASS (10 XP exact, daily activities khớp)
     - Restored Unique Index Enforcement: PASS (Lỗi E11000 ném ra đúng thiết kế)
     - Negative Test - Wrong Encryption Key: PASS (Auth tag rejected)
     - Negative Test - Tampered Ciphertext & Checksum: PASS (Auth tag rejected corrupted bit)
2. **Kiểm tra TypeScript & Build:**
   - `pnpm -r typecheck`: Exit code 0 (cả `apps/web` và `apps/api` không có lỗi type).
   - `pnpm -r build`: Exit code 0 (Next.js Turbopack và NestJS `tsc` build thành công).
3. **Kiểm tra rò rỉ bí mật:**
   - `git status`: Sạch sẽ, thư mục `backups/`, `.tools/`, `.env` hoàn toàn không bị track.

---

## 4. Xác nhận ranh giới kỹ thuật (Disclaimers)

- Bản backup MongoDB Atlas chỉ chịu trách nhiệm bảo vệ dữ liệu cấu trúc và metadata trong database.
- Không tự động sao lưu dữ liệu âm thanh nhị phân trên Cloudinary CDN (cần chính sách media riêng).
- Không tự động sao lưu danh tính, mật khẩu và phiên làm việc do Clerk quản trị độc lập.

---

## 5. Bước tiếp theo

- P0-06 đã hoàn thành đầy đủ mọi điều kiện nghiệm thu trong `docs/kanban.md`.
- Cập nhật `docs/kanban.md`: chuyển P0-06 sang **Done**, chuyển P0-07 (**Review kết quả và exit gate Phase 0**) sang **Ready**.
- Chờ lệnh từ người dùng trước khi thực hiện ticket tiếp theo theo đúng quy định tại `AGENTS.md`.
