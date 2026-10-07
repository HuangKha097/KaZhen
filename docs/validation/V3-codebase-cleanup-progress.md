# Cleanup và bàn giao Git — 2026-10-07

## Phạm vi và nguồn

Người dùng giao cleanup sau phần nói/viết và push GitHub `main`, sau đó xác nhận **toàn bộ thay đổi hiện có trong workspace**, gồm giao diện/icon/tools/docs có sẵn. Không triển khai ticket Backlog, đổi provider, BR/AC hoặc tự nộp bản ghi âm thật; người dùng đã chọn tự nộp lại.

Nguồn: `AGENTS.md`, các ticket V3-P1-03/04, V3-P2-01…05 và V3-P3-01/02 trong `docs/kanban-v3.md`, PRD V3-AC-01…08, plan mục11, `v3-contract.md` và [handoff sửa lỗi](./V3-open-work-repair-progress.md). Áp dụng workflow `ck:code-review` và `ck:git`, review frontend/backend độc lập trước delivery.

## Các chỉnh sửa sau review

- Quyền media phải khớp chính xác nội dung, owner, lớp và reference; teacher cùng lớp không được mượn submission khác để xem asset còn trong draft. Kiểm lại khi issue/renew/stream, từ chối tài khoản teacher đã xóa.
- Reconciliation lấy deletion fence bằng document save/OCC có validation, kiểm eligibility trước destroy, retry an toàn sau lỗi provider; không dùng query write bị schema chặn.
- Authoring create/publish/archive ghi receipt đúng schema và fingerprint, cùng transaction; replay trả biên nhận ban đầu, payload thay đổi trả409, lỗi receipt rollback.
- Tổng XP hiển thị cộng ledger V3 vào ledger V1/V2 qua hai aggregate riêng; không ghi thưởng V3 vào ledger cũ, không thưởng thêm khi retry/regrade.
- Học sinh rời lớp vẫn thấy bài của mình/rubric/feedback đã công bố; không nhận lại instructions/title của lớp.
- Save draft và cập nhật asset refs trong cùng transaction. Submit đọc lại trong transaction retry, ghi draft/membership/activity fence; stale save/submit hoặc archive đồng thời không commit nội dung cũ hay thưởng sai.
- Frontend dùng local datetime cho lịch giao bài, gửi `null` khi xóa lịch; reconcile NFC theo từng field nhưng giữ sửa mới đang chờ; khóa media trước async decode; callback/grant gắn đúng workspace và generation, tránh response cũ sửa draft mới.
- Giữ nhạc nền pause từ lúc bắt đầu ghi tới khi nộp thành công, đóng/unmount hoặc start thất bại; âm lượng mặc định40% theo yêu cầu.
- Tools Lottie nhận MCP entry/endpoint qua CLI, bỏ đường dẫn máy/port cố định. Script media diagnose yêu cầu asset ID và owner chính xác, không query danh sách asset gần đây. Cập nhật các dòng trạng thái V3 cũ trong AGENTS/kanban.

**Tradeoff OCC:** Submit serialize với archive/publish bằng validated Activity document save, tăng `editingRevision` theo invariant hiện có. Giáo viên đang giữ revision cũ phải refresh sau409 trước khi sửa/archive. Không bypass model bằng raw write hoặc thêm field/migration ngoài phạm vi; snapshot/version đã giao giữ nguyên.

## Validation

- API TypeScript build: PASS.
- Web typecheck và production build: PASS; toàn bộ Web tests24/24 PASS.
- Hai suite Atlas/Cloudinary cách ly: **17/17 PASS** (9 cleanup assertions +6 provider assertions +2 parent tests). [Cleanup/transaction/privacy/XP](./V3-cleanup-atlas-evidence.json), [upload/submit/teacher scoring](./V3-open-work-repair-atlas-evidence.json). Model và server validators thật; PNG/JPEG/WAV/native WebM, duration30.6242s/491550bytes, byte stream khớp, queue, rubric65 và regrade history. Fixture có marker/collection allowlist; chỉ xóa collection/binary của chính lượt test; cả hai `cleanup=true`, không đọc bài người dùng.
- API offline regression: **326/326 PASS** — V3 104/104 với đồng hồ thật, V1/V2 222/222 với helper tuần40 có sẵn. Lượt dùng đồng hồ thật tái hiện ca V2 hardcode ISO week40 trong tuần41; không ghi lượt đó là PASS. Helper clock chỉ dùng cho legacy fixtures, không import vào runtime hoặc provider tests. Bộ offline loại các suite DB/live-browser/bootstrap, gồm `v2-p2-04-class-permissions-flow.test.mjs`; không chạy lại nghiệm thu Clerk/browser V2. Fixture grant HTTP cũ được bổ sung draft ref thật để đúng invariant kiểm quyền mới; không nới validation để cho test qua.
- `node --check` tools/scripts: PASS; `git diff --check`: PASS. Credential scan trước stage: không tìm thấy credential thực; Git delivery sẽ scan nội dung staged lần cuối. `.env`, cache, build, scratch và logs vẫn ignored.

## Giới hạn và bàn giao

Các ticket đang In Review/P3-03 Blocked giữ trạng thái; push không thay thế nghiệm thu Clerk hai vai trò, thiết bị, privacy matrix đầy đủ, release hoặc deploy production. Bản nộp thật của người dùng vẫn do người dùng thao tác. Evidence lịch sử giữ ngày/phạm vi ban đầu, không coi kết quả fixture là nghiệm thu toàn bộ V3.

Git delivery: validation hoàn tất, chia commit theo API, Web/UI, tools và docs/evidence rồi push fast-forward `origin/main`. Không force push, không reset/discard thay đổi có sẵn. Kết quả commit/remote sẽ xác nhận riêng sau push.
