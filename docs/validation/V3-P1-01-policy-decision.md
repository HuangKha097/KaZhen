# V3-P1-01 — Cấu hình ban đầu D06/D07 theo ủy quyền

Ngày 2026-10-05, Asia/Saigon. User giao **V3-P1-01**, trả lời **“tự chọn”** và **“Giao bạn chọn cấu hình ban đầu”** cho câu hỏi về D06/D07. Đây là nguồn ủy quyền chọn cấu hình, khác [waiver QA P0](./V3-P0-02-03-waiver.md). Những con số dưới đây là **policy sản phẩm ban đầu**, không phải quota thực đo hoặc benchmark đã đạt.

Policy version `v3-initial-2026-10-05`. A/B/C, teacher rubric/reopen/history và +10 XP giữ nguyên. Đã chọn các cap tương đối nhỏ để giới hạn tài nguyên của bản đầu; số đo fixture trước là tham khảo, không chứng minh boundary/codec còn thiếu. Miễn thử theo waiver P0 được giữ là chưa kiểm chứng.

| D06 | Giá trị đã chọn |
| --- | --- |
| Nói | Đúng1 audio ready; tối đa5MiB, thời lượng thực dương≤60s |
| Audio formats/codecs | MP3/mp3; WAV/PCM s16le,s24le,f32le; M4A/AAC; MP4/AAC hoặc Opus; WebM/Opus. Provider classification MKA/Opus chỉ khi input container đã xác minh WebM; không mở upload MKA tùy ý |
| Ảnh | JPEG/PNG/WebP; tối đa3 ảnh, mỗi ảnh≤2MiB; cạnh≤4096px, tổng pixels≤16.000.000; phải decode thực. HEIC chưa hỗ trợ trong bản đầu |
| Text | NFC, tối đa5.000 Unicode code points; allowed method của đề, không coi whitespace là nội dung; giữ IME theo policy đã duyệt |
| Payload JSON |128KiB; binary đi đường provider/intent của ticket P1-03, không nhét base64 vào JSON |
| Upload intent / playback grant |15 phút /60 giây; expiry không xóa asset có refs/holds; quyền phải kiểm lại ở mỗi request |

MIME do client báo không đủ; codec/bytes/duration/dimensions phải lấy metadata/decoder tin cậy tại P1-03. M4A/AAC và iPhone AAC binary chưa được provider spike kiểm chứng; việc chọn allowlist không tuyên bố compatibility PASS. Không chọn ưu tiên recorder MIME mặc định từ một report; P2-03 phải kiểm playback/duration và fallback phù hợp thiết bị.

| D07 | Giá trị đã chọn |
| --- | --- |
| Binary recovery storage | GitHub Actions artifacts trong private repository hiện có, **encrypted bundle + manifest/checksum**, scope riêng V3; không đổi provider/tier |
| Retention/recovery | Giữ7 backup thành công; artifact expiry90 ngày theo cấu hình hệ thống hiện có; mục tiêu RPO≤24h/RTO≤4h, phải đo full recovery ở P4-03/P5 |
| Dung lượng policy | Dataset binary V3 tối đa50MiB; tổng retained encrypted backup budget500MiB. Đây là ceiling cấu hình, **không xác nhận GitHub/account có sẵn500MiB** |
| Admission | Effective budget là min(policy ceiling, quota thực còn khả dụng đã xác minh ở cả provider/backup). Chưa xác minh hoặc không đủ thì chặn intent mới, không tự nâng gói/xóa history |
| Lifecycle | Không TTL/delete history/drafts/submissions/media. Orphan grace24h; refs/backup holds/deletion fence giữ theo quyết định nhóm C |

50MiB×7=350MiB trước overhead; phần còn lại tới500MiB chỉ là headroom policy, không đo artifact compression/encryption hay full snapshot. Repo inventory cũ không chứng minh quota account chung. Backup phải gồm DB/version/index/identity refs và authenticated originals/required derivatives đủ để restore nghe/xem riêng tư; workflow DB-only V2 chưa đạt yêu cầu này. Không sửa backup workflow hoặc chạy full binary drill trong P1-01.

**Exit P0 cho P1:** baseline đã Done; P0-02/03 đóng theo waiver; D06/D07 cuối nay được chọn qua ủy quyền. Cho phép thực thi P1-01 trên contract/policy này, giữ các kiểm tra chưa chứng minh cho các ticket thích hợp. Đây là readiness triển khai theo ngoại lệ, không full acceptance V3/V2. P1-01 vẫn phải đủ Atlas catalog/options/unique/race/EXPLAIN/dry-run/rollback compatibility để Done; không miễn các checks P1 hay release.

Nguồn kỹ thuật đối chiếu: [Mongoose middleware](https://mongoosejs.com/docs/middleware.html), [Mongoose immutable](https://mongoosejs.com/docs/api/schematype.html#SchemaType.prototype.immutable()), [MongoDB createIndex](https://www.mongodb.com/docs/manual/reference/method/db.collection.createindex/). Source runtime pin9.10.2, không nâng lên version docs9.10.4. Validation cho model/migration phải chạy trên dependencies hiện có.
