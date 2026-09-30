# Database foundations — P1-02

P1-02 cung cấp schema/repository/index/transaction cho bốn collection. [Bằng chứng Atlas](../validation/P1-02-db-evidence.json) được tạo bởi `apps/api/test/database.test.mjs`; [báo cáo nghiệm thu](../validation/P1-02-progress.md) phân biệt kết quả thật và phần chưa làm.

## Collection và index

| Collection thực | Ràng buộc |
| --- | --- |
| users | unique clerkUserId; role student/teacher, locale vi/en; không lưu username/password/hash |
| classes | teacherId, code, name, status; unique code; lifecycle status thuộc P2-01 |
| classmemberships | unique (classId,userId), query (classId,status), giữ indexes classId/userId sẵn có; statusHistory với status/changedAt/changedBy |
| webhookreceipts | unique (provider,eventId), payloadHash/status/timestamps; không lưu raw webhook hoặc auth token |

Tên collection/kiểu string ID của Phase 0 được giữ để tránh migration ngoài ticket. Membership `classmemberships` là collection logic memberships trong plan; thứ tự unique key hiện có bảo vệ đúng cùng cặp user/class. Workflow join/approve/reject/leave/revoke và tự ghi audit theo hành động thuộc P2-01, không được xem schema là chức năng đã hoàn thiện.

Foundation schema dùng `strict: 'throw'`; update ở repository bật validators. Caller không truyền payload tùy ý xuống model. Không dùng raw collection writes cho dữ liệu request. Password và danh tính đăng nhập thuộc Clerk; MongoDB schema này không phải cơ chế chặn một DBA cố ý ghi raw documents.

## Bootstrap và transaction

`FoundationsModule` đăng ký models/repositories. `FoundationIndexesService.onApplicationBootstrap` chạy `createCollection` + `createIndexes` rồi kiểm tra `listIndexes` trước khi app hoàn thành bootstrap. Sai/mất index hoặc có TTL chưa được chốt thì startup fail; không tự drop index hay xóa dữ liệu để sửa. Index bổ sung không mâu thuẫn được giữ nguyên.

`TransactionService.run(callback)` dùng Mongoose Connection.transaction (primary, snapshot, majority). Truyền session vào **mọi** repository operation trong callback; dùng await tuần tự. Callback có thể chạy lại khi driver retry nên không gửi email/HTTP hoặc phát sinh side effects bên ngoài DB tại đây. Lỗi duplicate-key trong transaction được trả ra ngoài; không đọc tiếp bằng session đã lỗi. HTTP client/retry/idempotency của các feature thuộc ticket sở hữu.

Nguồn kỹ thuật đã đối chiếu: [Mongoose transactions](https://mongoosejs.com/docs/transactions.html), [Mongoose index APIs](https://mongoosejs.com/docs/api/model.html), [Nest MongoDB](https://docs.nestjs.com/techniques/mongodb).

## Môi trường và fixture

- MONGODB_URI phải được cung cấp. Local chưa đặt MONGODB_DB_NAME tiếp tục dùng kazhen_dev theo baseline.
- Production bắt buộc MONGODB_DB_NAME riêng; từ chối kazhen_dev và tên chứa test/fixture/spike/drill. Không đặt URI/secret thật trong repo.
- Fixture mặc định tắt. Phải có ENABLE_DB_FIXTURES=true, runtime ngoài production, database theo namespace `kazhen_test_*`. Spike service và membership fixture setter kiểm tra tên connection thực trước khi ghi.
- Scripts fixture Phase 0 cũng có rào chặn. Chúng vẫn dùng HTTP contract cũ, cần migrate khi chạy lại; P1-02 không tuyên bố chạy lại auth/media/backup spikes.
- `pnpm --filter @kazhen/api build`, rồi `pnpm --filter @kazhen/api test:db`: test dùng credential từ môi trường/`apps/api/.env`, tự tạo namespace test ngắn và riêng cho mỗi lần chạy; kiểm tra DB rỗng trước seed, dọn đúng database này sau test. Không dùng DB ứng dụng cho fixtures và không chạy trên NODE_ENV=production. Test thiếu credentials/kết nối thật sẽ fail, không chuyển sang mock hoặc skip.
- Atlas của lần kiểm chứng giới hạn tên DB 38 bytes; namespace test hiện ngắn hơn. Đây là chi tiết vận hành thực tế, không phải thay đổi plan.

Chưa triển khai production, không migrate/xóa dữ liệu kazhen_dev, không tạo dữ liệu lớp/người dùng thật. Chưa nghiệm thu login/linking, webhook out-of-order/tombstone, ownership hoặc tính năng học.
