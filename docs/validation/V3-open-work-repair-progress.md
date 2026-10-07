# V3 — sửa luồng bài nói/viết, nộp bài và chấm rubric

Ngày 2026-10-07, Asia/Saigon. Người dùng giao rà soát giáo viên giao bài, học sinh ghi âm/upload audio hoặc ảnh bài viết, lưu/nộp và giáo viên nhận/chấm. Phạm vi: sửa regression V3-P1-03, V3-P2-02…05 và hoàn thiện phần còn thiếu V3-P3-01/02. Không deploy, không thay PRD/policy/provider, không mở P4/P5 hoặc đổi gate V2.

**Trạng thái: In Review.** Code và kiểm thử cách ly đã hoàn tất cho luồng được giao. Chưa nghiệm thu toàn bộ V3 hoặc hai tài khoản Clerk thật. Follow-up cùng ngày đã xác định ứng dụng người dùng đang mở tại `http://localhost:3000/classes`, API local3001; đã áp dụng bản sửa/build và quan sát bản nháp thật. Các kiểm thử giao bài/nộp/chấm đầy đủ vẫn dùng fixture cách ly; chưa nộp lại bài thật thay người dùng.

## Phát hiện và sửa

| Lỗi | Nguyên nhân có bằng chứng | Sửa |
| --- | --- | --- |
| Upload/ảnh/audio không dùng được | Gateway dev trả metadata giả khi thiếu cấu hình; stream bắt lỗi provider rồi trả bốn byte giả với trạng thái thành công. Test cũ dùng fallback này. | Thiếu cấu hình thật trả 503; không còn fallback metadata/binary trong app. Lấy binary authenticated đúng format provider; checksum theo byte thực, lỗi được trả về. Fixture được khai báo rõ trong test. |
| WAV upload bị từ chối | Cloudinary metadata có duration nhưng thiếu codec; model ready yêu cầu codec. Lượt thử Atlas/provider đầu thất bại vì codec null. | Kiểm tra RIFF/fmt/data và tính duration theo số frame/sample rate; chỉ nhận PCM16/24/float32 được D06 cho phép. MP4/M4A kiểm tra codec trong original khi provider không trả codec. MKA chỉ nhận khi byte original chứng minh WebM/Opus. |
| Audio sau lưu hiển thị 0 giây/không seek | MediaRecorder tạo WebM thiếu Duration; native player đọc duration Infinity. Fake stream cũng không decode được. | Ghi Duration vào EBML Info của bản ghi mới; dùng thời lượng metadata thật cho nhãn đã lưu; tải lại grant khi phiên nghe hết hạn. Không sửa binary lịch sử. |
| WebM/JPEG upload xong vẫn không nộp được | Provider classification là MKA/Opus hoặc JPG; policy submission kiểm WebM/JPEG. Atlas native WebM submit thực thất bại `Audio exceeds policy` dù confirm đã thành công. | Snapshot bài nộp dùng tên container đã xác minh WebM/JPEG; asset giữ raw provider format MKA/JPG để tải đúng original. Không đổi allowlist hoặc thêm schema field. |
| Audio đã lưu vẫn gặp lỗi500 khi nộp (follow-up) | UI cho nhập ghi chú bài nói; bản nháp thật #5 có audio31.6s + text11 ký tự. Preflight chỉ kiểm có audio, trong khi `OpenSubmission` schema từ chối audio kèm text/ảnh với `Speaking requires exactly one audio`. | Preflight trả400 `OPEN_CONTENT_INVALID` trước mọi write; bỏ editor ghi chú ở bài nói mới. Ghi chú nháp cũ hiện read-only và chỉ bỏ khi học sinh bấm nút, giữ nội dung cũ để copy trong cửa sổ. Không đổi schema/D02 hoặc âm thầm xóa dữ liệu. |
| Lưu/upload/submit xung đột | UI đoán `expectedRevision + 1`, autosave chạy cùng attach/unlink. | Flush nháp trước media mutation; serialize/khóa upload và submit; lấy revision server confirm; không hạ revision hoặc báo Saved khi còn edit chưa lưu. Giữ cửa sổ/edits nếu đóng mà save lỗi. |
| Giáo viên không nhận/chấm được | Queue/assessment API có nhưng frontend thiếu màn hình nhận bài/chấm; scoring trước đây chưa kiểm criterion và chưa có đầy đủ OCC/publication. | Tích hợp hàng đợi bài nộp, mở đúng revision, nghe/xem media riêng, rubric/feedback, lưu nháp và công bố. Server tính điểm, kiểm snapshot, transaction/OCC/key và regrade reason. |
| Học sinh mất điểm cũ khi chấm lại | GET chọn assessment mới nhất kể cả draft. | Học sinh chỉ nhận bản published mới nhất và toàn bộ published history. Nháp chấm lại không che điểm đã công bố; không lộ nháp hoặc Clerk ID qua media snapshot. |
| Nút ảnh bị khóa / preview lỗi lặp | Callback kết thúc mutation thiếu; auto grant effect retry liên tục khi thất bại, ảnh không có refresh. | Luôn kết thúc mutation, chọn lại cùng file được; dừng retry tự động khi lỗi và có nút tải lại ảnh/grant. |

**Mâu thuẫn evidence cũ:** Các progress P1/P2 trước đây ghi “runtime thực/ĐẠT” dựa trên bộ HTTP in-memory và kiểm logic client tự mô phỏng. Những test đó không chứng minh upload provider, browser playback hay Clerk thật. Không dùng các tuyên bố này để đóng gate; giữ phần cũ làm lịch sử và ghi note đính chính ở đầu progress liên quan. OGG/raw AAC trong note recorder cũ không thuộc allowlist D06 đã khóa, nay bỏ khỏi UI/API; không đổi quyết định policy.

## Điều kiện và bằng chứng

| Điều kiện | Bằng chứng trong lần sửa này | Giới hạn |
| --- | --- | --- |
| Teacher author/publish, pin version, archive | Suite P2-01 HTTP và P2-02/P2-05 regression; tích hợp Atlas tạo/publish hai assignment và tạo draft | UI authoring với Clerk thật trên deployment chưa kiểm chứng |
| Ghi âm → nghe thử → upload → saved playback | Native MediaRecorder trong IAB, nguồn âm tổng hợp; duration local và sau save **23.4023 giây**, player readyState4, error null, paused false và currentTime tăng. [Ảnh](./V3-open-work-repair-recorder.jpg) | API/upload adapter cách ly; không phải micro vật lý, không chứng minh iOS/Android/permission/background |
| Ảnh/audio, Hanzi, save/reload/submit | PNG/JPEG/WAV và WebM MediaRecorder30.6s upload Cloudinary thật, confirm, byte original khớp; text `你好！` + images và WebM đều submit trên Atlas; teacher đọc đúng binary private. UI PNG decode naturalWidth/Height1, revision2, nút lưu/upload hoạt động. [Ảnh](./V3-open-work-repair-image.jpg) | UI ảnh dùng fixture; HEIC không hỗ trợ theo policy; không full device matrix |
| Server rubric/publication | Oracle 0/100/65; half-up15.005→15.01; unknown/duplicate/range/NaN/Infinity/invalid weight reject; partial draft null; publish incomplete reject; Atlas concurrent create chỉ một thành công, stale update409, key payload đổi409 | Không dùng điểm tổng client; chưa full privacy/revoke/race matrix P3-03 |
| Teacher queue → student feedback | Atlas queue thấy đúng bài; nháp ẩn; công bố65.00; chấm lại draft vẫn65.00; lần2 published history giữ hai kết quả. UI lưu nháp65.00/công bố/học sinh thấy feedback. [Chấm](./V3-open-work-repair-grading.jpg), [Phản hồi](./V3-open-work-repair-feedback.jpg) | UI dùng danh tính/API mẫu; VI được thao tác, EN có chuỗi dịch nhưng chưa manual QA EN |
| Receipt/XP/regrade | Atlas replay submit/create/publish; sau regrade mỗi bài × học sinh vẫn đúng1 reward event amount10 (hai bài đã submit có tổng2 events), không thêm XP | Không tuyên bố toàn bộ V1/V2 regression hoặc performance đã nghiệm thu |

Validation cuối:

- API TypeScript build: PASS.
- Web production build (bao gồm TypeScript): PASS.
- Chín file regression (`v3-open-work-repair`, P1-02/03/04, P2-01…05): **98/98 PASS**, 0 skipped. Đây là test cách ly/in-memory, không gọi chúng là 98 assertions provider/device thật.
- `apps/api/test/v3-open-work-atlas.test.mjs`: **6 subtest + parent PASS**, Atlas namespace `kazhen_test_v3repair_*` riêng, Cloudinary PNG/JPEG1px/WAV2s/WebM30.6s tạo mới; cleanup kiểm marker ownership và allowlist collections, chỉ destroy đúng bốn binary tạo bởi test. [Evidence](./V3-open-work-repair-atlas-evidence.json). Database đang dùng chỉ đọc để tìm cấu hình/diagnose; không sửa bài hiện hữu.
- Console browser error/warn: không có trong lần thao tác UI positive. Screenshot hiển thị nhãn fixture để không nhầm với deployment.
- Các lần thất bại đã xử lý: fixture UsersRepository thiếu `findOrCreateFromClerk`, ảnh được gắn vào bài nói trái method, test dựa trên fallback giả, bộ HTTP không khai báo NODE_ENV=test; Atlas PNG fixture đầu không hợp lệ, WAV provider thiếu codec, test WebM bắt đầu trước khi file fixture được ghi và bản nộp thực chưa chuẩn hóa MKA. Test trực tiếp spread Mongoose subdocument làm mất image fields đã sửa để dùng đúng JSON wire representation, đồng thời assert đủ2 images trước/save/sau submit. Không bỏ assertion lỗi hoặc giảm policy để PASS.

## File thay đổi và bàn giao

- Backend: `apps/api/src/open-work/open-work.service.ts`, `media-gateway.service.ts`, `dto.ts`; thêm `audio-metadata.ts`, `scoring.ts`.
- Frontend: `apps/web/app/open-activities-api.ts`, `open-draft-engine.ts`, `student-open-activities.tsx`, `teacher-open-activities.tsx`, `speaking-recorder.tsx`, `writing-image-uploader.tsx`; thêm `webm-duration.ts`, `teacher-open-grading.tsx`, `student-open-history.tsx`, `submitted-open-work.tsx`. Teacher grading gắn trong phần bài nói/viết của lớp; student history gắn trong phần bài nói/viết, còn truy cập own history khi rời lớp.
- Validation: thêm hai suite repair/Atlas và script read-only `apps/api/scripts/v3-media-diagnose.mjs`; sửa adapter trong P1-02/03/04 và P2-03/04; cập nhật contract, kanban và progress liên quan. Các file V3/UI đã có sẵn từ trước được bảo toàn; chưa commit/push/deploy.
- Fixture UI nằm trong `tmp/v3-browser/` (ignored), bundle dùng React/component hiện có, không thêm dependency. Server/tab test tạm được đóng sau kiểm tra.

Bước kiểm tra nghiệm thu còn lại: dùng đúng URL bản người dùng gặp lỗi và hai tài khoản student/current teacher thật để author/publish → record/upload audio hoặc text/image → save/reload → submit → teacher nghe/xem/chấm nháp → publish → student feedback. Các media cũ từng được confirm bằng fallback giả cần kiểm asset thực và reupload nếu binary không tồn tại; không tự xóa hoặc backfill dữ liệu đang dùng. Chưa kiểm chứng compatibility/race quyền toàn diện, thiết bị/30 người, backup/restore hoặc deployment. P3-03 tiếp tục Blocked; P4/P5 và gate V2 giữ nguyên.

Nếu tiếp tục phiên sau, đọc file này, JSON Atlas và đúng ticket trước. Không tự chuyển các ticket In Review thành Done hoặc deploy chỉ vì build/test fixture pass.

## Follow-up lỗi nộp bản ghi âm — 2026-10-07 16:05 Việt Nam

- Grounding: tab Edge hiện hữu của người dùng tại localhost3000; hai dịch vụ production local trước đó đã build ngày7/10, không phải chỉ thiếu deploy cũ. Bản nháp #5 hiển thị audio31.6s, text11 ký tự và banner lỗi500 phù hợp nhánh schema trên. Agent không sửa nội dung bản nháp thật.
- Red/green: thêm vào P2-05 hai trường hợp audio+notes/audio+image và assert số submission/receipt/reward/day không đổi khi reject. Trước sửa FAIL `Missing expected rejection`; sau build API **14/14 PASS**. Bỏ extra content trên fixture rồi nộp đúng1 lần, audio vẫn được reference và nhận10XP.
- Atlas/Cloudinary chạy lại: **7/7 PASS**, gồm ca nativeWebM30.6242s lưu notes →400/no writes → reload còn notes/audio → chủ động bỏ notes → nộp → teacher private stream byte khớp. PNG/JPEG/WAV, writing submit, queue và grading/publication/regrade vẫn PASS. Cleanup marker/allowlist đã thực hiện; [JSON](./V3-open-work-repair-atlas-evidence.json). Một lượt test đầu timeout vì đặt sibling subtest trong callback đang chạy gây chờ serial; đã sửa test harness, không ghi lượt thất bại là PASS.
- Regression9files **98/98 PASS**, API TypeScript build và Web production build PASS sau sửa. File mới thay ở follow-up: `apps/api/src/open-work/open-work.service.ts`, `apps/web/app/student-open-activities.tsx`, `apps/api/test/v3-p2-05-submit.test.mjs`, `apps/api/test/v3-open-work-atlas.test.mjs` và evidence/handoff này.
- Sau đó UI thật được quan sát là bản nháp #6, text rỗng/đã lưu trước reload (thay đổi không do agent). Hai cổng local không còn listener lúc áp dụng; agent start lại từ build đã kiểm, PID9072 API/PID12868 Web, health/classes200. Reload và mở đúng “Làm bài nói”: vẫn bản nháp#6, audio31.6s, không editor ghi chú và không banner500. [Ảnh UI thật](./V3-speaking-submit-local-ready.png). Ảnh là bản nháp chưa nộp, không bằng chứng nộp thật thành công.
- Auto-review từ chối truy vấn hai draft gần nhất không lọc owner vì có thể đọc metadata người khác; lệnh không chạy, không thử vòng tránh. Auto-review cũng từ chối agent bấm Nộp bài thật vì tạo bản nộp bất biến/XP chưa có ủy quyền rõ. Không gọi API thay thế để nộp. Cần người dùng tự nộp hoặc cấp quyền rõ trước bước này; tab cuối đang ở sign-in do thao tác ngoài agent, không tự đăng nhập/switch tài khoản.
- Còn thiếu: xác nhận nộp bài thật và current teacher nhận/chấm bằng hai phiên Clerk thật. Không đánh dấu Done/deploy; giữ P3-03/gate device/privacy/race/release như trước. Local log chẩn đoán ở `tmp/v3-submit-repair/` (ignored); không đăng log thô/secret.
- Handoff cuối: tab chuyển tiếp sang Google sign-in ngoài thao tác agent; auto-review chặn cả đọc trang Google vì chưa được ủy quyền đăng nhập/switch. Không thử lại hoặc lấy token. Đã đưa ảnh bản nháp thật sau sửa và hỏi một lần người dùng tự nộp hay cho phép nộp chính audio31.6s. Chờ trả lời; đăng nhập do người dùng hoàn tất. Nếu cho phép, phải kiểm đúng tài khoản/bài/nháp trước hành động, không nộp hộ bài khác.
- Người dùng trả lời **“Tôi tự bấm nộp lại”**. Bàn giao bước nộp thật cho người dùng; không bấm nộp hoặc chuyển tài khoản thay họ. [Evidence follow-up local](./V3-speaking-submit-local-evidence.json). Chưa có kết quả nộp thật/teacher thật sau sửa, giữ In Review.

## Follow-up nhạc nền khi ghi âm — 2026-10-07 16:17 Việt Nam

Người dùng yêu cầu tắt nhạc background khi ghi âm và chạy lại sau nộp bài. Phạm vi V3-P2-03/05 hiện tại; không đổi policy nội dung hoặc mở ticket sau.

- Nguyên nhân: `BgmProvider` đã nghe `audioCoordinator` cho audio bài học, nhưng `SpeakingRecorder` chưa thông báo khi bắt đầu microphone/recording.
- Thêm hold có release idempotent vào coordinator. Workspace bắt đầu hold trước khi xin microphone, giữ qua dừng/thu lại/nghe thử/lưu/upload và submit lỗi; release khi nhận response submit thành công, đóng workspace thành công hoặc unmount. Failed start trả lại hold mới; nếu retake đã có hold thì không mất hold trước đó. Stream nhận sau khi recorder unmount được stop ngay. Không bật nhạc nếu người dùng đã chủ động pause; volume/track giữ nguyên.
- `BgmProvider` pause cả playback pending và giữ playback intent khi audio đã paused, tránh mất resume nếu nút ghi âm là gesture đầu tiên; các thao tác play/đổi track vẫn bị foreground guard chặn khi hold còn tồn tại.
- Files: `apps/web/app/audio-coordinator.ts`, `bgm-provider.tsx`, `student-open-activities.tsx`, `speaking-recorder.tsx`, `apps/web/test/audio-coordinator.test.mjs`.
- **Validation:** Web production build PASS; `node --test test/audio-coordinator.test.mjs` **4/4 PASS**, gồm concurrent foreground/holds, double release và failed attempt không làm pause count của audio khác bị mất. Warning module-type Node test không phải lỗi build, không đổi package type ngoài phạm vi.
- **Browser component thật, fixture cách ly:** actual `StudentOpenActivitiesSection` + `SpeakingRecorder` + `BgmProvider`, IAB localhost43108; Clerk/API stub, nguồn AudioContext tổng hợp + MediaRecorder native, MP3 nhạc nền hiện có. Native BGM trước ghi paused=false/currentTime5.649185; ghi paused=true/currentTime5.70693; sau stop/save paused=true/time không tăng; HTTP503 submit mẫu vẫn true; retry response biên nhận mẫu thì paused=false/currentTime5.857337/error null. Đóng workspace khi đang ghi ở lượt fixture khác cũng khôi phục paused=false/error null. [Nhạc phát lại sau nộp mẫu](./V3-speaking-bgm-resumed-fixture.png), [nhạc khôi phục khi đóng](./V3-speaking-bgm-close-fixture.png). Không nộp bài thật, không permission microphone thật, không claim full device/autoplay matrix.
- **Áp dụng local:** xác minh Next process9632 đúng workspace/start3000, restart từ build đã PASS → process6976; `/classes` HTTP200. Không thao tác đăng nhập hoặc reload tab riêng của người dùng; người dùng cần tải lại trang để nhận bundle mới khi đã xong thao tác đang làm. Không restart API/deploy.
- Fixture source ignored ở `tmp/v3-browser/music-*`; tab và server tạm dọn sau validation. Giữ các ticket In Review, gate V3/V2 như trước.

### Điều chỉnh âm lượng mặc định theo yêu cầu tiếp theo — 2026-10-07

Người dùng yêu cầu giảm nhạc nền mặc định60% xuống40%. `bgm-tracks.ts` đổi `DEFAULT_BGM_VOLUME`0.6→0.4; provider dùng hằng số này cho state/audio volume và mức unmute dự phòng. Cập nhật assertion có sẵn, 4/4 audio coordinator tests PASS; Web production build PASS. Restart đúng Next local từ build mới, `/classes`200; cần tải lại trang để nhận mức mặc định mới. Không đổi track hoặc cơ chế tạm dừng ghi âm/nộp bài.
