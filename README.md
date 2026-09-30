# Kazhen — scaffold P0-02

pnpm workspace gồm `apps/web` (Next.js/Tailwind) và `apps/api` (NestJS). Đây là nền chạy tối thiểu; chưa tích hợp auth, database hoặc media.

## Chạy local

Cần Node **24.21.0** và pnpm **12.6.0** trên PATH. Cài dependencies bằng lockfile chung:

```text
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm start
```

Trên PowerShell nếu shim `.ps1` bị chặn, dùng `pnpm.cmd` hoặc `pnpm.exe` tương ứng bản đã cài. Trong workspace đã kiểm thử này, runtime/tools nằm riêng trong `.tools` (được Git ignore). Có thể dùng trong phiên PowerShell hiện tại:

```powershell
$env:PATH = (Join-Path (Get-Location) '.tools') + ';' + $env:PATH
node --version
pnpm.exe --version
pnpm.exe install --frozen-lockfile --store-dir .tools/pnpm-store
pnpm.exe typecheck
pnpm.exe build
pnpm.exe start
```

`.tools` không thuộc source bàn giao; checkout mới cần chuẩn bị Node/pnpm đúng phiên bản. Không dùng pnpm global 11.19.0 hoặc Node global 24.19.0 thay cho baseline đã pin.

- Web: `http://localhost:3000`.
- API: `http://localhost:3001/api/v1/health` → `{"data":{"status":"ok","service":"api"}}` (contract P1-01).
- `pnpm start` chạy hai ứng dụng từ build; `Ctrl+C` dừng chúng. Kiểm tra cổng trống trước chạy, không tự đổi port khi có xung đột.
- Chạy riêng: `pnpm --filter @kazhen/web start` hoặc `pnpm --filter @kazhen/api start`.
- API dùng biến môi trường process `PORT` nếu có; mặc định 3001. Render cấp PORT qua host; chưa deploy Render trong P0-02.
- `.env.example` trong từng app chỉ chứa placeholder. Scaffold không cần credentials hoặc sao chép `.env.example` để chạy. Health chỉ xác nhận process API, không xác nhận DB/provider.

NestJS 12 dùng ESM; API có `type: module`, TypeScript Node16 resolution và import nội bộ đuôi `.js`. Web dùng App Router/Node runtime mặc định, trang tĩnh và Tailwind qua PostCSS. API compile bằng `tsc`, chưa cần Nest CLI hoặc SDK của ticket tích hợp.

Xem [bằng chứng P0-02](docs/validation/runtime-baseline.md), [kanban](docs/kanban.md) và tuân thủ [AGENTS.md](AGENTS.md).

## Contract P1-01

Xem [quy ước API](docs/api/contract.md), [OpenAPI nội bộ](docs/api/openapi.json) và [bằng chứng P1-01](docs/validation/P1-01-progress.md).
Sau khi build API, chạy `pnpm --filter @kazhen/api test:contract`. Khi chủ động cập nhật controller/DTO, chạy `pnpm --filter @kazhen/api openapi:generate`, review diff artifact rồi chạy lại test để phát hiện contract drift.

## DB foundations P1-02

Xem [cấu hình DB, index và fixture](docs/api/database.md). Chạy `pnpm --filter @kazhen/api build` rồi `pnpm --filter @kazhen/api test:db` để kiểm chứng trên Atlas với namespace test riêng và tự dọn. Production bắt buộc database name riêng; fixture mặc định bị chặn. Kết quả: [P1-02](docs/validation/P1-02-progress.md).
