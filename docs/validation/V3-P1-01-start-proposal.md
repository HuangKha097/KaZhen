# V3-P1-01 — Đầu vào và kế hoạch thực thi sau waiver P0

Ngày 2026-10-05. User đã giao tiếp tục V3-P1-01. Đây là snapshot preflight trước ủy quyền, **không phải trạng thái hiện tại**; [progress mới](./V3-P1-01-progress.md) ghi triển khai/nghiệm thu. [Ngoại lệ P0](./V3-P0-02-03-waiver.md) đóng P0-02/03 theo rủi ro; [contract](../v3-contract.md) vẫn ghi D06/D07 chưa có giá trị cuối. Đã hỏi user giao agent chọn cấu hình ban đầu hay user duyệt từng giới hạn. Chưa có câu trả lời, không tự khóa các giá trị.

## Phạm vi P1-01 đã có nguồn

Schema/module dữ liệu riêng V3, snapshots bất biến và khóa phiên bản; additive migration/index catalog; OCC/idempotency/unique keys; kiểm Atlas/race/EXPLAIN/rollback compatibility. Không authoring/submission/grading API, UI, private upload gateway, orphan jobs, reward execution hoặc backup workflow của các ticket sau.

WHAT A/B/C và +10 XP đã được duyệt. Không hỏi lại rubric normalized weighted score, teacher reopen, lịch pinned, archive, privacy/history, retention không TTL, orphan24h hoặc XP lần đầu activity/user. Preflight cũ P1-01 trước các quyết định này chỉ là lịch sử, không dùng để nói D01–D08 đều chưa duyệt.

| Collection theo contract | Khóa/ràng buộc cần P1-01 |
| --- | --- |
| openActivities | class/teacher/kind/status/revision/published pointer; list class/status/update/id |
| openActivityVersions | unique activity/version; snapshot đề/rubric/method/schedule/limits/reward/history và checksum |
| openSubmissionHeads | unique activity/user; pinned version; head revision/draft/current submission/reopen permit |
| openSubmissionDrafts | unique slot; full snapshot/text/asset refs/revision/savedAt |
| openSubmissions | unique slot/submission revision; immutable content/policy/rubric/media snapshots; history và teacher queue |
| openAssessments | unique submission/assessment revision; criterion scores/formula/raw/display/feedback/audit/publication |
| openOperationReceipts | unique actor/operation/resource/key; payload fingerprint và receipt |
| openMediaIntents | reservation/provider identity; owner/draft/version/purpose/bytes/expiry/revision/status |
| openSubmissionAssets | unique provider identity; trusted metadata/owner/purpose/private refs/backup holds/deletion fence |
| Ledger V3 | unique activity/user; source/submission/amount10; không thay ledger V1/V2 |

## Đầu vào còn cần chọn

D06: format/codec allowlist; byte/duration audio; image formats/bytes/count/dimensions/pixels; NFC code-point text bound; payload bounds; intent/grant lifetime. D07: versioned binary backup mechanism/capacity assumptions/manifest linkage. Numeric policy phải có version/source và nằm trong immutable snapshot; không lấy fixture QA thành mặc định sản phẩm. Mục tiêu7 bản/RPO24h/RTO4h đã có nguồn, chưa có proof full recovery.

User có thể ủy quyền agent chọn cấu hình ban đầu với stack/provider hiện có và ghi rationale/giới hạn. Việc đó không là xác nhận các phép đo đã được miễn hoặc cho phép nâng gói/deploy. Khi có ủy quyền hoặc giá trị cụ thể, cập nhật nguồn sản phẩm/kỹ thuật cần thiết trước schema để tránh model dựa trên policy tự chọn.

## Kế hoạch migration và validation khi đủ input

1. Model/type/validator/index V3 tách khỏi collections V1/V2; autoIndex false, strict validation; giữ collection names legacy đúng hoa/thường. Không TTL/delete/rename/rebuild index.
2. Migration dry-run đọc catalog/options/indexes, nêu chính xác phần cần thêm; apply chỉ thêm collections/indexes V3 tương thích. Abort khi index/options cùng tên/key xung đột, không syncIndexes hoặc drop. Migration idempotent; rollback code giữ data/media mới, không rollback bằng xóa lịch sử.
3. Kiểm schema/snapshot/hash/OCC và unique/idempotency với fixture, gồm race có oracle độc lập; actual catalog/index options/EXPLAIN có timestamp, không chỉ declaration/mocks.
4. Atlas dùng namespace fixture sở hữu/cách ly, tên ngắn theo giới hạn38 bytes đã đo; verify marker trước cleanup, không chạm data preview học viên. Migration nguồn preview thật cần đúng target rõ và không sửa V1/V2.
5. Kiểm hồi quy collections/rewards legacy, dry-run/idempotency/rollback compatibility và assertions thích hợp. Done chỉ khi đủ điều kiện P1-01; waiver P0 không miễn các checks P1-01.

## Kết quả preflight lần này

Đã đọc AGENTS/board/waiver/handoff và contract nguồn, PRD/plan liên quan từ dependency; đối chiếu model registry/index bootstrap/transaction/snapshot schema legacy. Các source legacy vẫn chưa có models/indexes V3. Chưa build/test hoặc kết nối/migrate Atlas: dependency/input còn thiếu, không có code thay đổi để test. Bước kế tiếp chờ câu trả lời ủy quyền cấu hình, rồi chỉ triển khai P1-01; không làm ticket khác.
