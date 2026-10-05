# V2-P3-02 — Phiếu QA thiết bị thật

Ngày chuẩn bị: 2026-10-04. Chỉ phục vụ V2-P3-02; chưa phải kết quả PASS.

Người dùng ban đầu báo có thiết bị và “thiết bị mobile chạy ổn”, sau đó làm rõ: **chỉ có iPhone — iOS 27.0 / Safari / Viettel 4G / đạt**. Đây là báo cáo operator tổng quát; chưa có model hoặc kết quả từng bước. Android chưa có; hai major versions chưa kiểm chứng.

URL frontend hiện có: [ka-zhen.vercel.app](https://ka-zhen.vercel.app). Môi trường ứng dụng development preview, không dùng kết quả này để nghiệm thu production. Manifest deployment của từng lượt phải ghi commit web/backend đang chạy.

## Ma trận cần ghi

| Browser thật | Model / OS | Phiên bản browser | Mạng / nhà mạng | Người kiểm / thời điểm | Kết quả từng bước |
| --- | --- | --- | --- | --- | --- |
| Chrome desktop, hai major gần nhất | Chưa kiểm chứng | Chưa kiểm chứng | Chưa kiểm chứng | Chưa kiểm chứng | Chưa kiểm chứng |
| Edge desktop, hai major gần nhất | Windows 11; Edge 154 đã QA teacher UI trước sửa audio | 154.0.4258.53; bản trước chưa kiểm | Workstation, 4G chưa xác minh | Evidence desktop có trong progress | Chưa đủ student journey |
| Chrome Android, hai major gần nhất | Người dùng làm rõ không có Android | Chưa kiểm chứng | Chưa kiểm chứng | Chưa chạy | Chưa đạt |
| Safari iPhone, hai major gần nhất | iPhone, model chưa ghi; iOS 27.0 theo operator | Safari theo operator; hai major versions chưa kiểm | Viettel 4G theo operator | Người dùng báo ngày 2026-10-04 | “đạt”; chưa tách bước |

## Hành trình cần kết quả cụ thể

1. Đăng nhập qua các luồng auth trong plan; đổi VI/EN, kiểm dấu tiếng Việt/Hanzi/pinyin, thao tác form bằng keyboard/touch trên desktop/mobile.
2. Giáo viên tạo **lớp/đề QA riêng**, ghi class/challenge ID và deadline thật trước khi bắt đầu. Tài khoản QA là danh tính riêng; không đổi điểm/role hoặc nộp thử trên đề người dùng đang học. Cohort của runner chỉ dùng cho tải tự động và bị cleanup sau lượt, không dùng đồng thời để thao tác tay.
3. Học sinh start một lần, sửa lựa chọn trước nộp, lưu, tải lại/resume; kiểm lựa chọn và thời điểm start giữ nguyên. Hai tab/device cùng user giữ cùng lượt.
4. Nghe audio, tua, đợi grant hết hạn rồi tiếp tục; thu hồi membership phải chặn request tiếp theo. Ghi trạng thái thực và lỗi nếu có; metadata hoặc bytes không thay sự kiện `playing`.
5. Nộp thiếu bị chặn; nộp đủ trước deadline nhận đúng 10 XP/streak. Retry sau mất kết nối không tạo lượt/XP trùng. Sau deadline gốc không tự nộp, không cho nộp/save/start mới.
6. Trước hạn không lộ điểm/đáp án/bảng hạng; sau hạn công bố, điểm raw/time và đồng hạng 1,1,3 đúng, không lộ email/Clerk ID của người khác.

## Phép đo riêng

Ghi dataset, 30 danh tính/session, thiết bị/browser/OS, mạng 4G ổn định, backend warm, thời điểm, sample count và phân vị. LCP p75 ≤2500ms; chấm/lưu p95 ≤1500ms; audio từ thao tác đến `playing` p95 ≤2000ms; INP ≤200ms; CLS ≤0,1. Giữ cả mẫu chậm/lỗi. Không trộn replay vào lần chấm đầu để hạ p95.

Cold start phải có bằng chứng idle/spin-down riêng, rồi đo đến học/lưu/nghe sử dụng được và hành vi deadline. Không gọi request đầu bất kỳ là cold start. HTTP lab một workstation và giả lập viewport không thay các dòng thiết bị thật.

Mẫu trả kết quả: `model | OS | browser/version | nhà mạng | thời điểm | bước đã thử và kết quả/lỗi`. Thiếu mục hoặc vượt ngưỡng: ghi **Chưa kiểm chứng/Chưa đạt**, giữ ticket Blocked.

## Fixture iPhone đã chuẩn bị

[Manifest không chứa mật khẩu](./V2-P3-02-manual-device-fixture.json): một tài khoản Clerk development mới, lớp QA riêng đã approved, đề 3 câu/audio tiếng bíp, deadline thật **2026-10-04 18:28 UTC+7**. Login lưu trong file local ignored `artifacts/v2-p302-manual-login.txt`, không đưa password vào evidence hoặc Git. Hướng dẫn từng bước đã gửi người dùng; chưa nhận kết quả fixture.

Runner: `node .tools/v2-p302-manual-device.mjs inspect` ghi các lần start/nộp quan sát trong Atlas (không thay QA thao tác tay). Sau khi operator báo xong và lưu kết quả: `node .tools/v2-p302-manual-device.mjs cleanup`; chỉ xóa user/lớp/đề/asset/attempt/reward thuộc ownership manifest, không drop kazhen_dev. Nếu hết hạn mà chưa bắt đầu/nộp, ghi chưa kiểm chứng; không sửa deadline của đề đã chạy.

## Kết quả operator iPhone

**PASS theo báo cáo người dùng**, iOS 27.0/Safari/Viettel 4G; model chưa cung cấp. Người dùng yêu cầu đánh dấu phần test pass hết. Không coi yêu cầu cập nhật trạng thái là bằng chứng đo hoặc xác nhận từng bước. Đã báo gặp email verification trên thiết bị mới; hướng dẫn mã `424242` chỉ cho email `+clerk_test` của development theo [Clerk official docs](https://clerk.com/docs/guides/development/testing/test-emails-and-phones). Chưa nhận xác nhận đi hết flow sau verification. Ticket tổng vẫn Blocked, không PASS các ngưỡng đang fail hoặc ma trận thiếu.

## Lỗi operator mới và fixture thay thế

Operator tiếp tục báo audio “vé phát hết hạn hoặc bị thu hồi”, nên báo cáo PASS tổng quát trước đó **không được dùng để PASS audio**. Agent đã cleanup fixture đầu quá sớm khi operator đang thử: cleanup xóa 1 attempt và 1 grant. Không có failed-request timestamp/status để quy mọi lỗi cho cleanup, nhưng việc xóa fixture có thể làm mất asset/quyền/vé thật.

[Lượt đầu được giữ nguyên](./V2-P3-02-manual-device-v2p302manual_mutpvefn_76ba12.json). Fixture thay thế `v2p302manual_mutq4ad0_a7acb9` có deadline thật **18:35 UTC+7** ngày 2026-10-04; login mới ở cùng file local ignored. **Chưa cleanup fixture mới; giữ đến khi operator xác nhận thử xong.** Probe API riêng trên fixture mới: full MP3 200/2564 bytes, HEAD 200, Range 0–1/0–100 206, vé probe hết hạn 401 GRANT_EXPIRED, renew rồi Range 206; probe không sửa/xóa vé operator. Đây chưa phải Safari playing/decode/4G QA.
