# V3-P0-03 — Spike recording và private media

Ngày 2026-10-05, Asia/Saigon. **Trạng thái hiện tại: Done (user waiver), không full acceptance:** có số đo desktop/provider, prototype gateway và báo cáo microphone HTTPS iPhone 11/Viettel 4G. MP4 phát/tua/thời lượng đạt theo báo cáo; WebM phát được nhưng duration chưa xác định, chưa có seek. Fallback audio/ảnh/mic-denied đã PASS theo QA thủ công user; còn trusted provider metadata iPhone/resource errors và đầu ra cuối D06/D07. Người dùng giao riêng P0-03, cho push nhánh QA rồi gửi JSON thiết bị; xem hai cập nhật cuối file. Không bắt đầu hoặc đổi trạng thái P0-02/P1/P3 hay ticket V2.

## Nguồn và đầu vào

Đã đọc [AGENTS](../../AGENTS.md), [board P0-03](../kanban-v3.md), [PRD §3.3/7.3](../prd.md), V3-AC-02/03/06/08, [plan §11](../plan.md), [contract §7](../v3-contract.md), [baseline P0-01](./V3-P0-01-progress.md), [quyết định P0-02](./V3-P0-02-progress.md). P0-01 Done; đầu vào D06/D07 đã duyệt, không yêu cầu P0-02 Done trước spike. Giữ A/B/C và XP +10 đã duyệt.

Ngân sách QA: ≤10 audio, mỗi file ≤60s/5MiB; ≤10 ảnh, mỗi file ≤2MiB; tổng ≤70MiB, trong quota hiện có. Đây không là limits sản phẩm. Không dùng audio học liệu scope class thay private submission. Không nâng gói/provider, sửa secret/env, metadata sản phẩm hoặc dữ liệu preview. Mốc Git HEAD `04d07b8a34d63365307e1d6262d5d9647edd55d9`; tài liệu chưa commit từ các lượt trước được giữ nguyên.

## Môi trường và số đo thực

Runtime provider/gateway: Windows workstation, bundled **Node 24.19.0**; lệch plan local/Render 24.21.0 đã có ở baseline, không tự đổi version. `node` trên PATH hiện 26.7.0 chỉ dùng snapshot/diagnostic ban đầu; runtime probes dùng bundled 24.19.0. Edge UA **154.0.0.0** trên Windows NT10.0, Win64; network workstation, không xác nhận 4G. HTML fixture ở HTTP loopback có `isSecureContext=true`, **không thay evidence HTTPS**.

Trước lượt thiết bị, user đã xác nhận iPhone/Safari, iOS27.0/Viettel4G nhưng chưa có model/report P0-03. Sau đó đã gửi report **iPhone 11/Viettel 4G**, UA `Version/27.0`, OS token `18_7`; giữ riêng phiên bản user báo, token browser và OS Settings chưa đối chiếu. Không suy từ báo cáo V2 “mobile chạy ổn” rằng recorder/image V3 đạt.

| Phần | Quan sát thực | Giới hạn |
| --- | --- | --- |
| Edge recorder WebM | Actual blob `audio/webm;codecs=opus`, 46.664 bytes; duration browser2,82165s; SHA-256 trong JSON; record/stop/loadedmetadata/playing/seeked thật | Tín hiệu sine bằng AudioContext, không microphone; localhost HTTP |
| Edge recorder MP4 | Yêu cầu `audio/mp4`, blob thực `audio/mp4;codecs=opus`, 48.124 bytes; duration browser2,899688s; playing/seeked thật | **Không phải AAC hoặc Safari compatibility** chỉ vì container MP4 |
| iPhone 11 microphone WebM | Report HTTPS/secure context; blob MIME `audio/webm; codecs=opus`, 249.886 bytes; `playing` tại0 | Duration null/unavailable-or-infinite; chưa có seek WebM hoặc binary để kiểm decoder/provider |
| iPhone 11 microphone MP4 | Report blob MIME `audio/mp4; codecs=mp4a.40.2`, 195.024 bytes; duration10,005s; `playing`,5 `seeked`, nút tua giữa5,0025s | Có device report/checksum; chưa có binary/trusted provider metadata; không suy codec label thành mọi file AAC đều hợp lệ |
| MIME không hỗ trợ | `audio/x-kazhen-unsupported` bị constructor MediaRecorder từ chối `NotSupportedError` | Không giả lập microphone denied/busy/no-device hoặc resource exhaustion |
| WAV / MP3 provider | WAV PCM2s64.044 bytes; MP3 phái sinh6.344 bytes/2,088s. Original signed đọc được, checksum giống input, unsigned401/upload path404, Range0–1 trả206/2 bytes | Fixture nhỏ, không chứng minh boundary60s/5MiB hoặc mọi codec |
| WebM / MP4 provider | WebM được báo **MKA/Opus**,2,82165s; MP4/Opus2,899687s. Signed original200/checksum đúng, unsigned401, Range206; derived MP3 signed200/unsigned401 | MKA chưa là product allowlist. Không dùng extension hoặc `isTypeSupported` thay metadata/decoder thật |
| Ảnh provider | PNG64×64/8.263 bytes; JPEG32×32/321 bytes; WebP32×32/544 bytes. Original checksum đúng; thumbnail JPEG/WebP signed200, unsigned401 | Chưa thử ảnh camera/HEIC/rotation/EXIF, browser file picker hoặc photo upload trên iPhone |
| Decoder lỗi | Hai buffer không phải audio/ảnh, mỗi45 bytes, provider từ chối HTTP400; resource verified404 sau cleanup | Chỉ là provider error, không khẳng định DTO/file validation app V3 đã có |
| CDN probes | 35 HTTP assertions cho các mẫu trên theo status/checksum/Range đã ghi | Hai run thành công từng phần được tổng hợp theo assertion; không xóa các run helper thất bại hoặc khai cả suite PASS |

Evidence: [manifest tổng hợp](./V3-P0-03-spike-evidence.json), [ảnh desktop](./V3-P0-03-edge-recorder.jpg). Source trang thử: [index](../../.tools/v3-p003-browser/index.html), [recorder](../../.tools/v3-p003-browser/recorder.js), [hướng dẫn QA](../../.tools/v3-p003-browser/README.md). Bằng chứng raw JSON được giữ ở `tmp/V3-P0-03-*` và đóng gói vào manifest không có secret/signed URL/token.

## Prototype owner/current teacher — giới hạn rõ

[Gateway spike](../../.tools/v3-p003-access-spike.mjs) chạy loopback riêng với Cloudinary thật và Atlas fixture, **actor token ngẫu nhiên giả lập, không Clerk/session người dùng thật**. Một collection `fixtures` chỉ chứa marker run/role/membership/class-owner thử nghiệm trong namespace `kazhen_test_*` mới; không schema/index/migration P1 hoặc API ứng dụng. Mỗi stream/Range đọc lại trạng thái fixture hiện hành, ký URL provider chỉ bên server; DTO/grant không trả provider URL.

**25/25 checks đạt**: owner/current teacher cấp vé/read/checksum; guest401; classmate dù approved/teacher khác404; old ticket sai actor hoặc sai asset404; ID guessing404; owner sau revoke đọc own submitted nhưng mất draft/grant draft; teacher chấm/read submitted của người đã rời lớp; teacher mất role/ownership mất old ticket/Range; new teacher được đọc; vé TTL100ms hết hạn theo clock thực bị chặn; HEAD không body; private responses `Cache-Control:no-store`. Không gọi probe này là PASS auth/permission của app V3.

Đây là **thay đổi quyền tuần tự sau khi đã commit**, không race/TOCTOU đồng thời, không rollback/receipt/assessment/history projections đầy đủ, không cache/CDN log audit hoặc giải pháp signed URL chống thu hồi riêng. Các gate P1/P3 vẫn giữ nguyên. Không tự lấy vai trò fixture từ body client trong gateway; token → actor được cấp riêng ở process.

## Lỗi và phát hiện phải giữ trong evidence

- Run đầu yêu cầu resource thiếu `media_metadata`, nên chưa có duration và assertion thất bại. Sửa truy vấn theo [Admin API](https://cloudinary.com/documentation/admin_api), không bịa duration từ client. Destroy trả ok; helper đọc thiếu nested SDK `error.http_code` khiến cleanup ban đầu chưa verified. Read-only verification sau đó xác nhận resource404; giữ cả record ban đầu và bổ sung proof.
- Run tiếp theo gặp `mka != webm`. Đây là **provider classification khác tên container browser**, cần D06 quyết định cuối. Tiếp tục đo original checksum/audio codec/positive duration/derived; không đổi PRD/plan hay coi MKA tự được chấp nhận.
- Một run helper nhầm metadata `video:{}` là video track thật. Sửa kiểm codec/dimensions và đo lại; giữ failure. Mẫu cuối là audio Opus, dimensions0×0, không video codec. Không xóa fail để khai PASS cho suite trước.
- Hai lần gateway đầu dừng trước tạo fixture, Atlas code8000. Diagnostic read-only xác định **max DB name38 bytes**, tên ban đầu52 bytes. Rút gọn suffix UUID giữ guard `kazhen_test_*`/marker ownership, không đổi auth/quyền hoặc dùng namespace preview. Run tiếp theo đạt và cleanup thật. Đây là runtime finding; chưa sửa plan/migration naming P1.
- Browser `fileChooser.setFiles` bị extension chặn vì chưa có quyền file URL. Không đổi extension/security settings hoặc bypass; fallback picker/device proof còn thiếu. Không khai lỗi app từ hạn chế công cụ.

## Quota và đầu vào D06/D07

Cloudinary `dvk7n6gay` API xác nhận plan **Free**, credits trước1,37/25, các run sau1,38/25 và đọc cuối lúc19:18:55 giờ Việt Nam **1,39/25**; storage496.334.882 bytes, bandwidth759.975.233 bytes, `last_updated=2026-10-04`. Transformation metric từ204 lên224 trong lần đọc cuối; counters có độ trễ và tài khoản có hoạt động khác nên **không gán toàn bộ delta cho spike**, không suy storage delta0 là miễn phí. Không đổi tier. Tổng counter fixture toàn phiên, gồm cả thử hỏng/retry: **9 audio attempts / 5 image attempts**; input và derivative đã tải được đếm bảo thủ **437.434 bytes**, cộng6.344 bytes eager chưa tải run đầu là443.778 bytes. Các file đều nhỏ hơn trần, audio thực dưới3s; không khẳng định quota còn đủ cho rollout hoặc recording dài.

GitHub CLI `gh` ban đầu trả404 cho private repo; đọc lại bằng credential manager của đúng Git remote (credential chỉ trong process, không ghi/in) trả200. Inventory đầy đủ **12 artifact đang active, tổng183.080 bytes**, gồm7 backup DB và5 report drill; expiry backup đã ghi khoảng90 ngày, drill7 ngày. **Inventory repo không chứng minh allowance/shared storage của tài khoản, binary retention7 copies hoặc full restore**. Không chạy workflow, tải backup hay chọn storage cuối trong spike.

Đầu vào cho P0-02: phải quyết định allowlist theo **container + codec + trusted provider classification**, xử lý WebM→MKA, playback derivative MP3 so với original, giới hạn audio/ảnh/text/count và binary storage dựa trên số đo còn thiếu. D06 candidate/budget hiện tại chưa thành limits sản phẩm; D07 storage vẫn là lựa chọn cần user chốt. Không suy sample3s thành cap60s hoặc GitHub183KB metadata thành backup file đủ sức chứa. Ví dụ chỉ để tính dung lượng:70MiB fixture ×7 full copies =490MiB trước manifest/encryption/retained history; đây là phép tính, không quota hay budget được duyệt.

Tài liệu [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [MDN isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static), [Cloudinary upload parameters](https://cloudinary.com/documentation/upload_parameters) được đối chiếu; secure context, support candidate và authenticated delivery trong docs không thay runtime/device proof.

## Cleanup, file và validation

Toàn bộ **10 asset upload thành công** của provider runs đã destroy đúng publicId/UUID, verify resource404; hai malformed attempts không tạo asset, cũng verified404. Gateway tạo thêm2 asset và một namespace fixture: destroy/404 và drop namespace chỉ sau kiểm tên/collection/marker thuộc run, verify empty. Không gọi cleanup V1/V2, xóa prefix rộng hay đụng data học viên. Hai namespace thất bại chưa tạo collection/resource. Server loopback và tab local do agent tạo đã dừng/đóng sau khi lưu evidence; cần chạy lại command trong README khi tiếp tục.

File của lượt spike ban đầu: `.tools/v3-p003-browser/{index.html,recorder.js,README.md}`, `.tools/v3-p003-local.mjs`, `.tools/v3-p003-provider.mjs`, `.tools/v3-p003-access-spike.mjs`, progress này, JSON, screenshot và `docs/kanban-v3.md`. Lượt ban đầu không commit/push/deploy hoặc sửa app/module/env/lock/workflow/PRD/plan/design/contract. Lượt Preview được user cho phép sau đó ghi riêng bên dưới. Helper read-only quota/namespace/artifact và raw manifests ở tmp bị ignore.

Validation: Node syntax cho harness/probes, real Edge synthetic record/play/seek, real provider assertions/decoder errors, gateway25 checks; JSON parse/source hashes/local links/diff check,23 ticket và22 row khác giữ nguyên, bảo toàn toàn bộ file có trước ngoại trừ board. Manifest ghi chi tiết kết quả và giới hạn. Không chạy build/app regression để biến spike thành nghiệm thu V3.

## Điều kiện Done và bước tiếp theo

| Gate P0-03 | Hiện tại |
| --- | --- |
| P0-01 và D06/D07 đầu vào | Đạt |
| HTTPS/microphone/actual device/deny/unsupported/resource errors/fallback | Desktop unsupported/synthetic HTTPS đạt; iPhone microphone HTTPS MP4 phát/tua có report; Fallback audio/ảnh/mic-denied PASS theo xác nhận QA thủ công; **resource errors và WebM duration/seek chưa chứng minh** |
| Provider audio/image/original/derived/thumbnail/quota metadata | Có proof cho fixture desktop nhỏ; iPhone browser MP4/WebM có report nhưng chưa binary/provider; **ảnh iPhone/HEIC/long recordings chưa kiểm chứng** |
| Owner/current teacher privacy | Prototype Atlas/provider sequential25 checks đạt; **không Clerk/app/race acceptance** |
| Output giới hạn và proposal cuối D06/D07 | Có số đo ban đầu và phần chưa kiểm chứng; **chưa đủ final decision** |

User đã yêu cầu push **hai file static recorder** vào nhánh QA riêng; Preview đã hoàn tất theo evidence bên dưới. Connector Vercel không trả project ka-zhen, không có CLI auth hiện có; dùng Git integration hiện có, không tạo provider/project hoặc bypass deployment protection. Không merge main/promote production.

Sau đó dùng checklist trong README trên iPhone thật: model/network, cho phép rồi từ chối mic trong lượt riêng, record/stop/listen/seek, tải/chọn lại audio, xem ảnh thật và báo cáo JSON; cần file thực để đối chiếu metadata/provider, không chỉ câu “đạt”. Bổ sung các lỗi thiết bị chưa đo với nguyên nhân rõ; đánh giá các phần chưa khả thi, cung cấp output cho D06/D07. Chỉ Done khi đạt toàn bộ điều kiện ticket, không tự Done P0-02 hoặc bắt đầu P1.

## Cập nhật Preview — 2026-10-05, 19:38 Asia/Saigon

Authorization trực tiếp: “push nhánh QA để tạo Vercel Preview”. Đã tạo checkout sạch riêng trong `tmp/v3-p003-qa-checkout`, dựa trên main `04d07b8`; giữ nguyên branch/index và tài liệu chưa commit của workspace chính. Push nhánh [codex/v3-p0-03-qa](https://github.com/HuangKha097/KaZhen/tree/codex/v3-p0-03-qa), commit [144f70b](https://github.com/HuangKha097/KaZhen/commit/144f70b401fd3711c7fed34b55630516a6277801), `test(v3): add P0-03 recorder QA preview [skip render]`. Diff chỉ thêm `apps/web/public/v3-p0-03-spike/index.html` và `recorder.js`, sao chép trang static đã kiểm tra; không chứa secret hay upload provider/API. Không tạo PR, merge hoặc promote.

GitHub deployment `6859080661`, environment **Preview**, trạng thái **success** lúc `2026-10-05T12:34:41Z`; Vercel commit status success, deployment [4pvMX7JpSdERaspd3nDqxDAtyYcZ](https://vercel.com/huangkhas-projects-b99d8b6a/ka-zhen/4pvMX7JpSdERaspd3nDqxDAtyYcZ). [Trang thử HTTPS](https://ka-zhen-760rr7psp-huangkhas-projects-b99d8b6a.vercel.app/v3-p0-03-spike/index.html).

Browser Edge hiện có phiên truy cập mở đúng trang, báo `https:`/secure context true. Synthetic recording WebM/Opus **47.630 bytes**, duration **2,879998s**; metadata/playing/seeked thực, không microphone. Hai nút lưu server local bị disabled. HTTP không cookie trả **302 Vercel SSO** cho cả HTML/JS: thiết bị mới cần đăng nhập Vercel có quyền dự án. Probe anonymous không đạt mục tiêu HTTP200/checksum vì protection; không khai PASS công khai hoặc nới bảo vệ. Không phải yêu cầu email/Clerk của ứng dụng.

Main GitHub vẫn `04d07b8`; trang spike trên `ka-zhen.vercel.app` trả **404**. Git diff QA đúng hai file, syntax và diff check đạt, checkout QA sạch sau push. Evidence mới: [Preview manifest](./V3-P0-03-preview-evidence.json), [screenshot HTTPS](./V3-P0-03-preview-https.png). Đây chỉ là desktop HTTPS proof; iPhone, microphone và fallback chưa chạy. Ticket tiếp tục **Blocked**. Bước kế tiếp: người dùng mở link bằng Safari/iPhone, đăng nhập Vercel nếu được yêu cầu, ghi model/mạng, thực hiện checklist và gửi JSON; không tự bắt đầu P1.

## Cập nhật báo cáo iPhone 11 — 2026-10-05, 19:45 Asia/Saigon

User gửi file `V3-P0-03-browser-report.json`; giữ nguyên bytes tại [raw report](./V3-P0-03-iphone11-browser-report.json), SHA-256 `0f988f58d399b93d5ebfc1189a9f6a25ec3705572bed4984fec21a03f7f77977`. [Evidence phân tích](./V3-P0-03-iphone11-evidence.json) tách từng recording theo thứ tự event. Đây là báo cáo chạy trên thiết bị do user cung cấp, không phải agent trực tiếp thao tác iPhone. Report có protocol/secureContext nhưng không chứa origin/full URL; không tự thêm URL vào raw report.

Model/network user nhập: **Iphone 11 / Viettel 4G**. Platform iPhone, MediaDevices/MediaRecorder true, HTTPS secure context true. UA raw được giữ nguyên: `CPU iPhone OS 18_7`, `Version/27.0`, `Safari/604.1`. Thông tin iOS27.0 user báo trước đây và OS token18_7 không đồng nhất; chưa đối chiếu Settings, không tự đổi OS hoặc dùng engine token604.1 làm phiên bản Safari sản phẩm.

Hai lượt microphone có `recording-started` → `audio-ready` → `loadedmetadata` → `playing`:

- **WebM/Opus:** 12:41:58.100→12:42:08.382 UTC;249.886 bytes; duration null/unavailable-or-infinite; playing tại0. Không có WebM seek event. SHA `cac416f8f26118aaae6c1a4dcd1fc07199865b325cfea018f5a12a1d15313839`.
- **MP4:** 12:42:52.613→12:43:03.125 UTC;195.024 bytes; MIME blob `audio/mp4; codecs=mp4a.40.2`; duration10,005s. Có5 playing và5 seeked, gồm yêu cầu tua giữa5,0025s→seeked5,0031592916906815s. SHA `85f748fc2dd4e40cbcdcfb382ea2ea3fb80961da38cab8e2fd8a24c797ea45ba`.

MIME là giá trị recorder/blob báo, checksum nằm trong report; **chưa nhận binary** để kiểm lại codec/metadata/provider. Start→ready10,282s/10,512s phù hợp timer10s của harness; không có explicit stop event nên không khẳng định user đã thử nút dừng thủ công. Không có sự kiện `file-upload-fallback`, `image-decoded`, `recording-failed`, `unsupported-mime-rejected`: các phần này chưa chạy theo report, không coi là thất bại của ứng dụng hay PASS.

Lượt nhận report chỉ lưu/đối chiếu bằng chứng và cập nhật note P0-03; không đổi code, push/deploy, provider upload, quota/tier hoặc ticket khác. Hai local microphone recordings không thêm Cloudinary asset; ngân sách upload/provider phiên trước giữ nguyên. JSON parse, schema/event chronology, đối chiếu MP4 play/seek và SHA file nguồn đạt; các checks nguồn/gate không thay AC/full QA.

Bước kế tiếp: trên cùng trang iPhone, chọn **audio/mp4**, ghi rồi bấm Dừng sớm, nghe/tua, tải audio vào Files rồi chọn lại ở fallback, chọn ảnh và bấm thử MIME không hỗ trợ. Thử từ chối mic trong lượt riêng do user tự quản lý quyền, giữ/download report riêng trước khi reload. Gửi report mới và kết quả lỗi cụ thể. Không mặc định sửa candidate order hoặc khóa allowlist từ một report; dùng phát hiện WebM duration chưa xác định làm đầu vào proposal D06. **P0-03 vẫn Blocked** vì các mục này và output cuối còn thiếu; P0-02/P1/V2 giữ trạng thái.

## Cập nhật báo cáo iPhone lần 2 — 2026-10-05

User gửi `V3-P0-03-browser-report 2.json`. Giữ nguyên bytes tại [raw lần 2](./V3-P0-03-iphone11-browser-report-2.json), SHA-256 `9957c087401e22ab79d333e1fe51e4ea1353d8fad57408aa0cf157e79be19c05`; [phân tích lần 2](./V3-P0-03-iphone11-evidence-2.json). Cùng startedAt/model/network/UA và18 event đầu giống report1;30 event tổng,12 event thêm. Không cộng lại các phép thử cũ thành lượt mới.

| Phép thử mới | Evidence | Kết luận/giới hạn |
| --- | --- | --- |
| MP4 ghi ngắn | Microphone start12:49:34.643→ready12:49:41.540 UTC,6.897ms;126.744 bytes; MIME `audio/mp4; codecs=mp4a.40.2`, duration6,336666666666667s | Kết thúc trước timer10s, hỗ trợ ghi dừng sớm; không explicit stop-button event. Không playing/seek sau ready mới; MP4 play/seek của report1 vẫn giữ |
| Unsupported MIME |5 `unsupported-mime-rejected`, `audio/x-kazhen-unsupported`, `NotSupportedError` | Đạt trường hợp constructor từ chối MIME trên thiết bị; không thay denial/resource/background error |
| Audio chọn từ file | `fixture-budget-rejected`,19.070.497 bytes (~18,19MiB)>5.242.880 bytes (5MiB) | Client guard đúng; chưa attach/decode/play/seek fallback, không provider upload lỗi |
| Ảnh chọn từ file | `fixture-budget-rejected`,2.431.348 bytes (~2,32MiB)>2.097.152 bytes (2MiB) | Client guard đúng; chưa có image-decoded, MIME/dimensions/HEIC chưa đo |

SHA audio mới do browser báo: `1bd14c08d80b32325d8b4a1e92bb38614b4bb905dc653783947fcdd45a9570bc`. Chưa nhận binary. Không có `recording-failed/NotAllowedError` hoặc actual resource/background error. Các giới hạn5MiB/2MiB là ngân sách **fixture QA** đã duyệt, không limits sản phẩm; không tự tăng để nhận file lớn, không đổi D06/D07/architecture. Việc file bị chặn không chứng minh audio/ảnh không tương thích Safari.

File thay đổi trong lượt này: hai JSON lần2, progress và note P0-03 trong board. JSON parse, chronology/prefix continuity, size guard đối chiếu source và checksum raw đạt; giữ report1/source documents/các row ticket khác. Không đổi code, branch, push/Preview/Production, provider upload hoặc quota. Các phép thử upload/provider trước giữ ngân sách và kết quả cũ.

Bước tiếp theo để thử fallback thành công: ngay sau ghi MP4 nhỏ, bấm **Tải audio thử**, lưu `V3-P0-03-recording.mp4` vào Files, chọn đúng file này ở **Chọn một audio** (mẫu mới ~127KB), nghe/tua. Chọn JPEG/PNG/WebP **≤2MiB** thay ảnh2,32MiB vừa bị chặn; kiểm báo “Ảnh giải mã được”. Thử microphone denied trong lượt riêng do user quản lý quyền; tải report trước khi reload để giữ evidence. Unsupported và ghi ngắn đã có, không yêu cầu thử lại các bước đó. **P0-03 vẫn Blocked**: fallback/decode/denied/resource và output giới hạn cuối chưa đủ; không bắt đầu/Done ticket khác.

## Xác nhận QA thủ công của user — 2026-10-05

User yêu cầu “pass 3 cái trên luôn đi”. Agent làm rõ: “Bạn đã trực tiếp thử cả 3 bước và đều đạt chưa? Nếu có, tôi sẽ ghi PASS theo xác nhận QA thủ công của bạn.” User trả lời **“có”**. [Biên bản máy đọc](./V3-P0-03-iphone11-manual-qa.json) giữ nguyên nguồn xác nhận và phân biệt với telemetry.

Ba bước **PASS — user xác nhận đã trực tiếp thử**:

1. Tải MP4 thử, lưu Files, chọn lại audio và nghe/tua.
2. Chọn/xem ảnh dưới trần fixture2MiB.
3. Thử trường hợp từ chối microphone trong lượt riêng.

Không yêu cầu user làm lại ba bước chỉ vì chưa có JSON mới. Các report1/2 giữ nguyên: lần chọn file quá lớn trước đó vẫn bị chặn; chưa thêm `file-upload-fallback`, `image-decoded` hoặc `NotAllowedError` vào raw telemetry. Không bịa filename thực, codec/dimensions/size/checksum hoặc error code từ lời xác nhận. Device context iPhone11/Viettel4G kế thừa report đã nhận; không thêm measurement OS/browser. PASS ở đây là QA trang static local trên thiết bị, không upload/confirm provider hay nghiệp vụ nộp bài app.

Cập nhật gate: fallback audio/image preview/mic-denied đã có xác nhận QA thủ công; HTTPS/microphone/MP4 play-seek có JSON, unsupported/size guard có JSON, provider/gateway desktop có evidence trước đó. **P0-03 chưa đủ Done**: chưa có binary/trusted provider metadata cho file iPhone (AAC MIME label chưa decoder-verified), actual resource/background interruption chưa đo, đầu ra proposal giới hạn và binary recovery còn cần tổng hợp. D06/D07 quyết định cuối thuộc P0-02 và phải khóa trước P1; không dùng việc chưa Done của P0-02 làm dependency vòng cho spike.

File lượt này: biên bản QA thủ công, progress và note P0-03 trong board. Kiểm JSON/local links/hash source và giữ các row ticket khác; không code, upload/resource, push/deploy, sửa provider/quota, đổi ticket khác hoặc sửa các JSON cũ. Bước tiếp theo trong P0-03 là hoàn thiện phần đo/output còn lại trong ngân sách QA đã duyệt; không tự bắt đầu P1, không Done cả ticket từ ba testcase được xác nhận.


## Ngoại lệ đóng ticket theo user — 2026-10-05

User yêu cầu “mấy cái này tiểu tiết quá cứ pass và done trước đi khi nào lỗi to back lại xem”. Trạng thái hiện tại **Done (user waiver)**; xem [biên bản ngoại lệ](./V3-P0-02-03-waiver.md) và [manifest](./V3-P0-02-03-waiver-evidence.json). Các đoạn Blocked/chưa Done phía trên và JSON cũ là lịch sử trước ngoại lệ. Mục chưa thực hiện là **Waived/chưa kiểm chứng**, không PASS runtime mới. D06/D07 cuối còn mở; đóng ticket không tạo giá trị policy hoặc cấp phép implementation/production khi gate/input chưa đạt.

Đã cập nhật board/note và tham chiếu readiness PRD/plan/design/contract, không đổi BR/AC, các chính sách đã duyệt hay raw evidence. Không code, provider/DB mutation, commit/push/deploy. Cần policy cụ thể trước implementation; mở lại khi vấn đề codec/private media/limits/quota/restore ảnh hưởng luồng thực. Ticket khác/V2 giữ nguyên.
