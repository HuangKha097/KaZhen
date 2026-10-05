# V2-P3-02 — QA preview, tải 30 session và browser/device

Ngày thực hiện: 2026-10-04 (Asia/Saigon). **Trạng thái: Blocked — CHƯA ĐẠT, không Done.**

Chỉ thực hiện V2-P3-02. Không triển khai ticket khác, không thay PRD/plan/ngưỡng 18A hoặc exit gate. Ở lượt QA trước, người dùng báo chưa có thiết bị. **Cập nhật mới:** chỉ có iPhone, iOS 27.0/Safari/Viettel 4G và báo “đạt”; Android và ma trận hai major versions chưa kiểm chứng. Xem phần tiếp tục bên dưới. Câu trả lời **“skip cái này”** cho yêu cầu cấp thêm quyền được áp dụng cho bước cấp quyền; quyền Git và dashboard Edge sẵn có đã đủ để triển khai preview. Không có quyết định miễn điều kiện nghiệm thu hoặc nâng tier.

## Nguồn và dependency

- `AGENTS.md`; [ticket chính thức](../kanban-v2.md), V2-P3-02, dependency V2-P3-01 Done.
- [PRD](../prd.md): FR-14, AC-07/08/09/10; BR-02/03/07/08.
- [Plan](../plan.md): §7.4–7.5, 16A/17A/18A và §10 V2. Đọc [review D-05/06](./v2-document-review.md).
- Đã đọc [handoff dependency V2-P3-01](./V2-P3-01-progress.md) và bằng chứng Atlas/race/media liên quan. Kết quả dependency không thay ma trận preview/device mới.

## Lượt QA ban đầu — evidence lịch sử (trước sửa audio)

Snapshot QA commit **`317e729af9fa4cb98a18696278f04bd3651ad27b`**, branch **`qa/v2-p3-02-preview`**, được push qua Git credential sẵn có. `main` vẫn ở `cfbeba9e90745792a71a9a53d8b2773684da8c43`. Không merge main hoặc tạo PR.

Snapshot gồm runtime V2 của dependency vốn có trong working tree và bản sửa retry của ticket này. Không coi những thay đổi dependency đó là ticket mới. Những sửa đổi chưa commit của các phiên trước được giữ nguyên.

| Thành phần | Bằng chứng thực tế |
| --- | --- |
| Web | [ka-zhen.vercel.app](https://ka-zhen.vercel.app), Vercel Hobby, READY; deployment `dpl_t7dWd7GJbD3Ro4xaffaMK6zBZeRL`, build 28 giây, đúng commit QA |
| Backend | [kazhen-api.onrender.com](https://kazhen-api.onrender.com/api/v1/health), Render Free Singapore, LIVE; deployment `dep-db1191vavr4c739pmo10`, 1m49s, đúng commit QA |
| DB / auth | Dashboard Render xác nhận `MONGODB_DB_NAME=kazhen_dev`, `NODE_ENV=preview`; JWT thật xác nhận Clerk development instance `fleet-urchin-2503.clerk.accounts.dev` |
| Phạm vi môi trường | Vercel dùng nhãn provider `Production` khi promote lên alias hiện có; ứng dụng vẫn là **development preview** theo plan 7A/9A. Không nghiệm thu production V2 |

[Manifest deployment](./V2-P3-02-deployment-evidence.json), [ảnh Vercel](./V2-P3-02-vercel-deployment.png), [ảnh Render LIVE](./V2-P3-02-render-deployment.png). Render tự tắt Auto-Deploy khi deploy specific commit; đã khôi phục **On Commit** sau QA, [ảnh xác nhận](./V2-P3-02-render-auto-deploy-restored.png). Service vẫn cấu hình branch main; push main tương lai có thể thay deployment QA hiện tại.

Không tạo dịch vụ mới, mua domain hoặc bật tier trả phí. Probe ban đầu [preview-probe](./V2-P3-02-preview-probe-evidence.json) chỉ xác nhận availability của deployment cũ, không dùng để kết luận bản V2 mới hoặc cold start.

## Sửa lỗi retry trong phạm vi QA

Trước sửa: mỗi lần bấm nộp sinh operation key mới; nếu server đã commit nhưng client mất phản hồi, retry có thể nhận 409 thay vì receipt của lần nộp đó.

- `apps/web/app/challenge-submission.ts`: giữ một operation key và snapshot đáp án cho lần nộp chưa xác nhận; concurrent click dùng chung request, receipt chỉ có sau thành công thật. Network/5xx giữ operation, lỗi validation/auth xác định cho phép sửa lại.
- `apps/web/app/student-challenges.tsx`: runner dùng helper, khóa lựa chọn trong lúc nộp/chưa xác nhận, báo lỗi VI/EN và cho retry cùng bài nộp. Runner được key theo user/challenge.
- `apps/web/test/challenge-submission.test.mjs`: kiểm lost response sau commit, concurrent click, sửa sau 400 và retry 503 không tạo thành công giả.

**Validation:** `node --test apps/web/test/challenge-submission.test.mjs apps/web/test/challenges-api.test.mjs` **9 pass / 0 fail**; `pnpm --filter @kazhen/web typecheck` đạt; `pnpm --filter @kazhen/web build` đạt trong phiên triển khai; provider build READY/LIVE. `git diff --check` đạt (chỉ cảnh báo LF/CRLF).

## Dataset, tải và đo lường

Runner local `.tools/v2-p302-load.mjs` dùng 30 tài khoản Clerk development **thật, mới, riêng cho QA**, 30 session học sinh riêng và một session giáo viên. Không dùng 30 alias của cùng tài khoản, không đổi role/XP của tài khoản sẵn có. Test email theo [hướng dẫn chính thức Clerk](https://clerk.com/docs/guides/development/testing/test-emails-and-phones); không gửi password/token trong evidence. Ghi chú xuất bản tài liệu 2026-10-05: runner và helper code đang ở workspace, chưa nằm trong nhánh push tài liệu; các lệnh tái lập bên dưới là hướng dẫn cho operator có bản source tương ứng, không phải cam kết checkout nhánh tài liệu sẽ có runner.

Mỗi lượt tạo một lớp QA cách ly, một đề tuần Việt Nam ISO week 40/year 2026, 3 câu có Hanzi/pinyin và một WAV sinh 1 giây được upload/conversion Cloudinary authenticated thật. 28 học sinh chọn 2/3 câu đúng, 2 học sinh lưu thiếu rồi nộp trễ. Deadline lịch thật, không mock clock hoặc sửa deadline sau start. Lượt hoàn chỉnh: deadline **2026-10-04T09:12:00Z / 16:12 UTC+7**; 30 client bắt đầu burst nộp khoảng 25 giây trước hạn, 28 client retry sau discard phản hồi thành công.

Client là Node HTTP trên **một workstation**, kết nối hiện có không throttle; **không xác minh 4G**, không phải 30 browser/thiết bị vật lý. Backend warm sau deploy/setup. Token auth thật có refresh; thời gian request gồm token nếu phải lấy mới. Không loại sample chậm hoặc lỗi. Phân vị nội suy tuyến tính tại `(n−1)*p`; rates là tổng request/chặng burst, không phải steady-state throughput.

| Lượt chạy | Kết quả và artifact |
| --- | --- |
| Setup đầu | Clerk từ chối tạo user không email (422); 0 user QA, session teacher được revoke. [Raw failure](./V2-P3-02-load-setup-failure-evidence.json) |
| `v2p302_mutlfbhy_987ed8` | 30 real sessions; start/save/resume đạt; audio 22/30 thành công, **8/30 lỗi 502**; dừng trước submit. Save p95 2453,25ms; start-race p95 9131,32ms. [Raw failure](./V2-P3-02-load-audio-failure-evidence.json) |
| `v2p302_mutlj2k0_ecc41b` | Chạy đủ start/save/resume/audio/nộp/retry/deadline/publication. **functionalPassed=false** do 5 lỗi audio; integrity đạt. [Raw toàn bộ 400 HTTP samples](./V2-P3-02-load-evidence.json) |

Lượt hoàn chỉnh có **5 lỗi ngoài dự kiến/400 request (1,25%)**: 5/30 audio stream (16,67%), HTTP 502/code `UPSTREAM_ERROR`; không có upstream status trong response đã ghi. Có **8 reject 400 đúng mong đợi**: 2 nộp thiếu và 6 thao tác start/save/submit sau hạn. Không biết nguyên nhân gốc audio; chưa đủ bằng chứng quy lỗi cho quota, tier, provider hoặc timeout cụ thể.

| Chặng của lượt hoàn chỉnh | Mẫu | p50 ms | p75 ms | p95 ms | Lỗi ngoài dự kiến |
| --- | ---: | ---: | ---: | ---: | ---: |
| Start race: 2 request/user | 60 | 6172,71 | 7516,03 | 8076,42 | 0 |
| Save | 30 | 1217,57 | 1583,23 | **1711,50** | 0 |
| Resume | 30 | 1066,64 | 1159,79 | 1191,50 | 0 |
| Nộp hợp lệ lần đầu | 28 | 3508,69 | 4082,44 | **4661,96** | 0 |
| Replay nộp | 28 | 1556,51 | 1807,27 | 2277,20 | 0 |
| Audio: từ grant đến đọc 101 bytes Range, gồm lỗi | 30 | 6927,28 | 8818,91 | 9172,55 | **5** |
| Audio cùng phép đo, chỉ 25 thành công | 25 | 6323,00 | 7728,96 | 9080,23 | 0 |
| Leaderboard trước hạn | 30 | 758,94 | 1192,81 | 1251,71 | 0 |
| Leaderboard sau hạn | 30 | 2934,65 | 4329,71 | 4776,69 | 0 |

[Summary tái sinh từ raw](./V2-P3-02-performance-summary.json) ghi sample counts/rates/điều kiện. Start 60 request trong 8,305s (7,22 req/s), save 30/1,763s (17,02 req/s), audio 60 grant+stream/9,394s (6,39 req/s), submit+retry 58/5,698s (10,18 req/s), publication sau hạn 30/4,826s (6,22 req/s). Không trộn 28 lần chấm đầu với replay để làm thấp p95 chấm.

Quota quan sát: Clerk 4 user ban đầu → 34 trong cohort → 4 sau cleanup. Cloudinary API báo Free, credits usage **1,41/25 (5,64%)**, snapshot cập nhật 2026-10-03, không phải usage tức thời sau QA. HTTP429 trong workload: **0**. Chưa đo usage tháng của Render/Vercel/Clerk hoặc kiểm chứng toàn bộ quota còn lại.

## Ma trận yêu cầu và evidence thực tế

| Yêu cầu / tình huống | Kết luận của ticket này |
| --- | --- |
| AC-07: một lượt, race start, resume | 60 start trên 30 user trả cùng attemptId/startedAt mỗi user; save/resume giữ lựa chọn và thời gian. Atlas cuối có **30 attempt / 30 user duy nhất** |
| AC-07: đủ câu, deadline thật | 28 nộp hợp lệ trước hạn, 2 nộp thiếu bị từ chối; sau deadline gốc, 2 user chưa nộp bị chặn start/save/submit; không tự nộp khi hết hạn |
| AC-07/10: mất phản hồi và retry | Helper thật discard phản hồi **sau khi server trả thành công**, retry cùng key/đáp án trên API thật. 28 replay trả XP 0/isNewReward=false. Đây là fault injection, **chưa phải mất mạng vật lý/offline/reconnect UI** |
| BR-02/03: thưởng/streak | Atlas có **28 submitted, 28 XP events tổng 280 XP, 28 dailyActivities**, 0 duplicate attempts/rewards; score raw `100*2/3`, timestamp/duration đối chiếu DB thật |
| AC-08/10: privacy/cache/publication | 30 response trước hạn pending, không items/score/correctIndex/explanation; trước và sau hạn đều `Cache-Control: no-store`. Sau hạn 28 rows, không email/Clerk ID/answers; browser có đồng hạng **1,1,3**. Chưa thử cache replay qua proxy đặc biệt |
| FR-14/AC-09: UI | Edge teacher preview có editor locked, font Việt/Hanzi/pinyin đọc được, chuyển VI→EN, pending và published leaderboard. Không đủ ma trận browser/device đầy đủ |
| Audio | Upload và Range thật; 25 stream 206/101 bytes thành công, 5 lỗi 502. UI đã hiện audio metadata 1s/Play/Seek, **chưa kiểm playback/seek/expiry trong browser** |

Lượt hoàn chỉnh có `functionalPassed=false` là nguồn kết luận. Runner ban đầu vẫn exit 0 khi tiếp tục qua audio failure để kiểm integrity; đã sửa exit code cho các lượt tương lai. Không chạy lại toàn bộ tải chỉ để đổi exit code hoặc ghi đè failure; raw cũ được giữ nguyên.

## Browser/device và ngưỡng 18A

[Environment evidence](./V2-P3-02-environment-evidence.json): Windows 11 `10.0.26100`, máy thật. Edge cài `154.0.4258.53`, Chrome cài `154.0.8037.93`. **Chỉ Edge được thao tác UI preview** qua browser tool; Chrome/IAB không có surface điều khiển, số phiên bản Chrome cài đặt không chứng minh QA Chrome.

| Ma trận | Thực tế |
| --- | --- |
| Edge desktop | UI teacher VI/EN, khóa đề, trước/sau publication; viewport quan sát **1513×738**, đủ một desktop ≥1280px |
| Chrome desktop | Chưa kiểm chứng UI preview |
| Chrome Android / Safari iPhone thật | Lượt ban đầu chưa có; hiện operator báo chỉ có iPhone iOS 27.0/Safari/Viettel 4G đạt tổng quát, chưa đủ ma trận |
| Hai phiên bản chính gần nhất | Chưa đủ; chỉ bản 154 hiện có, không kiểm bản trước |
| Responsive 360px | Override 1280×900/360×800 không áp dụng thực tế, DOM vẫn rộng 1513px. Không tính là emulation/mobile đã test; override đã reset |
| Auth Google/email/username/recovery, form/game keyboard/touch | Chưa chạy đủ ma trận preview mới; Edge dùng session teacher đã đăng nhập sẵn |

Ảnh UI: [VI editor](./V2-P3-02-edge-desktop-editor.png), [EN editor](./V2-P3-02-edge-desktop-en-editor.png), [trước hạn](./V2-P3-02-edge-pending-publication.png), [sau hạn](./V2-P3-02-edge-published-leaderboard.png). Tên ảnh thể hiện desktop thực, không ghi nhận mobile từ kích thước yêu cầu thất bại.

| Mục tiêu 18A | Kết luận |
| --- | --- |
| Chấm/lưu p95 ≤1500ms | Lab save **1711,50ms**, chấm/nộp đầu **4661,96ms**, vượt mục tiêu. **Chưa đạt**; điều kiện 4G/device của plan cũng chưa đủ |
| Audio bắt đầu p95 ≤2000ms | `playing` event **Chưa kiểm chứng**; grant→Range lab p95 **9172,55ms**, 5 lỗi. Không dùng bytes/metadata làm audio-start PASS |
| LCP p75 ≤2500ms | **Chưa kiểm chứng** |
| INP ≤200ms / CLS ≤0,1 | **Chưa kiểm chứng** |
| 30 người, 4G ổn định, warm | 30 user/session thật bằng HTTP lab; backend warm. 30 browser/thiết bị và 4G **Chưa kiểm chứng** |
| Cold start đến học/lưu/nghe dùng được, deadline khi cold | **Chưa kiểm chứng**. Không gọi request đầu/probe chậm là cold nếu không chứng minh idle/spin-down; workload này chỉ đo warm |

Không suy free tier đã chịu được 30 người hoặc performance production đạt. Kết quả tiếp tục chưa đáp ứng D-05/06, không thay threshold để hợp thức hóa.

## Cleanup và file bàn giao

[Cleanup độc lập](./V2-P3-02-cleanup-evidence.json) xác nhận không còn user/lớp/đề QA của ba run. Mỗi cohort 30 user: revoke **31 session**, xóa **30 user QA** và **1 asset Cloudinary**; không drop DB. Lượt hoàn chỉnh xóa đúng 30 attempts, 1 challenge, 30 memberships, 1 class, 28 XP events, 28 dailyActivities, 32 media grants (gồm 2 UI teacher), 1 media asset và 30 profile. Cleanup errors `[]` cho mọi run.

File credential UI tạm đã xóa; tài khoản QA có password setup đã bị xóa, không dùng để đăng nhập browser và không đổi credential người dùng hiện có. Locale teacher khôi phục `vi`, viewport reset, worktree tạm đã gỡ sạch; branch QA được giữ để review. Không rollback dữ liệu người dùng hoặc commit toàn working tree.

File thay đổi riêng ticket: 3 file web/test nêu trên; `.tools/v2-p302-{preview-probe,environment,load,ui-setup,report,cleanup-check}.mjs`; `docs/kanban-v2.md` và các artifact `docs/validation/V2-P3-02-*`. API runtime/tests và `challenge-leaderboard.tsx` đã dirty từ dependency; không refactor tiếp trong ticket này.

Tái lập: cần env development hợp lệ tại `apps/api/.env` và manifest deployment thực còn đúng commit. Chạy `node .tools/v2-p302-load.mjs` tạo fixture mới có cleanup; đọc ownership manifest trong `artifacts/` nếu process bị ngắt giữa chừng, chỉ cleanup dữ liệu đúng runId. Runner chưa tự kiểm live commit theo request tại mỗi lần chạy; phải xác minh lại dashboard trước chạy. `node .tools/v2-p302-report.mjs` tái sinh summary, `node .tools/v2-p302-cleanup-check.mjs` kiểm độc lập các run đã lưu. Không lưu secret/token trong báo cáo.

## Blocker và bước tiếp theo trong cùng ticket

1. Hiện chỉ có iPhone iOS 27.0/Safari/Viettel 4G theo operator, chưa có Android/model iPhone/kết quả từng bước/hai major versions. Không có quyết định miễn tiêu chí.
2. Save/chấm lab vượt 18A; audio gateway có 502. Cần chẩn đoán bằng log/timing nội bộ tách DB/auth/Cloudinary để có khắc phục có bằng chứng trên stack/tier hiện có, rồi rerun; chưa có kết luận nguyên nhân hoặc quyết định thay thiết kế/tier.
3. Sau khắc phục/đủ thiết bị, đo Web Vitals và `playing` event dưới 30 người/4G, QA auth/keyboard/touch/student UI/playback/seek/expiry; kiểm lost network thực và cold start/deadline với bằng chứng spin-down riêng.

Giữ **V2-P3-02 Blocked** và Phase 3 chưa đạt. Không mở hoặc triển khai V2-P3-03/04 hay ticket khác. Agent tiếp theo đọc handoff này và raw failure trước khi tiếp tục V2-P3-02.

## Tiếp tục ngày 2026-10-04 — sửa audio và rerun thật

**V2-P3-02 vẫn Blocked; không Done.** Chỉ thay đổi trong ticket này. Các raw failure trước được giữ nguyên; kết quả mới không xóa bằng chứng cũ.

### Chẩn đoán và bản sửa

[Diagnostic upstream](./V2-P3-02-audio-diagnostic.json) tái hiện 8/30 HTTP 423 với `Timeout waiting for parallel processing` trên một asset QA mới qua `private_download_url`; [comparison](./V2-P3-02-audio-delivery-comparison.json) có 9/30 lỗi 423 qua download API, unsigned authenticated CDN 401 và signed authenticated CDN **30/30 Range 206, 101 bytes**. Mỗi diagnostic cleanup đúng asset đã tạo. Đây là tái hiện lỗi upstream cùng phương thức; chưa có request-ID/log để kết luận từng 502 lịch sử có cùng nguyên nhân.

[Cloudinary official documentation](https://cloudinary.com/documentation/control_access_to_media) xác nhận download API không được CDN cache và authenticated original/derived cần signed URL. Bản sửa `apps/api/src/media/media.service.ts` chỉ đổi URL fetch **nội bộ backend** sang signed authenticated CDN cho eager MP3; mỗi Range vẫn kiểm grant/expiry/quyền hiện tại, không trả Location hoặc URL Cloudinary cho client. Response thêm `Cache-Control: no-store`. Không thay provider/tier, PRD/plan, thời hạn grant hoặc đường streaming proxy cho browser.

Commit **e95bc7b9d0d5d4bb591365322faee60e22f8078d**, branch `codex/v2-p3-02-audio-qa`, hai file API service/media contract test trên snapshot QA 317e729. Test file còn gồm fixture harness của dependency vốn có trong workspace; không coi đó là ticket mới. `main` không merge/push; dirty workspace khác được giữ nguyên.

### Deployment và kiểm tra

[Manifest mới](./V2-P3-02-audio-fix-deployment.json): Render `dep-db12uq9srm7s739qjocg` LIVE, build 115s, commit e95bc7b, Free/Singapore; dashboard xác minh riêng `kazhen_dev` / `NODE_ENV=preview`. [Ảnh LIVE](./V2-P3-02-audio-fix-render-live.png); Auto-Deploy **On Commit** đã khôi phục/xác minh, [ảnh](./V2-P3-02-audio-fix-auto-deploy.png).

Frontend alias hiện có vẫn READY ở 317e729; Git object của `apps/web`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` **giống hệt** giữa 317e729 và e95bc7b. Không tuyên bố hai provider chạy cùng commit. Vercel cũng tạo Preview READY [CX81BJt4n4NaZvRjW4ghi8iUjNJ2](https://vercel.com/huangkhas-projects-b99d8b6a/ka-zhen/CX81BJt4n4NaZvRjW4ghi8iUjNJ2); không dùng URL đó cho workload. Automatic approval review từ chối promote lên production alias vì ngoài phạm vi preview QA; đã hủy dialog, giữ alias cũ với web source/build inputs giống hệt. Không bypass hoặc thay allowlist/origins.

Validation mới: API build/typecheck đạt; media contract **8 pass/0 fail** sau thêm no-store; [media DB regression](./V2-P3-02-media-regression-evidence.json) **1 pass, không skip**, Range 200/206 thật, expiry/renewal/membership/revoke; namespace fixture drop, 2 Cloudinary asset cleanup. Evidence dependency V2-P3-01 được giữ nguyên. Syntax các runner và `git diff --check` đạt.

### Lượt tải sau sửa audio

[Raw 400 HTTP samples](./V2-P3-02-load-v2p302_mutpnyhw_eb2351.json), [phân vị/rates](./V2-P3-02-performance-v2p302_mutpnyhw_eb2351.json), [cleanup độc lập](./V2-P3-02-cleanup-v2p302_mutpnyhw_eb2351.json). **functionalPassed=true**, 0 lỗi ngoài dự kiến/400 (0%), 8 reject 400 đúng mong đợi, 0 HTTP429. 30 Clerk development user/session thật; deadline thật ghi trong raw, backend warm; Node HTTP workstation, mạng tải chưa xác minh 4G. Không suy lượt tải này là 30 browser/thiết bị thật hoặc production.

| Chặng | Mẫu | p95 ms | Kết luận |
| --- | ---: | ---: | --- |
| Start race | 60 | 10458,88 | Cùng một attempt/user, không trùng |
| Save | 30 | **1532,39** | Vượt 1500ms |
| Resume | 30 | 1939,43 | Lựa chọn/thời điểm giữ nguyên |
| Nộp hợp lệ lần đầu | 28 | **4852,33** | Vượt 1500ms; không trộn replay |
| Replay nộp | 28 | 2963,81 | 0 XP thêm |
| Grant → đọc Range 101 bytes | 30 | 3779,82 | **30/30 206**, 0 audio 502; không phải `playing` |
| Bảng hạng trước hạn | 30 | 1919,95 | Pending, không lộ kết quả |
| Bảng hạng sau hạn | 30 | 4768,95 | 28 kết quả, privacy/no-store đạt |

Atlas: 30 attempt/30 user duy nhất, 28 submitted trước deadline, 28 reward events tổng 280 XP, 28 dailyActivities, **0 duplicate attempts/XP**. Hai user nộp thiếu/trễ bị chặn start/save/submit, không tự nộp. Retry discard phản hồi sau commit vẫn là fault injection; chưa thay kiểm mất mạng UI thật. Cleanup revoke 31 session, delete 30 QA user, 1 audio, toàn bộ record thuộc lượt; errors `[]`. Cleanup độc lập tổng Clerk user 5 vì một tài khoản manual iPhone đang chờ QA; không phải 30 user tải còn sót.

### Timing Atlas và giới hạn kết luận

[Timing services + Atlas](./V2-P3-02-db-timing-baseline.json): namespace cách ly `kazhen_test_v2p302_mutp36c1_2b4165`, 30 synthetic DB-only users, 30 submit/300 XP không trùng, namespace đã drop. Không có HTTP/Clerk nên không thay kết quả preview. Start race p95 11303,15ms (1170 commands/244 command failures do race/transaction retries), save 1500,92ms (120 commands), submit 3023,93ms (330 commands). Nhiều DB method có p95 khoảng 850–950ms.

[Atlas Free limits chính thức](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) ghi giới hạn operations và cooldown. Tín hiệu timing có thể phù hợp throttling/transaction contention, nhưng **chưa có Atlas live metrics/log chứng minh quota là nguyên nhân của lượt preview**. Không nâng tier, đổi thiết kế transaction hoặc nới threshold để hợp thức hóa. Cần trace/log/metrics có kiểm chứng trước quyết định tối ưu sâu hoặc thay tier.

### Thiết bị thật và handoff còn thiếu

Người dùng làm rõ **chỉ có iPhone — iOS 27.0 / Safari / Viettel 4G / đạt**. Ghi là operator-reported tổng quát; không gán PASS cho bước chưa được xác nhận, browser major/model chưa ghi hoặc các ngưỡng không đo. Android chưa có. [Phiếu QA thiết bị](./V2-P3-02-device-checklist.md) và [fixture iPhone](./V2-P3-02-manual-device-fixture.json) đã chuẩn bị: 1 user Clerk development mới, approved trong lớp QA riêng, đề 3 câu có audio tiếng bíp, deadline thật **18:28 UTC+7 ngày 2026-10-04**. Hướng dẫn 5 bước gửi người dùng; đang chờ kết quả. Không thay mật khẩu/role/XP của tài khoản đang dùng.

Login ở file ignored `artifacts/v2-p302-manual-login.txt`; ownership ở `artifacts/v2-p302-manual-owned.json`, không ghi password/token trong evidence. **Fixture manual còn tồn tại có chủ đích để phối hợp QA; chưa cleanup.** Dùng `node .tools/v2-p302-manual-device.mjs inspect` để lưu trạng thái actual attempts; sau operator QA và lưu kết quả, chạy `cleanup` để xóa đúng fixture/user/audio/records, không drop DB. Nếu hết hạn, không sửa deadline của lượt đã bắt đầu; ghi chưa kiểm chứng và tạo fixture mới sau cleanup khi cần.

File thêm/sửa lần tiếp tục: `media.service.ts`, `media-contract.test.mjs`; `.tools/v2-p302-{audio-diagnostic,db-timing,manual-device}.mjs`, load/report/cleanup-check; device checklist, manifest/rerun/timing/media regression artifacts, progress và đúng evidence V2-P3-02 trên board. Runner load kiểm manifest mới <15 phút và Git build input equality; mỗi run giữ raw riêng, report không PASS khi thiếu samples.

**Bước tiếp theo trong cùng ticket:** nhận QA iPhone + model/kết quả từng bước, kiểm/cleanup fixture; bổ sung Android/Chrome desktop/hai major versions và keyboard/touch/auth journey; đo LCP/INP/CLS/audio `playing` với 30 người/4G/warm, mất mạng UI, cold start có spin-down riêng. Save/chấm vẫn vượt 18A; cần quyết định/khắc phục có bằng chứng trên stack được phép trước gate. Không triển khai ticket khác; giữ Blocked.

### Cập nhật operator sau hướng dẫn

Người dùng gặp email/new-device verification rồi yêu cầu “đánh dấu phần test này đã pass hết đi”. Đã ghi **QA iPhone PASS theo báo cáo người dùng**, với giới hạn iOS 27.0/Safari/Viettel 4G/model chưa ghi; không đổi toàn bộ test thành PASS hoặc chuyển Done khi còn số đo fail/evidence thiếu. Đã cung cấp mã email test `424242` đúng [hướng dẫn Clerk development](https://clerk.com/docs/guides/development/testing/test-emails-and-phones); không đổi Device Trust hoặc security settings. Trạng thái actual fixture có trong manifest; báo cáo operator không thay phép đo.

Worktree API QA đã archive thành công, branch/commit đã push vẫn giữ để review; không còn active checkout tạm.

### Sửa handoff sau audio error operator

**Không coi iPhone/audio đã PASS toàn bộ.** Sau yêu cầu đánh dấu pass, operator vẫn đang thử và báo “vé phát hết hạn hoặc bị thu hồi”. Agent đã cleanup fixture quá sớm; đã nhận lỗi và tạo lại fixture riêng, không thay runtime/security/expiry. Lượt đầu [artifact lưu riêng](./V2-P3-02-manual-device-v2p302manual_mutpvefn_76ba12.json) giữ báo cáo ban đầu, specific audio failure và cleanup (1 attempt/1 grant đã bị xóa). Không có request status/timestamp để khẳng định chính xác mọi lỗi do cleanup.

Fixture hiện tại [manifest](./V2-P3-02-manual-device-fixture.json): `v2p302manual_mutq4ad0_a7acb9`, deadline **2026-10-04 18:35 UTC+7**, 1 user mới, lớp/đề/audio riêng. Login mới ở ignored `artifacts/v2-p302-manual-login.txt`; mã email test 424242 đã hướng dẫn. **Giữ fixture cho đến khi operator xác nhận thử xong; không cleanup dựa vào yêu cầu cập nhật PASS tổng quát.** `inspect` đọc trạng thái, `audio-check` chỉ dùng vé probe mới, `cleanup` xóa đúng ownership. Runner lưu artifact theo từng run để không ghi đè history.

API probe của chính fixture mới đạt full MP3 200/2564 bytes, HEAD 200, initial Range 0–1 trả 206/2 bytes, Range 0–100 trả 206/101 bytes, no-store, vé probe hết hạn trả 401 GRANT_EXPIRED rồi renew/Range đạt. Probe session/grant đã cleanup riêng, không sửa grant operator. Lượt probe đầu thiếu userId trong body renew nên 400 VALIDATION_ERROR (lỗi QA runner), đã sửa theo DTO và giữ failure trong manifest; không giấu failed run. Chưa xác minh Safari `playing` hoặc lỗi hiện lại trên fixture mới.

Bước tiếp theo ưu tiên: nhận kết quả iPhone trên fixture mới; nếu lỗi audio còn xảy ra, lấy thời điểm/bước và trace request tương ứng trước kết luận. Không chuyển Done.

### Handoff hiện tại

Fixture thứ hai đang được giữ cho operator, deadline 18:35 ngày 2026-10-04 (UTC+7), chưa cleanup. Lần inspect 18:18:53 ghi 0 attempts/0 XP; chưa nhận kết quả thử trên tài khoản mới. Không tính probe API là PASS Safari. Nếu phiên tiếp theo tiếp tục, đọc ownership local và manifest mới trước thao tác; chỉ cleanup khi operator xác nhận thử xong. Nếu deadline đã qua thì không sửa đề/lượt cũ, lưu kết quả và phối hợp fixture mới khi cần. V2-P3-02 vẫn Blocked; không bắt đầu ticket khác.

### Sửa lỗi operator: tải lại mất đáp án và nút tiếp tục bị navigation che

Operator báo hai lỗi cụ thể; báo cáo này thay kết luận PASS tổng quát trước đó. [API reproduction](./V2-P3-02-autosave-preview-evidence.json) xác minh PATCH thay toàn bộ `answers`, còn frontend cũ gửi một câu/lần: chọn 3 câu cuối cùng chỉ còn 1 câu. Không đổi hợp đồng API/BR/plan. Frontend mới gửi đầy đủ draft, tuần tự hóa các request theo revision, giữ edit chưa được ACK, reload/merge pending edits khi gặp 409 và báo lỗi lưu ngay trên mobile. Pause và submit đợi lưu; beforeunload cảnh báo khi còn draft chưa lưu. Đáp án đã bị ghi đè trước bản sửa không có bằng chứng có thể phục hồi.

Runner chuyển portal vào body, z-index 60 trên navigation 50, chiều cao 100dvh và safe-area; card challenge ở mobile dùng chiều cao tự nhiên, không giữ nested scroll 736px. Chỉ đổi `student-challenges.tsx`, `globals.css`, thêm `challenge-autosave.ts` và 5 regression tests. Giữ nguyên các dirty changes/dependency đã có.

Commit **f63d388a623da06b79130b36fdcd8549a0ebd61c**, branch `codex/v2-p3-02-resume-qa`, trên base e95bc7b. Typecheck/build web đạt; 14 tests autosave/submission/challenges-api pass, 0 fail/skip; diff check đạt. API thật với Clerk QA session: rapid edits giữ 3 đáp án và startedAt/attempt không đổi; actual 409 merge giữ edit từ server và local, probe cleanup errors `[]`, fixture operator nguyên vẹn.

[Browser evidence](./V2-P3-02-resume-ui-evidence.json), [3 đáp án sau reload](./V2-P3-02-mobile-resumed-answers.png), [nút Resume](./V2-P3-02-mobile-resume-button.png), [receipt](./V2-P3-02-mobile-resume-submitted.png): IAB viewport 390×844, localhost frontend/API preview dùng Atlas kazhen_dev. Chọn A/B/A → chờ Saved → reload → Resume giữ cả 3 lựa chọn; Pause flush và Resume button 44px hit-test đúng, bottom 493,68px < navigation top 768,20px, không overflow ngang; runner parent BODY/z60. Nộp trước deadline thực 19:00, 3 answers submitted, 1 reward event/+10 XP. Đây là emulation trên workstation, không phải Safari/iPhone/4G. Fixture local `v2p302manual_mutr03fh_18a984` đã cleanup đúng 1 attempt/XP/user/asset + 3 grants, errors `[]`; không cleanup operator.

Preview READY `AAAzquc7efycAnvaK6iRpCdxMFEh`, build 28s. Người dùng đã **đồng ý cập nhật ka-zhen.vercel.app** sau khi được giải thích automatic approval review trước đó từ chối Production alias ngoài preview-only scope. Promote chính commit f63d388 tạo rebuild **8GrKaQhW9koaubob5JTTmaYqGNfH**, READY/26s, alias ka-zhen.vercel.app được dashboard xác minh; [ảnh deployment](./V2-P3-02-resume-fix-vercel-live.png). Backend vẫn e95/Render preview/kazhen_dev; không đổi main/allowlist/tier. Đây không phải nghiệm thu production hoặc ticket V2-P4-01.

Handoff hiện tại: fixture operator `v2p302manual_mutq4ad0_a7acb9` vẫn giữ, deadline 18:35 đã qua, inspect 18:27 ghi in_progress/1 answer/0 XP; không sửa hạn/đáp án. Cần phối hợp lượt mới nếu operator muốn QA sau hạn, không xóa fixture cũ trước khi họ xác nhận xong. **Ticket vẫn Blocked** do save/chấm p95 vượt ngưỡng, Android/hai major versions và 30 browser/4G/Web Vitals/playing/cold còn thiếu. Chỉ làm V2-P3-02.

Sau promote đã QA **trực tiếp alias** bằng user/session mới `v2p302manual_mutrj8bd_2a3fcc`, đề riêng hạn 19:15: login/email test → Start → A/B/A → Saved → reload → Resume, cả ba radio giữ đúng lựa chọn. [Live browser evidence](./V2-P3-02-resume-live-ui-evidence.json), [ảnh đáp án](./V2-P3-02-live-resumed-answers.png), [ảnh Resume](./V2-P3-02-live-resume-button.png), [manifest deployment](./V2-P3-02-resume-fix-deployment.json). Nút Resume hit-test đúng, bottom 493,68 < nav top 768,20 ở 390×844. Actual Atlas inspect 18:58 ghi in_progress/3 answers, startedAt 18:57:07.471, 0 XP; không nộp lượt smoke này. Không coi đây là iPhone thật hoặc workload 30 browser. Cleanup đúng fixture live QA riêng: 1 attempt/user/class/challenge/asset và 2 grants, errors `[]`; fixture operator cũ vẫn giữ. Local API/frontend process đã tắt đúng PID do agent mở; viewport reset/tab QA đóng. Worktree resume archive thành công (list_artifacts xác nhận archived), branch/commit đã push vẫn giữ.

### Tiếp tục yêu cầu hoàn thành — 2026-10-04

Người dùng yêu cầu hoàn thành V2-P3-02 và trả lời **“Chưa có thêm thiết bị/người QA”** cho câu hỏi về Android và 30 người sử dụng cùng lúc trên 4G. Không diễn giải yêu cầu hoàn thành thành việc miễn AC/18A hoặc báo PASS thiếu bằng chứng. Chỉ có iPhone như báo cáo trước; ma trận hai major versions chưa đủ. Giữ **Blocked**, không chuyển Done hoặc bắt đầu ticket khác.

#### Diagnostic hiệu năng mới

Đã đọc dependency V2-P3-01, plan 10.4–10.6 và code save/submit: save có 4 DB commands/student; submit đã đo 11 commands/student, các read/write trong transaction chạy lần lượt, giữ fence membership/CAS/ledger để bảo toàn quyền và một thưởng. Không bỏ transaction, cache quyền, nới deadline hoặc sửa kiến trúc để hợp thức hóa thời gian.

[Atlas dashboard evidence](./V2-P3-02-atlas-dashboard-diagnostic.json), [Overview](./V2-P3-02-atlas-free-overview.png) xác minh **Cluster0 / Free / MongoDB 8.0.34 / AWS Hong Kong**. Chart Operation Throttling hiển thị trống, không có numerical series ([ảnh](./V2-P3-02-atlas-operation-throttling.png)); không suy trống nghĩa là không throttling hoặc chứng minh nguyên nhân từng request. [Tài liệu MongoDB chính thức](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) ghi Free 100 ops/s, cooldown khi vượt ngưỡng, monitoring chỉ có Connections/Logical Size/Network/Opscounter và giới hạn database name 38 bytes. Không đổi tier/billing/resource/settings bảo mật.

Runner mới `.tools/v2-p302-db-burst-diagnostic.mjs` đo các query `_id` nhỏ giống nhau trên namespace Atlas riêng **kazhen_test_v2p302_muts086y_b334f7**, pool tối đa 30, có warm-up và idle 1500ms giữa phase được khai báo rõ. Đây là DB-only diagnostic, không phải preview HTTP/browser/4G gate và không dùng idle làm workaround cho burst người thật.

[Raw diagnostic](./V2-P3-02-db-burst-muts086y_b334f7.json): 540 find commands trong các phase, 0 failed commands. Explain dùng index `_id`, trả đúng 1 document, examines 1 key/1 doc, executionTimeMillis 0.

| Phase | Commands | Actor p95 ms | Command p95 ms |
| --- | ---: | ---: | ---: |
| Serial, 30 lần đọc | 30 | 1575,12 (chỉ 1 actor chạy cả 30, không phải request p95) | 53,86 |
| Burst 30 actors × 1 read | 30 | 121,08 | 59,30 |
| Burst 30 actors × 4 reads | 120 | 1064,58 | 818,73 |
| Burst 30 actors × 11 reads | 330 | 2435,70 | 847,68 |
| Burst 30 × 1 sau idle | 30 | 144,22 | 142,18 |

Kết quả cho thấy độ trễ xuất hiện khi tăng số operations dù query có index/payload giữ nguyên; phù hợp với giới hạn throughput/cooldown đã công bố. Đây là **suy luận**, chưa có per-request Atlas metrics chứng minh toàn bộ 4852,33ms submit HTTP do quota, và không chứng minh nâng tier sẽ đạt ngưỡng. Checkout wait p95 51,24ms/max 791,70ms cũng được giữ trong raw; không bỏ phần pool/network khỏi kết luận. Namespace đã drop và listCollections rỗng được xác minh, connection đã đóng, `passed=true` chỉ là diagnostic assertions; **gatePassed=false**.

Giữ failure chuẩn bị runner: direct `require('mongodb')` không được pnpm workspace expose, đã dùng driver có sẵn của Mongoose (không thêm dependency); hai artifact setup **mutrxue4_ad970f** và **mutrzdgj_21b420** giữ MongoServerError 8000 trước khi tạo namespace vì tên DB dài hơn giới hạn Free. Đã thêm assert ≤38 bytes rồi rerun thành công. Không coi lỗi runner là lỗi sản phẩm hoặc giấu failed run. Syntax runner và diff check đạt; không có application code/deployment mới trong lượt này.

#### Handoff / điều kiện còn thiếu

Các bản sửa audio/draft/mobile đã deploy và bằng chứng trước vẫn giữ. Kết quả tải preview cuối vẫn **save p95 1532,39ms / submit p95 4852,33ms**, chưa có rerun HTTP chứng minh đạt ≤1500ms. Cần quyết định tối ưu số operations có regression/CAS/rollback/privacy đầy đủ trên stack hiện tại hoặc phương án tài nguyên được người dùng duyệt; không tự mua/nâng tier hay đổi PRD/plan. Diagnostic mới không thay kết quả tải.

Để Done vẫn cần: QA Chrome/Edge desktop, Chrome Android/Safari iPhone hai major versions với metadata; lượt 30 browser/người/4G ổn định/backend warm có LCP p75≤2500ms, save/submit p95≤1500ms, audio `playing` p95≤2000ms, INP≤200ms, CLS≤0,1; kiểm offline/retry UI và cold start riêng. Không có thiết bị/người QA bổ sung ở phiên này. Fixture operator cũ giữ nguyên (deadline 18:35 đã qua), không cleanup khi chưa được xác nhận thử xong. Tab Atlas chỉ đọc đã đóng. File thay đổi lượt này chỉ runner diagnostic mới và evidence/progress/đúng evidence V2-P3-02 trên board; `main` không commit/push. Ticket **Blocked**.
