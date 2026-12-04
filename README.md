# KaZhen — nền tảng học và luyện tập tiếng Trung

KaZhen giúp học sinh đọc, nghe và luyện tiếng Trung, còn giáo viên có thể soạn học liệu và giao bài theo lớp. Workspace gồm `apps/web` (Next.js/Tailwind), `apps/api` (NestJS) và `apps/ai-service` (cổng kết nối model AI local).

## Trạng thái ứng dụng

- **V1 B** đã nghiệm thu vòng học và luyện tập, audio, game ghép cặp, lưu tiến độ và thưởng theo quy tắc đã chốt. [Nghiệm thu V1](docs/kanban.md)
- **V2** có Weekly Challenge và bảng xếp hạng trong lớp. Các chốt về tải, thiết bị và bàn giao production vẫn Blocked. [Kanban V2](docs/kanban-v2.md)
- **V3** đã có code cho bài nói/viết, nộp bài và giáo viên chấm rubric. Các ticket luồng chính đang In Review. [Kanban V3](docs/kanban-v3.md) · [Kết quả rà soát V3](docs/validation/V3-open-work-repair-progress.md)
- **Bản làm việc ngày 2026-12-04** có năm dạng luyện tập dùng chung khung giao diện và mascot. Giáo viên có thể tạo bản nháp từ PDF bằng AI local. Học sinh mở lại PDF gốc từ màn động viên nếu giáo viên đã lưu tệp cùng bài. [Kết quả kiểm thử và giới hạn](docs/validation/practice-pdf-2026-12-04.md)

## Đọc tài liệu theo nhu cầu

| Nhu cầu | Tài liệu |
| --- | --- |
| Phạm vi sản phẩm, luật học và nghiệm thu | [PRD](docs/prd.md) |
| Bố cục, điều hướng và phản hồi trên màn luyện | [Thiết kế Mơ & Kem](docs/design-guidelines.md) |
| Thành phần hệ thống, quyền, dữ liệu và tích hợp | [Kiến trúc và kế hoạch kỹ thuật](docs/plan.md) · [API](docs/api/contract.md) · [Database](docs/api/database.md) |
| Soạn bài, tạo đề từ PDF và quản lý lớp | [Cẩm nang giáo viên](docs/teacher-operations-manual.md) · [Hướng dẫn AI local](docs/pdf-review-local.md) |
| Môi trường đã xác minh và quy trình triển khai | [Deployment](docs/deployment.md) |

## Chạy local

Trên Windows, mở Docker Desktop rồi chạy `.\start-local.ps1` từ thư mục repository để bật Web, API, AI Service, Qwen và PaddleOCR. Dùng `.\start-local.ps1 -Logs` để xem log gần nhất. [Chuẩn bị cấu hình và model](docs/pdf-review-local.md#bật-kazhen-và-ai-bằng-một-lệnh-trên-windows)

Nếu chạy trực tiếp từ mã nguồn, dùng Node **24.21.0** và pnpm **12.6.0** theo cấu hình repository. Dùng mẫu `.env.example` của từng app để cấu hình `apps/web/.env.local`, `apps/api/.env` và `apps/ai-service/.env`, rồi chạy:

```text
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm start
```

- Web ở `http://localhost:3000`. API mặc định ở `http://localhost:3001/api/v1`, có endpoint `/health`. Khi chạy ngoài Docker, AI Service mặc định ở `http://127.0.0.1:3002/api/v1` và cần model server đã cấu hình.
- `pnpm start` chạy các ứng dụng trong workspace. Chạy riêng bằng `pnpm --filter @kazhen/web start`, `pnpm --filter @kazhen/api start` hoặc `pnpm --filter @kazhen/ai-service start`.
- Trên PowerShell, dùng `pnpm.cmd` hoặc `pnpm.exe` nếu shim `.ps1` bị chặn. Giữ credentials thật ngoài Git.

## Kiểm thử

Sau khi build API, `pnpm --filter @kazhen/api test:contract` kiểm artifact OpenAPI nền P1-01. Dùng [bộ kiểm thử PDF và luyện tập](docs/validation/practice-pdf-2026-12-04.md) cho các route bổ sung. `pnpm --filter @kazhen/api test:db` cần quyền Atlas và dùng namespace test riêng. [Quy ước fixture](docs/api/database.md#môi-trường-và-fixture) · [Quy tắc làm việc](AGENTS.md)
