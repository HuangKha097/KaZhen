# KaZhen — nền tảng học và luyện tập tiếng Trung

pnpm workspace gồm `apps/web` (Next.js/Tailwind), `apps/api` (NestJS) và `apps/ai-service` (kết nối các mô hình AI). Theo các biên bản nghiệm thu trong [kanban V1](docs/kanban.md), toàn bộ ticket V1 B đã được ghi nhận Done ngày 2026-10-01. Những điểm cần đối chiếu thêm về bằng chứng và môi trường được ghi tại [review tài liệu V2](docs/validation/v2-document-review.md).

[Kanban V2](docs/kanban-v2.md) lập phạm vi **Weekly Challenge + Leaderboard trong lớp**, theo lựa chọn người dùng ngày 2026-10-01 và BR-07/08, AC-07/08. Việc lập board chưa là lệnh triển khai ticket.

[Cẩm nang giáo viên — V2](docs/teacher-operations-manual.md#8-thử-thách-tuần-và-bảng-xếp-hạng-trong-lớp-v2) hướng dẫn soạn đề riêng/lịch Việt Nam, luật một lượt/khóa đề, lưu/resume/nộp/retry, công bố/đồng hạng, membership và hỗ trợ lỗi. [Checklist bàn giao](docs/teacher-operations-manual.md#9-checklist-thực-hành-và-bàn-giao-v2) ghi đầu mối **giáo viên** theo chỉ định người dùng ngày 2026-10-05.

**V2 chưa nghiệm thu/phát hành/bàn giao chính thức:** P3-04 và [P4-01](docs/validation/V2-P4-01-progress.md) Blocked; [P4-02](docs/validation/V2-P4-02-progress.md) có bản hướng dẫn và phân công, còn thiếu giáo viên thực hành, QA/backup đúng nguồn production và xác nhận bàn giao. Kết quả preview không thay production; xem [gate P3-04](docs/validation/V2-P3-04-gate-evidence.json).

**Giao diện Mơ & Kem ngày 2026-10-03:** [định hướng hiện hành](docs/design-guidelines.md), tone cam đào/nền kem, Nunito Sans và Noto Sans SC; sidebar desktop và điều hướng đáy mobile. Đã triển khai theo yêu cầu người dùng và kiểm tra build/browser local; [bằng chứng và giới hạn QA](docs/validation/mo-kem-ui-2026-10-03.md). Chưa deploy hoặc nghiệm thu thiết bị thật.

Kế hoạch tiếp theo: [Kanban V3](docs/kanban-v3.md), [thiết kế bài nói/viết và rubric](docs/v3-design.md), [PRD](docs/prd.md) và [audit V2/V3 ngày 2026-10-05](docs/validation/v2-audit-v3-preparation-2026-10-05.md). V3 đang chuẩn bị tài liệu; tất cả ticket Backlog, chưa triển khai. V2 hiện 13 Done/4 Blocked; chưa có thêm thiết bị/30 người QA không phải miễn nghiệm thu.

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

Runtime nhị phân/store local trong `.tools` được Git ignore; checkout mới cần chuẩn bị Node/pnpm đúng phiên bản. Runner backup/restore V2 trong `.tools` đã được track theo [P3-03](docs/validation/V2-P3-03-progress.md), đọc [quy trình và ranh giới khôi phục](docs/teacher-operations-manual.md#6-quy-trình-ứng-cứu-sự-cố--khôi-phục-dữ-liệu-disaster-recovery--restore). Không dùng pnpm global 11.19.0 hoặc Node global 24.19.0 thay cho baseline đã pin.

- Web: `http://localhost:3000`.
- API: `http://localhost:3001/api/v1/health` → `{"data":{"status":"ok","service":"api"}}` (contract P1-01).
- AI Service chạy local tại `http://127.0.0.1:3002/api/v1`; trong Docker, NestJS gọi qua mạng Compose.
- `pnpm start` chạy các ứng dụng trong workspace. `Ctrl+C` dừng chúng. Chạy riêng bằng `pnpm --filter @kazhen/web start`, `pnpm --filter @kazhen/api start` hoặc `pnpm --filter @kazhen/ai-service start`.
- API dùng biến môi trường process `PORT` nếu có; mặc định 3001. Render cấp PORT qua host; chưa deploy Render trong P0-02.
- `.env.example` trong từng app chỉ chứa placeholder. Scaffold không cần credentials hoặc sao chép `.env.example` để chạy. Health chỉ xác nhận process API, không xác nhận DB/provider.

NestJS 12 dùng ESM; API có `type: module`, TypeScript Node16 resolution và import nội bộ đuôi `.js`. Web dùng App Router/Node runtime mặc định, trang tĩnh và Tailwind qua PostCSS. API compile bằng `tsc`, chưa cần Nest CLI hoặc SDK của ticket tích hợp.

Xem [bằng chứng P0-02](docs/validation/runtime-baseline.md), [kanban](docs/kanban.md) và tuân thủ [AGENTS.md](AGENTS.md).

Trên Windows, mở Docker Desktop rồi chạy `.\start-local.ps1` để bật Web, API, AI Service, Qwen và PaddleOCR bằng một lệnh. Dùng `.\start-local.ps1 -Logs` để xem log gần nhất. [Cấu hình và nhật ký khởi động](docs/pdf-review-local.md#bật-kazhen-và-ai-bằng-một-lệnh-trên-windows)

## Contract P1-01

Xem [quy ước API](docs/api/contract.md), [OpenAPI nội bộ](docs/api/openapi.json) và [bằng chứng P1-01](docs/validation/P1-01-progress.md).
Sau khi build API, chạy `pnpm --filter @kazhen/api test:contract`. Khi chủ động cập nhật controller/DTO, chạy `pnpm --filter @kazhen/api openapi:generate`, review diff artifact rồi chạy lại test để phát hiện contract drift.

## DB foundations P1-02

Xem [cấu hình DB, index và fixture](docs/api/database.md). Chạy `pnpm --filter @kazhen/api build` rồi `pnpm --filter @kazhen/api test:db` để kiểm chứng trên Atlas với namespace test riêng và tự dọn. Production bắt buộc database name riêng; fixture mặc định bị chặn. Kết quả: [P1-02](docs/validation/P1-02-progress.md).
