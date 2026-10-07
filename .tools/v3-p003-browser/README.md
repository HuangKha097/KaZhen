# V3-P0-03 — recorder capability harness

Đây là spike riêng, không phải giao diện nộp/chấm V3 và không đăng ký route trong ứng dụng. Không có credential, analytics hoặc upload Cloudinary trong trang static. Microphone/file được chọn nằm trên thiết bị; trên localhost, người thử có thể chủ động lưu audio và báo cáo về server loopback.

Từ repository root, dùng runtime Node có sẵn:

```powershell
node .tools/v3-p003-local.mjs
```

Mở `http://127.0.0.1:43103`. Localhost HTTP có thể là secure context nhưng **không phải bằng chứng HTTPS/iPhone**. Server chỉ bind loopback, kiểm Host/Origin cho POST, no-store; không mở cổng LAN, đọc file tùy ý hoặc có endpoint provider/DB.

1. Ghi model và mạng; để MIME tự chọn trước. Nhấn **Ghi microphone**, cho phép quyền trên chính thiết bị, nói một câu thử không chứa thông tin cá nhân, rồi **Dừng**. Trần 10 giây chỉ để tiết kiệm fixture QA, không phải limits sản phẩm.
2. Nhấn **Nghe lại**, **Tua đến giữa**; kiểm `audio-ready`, `loadedmetadata`, `playing`, `seeked` trong báo cáo. MIME của blob thực có thể khác MIME đã yêu cầu. Tải audio nếu cần đối chiếu codec/provider.
3. Thử **Thử MIME không hỗ trợ**; ở lần thử riêng, từ chối microphone và kiểm lỗi/fallback. Đổi quyền trên thiết bị bằng thao tác của người thử; agent không tự thay permission/security settings.
4. Tải audio thử vào Files, chọn lại bằng **Chọn một audio** để thử fallback. Chọn ảnh JPEG/PNG/WebP; HEIC chỉ đánh giá nếu có file thật. Nghe/xem/tua lại. Chưa có provider upload trong trang này.
5. Tải báo cáo JSON và gửi kèm kết quả/model. Báo cáo chứa UA/model/mạng và metadata/checksum/events, không có binary/secret. Với bản static HTTPS, hai nút lưu về server local bị vô hiệu; không coi save local/upload giả lập là nộp bài thật.

Để kiểm provider, script `.tools/v3-p003-provider.mjs` dùng credential hiện có trong `apps/api/.env` trong process, không in secret. Chỉ upload fixture sinh tự động/MediaRecorder synthetic tone của spike, namespace UUID `kazhen_v3_p003/<runId>`, rồi destroy đúng manifest và verify 404. Bắt đầu bằng quota đọc thật; input trần 10 audio≤60s/5MiB, 10 ảnh≤2MiB, tổng≤70MiB là ngân sách QA đã duyệt. Counter toàn phiên đọc các report trong `tmp/V3-P0-03-provider/runs/`; không xóa các report rồi rerun để né ngân sách. Browser fixture chuẩn được đặt trong `tmp/V3-P0-03-local/`.

```powershell
node .tools/v3-p003-provider.mjs
# Sau khi WAV/MP3 đã có evidence, đo phần còn lại mà không upload lại hai mẫu đó:
node .tools/v3-p003-provider.mjs --remaining
# Kiểm provider decoder từ chối hai buffer không phải audio/ảnh:
node .tools/v3-p003-provider.mjs --malformed
```

Không rerun nếu cleanup chưa verified; đọc manifest và kiểm đúng resource trước. Không dùng cleanup V1/V2, list-delete theo prefix rộng, đổi quota/tier hoặc sửa refs bài học. Không dùng script này để upload file cá nhân. Fixture/provider metadata và lỗi phải được giữ trong evidence; Admin API usage có thể chậm cập nhật nên delta bằng 0 không chứng minh thử nghiệm không tốn credits.

Chưa chứng minh auth owner/current teacher, reference-bound grants, expiry/revocation hoặc gateway V3 bằng harness này; các phần chưa chạy phải ghi rõ, không tuyên bố ticket Done chỉ vì record synthetic tone/provider probes đạt.

Gateway feasibility riêng: `node .tools/v3-p003-access-spike.mjs`. Chỉ dành cho lượt spike đã được giao, còn ngân sách fixture; dùng actor tokens giả lập và một collection thử nghiệm trong namespace Atlas `kazhen_test_*` mới, không tạo tài khoản Clerk hoặc collections sản phẩm. Namespace phải ≤38 bytes theo lỗi thực đã đo. Thử sequential permission changes/Range/expiry/checksum/no-store rồi cleanup đúng marker/run UUID; không chứng minh Clerk auth, race/TOCTOU, distributed cache hoặc P1/P3 đã hoàn thành. Không rerun khi chưa đọc manifest/cleanup và ngân sách toàn phiên; kết quả nằm `tmp/V3-P0-03-access/`.
