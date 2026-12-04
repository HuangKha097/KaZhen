# Deployment

Mốc hosting bên dưới được xác minh ngày 2026-10-05. Đợt cập nhật luyện tập và PDF ngày 2026-12-04 được kiểm trong workspace local; chưa xác minh triển khai những thay đổi này trên hosting. [Kết quả kiểm thử](./validation/practice-pdf-2026-12-04.md)

## Bản ứng dụng đã xác minh ngày 2026-10-05

Theo yêu cầu trực tiếp của người dùng: kiểm tra/tích hợp các nhánh, xóa nhánh thừa và deploy bản mới nhất. App source commit là `04d07b8a34d63365307e1d6262d5d9647edd55d9` (`Codex/v2 audit v3 plan (#2)`) trên `main`. Commit tài liệu triển khai có thể mới hơn nhưng không đổi app source.

| Thành phần | Đích hiện có | Deployment đã xác minh |
| --- | --- | --- |
| Next.js frontend | [ka-zhen.vercel.app](https://ka-zhen.vercel.app) | Vercel `dpl_DvC1ApNo5qWPj7Juq7fKXZ92xsLb`; Ready, Production Current; source `main` / `04d07b8` |
| NestJS API | [kazhen-api.onrender.com](https://kazhen-api.onrender.com/api/v1/health) | Render `dep-db1m9f5g1s2s73as6s30`; Deploy succeeded / Live; source `04d07b8`; 2m37s |

Vercel build đã Ready được promote vào domain hiện có; xác minh lại overview cho thấy đúng deployment hiện hành. Render chạy Manual Deploy → Deploy latest commit trên service `srv-dav0hnfpn0mc739hdqpg`, checkout đúng SHA ở branch `main`; log xác nhận Node.js `24.21.0`, pnpm `12.6.0`, build thành công và service Live lúc 15:52:41 GMT+7.

Đây là cập nhật ứng dụng trên các đích hosting hiện có. Vercel gọi environment là Production, nhưng không đồng nghĩa đã nghiệm thu production V2: cấu hình dự án hiện dùng preview `kazhen_dev` và Clerk development theo evidence đã lưu. Không thay DB, auth, provider, domain hoặc chạy migration trong lần deploy này. Không suy ra cấu hình production từ HTTP 200.

## Cách triển khai trên nền tảng hiện có

- Vercel project `ka-zhen`, team `huangkhas-projects-b99d8b6a`, frontend root `apps/web`. Kiểm tra source commit của deployment; khi deployment đang Staged, dùng Deployment Actions → Promote rồi xác minh domain `ka-zhen.vercel.app` nằm trong Current Domains.
- Render service `kazhen-api`, repository `HuangKha097/KaZhen`, branch `main`. Dùng Manual Deploy → Deploy latest commit; chờ Deploy succeeded / Live và kiểm tra source SHA trước smoke test.
- Backend build/start trong cấu hình hiện có: `pnpm install --frozen-lockfile && pnpm --filter @kazhen/api build`, `pnpm --filter @kazhen/api start`; health path `/api/v1/health`. Không tự sửa port/env theo Blueprint vì dashboard/log có thể khác cấu hình khai báo.
- Tên biến frontend: `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. Backend dùng các tên trong `render.yaml` và mẫu env; giữ giá trị bí mật ngoài Git. Lần này không chỉnh hay xuất giá trị secrets.
- AI Service và hai model có cấu hình chạy local bằng Compose. `/api/v1/health` chỉ kiểm tra API; kiểm model qua AI Service trước khi xác nhận chức năng tạo bài PDF sẵn sàng. [Chạy AI local](./pdf-review-local.md)

## Git và rollback

PR #1 và #2 đã được squash vào `main`. Đối chiếu tree/content cho thấy không còn thay đổi tính năng riêng cần merge: audit branch có tree giống hệt `main`; backup-only có 7/7 file giống; các nhánh QA cũ đã được cập nhật bởi autosave/UI/audio và fixture tuần động trên `main`.

Đã push và xác minh SHA của 7 tag `archive/2026-10-05/<tên-nhánh>` trước khi xóa 6 nhánh remote và 7 nhánh local thừa. Local/remote chỉ còn `main` tại thời điểm cleanup. Release tag: `deploy/2026-10-05-main-04d07b8`. Chi tiết branch/tag/SHA trong [evidence](./validation/deployment-main-2026-10-05.json).

Để khôi phục một nhánh đã xóa, tạo nhánh từ tag tương ứng; không force-push `main`. Mốc frontend trước đó `f63d388` còn ở tag `archive/2026-10-05/codex/v2-p3-02-resume-qa` và Vercel deployment `dpl_8GrKaQhW9koaubob5JTTmaYqGNfH`. Backend trước đó `e95bc7b` còn ở tag `archive/2026-10-05/codex/v2-p3-02-audio-qa` và Render deployment `dep-db12uq9srm7s739qjocg`.

Rollback code cần kiểm tra source/env tương thích và xác nhận domain/API sau thao tác; không restore DB hay xóa bài nộp theo thao tác rollback code. Instant Rollback của Vercel có thể tạm ngăn auto-promotion; kiểm tra trạng thái này khi deploy tiếp. Không thực hiện rollback mới trong lần này.

## Verification và giới hạn

Sau khi Render báo Live, probe chỉ đọc đạt 8/8: health, CORS origin hợp lệ, preflight, origin không hợp lệ, lessons query, frontend root, sign-in route và teacher route. Browser với phiên giáo viên hiện có tải được bài học và danh sách lớp. HTTP teacher route chỉ chứng minh trang trả về, không thay thế kiểm tra quyền hay AC nghiệp vụ.

[Vercel Current](./validation/deployment-vercel-main-2026-10-05.png), [Render Live](./validation/deployment-render-main-2026-10-05.png), [manifest và raw probe](./validation/deployment-main-2026-10-05.json).

Build/typecheck và các kiểm tra trước deploy nằm trong [audit V2/V3](./validation/v2-audit-v3-preparation-2026-10-05.md); suite API ở ngày thực tế có failure fixture tuần cố định, không báo toàn bộ test PASS. Lần triển khai này không sửa code/test.

V2-P3-02, V2-P3-04, V2-P4-01 và V2-P4-02 tiếp tục **Blocked** theo [board V2](./kanban-v2.md), với các chốt thiết bị, tải, backup production và bàn giao còn thiếu. Các luồng chính của V3 đã có code và đang In Review ở [board V3](./kanban-v3.md).
