# P1-02 — DB foundations

Ngày: 2026-09-30 (Asia/Ho_Chi_Minh). Trạng thái: **Done**, đủ điều kiện P1-02.

## Phạm vi và nguồn

Chỉ P1-02: users, classes/memberships, webhook receipts, repositories/index setup và nền transaction. Đọc AGENTS.md; kanban P1-02; PRD FR-01/FR-02, BR-04; plan §3.2–3.3/§4–4.1; evidence P1-01, auth-db-spike và phase-0-review. Không sửa PRD/plan/BR; không làm login, lifecycle webhook đầy đủ, guards nghiệp vụ, class API hoặc schema bài học/game/XP.

Thay đổi P1-01 còn trong working tree trước khi bắt đầu; giữ nguyên các thay đổi đó. Danh sách dưới đây là phần P1-02 bổ sung.

## Đã triển khai

- `database/foundations.module.ts`, `foundation-models.ts`: đăng ký tập trung bốn model và exports repositories/model cho modules đang dùng.
- `users/schemas/user.schema.ts`: collection users giữ nguyên, strict throw, locale vi/en, unique clerkUserId; không thêm username/password/hash.
- `classes/schemas/class.schema.ts`: teacherId/code/name/status, unique code. Status là string bắt buộc; enum/lifecycle cụ thể thuộc P2-01, không tự chốt quy tắc mới.
- `classes/schemas/membership.schema.ts`: giữ physical collection `classmemberships` và string IDs của spike; unique `(classId,userId)` giữ thứ tự cũ, bảo vệ cùng cặp user/class như plan; thêm query index `(classId,status)` và statusHistory `{status,changedAt,changedBy}`. Các trạng thái pending/approved/rejected/left/revoked bám FR-02/BR-04; workflow chuyển trạng thái thuộc P2-01. Không tự tạo migration lịch sử cho dữ liệu cũ.
- `webhooks/schemas/webhook-receipt.schema.ts`: giữ `webhookreceipts`, unique `(provider,eventId)`, strict throw; không thêm TTL hoặc mail jobs.
- Bốn repositories tại users/classes/webhooks: thao tác dùng session khi được truyền; users service ủy quyền truy cập DB cho repository; không thêm endpoints. Validation khi update profile được bật.
- `database/transaction.service.ts`: dùng Connection.transaction với primary/snapshot/majority; callback tuần tự, driver quản lý retry/abort/session cleanup. Webhook spike hiện có chuyển sang repository + wrapper, giữ contract; chưa triển khai out-of-order/tombstone/retry tests của P1-04.
- `database/foundation-indexes.service.ts`: bootstrap tạo collection/index được khai báo rồi đối chiếu listIndexes; fail khi thiếu/sai unique hoặc index sparse/partial/collation không tương thích/TTL không được chốt. Chỉ createIndexes, không syncIndexes/drop index trên DB ứng dụng. Index thừa bình thường được giữ.
- `database/database-config.ts`: không tự kết nối URI giả định khi chưa cấu hình; local giữ default kazhen_dev. Production bắt buộc DB name riêng, không dùng dev/test/fixture/spike/drill. Fixture cần opt-in ENABLE_DB_FIXTURES=true và DB kazhen_test_* ngoài production.
- SpikeService và media membership fixture setter kiểm tra connection thực trước khi ghi. Ba scripts Phase 0 ghi fixture (`auth-db-spike-probe`, `private-audio-probe`, `backup-restore-spike`) thêm cùng rào chặn; backup fixture không còn hardcode nguồn kazhen_dev. Không chạy lại toàn bộ probe cũ.
- `.env.example` chỉ thêm tên biến/chú thích; không sửa `.env` thật, không ghi URI/credential vào evidence. Không thêm dependency hoặc đổi provider/version.

## Kiểm chứng đã chạy

- TypeScript build API exit 0.
- Contract regression P1-01: 10/10 tests pass, artifact OpenAPI không đổi.
- Guard unit tests: chặn production thiếu DB name, DB dev/test, fixture bật trên production; fixture thiếu opt-in hoặc DB không phù hợp; spike/media fixture không gọi model trước guard.
- Atlas live suite lần đầu ngoài sandbox kết nối được nhưng namespace test quá dài; sửa tên ngắn hơn, không đổi architecture/plan. Lần kế tiếp **9/9 tests pass** (7 nhóm DB + test cha và guard), gồm indexes thật, unique races trên cả 4 collections, không lưu password, schema/audit validation, commit/rollback, lỗi duplicate-key rollback ghi trước đó, session cleanup, webhook regression và phát hiện missing index/TTL.
- Database test có namespace riêng sinh theo lần chạy, được kiểm tra rỗng trước seed; không dùng kazhen_dev cho fixtures. Cleanup chỉ drop đúng DB test đã xác nhận quyền sở hữu, rồi xác nhận listCollections rỗng. Evidence machine-readable: [P1-02-db-evidence.json](./P1-02-db-evidence.json).

## Kết quả cuối

| Kiểm tra | Kết quả |
| --- | --- |
| API build `node .tools/...` tương đương `tsc -p apps/api/tsconfig.json` bằng Node 24.21.0 | Exit 0 |
| `pnpm typecheck` với pnpm 12.6.0 | Exit 0, cả web và API |
| `node --test apps/api/test/contract.test.mjs` | 10/10 pass; OpenAPI không drift |
| `node --test apps/api/test/database.test.mjs` (lượt cuối) | 9/9 pass, 0 fail/skip; Atlas thật, full AppModule DI/bootstrap |
| `node --check` ba scripts fixture Phase 0 đã sửa | Exit 0; không chạy integrations cũ |
| `git diff --check` | Exit 0; chỉ cảnh báo chuyển LF/CRLF |

Lệnh build cụ thể: `.tools/node.exe apps/api/node_modules/typescript/bin/tsc -p apps/api/tsconfig.json`. Lệnh Atlas cần quyền mạng ngoài sandbox; credential không được in vào output. Lượt Atlas cuối khoảng 10,65 giây cho test DB, **không** coi đây là benchmark/hiệu năng sản phẩm. File JSON evidence ghi thời điểm UTC, physical indexes và cleanup=true; ngày local tương ứng 2026-09-30.

## Đối chiếu điều kiện Done

| Điều kiện P1-02 | Bằng chứng |
| --- | --- |
| Indexes thực được kiểm tra | listIndexes từ Atlas của bốn collections; mỗi unique constraint có 5 writes đồng thời: 1 thành công, 4 E11000; query index classId/status hiện hữu; kiểm tra cố ý mất index/TTL bị phát hiện |
| Không lưu password | schema không có password/passwordHash/hashedPassword/username; thử create và update các trường này bị strict rejection; raw countDocuments trên Atlas xác nhận không có các fields |
| Fixtures không lẫn production | namespace test riêng được xác nhận rỗng trước seed, rào opt-in/runtime/database cho fixtures; production config tests từ chối dev/test; cleanup xác nhận DB test rỗng; không seed kazhen_dev |
| Repositories/index setup và nền transaction | AppModule bootstrap và injection thực; commit qua bốn repositories, rollback và E11000 rollback không để lại ghi trước lỗi; session kết thúc; webhook flow cũ đọc/ghi qua repository + wrapper |
| Schema tính năng khác ở ticket sở hữu | Không thêm schema lesson/practice/XP/streak/mail jobs hay endpoints class/auth mới; không đổi trạng thái ticket khác |

## Giới hạn và bàn giao

Index runtime đã kiểm chứng trên **database test riêng ở Atlas**, không tuyên bố migration/deployment production hoặc cập nhật indexes của kazhen_dev. Khi chạy ứng dụng ở DB được cấu hình, bootstrap sẽ tạo/verify indexes; nếu dữ liệu/index cũ mâu thuẫn thì fail và cần xử lý có review, không tự xóa.

Transaction helper không thay thế kiểm chứng idempotency completion/XP của các ticket sau. Webhook lifecycle đầy đủ (out-of-order/tombstone/provider retry) tiếp tục thuộc P1-04; authorization thuộc P1-05; class workflow/audit mutations thuộc P2-01. Không chạy lại live Clerk/Cloudinary/backup/browser. Existing fixture scripts cần migrate HTTP envelope trước khi tái sử dụng trên contract mới.

Không còn blocker hoặc validation bắt buộc còn thiếu cho P1-02. Bước tiếp theo chỉ khi người dùng giao ticket mới; không tự bắt đầu P1-03.
