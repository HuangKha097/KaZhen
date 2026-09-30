# P1-01 — REST/DTO/OpenAPI contract

Ngày: 2026-09-29. Trạng thái: **Done** trong phạm vi P1-01.

## Nguồn và dependency

Đã đọc AGENTS.md; P1-01/exit gate Phase 0 trong kanban; plan §2.3; PRD BR-01/02 và ràng buộc quyền BR-04; dependency evidence `phase-0-review.md`, `runtime-baseline.md`, `auth-db-spike.md`, `private-audio-spike.md`. Phase 0 đã được kanban nghiệm thu. Không thay PRD, BR, plan, provider, versions baseline hoặc trạng thái ticket khác.

## Phạm vi đã làm

- Global ValidationPipe và DTO cụ thể cho các body/query/params media hiện có, empty body spike; chặn trường thừa, role/score/XP, type/enum/required sai trước service. Không thay lớp auth/ownership của spike thành chức năng production.
- Success `{data}`, phân trang `{data,meta}`, lỗi `{error,requestId}` có code/fields/retryable; UUID server qua response header. Không trả stack/provider message/giá trị nhập. Grant hết hạn giữ code riêng; lỗi upstream audio chuyển 502 retryable.
- Pagination page/limit 20 mặc định, 100 tối đa; chuyển kiểu query rõ ràng, safe offset, sort createdAt + _id; helper ObjectId/ISO UTC.
- Operation key DTO, canonical SHA-256 fingerprint và replay/conflict helper. Không thêm persistence, repositories, index hoặc business endpoint của ticket khác.
- OpenAPI internal artifact sinh từ 12 path hiện có, input DTO, error schema, pagination metadata, auth/binary response. Không mount Swagger qua HTTP. Response bên trong data của spike còn object mở, không tuyên bố schema nghiệp vụ tương lai đã hoàn thành.
- Bộ HTTP tests chạy real Nest controllers/configuration với services fixture, dùng port loopback tự cấp **chỉ cho test**; không thay port local 3000/3001 và không gọi provider.

## File thay đổi

- `apps/api/src/contract/{dto,http-contract,openapi,operations,pagination}.ts`.
- `apps/api/src/health.controller.ts`, `app.module.ts`, `main.ts`.
- DTO/controller media; controller users/webhooks/spike; media service chỉ sửa cách biểu diễn lỗi grant/upstream để khớp contract.
- `apps/api/test/{contract.test,generate-openapi}.mjs`, `apps/api/package.json`.
- `pnpm-lock.yaml`, `pnpm-workspace.yaml`: exact pins Swagger 12.0.2, class-validator 0.15.1, class-transformer 0.5.1. Registry peers Swagger xác nhận Nest 12/TS6. `allowBuilds['@scarf/scarf']=false` vì không cần script telemetry khi cài; không cấp quyền chạy build script mới.
- `docs/api/contract.md`, `docs/api/openapi.json`, báo cáo này, README và phần hiện trạng/P1-01 trong kanban.

## Kiểm chứng thực tế

Node `.tools/node.exe` 24.21.0 và pnpm `.tools/pnpm.exe` 12.6.0. Các lệnh pnpm chạy với `.tools` trên PATH; quyền ngoài sandbox dùng để truy cập store pnpm ở AppData.

| Kiểm tra | Kết quả |
| --- | --- |
| `pnpm install --frozen-lockfile` | Exit 0, lockfile up to date, strict peers/engine không lỗi. |
| `pnpm typecheck` | Exit 0, cả web (next typegen + tsc) và API. |
| `pnpm --filter @kazhen/api build` | Exit 0. |
| `node apps/api/test/generate-openapi.mjs` | Exit 0; sinh artifact từ controller thật, không secrets/provider. |
| `pnpm --filter @kazhen/api test:contract` | Exit 0; 9 nhóm kiểm tra con, Node báo 10 tests gồm test cha; 10 pass, 0 fail. |
| `git diff --check` | Exit 0; chỉ có cảnh báo chuyển LF/CRLF của Git, không whitespace error. |

Các nhóm kiểm tra HTTP:

1. Health success envelope, prefix v1, UUID riêng cho mỗi request, không tin ID client.
2. Media DTO và spike từ chối dữ liệu thiếu/sai/enum/role/score/XP; xác nhận **0 lần gọi service** khi invalid. Body hợp lệ đi qua service; empty spike body hợp lệ.
3. Phân trang mặc định/biên 100, query số lẻ/âm/rỗng/mảng/số mũ/trường thừa/overflow; sort có tie-breaker.
4. Operation key thiếu/sai/vượt dài; canonical fingerprint không phụ thuộc thứ tự object; replay trả cùng result; đổi payload/actor/operation/resource bị conflict 409.
5. ID hợp lệ/sai; timestamp UTC; từ chối ngày lịch không tồn tại/timezone khác/null.
6. HTTP 400/401/403/404/409/413/416/429/500/502/503/504 có envelope + requestId và retryable đúng; không lộ chuỗi secret fixture; malformed JSON 400; profile không token 401.
7. Webhook ký bằng **khóa fixture cục bộ** qua verifier thật: raw bytes giữ nguyên, chữ ký sai 400. Không dùng/tạo secret service thật; không ghi MongoDB.
8. Audio byte fixture 200/206 và headers giữ nguyên, query thừa bị chặn. Đây là kiểm tra transport contract, không phải browser/provider playback.
9. OpenAPI schema/prefix/security khớp, 12 path; không chứa probe/future feature; docs endpoints 404; artifact so sánh deep-equal với document mới sinh.

## Đối chiếu điều kiện Done

| Điều kiện kanban | Bằng chứng |
| --- | --- |
| Contract thống nhất | Cấu hình global dùng trong main và tests; OpenAPI + contract.md, health/list/error HTTP assertions. |
| Từ chối payload sai | Validation tests trên controller media/spike thật và primitives; không gọi service khi sai. |
| Không nhận điểm/role client | Body fields role/score/XP nhận 400; DTO không có các fields đó. Webhook là provider-signed payload, không phải client-editable DTO. |
| Lỗi có thể xử lý | HTTP status, stable code, fields, retryable, requestId; không lộ thông tin nội bộ; grant expired code và upstream 502. |

## Giới hạn và bàn giao

- Không deploy, không thực thi ticket khác, không nghiệm thu FR/AC toàn sản phẩm. Không đổi trạng thái P1-02 hoặc tự bắt đầu nó.
- Chưa kiểm chứng persistence/race/restart của operation keys; cần thực hiện nguyên tử cùng business mutation trong ticket sở hữu start/answer/complete. Helper P1-01 không được dùng để tuyên bố DB idempotency đã đạt.
- Chưa có list nghiệp vụ để kiểm chứng query/index; helper phân trang và HTTP DTO đã kiểm chứng.
- Không chạy lại integration provider Phase 0. Scripts `.tools/*` cũ dùng response top-level/messages cũ; cần migrate sang data/error khi tái sử dụng. Giữ báo cáo Phase 0 nguyên trạng vì đó là bằng chứng lịch sử.
- Spike media còn identity fixture và endpoint kiểm thử; role/ownership production thuộc P1-05/P2. Không coi chúng là sẵn sàng phát hành.
- Không có blocker còn lại cho **contract foundation P1-01**. Bước tiếp theo chỉ khi người dùng giao ticket mới.
