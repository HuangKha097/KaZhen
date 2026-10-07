# Plan — Thiết kế kỹ thuật và thứ tự triển khai

Phiên bản: 2.2 — Baseline V1/V2 giữ nguyên; WHAT V3 đã duyệt một phần, HOW/limits/recovery còn chờ hoàn tất P0.
Ngày cập nhật: 2026-10-05 (Bản gốc V1: 2026-09-29).
Trạng thái: V1 B đã hoàn thành triển khai và nghiệm thu toàn diện (P0-01 → P6-03, xem [nghiệm thu V1](./kanban.md) và [baseline V2-P0-01](./validation/V2-P0-01-progress.md)). Thiết kế kỹ thuật V2 được chốt tại mục 10 làm chuẩn triển khai cho các ticket Phase V2-P1 → V2-P4.
Đầu vào: [prd.md](./prd.md) (V1 LOCKED; V2 xác nhận ngày 2026-10-01; BR-01 → BR-08); [kanban-v2.md](./kanban-v2.md).
Nguồn ban đầu: [research.md](./research.md). Stack mới nhất thay thế các ứng viên cũ; không sửa lịch sử research.

**Rà soát 2026-10-05:** V2 có 13 ticket Done, 4 Blocked; chưa nghiệm thu/phát hành/bàn giao. Xem [audit hiện tại](./validation/v2-audit-v3-preparation-2026-10-05.md). Các mô tả “chưa tạo scaffold/API/audio/deployment” trong phần baseline lịch sử bên dưới không phải trạng thái hiện tại: repository đã có workspace/lockfile, API V1/V2 và preview online, được ghi trong validation. Môi trường mang nhãn hosting Production vẫn dùng DB preview/Clerk development theo bằng chứng P3-04/P4-01; không suy ra production đã đạt. Mục 11 là đề xuất V3 được giao lập kế hoạch, chưa phải thiết kế đã chốt hoặc runtime đã hoạt động.

## 1. Stack đã chốt

| Thành phần | Lựa chọn người dùng | Trách nhiệm |
| --- | --- | --- |
| Frontend | Next.js + Tailwind CSS | UI học, game, Việt/Anh và tích hợp Clerk. |
| Backend | NestJS | API, quyền lớp/nội dung, chấm điểm, XP/streak và tích hợp dịch vụ. |
| Database | MongoDB Atlas | Dữ liệu học tập, membership, lịch sử và sự kiện thưởng. |
| Auth | Clerk | Email/username + mật khẩu, Google, session, liên kết và recovery. |
| Storage | Cloudinary | Audio V1; ảnh/bài nộp khi có phiên bản tương ứng. |
| Email | Resend | Gửi email được giao từ luồng ứng dụng/Clerk theo mục 6. |
| Frontend hosting | Vercel | Deploy Next.js. |
| Backend hosting | Render | Deploy API NestJS độc lập. |

Lựa chọn này thay thế phương án trước dùng Next.js cho cả frontend/backend. Baseline versions/runtime được ghi ở mục 2.1; ngân sách, region và manifest môi trường hiện tại được xác định tại [V2-P0-01-environment-manifest.md](./validation/V2-P0-01-environment-manifest.md).

PRD giữ WHAT/WHY; plan giữ HOW/ORDER. V1 đã nghiệm thu vòng học và game ghép cặp. V2 triển khai Weekly Challenge và Leaderboard trong lớp (mục 10). Bài nói/viết được lập kế hoạch V3 (mục 11); OTP đăng nhập, TTS và import tiếp tục ngoài phạm vi.

## 2. Ranh giới ứng dụng

Đã chọn 1A/2A: TypeScript, Node.js 24 LTS và pnpm workspace; một repository có apps/web (Next.js) và apps/api (NestJS), dùng chung pnpm-lock.yaml. Workspace/package/lockfile đã có; baseline dựng ứng dụng tại [P0-02](./validation/runtime-baseline.md).

### 2.1. Baseline phiên bản và runtime

Các bản dưới đây được xác minh từ release/metadata công khai ngày 2026-09-29 để làm baseline dựng ứng dụng. Dependencies trực tiếp dùng exact versions, packageManager ghi pnpm@12.6.0; CI cài bằng frozen lockfile sau khi lockfile được tạo. Không tự nâng major hoặc dùng beta.

| Thành phần | Baseline | Nguồn |
| --- | --- | --- |
| Node.js local/Render | 24.21.0 LTS | [Node.js release](https://nodejs.org/en/blog/release/v24.21.0), [Render runtime](https://render.com/docs/node-version). |
| Node.js Vercel | 24.x | [Vercel chỉ bảo đảm major và tự cập nhật minor/patch](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). |
| pnpm | 12.6.0 | [Package metadata](https://registry.npmjs.org/pnpm/12.6.0). |
| Next.js | 16.3.6 | [Package metadata](https://registry.npmjs.org/next/16.3.6). |
| React / React DOM | 19.3.0 / 19.3.0 | [React](https://registry.npmjs.org/react/19.3.0), [React DOM](https://registry.npmjs.org/react-dom/19.3.0). |
| NestJS core/common/platform-express | 12.1.1 | [Core metadata](https://registry.npmjs.org/@nestjs/core/12.1.1); các package cùng major/version. |
| NestJS CLI | 12.0.8 | [Package metadata](https://registry.npmjs.org/@nestjs/cli/12.0.8). |
| TypeScript | 6.0.3 | [Package metadata](https://registry.npmjs.org/typescript/6.0.3). |
| Tailwind CSS | 4.3.3 | [Package metadata](https://registry.npmjs.org/tailwindcss/4.3.3). |
| @clerk/nextjs / @clerk/backend | 7.9.7 / 3.20.1 | [Next SDK](https://registry.npmjs.org/@clerk/nextjs/7.9.7), [Backend SDK](https://registry.npmjs.org/@clerk/backend/3.20.1). |
| @nestjs/mongoose / mongoose | 12.0.0 / 9.10.2 | [Adapter](https://registry.npmjs.org/@nestjs/mongoose/12.0.0), [Mongoose](https://registry.npmjs.org/mongoose/9.10.2). |
| @nestjs/swagger | 12.0.2 | [Package metadata](https://registry.npmjs.org/@nestjs/swagger/12.0.2). |
| class-validator / class-transformer | 0.15.1 / 0.5.1 | [Validator](https://registry.npmjs.org/class-validator/0.15.1), [Transformer](https://registry.npmjs.org/class-transformer/0.5.1). |
| rxjs / reflect-metadata | 7.8.2 / 0.2.2 | [RxJS](https://registry.npmjs.org/rxjs/7.8.2), [Reflect metadata](https://registry.npmjs.org/reflect-metadata/0.2.2). |
| Resend / Cloudinary SDK | 6.30.0 / 2.11.0 | [Resend](https://registry.npmjs.org/resend/6.30.0), [Cloudinary](https://registry.npmjs.org/cloudinary/2.11.0). |

TypeScript 7 là latest tại thời điểm kiểm tra nhưng không nằm trong peer range của @nestjs/swagger 12.0.2, nên chọn stable 6.0.3. Đã đối chiếu engine/peer ranges chính; metadata chưa chứng minh cài đặt/build/test thành công. Khi scaffold, tạo lockfile, kiểm tra peers đầy đủ và chạy smoke build trước khi nghiệm thu baseline. Node runtime Next.js dùng mặc định Node, không chuyển sang Edge.

### 2.2. Sơ đồ và trách nhiệm

```mermaid
flowchart LR
    Student["Học sinh / giáo viên"] --> Web["Next.js · Vercel"]
    Web <--> Clerk["Clerk · Auth"]
    Web -->|"HTTPS + session token"| Api["NestJS · Render"]
    Api --> Atlas["MongoDB Atlas"]
    Api --> Media["Cloudinary"]
    Web -->|"Giáo viên upload có chữ ký"| Media
    Web -->|"Audio riêng: kiểm tra quyền mỗi request"| Api
    Clerk -->|"Webhook đã xác minh"| Api
    Api --> Mail["Resend"]
```

- Next.js dùng App Router, server rendering khi phù hợp và client components cho game/form/audio. Server-side fetch gọi NestJS với danh tính đã xác minh.
- Mỗi hoạt động trắc nghiệm/ghép cặp từ trình đọc bài học mở tab trình duyệt mới tại `/practice?activityId=<id>&lessonId=<id>`; liên kết lịch sử thêm `attemptId=<id>` để resume/xem kết quả đúng lượt. Trang này đọc lại bài học và hoạt động theo ID, kiểm tra quyền qua API hiện có trước khi khởi tạo hoặc đọc lượt; quay lại bài học qua `/?lessonId=<id>`. URL không mang đáp án, điểm hay token.
- Định hướng thị giác được người dùng chọn ngày 2026-10-03 là [Mơ & Kem](./design-guidelines.md): cam đào/nền kem, Nunito Sans cho Việt/Anh/pinyin, Noto Sans SC cho chữ Hán; sidebar desktop và điều hướng đáy mobile tổ chức các khu theo quyền hiện có. Đã triển khai và kiểm tra local theo [bằng chứng UI](./validation/mo-kem-ui-2026-10-03.md); chưa deploy. Nunito Sans dùng file local kèm OFL. `/classes` chỉ nhóm lại khu lớp có sẵn; các URL reader/practice, API, stack và nghiệp vụ giữ nguyên.
- UI `/practice` dùng khung tập trung vào câu hỏi/bảng ghép, tiến độ từng đơn vị, điểm, xác nhận và phản hồi; không bắt buộc mang sidebar toàn app vào màn luyện. Hai frame Figma `9:381` (trắc nghiệm) và `9:5` (ghép cặp) là tham khảo lịch sử, không còn ràng buộc sao chép bố cục/màu/font. Trên màn hình hẹp các vùng xếp dọc, hành động không che nội dung. Ghép cặp xác nhận bằng nút hoặc Enter sau khi chọn hai thẻ; phản hồi vẫn do API trả về, điểm vẫn theo lựa chọn đầu BR-01. Vùng phản hồi chỉ hiển thị dữ liệu có thật trong lesson/attempt; nội dung mẫu ở Figma hoặc mockup như streak, phân tích bộ thủ hoặc ví dụ câu không được hardcode thành dữ liệu học sinh.
- Theo yêu cầu dùng chung navbar/top bar ngày 2026-10-03, `ApplicationShell` nằm trong root `app/layout.tsx` dưới `AppProviders`; page không bọc shell riêng. Link App Router chỉ thay nội dung và trạng thái điều hướng của workspace. Tab giáo viên dùng query `tab` với panel đã mở giữ mounted; header progress không phụ thuộc pathname. Auth và practice giữ khung riêng, không đổi API/URL nghiệp vụ.
- Theo yêu cầu React Bits ngày 2026-10-03, `ShapeGrid-TS-CSS` dùng cho nền auth và `MorphSlider-TS-CSS` dùng ở bài nổi bật home. Source registry được lưu cục bộ và giữ [license/provenance](../apps/web/app/ui/react-bits/README.md). MorphSlider thêm dependencies runtime `ogl` 1.0.11 và `gsap` 3.15.0; shadcn CLI chỉ dùng để cài source. `components.json`/alias `@/*` đặt output trong `app/ui/react-bits`, không thay theme. Các hiệu ứng có reduced-motion/static fallback; dữ liệu, quyền và link bài học/luyện tập vẫn theo API/route hiện có. Kiểm tra runtime ghi riêng trong validation; không thay provider hoặc nghiệp vụ.
- NestJS quyết định quyền và ghi dữ liệu nghiệp vụ. Next.js không triển khai một bản chấm/thưởng thứ hai.
- Đã chọn 3A: REST/JSON, prefix /api/v1, OpenAPI/Swagger, DTO validation và lỗi nhất quán. Public endpoints lọc quyền, endpoints riêng kiểm tra danh tính/membership.
- Đề xuất module Auth, Users, Classes, Lessons, Practice, Progress, Media, Mail và Webhooks; không thêm module thi đua/chấm bài mở.
- MongoDB credentials, Cloudinary API secret và Resend API key chỉ ở backend. Clerk secret chỉ ở runtime server cần SDK; browser chỉ có publishable key và URL API công khai.

### 2.3. API contract và DTO dự kiến

Hướng REST/OpenAPI/DTO đã chốt; hợp đồng dưới đây là thiết kế cụ thể để review/triển khai, chưa có API đang chạy. NestJS sinh OpenAPI từ controller/DTO; client dùng cùng contract. Swagger private/internal, không công khai schema quản trị ở production.

| Nhóm | Route dự kiến dưới /api/v1 | Contract chính |
| --- | --- | --- |
| Hồ sơ | GET/PATCH /me; GET /me/progress | Profile/locale và progress của người trong token; role không thuộc DTO client được sửa. |
| Lớp | POST /classes; POST /classes/join; PATCH /classes/:classId/members/:memberId | Teacher tạo/duyệt; JoinClassDto có code, MembershipDecisionDto có trạng thái cho phép. |
| Bài học | GET/POST /lessons; GET/PATCH /lessons/:lessonId; POST /lessons/:lessonId/publish | LessonDraftDto gồm nội dung, scope/lớp; validate đáp án/giải thích/audio bắt buộc khi publish. |
| Luyện tập | POST /practice-attempts; POST /practice-attempts/:attemptId/answers; POST /practice-attempts/:attemptId/complete | StartAttemptDto có activityId/version; AnswerDto có unitId và lựa chọn; điểm/XP do backend tính, không nhận từ body. |
| Lịch sử | GET /me/practice-attempts; GET /practice-attempts/:attemptId | Chỉ chủ sở hữu đọc lịch sử/lượt luyện cá nhân trong V1. |
| Audio | POST /media/upload-signature; POST /media/confirm; GET /media/:assetId/playback | Teacher upload; confirm kiểm tra Cloudinary metadata/chữ ký; playback theo hành vi đã chọn ở mục 5.2, cơ chế stream/Range phải kiểm chứng. |
| Webhooks | POST /webhooks/clerk | Raw body/chữ ký webhook, không dùng token học sinh; identity events ở mục 3.3, Clerk gửi email hiện tại theo 8A. |

- DTO dùng class-validator/class-transformer và ValidationPipe; whitelist, reject trường ngoài DTO, chuyển kiểu rõ ràng. IDs/date/enum/required fields được kiểm tra; ownership kiểm tra ở service/guard.
- Success dùng data và meta khi phân trang. Error dùng error gồm code/message/fields nếu có, cùng requestId; không đưa stack trace/secrets vào response.
- Quy ước status: 400 dữ liệu sai, 401 chưa xác thực, 403 không đủ quyền, 404 không có tài nguyên được phép thấy, 409 xung đột, 429 rate limit; lỗi dịch vụ có mã retryable rõ.
- List mặc định 20, tối đa 100 mục; sort có tie-breaker ổn định. Thời điểm trao đổi là ISO-8601 UTC, ngày streak dùng localDate Việt Nam.
- Start/answer/complete có operation key và request fingerprint: cùng key/cùng payload trả kết quả cũ; cùng key/khác payload trả conflict. Lượt luyện mới dùng key mới, không hạn chế quyền luyện lại nhận XP.

## 3. Clerk giữa Next.js và NestJS

### 3.1. Đăng nhập và request

1. Cấu hình email/username + mật khẩu và Google; kiểm thử signup, recovery và liên kết giữ cùng hồ sơ. OTP login vẫn hoãn; email xác minh/khôi phục không phải bật thêm phương thức OTP đăng nhập. [Clerk — Sign-up/sign-in options](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options).
2. Next.js dùng Clerk SDK. Browser gọi API khác origin phải lấy session token bằng getToken() và gửi Authorization: Bearer; không giả định cookie frontend tự đến domain Render. [Clerk — Authenticated requests](https://clerk.com/docs/guides/development/making-requests).
3. NestJS dùng Clerk Backend SDK trong guard. Ưu tiên authenticateRequest() khi adapter/request tương thích; nếu dùng verifyToken(), kiểm tra chữ ký, thời hạn/issuer và authorizedParties theo môi trường, không chỉ decode JWT. [Clerk — authenticateRequest](https://clerk.com/docs/reference/backend/authenticate-request), [verifyToken](https://clerk.com/docs/reference/backend/verify-token).
4. CORS cho origin frontend/local/preview được cấu hình rõ, Authorization và methods cần dùng. CORS không thay kiểm tra quyền. [NestJS — CORS](https://docs.nestjs.com/security/cors).
5. Role giáo viên, membership và ownership do NestJS kiểm tra từ dữ liệu ứng dụng. Không nhận userId/role trong body làm quyền; không tự cấp giáo viên cho người đăng ký đầu tiên.

SDK versions đã có ở mục 2.1, preview policy theo 9A. Origins, issuer/keys và URL service thực tế được điền theo environment khi cấu hình.

### 3.2. Hồ sơ và đồng bộ

- Clerk quản lý password/external identities; Atlas lưu hồ sơ ứng dụng với clerkUserId duy nhất, display name, locale và quyền nghiệp vụ. Không sao chép password hoặc gộp bằng tên/ảnh.
- Dùng account linking có xác minh của Clerk, test email đã/chưa xác minh và Google email khác. [Clerk — Account linking](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/account-linking).
- Webhook xác minh chữ ký và xử lý lặp an toàn. Vì có độ trễ, request đầu sau signup cần tạo/đọc hồ sơ từ danh tính đã xác minh, không phụ thuộc tuyệt đối vào webhook đã đến. Đồng bộ thông tin hiển thị không ghi đè role nội bộ. [Clerk — Sync data with webhooks](https://clerk.com/docs/guides/development/webhooks/syncing).

### 3.3. Clerk identity webhooks — thiết kế dự kiến

- Subscribe `user.created`, `user.updated`, `user.deleted` cho đồng bộ danh tính. Email custom delivery chưa subscribe trong giai đoạn 8A; không dùng webhook email làm luồng đồng bộ user. [Clerk — Identity events](https://clerk.com/docs/guides/development/webhooks/syncing).
- Endpoint NestJS nhận raw body và headers, xác minh bằng `verifyWebhook` của Clerk Backend SDK với signing secret riêng theo môi trường; adapter sang dạng request SDK yêu cầu sẽ kiểm thử. Endpoint không yêu cầu session học sinh nhưng bắt buộc kiểm tra chữ ký webhook. [Clerk — verifyWebhook](https://clerk.com/docs/reference/backend/verify-webhook).
- Dùng delivery/message ID đã xác minh làm idempotency key cho receipt, không dùng `evt.data.id` của user để chống trùng mọi event. Cập nhật hồ sơ và receipt cùng transaction; delivery lặp đã xử lý trả thành công, lỗi tạm thời trả lỗi để provider retry. Không trả thành công trước khi ghi nhận bền vững. [Clerk — Webhook retries](https://clerk.com/docs/guides/development/webhooks/syncing).
- `user.updated` chỉ cập nhật trường danh tính được dùng; không ghi đè role/membership/XP. Kiểm tra event cũ/out-of-order; deletion vô hiệu hóa danh tính và giữ tombstone để event cũ không tạo lại quyền. Chính sách xóa dữ liệu học độc lập, không tự xóa ledger/lịch sử theo event identity.
- Kiểm thử chữ ký sai, event lặp, thứ tự đảo, lỗi DB, provider retry khi Render cold start và fallback hồ sơ ở lần đăng nhập đầu. Đây là chi tiết kỹ thuật dự kiến, chưa cấu hình webhook thật.

## 4. MongoDB Atlas và tính nhất quán

Đã chọn Mongoose qua @nestjs/mongoose theo 3A. Schema/repository là phần triển khai của plan. [NestJS — MongoDB](https://docs.nestjs.com/techniques/mongodb).

| Collection logic | Dữ liệu/ràng buộc dự kiến |
| --- | --- |
| users | clerkUserId unique, role, locale và hồ sơ. Username/password thuộc Clerk. |
| classes / memberships | Mã lớp, trạng thái và lịch sử duyệt; unique (userId, classId). |
| lessonVersions / activities | Nội dung/quyền, audio, câu/cặp ghép, lời giải; version được lượt làm tham chiếu. |
| mediaAssets | asset_id/public_id, resource_type, delivery type, metadata, ownership và liên kết bài; URL đơn lẻ không chứng minh quyền. |
| practiceAttempts | Chủ sở hữu, activity/version, câu trả lời đầu tiên, tiến trình, điểm/trạng thái/thời điểm; ID giữ nguyên khi retry. |
| xpEvents | Unique (userId, attemptId, eventType); mỗi lượt hoàn thành thật nhận 10 XP, không giới hạn lượt mới. |
| dailyActivities | Unique (userId, localDate); nhiều lượt cùng ngày không tăng nhiều ngày streak. |
| streakProtections | Unique (userId, weekStartLocalDate); một ngày bảo vệ/tuần. |
| webhookReceipts / mailJobs | Event/message key chống xử lý/gửi trùng, trạng thái và retry bền vững; không log mã xác minh/token. |

Luồng hoàn thành: kiểm tra ownership + đủ câu → chấm từ đáp án/version tin cậy → ghi completed, XP event và hoạt động ngày trong transaction → trả kết quả. Tổng XP chỉ tăng khi có event mới; request lặp trả kết quả cũ.

MongoDB hỗ trợ transaction nhiều document trên replica set. Kiểm chứng session/transaction trên cluster thực tế và local replica set, cùng unique indexes cho race condition; local standalone không đủ để test transaction. [MongoDB — Replica set transactions](https://www.mongodb.com/docs/manual/replication/).

Ngày/tuần theo Asia/Ho_Chi_Minh từ thời điểm backend ghi thành công. Đề xuất tính lại khoảng ngày bỏ lỡ khi đọc progress/hoàn thành lượt theo BR-03, không phụ thuộc cron lúc 00:00 trên backend có thể ngủ.

Collections/indexes là thiết kế dự kiến, chưa tạo schema/migration hoặc kiểm thử dữ liệu.

### 4.1. Schema/indexes cụ thể dự kiến

Từ BR đã khóa, thiết kế các indexes sau; tên collection có thể chuẩn hóa khi scaffold, ràng buộc nghiệp vụ giữ nguyên:

| Collection | Fields/indexes trọng yếu |
| --- | --- |
| users | _id, clerkUserId, role, locale; unique clerkUserId. Không lưu password. |
| classes | _id, teacherId, code, name, status; unique code. |
| memberships | userId, classId, status, statusHistory; unique (userId, classId), query index (classId, status). |
| lessonVersions | lessonId, version, status, visibility, allowedClassIds, nội dung; unique (lessonId, version), index (status, lessonId). Version có lượt làm không sửa âm thầm. |
| activities | lessonVersionId, type, units/answers/explanations; index lessonVersionId. Đáp án chỉ backend dùng để chấm, trả feedback theo thời điểm cho phép. |
| practiceAttempts | userId, activityId, version, creationKey, status, score, timestamps; unique (userId, creationKey), index (userId, createdAt, _id) cho lịch sử. |
| practiceAnswers | attemptId, unitId, firstAnswer, isCorrect, acceptedAt; unique (attemptId, unitId). Đây là nơi lưu lựa chọn đầu tiên, tránh overwrite khi retry. |
| xpEvents | userId, attemptId, eventType, amount=10, createdAt; unique (userId, attemptId, eventType). |
| dailyActivities | userId, localDate, firstCompletedAt; unique (userId, localDate). |
| streakProtections | userId, weekStartLocalDate, protectedDate; unique (userId, weekStartLocalDate). |
| mediaAssets | assetId, publicId, resourceType, deliveryType, ownerId, lessonVersionId, status; unique partial assetId khi có giá trị sau xác nhận, index (ownerId, status). |
| webhookReceipts / mailJobs | provider, eventId/messageKey, payloadHash, trạng thái/thời điểm; unique (provider, eventId) cho receipt, unique (provider, messageKey) cho mail job. Retention/TTL chỉ chốt sau chính sách retry/backup. |

Không dựa riêng vào Mongoose validation để chống trùng; tạo và xác nhận unique indexes thực tế. Completion transaction cùng các indexes bảo vệ điểm/XP/ngày hoạt động trước request đồng thời. Không tự đặt TTL xóa lịch sử học/XP khi chưa có chính sách lưu trữ được chọn.

## 5. Cloudinary cho audio

- Audio dùng resource_type video; NestJS cấp quyền/chữ ký upload và xác nhận metadata trước khi gắn vào bài. [Cloudinary — Upload API](https://cloudinary.com/documentation/image_upload_api_reference).
- Signed upload không bảo vệ delivery. Audio riêng cần delivery type bảo vệ bản gốc/derived; authenticated là hướng cần kiểm thử. [Cloudinary — Media access control](https://cloudinary.com/documentation/control_access_to_media).
- Signed delivery URL thông thường không tự hết hạn. Thử private_download_url với expires_at hoặc luồng phát kiểm tra quyền; đánh giá seek/range, expiry, thu hồi membership và bandwidth trước khi chốt. Tài liệu lưu ý bandwidth cao hơn cho download URL và một số token/cookie access cần gói cao hơn. [Cloudinary — Access and expiry](https://cloudinary.com/documentation/control_access_to_media).
- Atlas lưu IDs/metadata, Cloudinary lưu file; không dùng filesystem Render làm lưu trữ bền vững. Định dạng/giới hạn và hành vi quyền nghe đã chọn ở mục 5.1/5.2; cơ chế delivery và cách dọn file chưa liên kết cần kiểm chứng trước ticket media.

### 5.1. Audio bài học — đã chọn 10A/11A

| Nội dung | Quyết định |
| --- | --- |
| Định dạng đầu vào | MP3, M4A, WAV do giáo viên tải lên. |
| Bản phát | MP3; tạo trước bản chuyển đổi nếu đầu vào cần chuyển định dạng. |
| Kích thước tối đa | 20 MB/file; kiểm tra theo 20.000.000 bytes. |
| Thời lượng tối đa | 5 phút/file, tương đương 300 giây. File phải đáp ứng cả size và duration. |

Cloudinary hỗ trợ các định dạng trên và chuyển định dạng audio. Bản phát của asset authenticated cần tạo trước bằng eager transformation, không dựa vào chuyển đổi tùy ý lúc nghe. [Cloudinary — Audio formats and conversion](https://cloudinary.com/documentation/audio_transformations), [Authenticated assets](https://cloudinary.com/documentation/control_access_to_media).

MIME allowlist dự kiến: MP3 `audio/mpeg`; M4A `audio/mp4`/`audio/x-m4a`; WAV `audio/wav`/`audio/x-wav`/`audio/wave`/`audio/vnd.wave`. Không chỉ tin extension hoặc Content-Type do browser gửi: xác nhận định dạng/codec, audio-only, bytes và duration từ file/metadata đáng tin cậy trước khi gắn vào bài. Kiểm thử biến thể MIME trên browser được hỗ trợ; từ chối file video, sai định dạng hoặc vượt giới hạn với thông báo rõ.

Backend chỉ cấp upload cho giáo viên có quyền; xác nhận asset đúng chủ thể/upload đã cấp và giữ trạng thái chưa sẵn sàng đến khi validation/chuyển đổi thành công. Bài chưa được publish nếu audio bắt buộc không sẵn sàng. Bảo vệ cả file gốc và bản MP3 của bài riêng; không dùng URL MP3 công khai để né giới hạn gói. Đây là thiết kế, chưa upload/chuyển đổi/phát file thật.

### 5.2. Quyền nghe, điều khiển và thu hồi — đã chọn 12A/13A/14A

| Nội dung | Hành vi đã chọn |
| --- | --- |
| Thời hạn cấp quyền | 5 phút, tương đương 300 giây cho mỗi lần cấp quyền nghe audio riêng. |
| Gia hạn | Khi cần tiếp tục phát/tua sau khi quyền hết hạn, kiểm tra lại danh tính và quyền lớp rồi tự gia hạn nếu còn quyền; giữ vị trí nghe. |
| Điều khiển | Phát/tạm dừng, nghe lại và tua đến vị trí bất kỳ. |
| Thu hồi | Sau khi membership bị thu hồi/rời lớp, chặn yêu cầu lấy thêm audio. Không chờ đủ 5 phút mới áp dụng việc mất quyền. |
| Dữ liệu đã nhận | Byte đã tải/buffer trên thiết bị không thể thu hồi; việc thu hồi kiểm soát truy cập tiếp theo. |

Thời hạn 300 giây là quyền truy cập tạm thời, không giới hạn tổng thời gian học hoặc số lần nghe. Học sinh còn quyền được tiếp tục nghe qua gia hạn; đã mất quyền thì nhận thông báo rõ và không được cấp lại quyền.

Một URL Cloudinary trực tiếp còn hiệu lực đến hết TTL không tự đáp ứng 14A. **Kết quả kiểm chứng P0-05 ([private-audio-spike.md](./validation/private-audio-spike.md)) đã xác nhận:**
- Cơ chế **Backend Streaming Proxy** (`GET /api/v1/media/:assetId/stream?grantTicket=...`) là cơ chế bắt buộc được lựa chọn cho audio bài học riêng tư nhằm đảm bảo tuân thủ nghiêm ngặt 14A và BR-04. Tại mỗi yêu cầu lấy chunk audio / HTTP Range, NestJS kiểm tra trực tiếp trạng thái thành viên lớp trong MongoDB Atlas; nếu thành viên đã bị thu hồi (`status: revoked`), request bị chặn ngay lập tức với HTTP 403 Forbidden dù vé nghe 300 giây còn hạn.
- Cơ chế Cloudinary Direct Signed URL bị loại bỏ đối với audio riêng tư do CDN Cloudinary không đồng bộ với database nội bộ, dẫn đến việc URL signed tiếp tục phát được cho đến khi hết TTL 300s (vi phạm BR-04).
- Phân phối byte-range (`Range: bytes=start-end`, HTTP 206 Partial Content) đã được kiểm chứng tương thích trên cả trình duyệt máy tính (Chrome) và thiết bị di động (Safari/iPhone iOS WebKit). Quyền tạm thời 300 giây và gia hạn giữ nguyên vị trí tua hoạt động ổn định.

## 6. Resend và email Clerk

Đã chọn **8A**: trong development/preview, Clerk gửi email xác minh và recovery, giữ Delivered by Clerk. Resend dùng để thử tích hợp đến email của chủ tài khoản; chưa chuyển email auth sang Resend hoặc gửi đến học sinh qua sandbox.

Khi có domain gửi mail đã xác minh, chuẩn bị và kiểm thử đường gửi Resend trước khi tắt Delivered by Clerk theo template. Hướng custom delivery sau đó là nhận email webhook đã xác minh ở NestJS rồi gửi qua Resend; không tự tạo mã/reset token thay Clerk. Các trang tài liệu hiện dùng tên email.created/emails.created khác nhau; xác nhận event name/payload trong Dashboard/SDK trước code custom delivery. [Clerk — Template delivery](https://clerk.com/docs/guides/customizing-clerk/email-sms-templates), [Clerk — Email deliverability](https://clerk.com/docs/guides/development/troubleshooting/email-deliverability).

- Xác minh domain/from; test thư đến hộp thư thật, không chỉ API success. [Resend — Send Email](https://resend.com/docs/api-reference/emails/send-email).
- Ghi receipt/job bền vững, chống trùng theo event/message key và retry có kiểm soát; tránh gửi cả từ Clerk lẫn Resend.
- Kiểm tra webhook khi Render cold start, quota, link/mã hết hạn và recovery lỗi. Chỉ tắt Clerk delivery sau khi đường thay thế được kiểm chứng.
- Không thêm newsletter, nhắc streak hoặc marketing vào V1; OTP login vẫn hoãn.

## 7. Hosting và ngân sách

Vercel deploy frontend, Render Web Service deploy NestJS. Chọn runtime/build/start, health check, API URL, CORS origins và Atlas network access theo môi trường trước deploy. Secrets theo đúng service, không đưa vào client bundle.

| Dịch vụ | Điểm đã kiểm tra ngày 2026-09-29 | Hệ quả |
| --- | --- | --- |
| Render Free | Ngủ sau 15 phút không có traffic, bật lại khoảng một phút; Render không khuyến nghị Free cho production. | Phân biệt preview/vận hành thật; test loading/timeout/retry và token refresh khi chờ lâu. [Render — Free](https://render.com/docs/free). |
| Vercel Hobby | Dành cho personal/non-commercial. | Miễn phí học sinh chưa đủ xác nhận hoạt động dạy học đáp ứng gói này; xác định đúng tier. [Vercel — Hobby](https://vercel.com/docs/plans/hobby). |
| Atlas Free | Storage 512 MB; không backup tích hợp. | Theo dõi lịch sử/ledger, chuẩn bị mongodump/mongorestore và test restore; không hạn chế XP trái BR-02. [Atlas — Cluster comparison](https://www.mongodb.com/docs/atlas/manage-clusters/), [Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/). |
| Resend Free | 3.000 email/tháng, 100/ngày. | Signup/recovery/gửi lại cùng dùng quota; không hứa 200 học sinh nhận thư cùng ngày. [Resend — Pricing](https://resend.com/pricing). |

Kiểm tra hạn mức Clerk/Cloudinary và media access trên tài khoản/gói thực tế. Ngân sách đã chọn là 0 USD/tháng; gói miễn phí là hướng lựa chọn, chưa xác nhận đủ điều kiện/hạn mức cho production. Không mua gói, bật overage hoặc chuyển sang tài nguyên trả phí theo các lựa chọn này. Chưa có deployment hoặc chi phí thực đo.

### 7.1. Lựa chọn 4A, 5A và câu 6

| Nội dung | Quyết định người dùng | Chi tiết triển khai dự kiến |
| --- | --- | --- |
| Ngân sách 4A | 0 USD/tháng; chấp nhận quota và cold start của gói miễn phí. | Ưu tiên free tier, theo dõi quota; vượt giới hạn cần điều chỉnh riêng, không tự phát sinh phí. |
| Region 5A | Học sinh ở Việt Nam/Đông Nam Á; ưu tiên Singapore. | Render Web Service Singapore; Atlas ưu tiên AWS Singapore, chọn Free nếu có trong tài khoản khi tạo. Không tự đổi sang tier trả phí để đạt region. |
| Domain câu 6 | Chưa cần custom domain; frontend dùng domain mặc định Vercel, backend dùng domain mặc định Render. | Dạng `<frontend-project>.vercel.app` và `<backend-service>.onrender.com` là placeholder, chưa phải URL đã tạo. |

Render có region Singapore; Atlas có AWS Singapore trong danh sách region. Việc chọn Free phải được xác nhận ở bước tạo cluster. [Render — Regions](https://render.com/docs/regions), [Atlas — AWS regions](https://www.mongodb.com/docs/atlas/reference/amazon-aws/).

Hướng tier: Render Free, Atlas Free và gói miễn phí của các dịch vụ tích hợp; Vercel Hobby chỉ dùng khi đáp ứng điều kiện gói. Đây là kế hoạch trong ngân sách, chưa là xác nhận tài khoản hoặc triển khai production.

### 7.2. Domain mặc định và điều kiện Clerk/Resend

- **Clerk:** production cần domain sở hữu, không hỗ trợ `*.vercel.app` cho production. Domain mặc định dùng được với development keys cho preview. [Clerk — Deploy to Vercel](https://clerk.com/docs/guides/development/deployment/vercel).
- **Clerk development:** tối đa 100 users; tài liệu nêu dữ liệu user không chuyển giữa instances. Chỉ dự kiến dùng tài khoản/dữ liệu thử nghiệm; không mặc định coi là môi trường vận hành cho 51–200 học sinh. [Clerk — Environments](https://clerk.com/docs/guides/development/managing-environments).
- **Resend:** `resend.dev` chỉ gửi thử đến email gắn với tài khoản Resend. Gửi đến học sinh cần domain gửi mail sở hữu và đã xác minh. Domain gửi mail có thể khác domain website; câu 6 chưa cho biết có sẵn domain gửi mail hay không. [Resend — Testing domain restriction](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), [Verified domains](https://resend.com/docs/dashboard/domains/introduction).

Đã chọn **7A**: domain mặc định phục vụ development/preview hiện tại; xử lý domain riêng và Clerk production trước khi mở chính thức cho học sinh. Tài khoản thử nghiệm không là tài khoản học sinh production; chuẩn bị quy trình tạo tài khoản production và dữ liệu riêng khi chuyển môi trường. Mục tiêu 51–200 học sinh trong PRD được giữ nguyên.

Đã chọn **8A**: Clerk gửi email xác minh/recovery trong giai đoạn này; Resend thử tích hợp và chuyển sang gửi auth khi có domain gửi mail đã xác minh, sau khi kiểm thử. Chưa mua domain hoặc cấu hình dịch vụ.

### 7.3. Origins và credentials dự kiến

- Đã chọn **20B**: người dùng xác nhận có tài khoản GitHub, Vercel, Render, MongoDB Atlas, Clerk, Cloudinary và Resend. Đây là trạng thái do người dùng cung cấp; chưa kiểm tra project, quyền quản trị, tier, quota hoặc credentials trong tài khoản.
- Đã chọn **9A**: local + một môi trường thử nghiệm online ổn định, không tạo môi trường frontend có login riêng cho từng pull request trong kế hoạch hiện tại. Production có dữ liệu/keys riêng khi mở chính thức.
- Dùng origin local và URL frontend online thực tế trong CORS allowlist và Clerk `authorizedParties`; không cho phép toàn bộ `*.vercel.app`. URL/ports cụ thể được điền khi cấu hình, chưa có deployment để xác nhận.
- Local, preview và production có cấu hình riêng. Production dùng dữ liệu/keys riêng; không dùng tài khoản thử nghiệm development làm tài khoản học sinh production.
- Chưa tạo URL, project hoặc credentials. Khi cấu hình, secrets backend gồm Atlas URI, Clerk secret/webhook signing secret, Cloudinary API secret và Resend API key; chỉ publishable key Clerk và API base URL được đưa vào frontend theo nhu cầu.
- Chỉ cần ghi trạng thái cấu hình và tên biến vào tài liệu; không yêu cầu người dùng gửi giá trị secrets qua chat, không commit secrets.

### 7.4. Backup, tải và thiết bị — đã chọn 15A/16A/17A

Atlas Free không có backup tích hợp; giải pháp BSON EJSON serialization + gzip + AES-256-GCM encryption + GitHub Actions runner/artifact retention 7 bản đã được **kiểm chứng thực tế thành công trong P0-06 ([backup-restore-spike.md](./validation/backup-restore-spike.md))**. [Atlas — Backup and restore](https://www.mongodb.com/docs/atlas/backup-restore-cluster/).

| Nội dung | Quyết định |
| --- | --- |
| Lịch backup | Hằng ngày, giữ 7 bản gần nhất đã tạo thành công. |
| Restore drill | Trước khi dùng chính thức và mỗi tháng; restore vào môi trường riêng. |
| Mục tiêu RPO | Mất tối đa 24 giờ dữ liệu khi cần phục hồi; theo dõi thời điểm backup thành công gần nhất. |
| Mục tiêu RTO | Khôi phục trong 4 giờ; đo trong restore drill trước khi kết luận đạt. |
| Tải đồng thời | 30 học sinh đang sử dụng ứng dụng; giữ nguyên quy mô tổng tài khoản PRD. |
| Browser/device | Chrome/Edge máy tính, Chrome Android và Safari iPhone; hai phiên bản chính gần nhất tại thời điểm QA. |

Thiết kế backup phải phân biệt dữ liệu Atlas với file audio Cloudinary và danh tính Clerk. Dump Atlas chỉ khôi phục metadata/tham chiếu media, không tự khôi phục file hoặc danh tính đã mất ở dịch vụ khác. Cần giữ nguồn audio phù hợp, kiểm thử tính nhất quán khi đang có lượt luyện/XP và restore vào môi trường riêng trước khi dùng chính thức. Không coi việc tạo được file dump là đã khôi phục thành công.

Tải 30 người là mục tiêu QA, không phải hạn chế đăng ký hoặc kết luận free tier đã chịu được tải. Kịch bản dự kiến: 30 session học sinh cùng đọc bài, phát/tua audio, trả lời và hoàn thành lượt luyện; có burst nộp bài và retry/race để xác nhận điểm/XP không trùng. Đo backend đang chạy và cold start riêng; ghi dataset, request rate, thời lượng và lỗi thực tế khi kiểm thử.

Ma trận browser/device cần ghi phiên bản, OS, viewport và thiết bị/emulation thực đã dùng trong báo cáo QA. Kiểm tra login Google/email/username, recovery, font Việt/Anh/Hanzi/pinyin, editor giáo viên, playback/seek/expiry, form và game bằng chạm/bàn phím. Bao phủ màn hình điện thoại hẹp từ 360 px và desktop từ 1280 px; không dùng emulation để khẳng định đã kiểm thử audio/auth trên iPhone thật.

RPO/RTO là mục tiêu vận hành, chưa phải SLA hoặc kết quả đã đo. Backup mã hóa và nằm ngoài filesystem tạm Render; thiếu bản sao mới trong 24 giờ hoặc không restore được thì chưa đáp ứng mục tiêu, không báo backup thành công chỉ vì workflow chạy.

### 7.5. Hiệu năng và runner/storage backup — đã chọn 18A/19A

- Đã chọn **18A**: nội dung chính LCP ≤ 2,5 giây ở p75; phản hồi chấm/lưu ≤ 1,5 giây và bắt đầu audio ≤ 2 giây ở p95, dưới tải 30 người, mạng 4G ổn định và backend đã chạy. UI hướng tới INP ≤ 200 ms, CLS ≤ 0,1. LCP/INP/CLS tham khảo ngưỡng Web Vitals; API/audio là mục tiêu riêng của dự án. [Google — Web Vitals](https://web.dev/articles/vitals).
- Trước QA cố định cấu hình đo, device/network và dataset. Lab/đo trước phát hành không thay thế số liệu người dùng thật; báo cáo rõ phân vị và số mẫu.
- Cold start Render đo riêng từ request đầu đến khi học/lưu/nghe thực hiện được. UI hiển thị đang kết nối, lỗi/timeout và retry rõ; không báo đã lưu hoặc cộng XP khi backend chưa ghi nhận. Không loại mẫu chậm khỏi báo cáo để tuyên bố đạt mục tiêu chung.
- Đã chọn **19A**: GitHub Actions trong repository private chạy backup online, lưu dump mã hóa dưới dạng artifact và giữ 7 bản thành công. GitHub Free có quota artifact 500 MB và 2.000 phút/tháng, chia sẻ với các workflows. [GitHub — Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
- **Kết quả kiểm chứng P0-06 ([backup-restore-spike.md](./validation/backup-restore-spike.md)):**
  - Đã xây dựng và kiểm chứng workflow [`.github/workflows/backup.yml`](../.github/workflows/backup.yml) và CLI tools [`.tools/backup.mjs`](../.tools/backup.mjs), [`.tools/restore.mjs`](../.tools/restore.mjs).
  - Áp dụng BSON EJSON serialization (giữ 100% ObjectId/Date bản địa) + nén zlib gzip (giảm 82.8% dung lượng) + mã hóa đối xứng AES-256-GCM (khóa 256-bit độc lập, IV 96-bit, AuthTag 128-bit) + băm toàn vẹn SHA-256 Checksum.
  - Quản lý retention FIFO giữ chính xác 7 bản mới nhất trên đĩa/artifact store; bản cũ nhất bị tự động dọn dẹp khi tạo bản thứ 8.
  - Dung lượng mẫu P0-06: 1 bản = 3.138 bytes (~3.06 KB); 7 bản = 21.966 bytes (~21.45 KB). Đây là dataset spike, không chứng minh dung lượng hoặc ngân sách bền vững cho dữ liệu thật; quota/tier/phút runner phải kiểm tra tại thời điểm vận hành.
  - Thời gian khôi phục thực tế (RTO) đo được trong restore drill: **4.396 ms (~4.4 giây)**, vượt xa mục tiêu RTO ≤ 4 giờ.
  - Lịch cron hằng ngày lúc 18:00 UTC (01:00 AM UTC+7) là cấu hình, không tự chứng minh RPO 24 giờ. Phải đo tuổi bản sao thành công và xử lý runner trễ/lỗi; `workflow_dispatch` hỗ trợ chạy bù với quyền phù hợp.
  - Khóa khôi phục `BACKUP_ENCRYPTION_KEY` là secret độc lập, tách rời hoàn toàn khỏi artifact và không lưu trong Git/logs.
  - Tuyên bố ranh giới: Bản dump MongoDB Atlas chỉ khôi phục cấu trúc và metadata của database, không tự động backup audio nhị phân trên Cloudinary hay danh tính người dùng do Clerk quản lý.

### 7.6. Quota dịch vụ và xử lý giới hạn

Đối chiếu backup V2: [V2-P3-03](./validation/V2-P3-03-progress.md) đã xác minh backup mã hóa/retention 7 artifact và restore **preview `kazhen_dev`**: 20 collections, 274 records, 61 indexes; RTO 24.140 ms (24,140 giây), RPO đo 62.975 ms (62,975 giây) trong drill. Đây không phải production DR, không chứa binary Cloudinary hoặc identity Clerk. [Review P3-04](./validation/V2-P3-04-progress.md) lưu thời điểm quan sát retention; tính tuổi từ dữ liệu cũ không chứng minh artifact còn tải được hôm nay.

Các thông số công khai dưới đây được kiểm tra ngày 2026-09-29; cần đối chiếu với dashboard tài khoản khi cấu hình.

| Dịch vụ | Baseline công khai | Cách áp dụng |
| --- | --- | --- |
| Clerk Hobby | 50.000 monthly retained users/app; khác với giới hạn 100 users của development instance. | Giai đoạn hiện tại vẫn dùng giới hạn development; không bật tính năng trả phí chỉ vì dùng thử được trong development. [Clerk — Pricing](https://clerk.com/pricing). |
| Clerk Backend API | General limit: development 100 requests/10 giây; production 1.000 requests/10 giây; có giới hạn riêng theo endpoint. | Xác minh session bằng SDK/JWKS phù hợp; tránh gọi API lấy user cho mỗi câu trả lời hoặc request audio. Khi 429, tôn trọng Retry-After và retry có giới hạn. [Clerk — Rate limits](https://clerk.com/docs/guides/how-clerk-works/system-limits). |
| Cloudinary Free Image/Video APIs | 25 monthly credits. | Đo chi phí storage, chuyển đổi và delivery thực tế; không hiểu 25 credits là 25 GB cho từng loại riêng. Không mặc định token/cookie access premium thuộc Free. [Cloudinary — Pricing](https://cloudinary.com/pricing). |
| Resend Free | 3.000 email/tháng, 100/ngày theo mục 7. | Giai đoạn 8A email auth do Clerk gửi, không dùng quota Resend; thử Resend đến địa chỉ được sandbox cho phép. |
| GitHub Actions | 500 MB artifact và 2.000 phút/tháng trên GitHub Free theo mục 7.5. | Kiểm tra tổng usage của tài khoản, không chỉ riêng backup của dự án. |

Ngân sách vẫn 0 USD/tháng. Khi chạm quota, trả lỗi có thể hiểu/thử lại theo tình trạng thực; không báo upload, gửi mail hoặc lưu kết quả thành công giả. Không tự bật billing/overage, không xóa lịch sử học hoặc giảm retention để che giới hạn. Kiểm tra usage trước các đợt QA tải/restore; log chỉ mã lỗi, request ID và thông tin chẩn đoán cần thiết, không lưu token/mã xác minh.

## 8. Thứ tự triển khai V1 B

Thứ tự phụ thuộc dưới đây chưa là Kanban hoặc implementation.

Danh sách Phase và ticket cụ thể được lập tại [kanban.md](./kanban.md), bắt đầu từ Phase 0. Đây là danh sách công việc; thực hiện từng ticket được giao theo dependency và exit gate.

| Bước | Công việc | Điều kiện đi tiếp |
| --- | --- | --- |
| 0 | Versions/runtime/repo, môi trường và tier/domain; media delivery, Clerk delivery hiện tại và ma trận kiểm thử. | Tích hợp phù hợp development/preview đã chọn; xác định điều kiện production và domain gửi mail trước vận hành chính thức. |
| 1 | Khung Next.js/NestJS, API contract, Clerk login/link/recovery, token guard, hồ sơ và CORS. | Email/username + password/Google đọc cùng hồ sơ; thiếu/sai/hết hạn token bị từ chối. |
| 2 | Class/membership, lesson editor/version, Cloudinary upload/playback và quyền public/class. | Giáo viên xuất bản bài thật; đúng thành viên đọc/nghe; audio riêng không công khai. |
| 3 | Objective practice + match game, đáp án đầu tiên, feedback/kết quả và resume. | Điểm đúng BR-01; reload giữ kết quả đã lưu. |
| 4 | XP ledger, hoạt động ngày và streak/protection, transactions/indexes. | Lượt mới nhận 10 XP, retry/race không trùng; ngày/tuần Việt Nam đúng. |
| 5 | QA end-to-end Vercel/Render với dữ liệu/media/email thật; quota, cold start, restore và tải. | AC-01 → AC-06, AC-09/10 đạt với bằng chứng/giới hạn rõ; AC-07/08 sau V1. |

## 9. Tiến độ chốt thiết kế chi tiết

Ngày 2026-09-29, người dùng chọn 1A–5A, xác nhận câu 6, chọn 7A–19A và 20B. Câu trả lời mới nhất “A A B” tương ứng 18A/19A/20B:

| Câu | Quyết định | Trạng thái |
| --- | --- | --- |
| 1A | Node.js 24 LTS; stable tương thích, exact pins và lockfile; không beta/tự nâng major. | **Đã kiểm chứng (P0-02)**; runtime Node 24.21.0 LTS, pnpm 12.6.0, build và typecheck pass. |
| 2A | pnpm workspace, apps/web + apps/api, chung lockfile. | **Đã kiểm chứng (P0-02)**; pnpm workspace, frozen lockfile chung SHA-256 xác minh. |
| 3A | REST /api/v1, OpenAPI/Swagger, DTO validation, Mongoose. | **Đã kiểm chứng (P0-02, P0-04, P0-06)**; Mongoose schemas, unique indexes, transactions hoạt động. |
| 4A | Ngân sách 0 USD/tháng, ưu tiên free tier, chấp nhận quota/cold start. | **Đã kiểm chứng (P0-03)**; 7 dịch vụ hoạt động trong gói miễn phí, budget 0 USD/tháng. |
| 5A | Ưu tiên Singapore cho backend/database, phục vụ Việt Nam/Đông Nam Á. | **Đã kiểm chứng (P0-03)**; MongoDB Atlas 3-node replica set đặt tại AWS Singapore (ap-southeast-1). |
| 6 | Chưa dùng custom domain; frontend Vercel mặc định, backend Render mặc định. | Đã chọn cho development/preview theo 7A; local port 3000/3001 đã cấu hình. |
| 7A | Phát triển/thử nghiệm trước trên domain mặc định; xử lý domain riêng trước khi mở chính thức cho học sinh. | Đã chọn; development/preview chạy trên domain mặc định; domain production ở Phase 6. |
| 8A | Clerk gửi email auth trước; Resend thử tích hợp, chuyển khi có domain gửi mail đã xác minh. | **Đã kiểm chứng (P0-03)**; Clerk delivery hoạt động, Resend API key gửi thử hộp thư sandbox đạt. |
| 9A | Local + một bản thử nghiệm online ổn định; production tách dữ liệu/keys khi mở chính thức. | Đã chọn; local và preview dùng chung dữ liệu test, production tách dữ liệu/keys ở Phase 6. |
| 10A | Audio đầu vào MP3/M4A/WAV, tạo bản MP3 để phát. | **Đã kiểm chứng (P0-05)**; Cloudinary authenticated asset + eager MP3 transformation đạt. |
| 11A | Mỗi file audio bài học tối đa 20 MB và 5 phút. | **Đã kiểm chứng (P0-05)**; chặn file >20 MB (20.000.001 bytes), chặn video/text MIME. |
| 12A | Quyền nghe audio riêng cấp trong 5 phút, tự gia hạn sau khi kiểm tra lại quyền và giữ vị trí nghe. | **Đã kiểm chứng (P0-05)**; cấp vé nghe 300 giây, gia hạn duy trì vị trí nghe trên player đạt. |
| 13A | Phát/tạm dừng, nghe lại và tua tùy ý. | **Đã kiểm chứng (P0-05)**; HTTP Range trả 206 Partial Content, seek hoạt động trên Chrome và Safari iOS. |
| 14A | Chặn yêu cầu lấy thêm audio ngay sau thu hồi quyền; phần đã tải/buffer không thể thu hồi. | **Đã kiểm chứng (P0-05)**; Backend Streaming Proxy chặn tức thì HTTP 403 Forbidden khi bị revoked. |
| 15A | Backup hằng ngày, giữ 7 bản; restore drill trước vận hành chính thức và mỗi tháng; RPO 24 giờ, RTO 4 giờ. | **Đã kiểm chứng (P0-06)**; BSON EJSON + gzip + AES-256-GCM, retention 7 bản, restore drill RTO 4.4s đạt. |
| 16A | 30 học sinh sử dụng đồng thời. | Mục tiêu QA; kịch bản load test 30 session sẽ đo tại P5-03. |
| 17A | Chrome/Edge máy tính, Chrome Android và Safari iPhone; hai phiên bản chính gần nhất. | Audio range/seek đã thử trên Chrome & iOS Safari (P0-05); ma trận QA đầy đủ tại P5-02. |
| 18A | Nội dung chính ≤ 2,5 giây; chấm/lưu ≤ 1,5 giây; bắt đầu audio ≤ 2 giây theo điều kiện đo mục 7.5. | Mục tiêu hiệu năng Web Vitals; đo đạc thực tế tại P5-03. |
| 19A | GitHub Actions trong repository private, backup mã hóa lưu artifact, giữ 7 bản. | **Đã kiểm chứng (P0-06)**; workflow backup.yml + retention 7 bản chiếm 0.0042% quota 500 MB. |
| 20B | Đã có tài khoản GitHub, Vercel, Render, Atlas, Clerk, Cloudinary, Resend. | **Đã kiểm chứng (P0-03)**; xác thực credentials và connectivity thành công tới cả 7 dịch vụ. |

- Toàn bộ các câu hỏi kỹ thuật rủi ro (1A–5A, 8A, 10A–15A, 19A, 20B) đã hoàn tất kiểm chứng bằng runtime probe thực tế trong Phase 0.
- Phạm vi sản phẩm theo PRD tiếp tục LOCKED.

### 9.1. Điều kiện kiểm chứng khi triển khai

| Hạng mục | Việc cần hoàn tất | Bằng chứng yêu cầu | Trạng thái sau Phase 0 |
| --- | --- | --- | --- |
| Runtime/packages | Scaffold theo baseline, tạo lockfile và kiểm tra peer dependencies. | Install/build/smoke test thành công. | **ĐÃ KIỂM CHỨNG (P0-02)** — [runtime-baseline.md](./validation/runtime-baseline.md) |
| Project/environments | Gắn đúng tài khoản, kiểm tra tier/quota, region, quyền quản trị, URL và origins thực tế. | Project IDs và cấu hình theo local/preview; secrets được đặt đúng service. | **ĐÃ KIỂM CHỨNG (P0-03)** — [environment-manifest.md](./validation/environment-manifest.md) |
| Auth/webhooks | Cấu hình Clerk development, Google, email/username, recovery; identity events, signature và idempotency. | Login/recovery thật; webhook sai chữ ký, lặp, đảo thứ tự và retry được xử lý đúng. | **ĐÃ KIỂM CHỨNG (P0-04)** — [auth-db-spike.md](./validation/auth-db-spike.md) |
| Media riêng | Kiểm chứng upload/chuyển MP3, stream/Range, expiry/gia hạn và thu hồi theo 14A trên free tier. | File riêng không bị truy cập qua đường bỏ qua quyền; phone/desktop phát và tua được; request sau thu hồi bị từ chối. | **ĐÃ KIỂM CHỨNG (P0-05)** — [private-audio-spike.md](./validation/private-audio-spike.md) |
| Backup | Tạo workflow private, dump nhất quán, mã hóa, giữ 7 bản; kiểm tra quota, lịch chạy và khóa khôi phục. | Restore riêng thành công, dữ liệu/indexes đúng; đo RPO/RTO và dung lượng thực. | **ĐÃ KIỂM CHỨNG (P0-06)** — [backup-restore-spike.md](./validation/backup-restore-spike.md) |
| Tải và hiệu năng | QA 30 session, browser/device theo 17A và ngưỡng 18A. | Báo cáo mẫu đo, lỗi, warm/cold start và tính đúng của điểm/XP/streak. | Kế hoạch Phase 5 (P5-03). |
| Production sau preview | Domain riêng cho Clerk, instance/keys/dữ liệu production, Google credentials, điều kiện hosting; domain gửi mail và đường Resend khi chuyển delivery. | Cấu hình production và end-to-end QA trước khi học sinh sử dụng chính thức. | Kế hoạch Phase 6 (P6-01 → P6-03). |

Các mục này là công việc triển khai/kiểm chứng, không là câu hỏi cần người dùng chọn lại. Nếu kết quả cho thấy stack/free tier không đáp ứng lựa chọn đã chốt, trình bày giới hạn cụ thể và phương án điều chỉnh trước khi đổi yêu cầu hoặc phát sinh phí. Chưa tạo lịch automation hoặc chạy backup/restore/load test.

### 9.2. Checklist cấu hình, không chứa secret values

| Nơi cấu hình | Dữ liệu cần điền ở bước setup |
| --- | --- |
| GitHub | Repository private, default branch, Actions permissions/budget, backup credentials và khóa mã hóa; lưu bản khóa khôi phục riêng. |
| Vercel / Next.js | Project ID, domain mặc định thực tế, API base URL, Clerk publishable key và server secret cần cho SDK; scope biến theo environment. |
| Render / NestJS | Service ID, Singapore, build/start/health check, API URL, PORT do host cấp, frontend origin chính xác, Clerk issuer/keys/webhook secret. |
| Atlas | Project/cluster/database, region/tier, URI và database users đúng quyền, network access cho API và backup runner. |
| Cloudinary | Cloud name, API key/secret, upload preset/ràng buộc, authenticated assets và eager MP3; xác minh tính năng/quota. |
| Resend | API key thử nghiệm, địa chỉ nhận được sandbox cho phép; domain/from đã xác minh chỉ khi chuyển custom delivery. |

Local đề xuất frontend `http://localhost:3000`, API `http://localhost:3001`; khai báo rõ trong cấu hình khi scaffold và kiểm tra xung đột port. `.env.example` chỉ chứa tên biến/placeholder; URL/IDs thật được ghi sau khi tạo hoặc gắn project, không tự suy ra từ việc đã có tài khoản.

## 10. Kỹ thuật V2 — Weekly Challenge và Leaderboard trong lớp

Mục này xác định chi tiết kiến trúc kỹ thuật (HOW) cho phạm vi V2 đã được người dùng xác nhận ngày 2026-10-01, hiện thực hóa FR-11 và AC-07/08 trên nền tảng BR-01 → BR-08. Toàn bộ thiết kế duy trì tính tương thích bổ sung (additive) với baseline V1 đã nghiệm thu.

### 10.1. Mô hình dữ liệu V2 (MongoDB Atlas Collections & Schemas)

Hệ thống bổ sung 2 collections mới độc lập vào database (`kazhen_dev` trên preview, `kazhen_prod` trên production):

#### 1. Collection `weeklyChallenges`
Lưu trữ thông tin các đợt thử thách tuần do giáo viên tạo cho từng lớp:
- `_id`: ObjectId (Primary key)
- `classId`: ObjectId (Ref `classes`, bắt buộc, indexed)
- `weekNumber`: Number (1..53, số thứ tự tuần ISO-8601 theo lịch Việt Nam, bắt buộc)
- `year`: Number (Ví dụ 2026, bắt buộc)
- `title`: String (Tiêu đề thử thách, 1..100 ký tự, bắt buộc)
- `status`: String enum: `'draft' | 'published' | 'closed'` (Mặc định `'draft'`)
- `startAt`: Date (Thời điểm mở đề, bắt buộc; phải $\ge$ Thứ Hai 00:00:00 UTC+7 của tuần đó)
- `deadline`: Date (Hạn nộp bài, bắt buộc; phải $>$ `startAt` và $\le$ Chủ nhật 23:59:59 UTC+7 của tuần đó)
- `questions`: Array of Question subdocuments (Soạn riêng cho thử thách, từ 1 đến 50 câu chọn một đáp án theo BR-07):
  - `questionId`: String (UUID v4 duy nhất trong đề)
  - `prompt`: String (Nội dung câu hỏi chữ Hán/pinyin/nghĩa)
  - `audioAssetId`: String (Tùy chọn, Cloudinary authenticated publicId cho câu hỏi nghe)
  - `options`: Array of String (Từ 2 đến 6 lựa chọn đáp án)
  - `correctIndex`: Number (0-indexed, chỉ số đáp án đúng; bảo mật tuyệt đối trước hạn)
  - `explanation`: String (Giải thích chi tiết; bảo mật tuyệt đối trước hạn)
- `version`: Number (Mặc định 1; tăng đơn điệu mỗi lần giáo viên cập nhật lúc còn draft)
- `isLocked`: Boolean (Mặc định `false`; tự động chuyển sang `true` ngay khi có học sinh đầu tiên bắt đầu lượt thi theo BR-07)
- `firstAttemptAt`: Date (Thời điểm học sinh đầu tiên bấm bắt đầu, nullable)
- `createdBy`: ObjectId (Ref `users`, ID giáo viên tạo đề)
- `createdAt`, `updatedAt`: Date (Timestamps tự động)
- **Indexes:**
  - Compound Unique Index: `{ classId: 1, weekNumber: 1, year: 1 }` (unique: true) — Bảo đảm mỗi lớp chỉ có duy nhất 1 thử thách tính hạng trong một tuần lịch theo BR-07.
  - Query Index: `{ classId: 1, status: 1, startAt: 1, deadline: 1 }`

#### 2. Collection `challengeAttempts`
Lưu trữ lượt làm bài thử thách duy nhất của từng học sinh:
- `_id`: ObjectId (Primary key)
- `challengeId`: ObjectId (Ref `weeklyChallenges`, bắt buộc, indexed)
- `classId`: ObjectId (Ref `classes`, bắt buộc, indexed)
- `userId`: ObjectId (Ref `users`, bắt buộc, indexed)
- `status`: String enum: `'in_progress' | 'submitted' | 'expired'` (Mặc định `'in_progress'`)
- `startedAt`: Date (Server timestamp khi học sinh bắt đầu lượt thi)
- `submittedAt`: Date (Server timestamp khi học sinh nộp bài thành công, nullable)
- `durationSeconds`: Number (Khoảng cách giây từ `startedAt` đến `submittedAt`, tính cả thời gian mất mạng theo BR-07)
- `answers`: Array of Answer subdocuments (Các lựa chọn đã lưu tạm):
  - `questionId`: String
  - `selectedIndex`: Number
  - `updatedAt`: Date
- `revision`: Number (Số nguyên tăng đơn điệu mỗi lần autosave, phục vụ kiểm soát xung đột đồng thời)
- `score`: Number (Điểm số chưa làm tròn: $100 \times \text{correctCount} / \text{totalQuestions}$, do server tính toán khi nộp; client không được gửi)
- `correctCount`: Number (Số câu đúng)
- `totalQuestions`: Number (Tổng số câu trong đề)
- `operationKey`: String (UUID idempotency cho request nộp bài)
- `clientFingerprint`: String (Thông tin client phục vụ đối soát)
- `createdAt`, `updatedAt`: Date (Timestamps tự động)
- **Indexes:**
  - Compound Unique Index: `{ challengeId: 1, userId: 1 }` (unique: true) — Bảo đảm mỗi học sinh chỉ có đúng 1 lượt làm duy nhất cho mỗi thử thách theo BR-07.
  - Leaderboard Index: `{ challengeId: 1, status: 1, score: -1, durationSeconds: 1 }` — Phục vụ truy vấn bảng xếp hạng sau hạn.
  - History Index: `{ classId: 1, userId: 1, status: 1 }`

---

### 10.2. Contract API V2 (REST dưới `/api/v1`)

Các route V2 được thiết kế tuân thủ kiến trúc REST envelope tiêu chuẩn `{ data, meta }` hoặc `{ error, requestId }`:

| Phương thức | Đường dẫn | Phân quyền | Mô tả và Contract chính |
| --- | --- | --- | --- |
| `POST` | `/classes/:classId/challenges` | Teacher (Chủ lớp) | Tạo thử thách tuần mới (Draft). Body: `CreateChallengeDto` (weekNumber, year, title, startAt, deadline, questions). Validate lịch tuần Việt Nam, kiểm tra trùng lặp tuần. |
| `GET` | `/classes/:classId/challenges` | Teacher (Chủ lớp) | Danh sách tất cả các thử thách đã tạo trong lớp. |
| `GET` | `/classes/:classId/challenges/:id` | Teacher (Chủ lớp) | Chi tiết đề thi dành cho giáo viên (bao gồm `correctIndex` và `explanation`). |
| `PATCH` | `/classes/:classId/challenges/:id` | Teacher (Chủ lớp) | Chỉnh sửa đề thi. Chỉ cho phép khi `isLocked === false` và chưa có attempt nào; từ chối HTTP 409 nếu đã bị khóa. |
| `POST` | `/classes/:classId/challenges/:id/publish` | Teacher (Chủ lớp) | Xuất bản đề thi. Kiểm tra đủ câu hỏi, options, đáp án đúng và thời hạn hợp lệ. |
| `GET` | `/classes/:classId/challenges/current` | Student (Thành viên duyệt) | Lấy thử thách tuần hiện tại của lớp. DTO sinh viên: **Tuyệt đối không chứa** `correctIndex` và `explanation`. |
| `POST` | `/challenges/:id/start` | Student (Thành viên duyệt) | Bắt đầu lượt thi duy nhất. Atomic find-or-create: Nếu đã có attempt -> trả về attempt hiện tại (resume không reset thời gian); nếu chưa có -> tạo mới với `startedAt = now`, đồng thời khóa đề `weeklyChallenges.isLocked = true` nếu đây là attempt đầu tiên. |
| `PATCH` | `/challenges/:id/attempt` | Student (Chủ attempt) | Lưu tạm câu trả lời (Autosave). Body: `SaveAnswersDto` (revision, answers). Yêu cầu `status === 'in_progress'`, `now < deadline`, kiểm tra `revision` chống xung đột race condition. |
| `POST` | `/challenges/:id/submit` | Student (Chủ attempt) | Nộp bài hoàn tất. Body: `SubmitChallengeDto` (operationKey, answers). Server kiểm tra `now < deadline` và trả lời đủ 100% câu hỏi; chấm điểm nguyên tử, cộng 10 XP và kích hoạt streak. |
| `GET` | `/challenges/:id/leaderboard` | Student/Teacher (Lớp) | Bảng xếp hạng lớp. Trước hạn: trả về status `pending_deadline` (không lộ điểm/hạng); Sau hạn: trả về bảng xếp hạng đầy đủ (điểm chưa làm tròn giảm dần, thời gian tăng dần, đồng hạng 1, 1, 3) kèm lời giải. |

---

### 10.3. Cơ chế Khóa đề & Bất biến (Immutability Gate)

Để đảm bảo tính công bằng tuyệt đối giữa các học sinh trong cùng một kỳ thi theo BR-07:
1. **Thời điểm khóa:** Khi học sinh đầu tiên trong lớp gọi `POST /challenges/:id/start`, hệ thống thực thi cập nhật nguyên tử:
   ```typescript
   await weeklyChallengeModel.updateOne(
     { _id: challengeId, isLocked: false },
     { $set: { isLocked: true, firstAttemptAt: new Date() } }
   );
   ```
2. **Ngăn chặn chỉnh sửa:** Mọi request `PATCH /classes/:classId/challenges/:id` hoặc yêu cầu xóa câu hỏi sau thời điểm này đều bị chặn ngay tại Service Layer với lỗi `409 Conflict`:
   ```json
   {
     "error": {
       "code": "CHALLENGE_LOCKED_ATTEMPTS_EXIST",
       "message": "Không thể chỉnh sửa đề thi vì đã có học sinh bắt đầu làm bài."
     }
   }
   ```
3. **Bảo toàn thang điểm:** Đề thi và thang điểm giữ nguyên vẹn cho toàn bộ học sinh dự thi trong tuần; không thay đổi câu hỏi hoặc đáp án giữa chừng.

---

### 10.4. Xử lý Tranh chấp Concurrency & Race Mitigation

1. **Idempotency khi nộp bài (Submit Replay Protection):**
   - Client gửi kèm `operationKey` (UUID v4) trong `SubmitChallengeDto`.
   - Nếu học sinh bấm nộp đúp (double-click) hoặc mạng gửi lại request khi attempt đã có `status === 'submitted'`:
     - Nếu trùng `operationKey`: Server trả về ngay kết quả đã nộp trước đó kèm mã HTTP 200, không tính điểm lại và không cộng thêm XP.
     - Nếu khác `operationKey`: Server từ chối bằng `409 Conflict` ("Attempt already submitted").
2. **Kiểm soát xung đột lưu tạm (Optimistic Concurrency Control):**
   - Mỗi lần lưu tạm qua `PATCH /challenges/:id/attempt`, client gửi kèm `revision: N`.
   - Server thực thi câu lệnh điều kiện:
     ```typescript
     const updated = await challengeAttemptModel.findOneAndUpdate(
       { _id: attemptId, status: 'in_progress', revision: clientRevision },
       { $set: { answers: clientAnswers }, $inc: { revision: 1 } },
       { new: true }
     );
     ```
   - Nếu `updated === null`, có xung đột từ phiên làm việc khác (ví dụ mở 2 tab cùng lưu); server trả về HTTP 409 kèm `currentRevision` mới nhất để client hợp nhất dữ liệu, ngăn chặn tình trạng ghi đè mất đáp án.

---

### 10.5. Quản lý Thời gian, Mất mạng & Ranh giới Deadline

1. **Server-authoritative Timestamps:** Mọi mốc thời gian (`startedAt`, `submittedAt`, `deadline`) đều lấy từ đồng hồ backend (NTP synced UTC), độc lập hoàn toàn với đồng hồ thiết bị người dùng.
2. **Xử lý sự cố mạng & Tải lại trang (Resume):**
   - Khi học sinh tải lại trang, đóng trình duyệt hoặc mất kết nối: Lượt thi vẫn giữ trạng thái `in_progress`.
   - Khi truy cập lại, client gọi `POST /challenges/:id/start` -> Server phát hiện attempt đã tồn tại và trả về attempt hiện tại với mốc `startedAt` ban đầu.
   - **Đồng hồ không bị reset:** Tổng thời gian làm bài `durationSeconds` luôn được tính là `Math.round((submittedAt.getTime() - startedAt.getTime()) / 1000)`, bao gồm toàn bộ thời gian mất mạng hoặc gián đoạn theo đúng BR-07.
3. **Ranh giới Hết hạn (Deadline Enforcement):**
   - Server kiểm tra: `const now = new Date(); if (now >= challenge.deadline) throw new BadRequestException('SUBMISSION_DEADLINE_PASSED');`
   - Đúng thời điểm deadline, server đóng cổng nộp bài; mọi request submit sau thời điểm này đều bị từ chối và không được tính điểm/hạng/XP.

---

### 10.6. Giao dịch Nộp bài & Phần thưởng Nguyên tử (Atomic Submit Transaction)

Khi học sinh nộp bài hợp lệ trước deadline, server thực thi một Transaction nguyên tử duy nhất trên MongoDB Atlas Session:
1. Chấm điểm bài làm: Tính toán `score = 100 * correctCount / totalQuestions` (lưu dạng số thực chưa làm tròn, ví dụ `85.71428571428571`).
2. Cập nhật `challengeAttempts`: Đặt `status = 'submitted'`, ghi nhận `submittedAt = now`, `durationSeconds`, `score`, `correctCount`.
3. Ghi nhận `xpEvents`: Tạo bản ghi thưởng 10 XP với `type: 'challenge_completion'`, `sourceId: attempt._id`, `amount: 10` (BR-02).
4. Cập nhật `dailyActivities`: Ghi nhận hoạt động học tập trong ngày theo múi giờ `Asia/Ho_Chi_Minh` (UTC+7) để duy trì hoặc tăng chuỗi streak (BR-03).
5. Cam kết (Commit) Transaction. Nếu bất kỳ bước nào thất bại, toàn bộ thao tác bị rollback, bảo toàn tính nhất quán tuyệt đối giữa trạng thái bài nộp và sổ cái XP.

---

### 10.7. Thuật toán Xếp hạng & Đồng hạng (Tie-breaking Algorithm)

Sau khi hết hạn deadline (`now >= challenge.deadline`), bảng xếp hạng lớp được tính toán theo quy tắc:
1. **Sắp xếp thứ tự ưu tiên:**
   - Ưu tiên 1: Điểm số chưa làm tròn (`score`) giảm dần (người điểm cao hơn đứng trước).
   - Ưu tiên 2: Tổng thời gian làm bài (`durationSeconds`) tăng dần (người làm nhanh hơn đứng trước).
2. **Quy tắc đồng hạng chuẩn (Standard Competition Ranking "1224"):**
   - Nếu thí sinh $i$ có điểm và thời gian giống hệt thí sinh $i-1$: Cùng nhận thứ hạng $R$.
   - Thí sinh tiếp theo nhận thứ hạng bằng chỉ số vị trí thực tế trong danh sách ($i+1$). Ví dụ: Hai người cùng xếp hạng 1, người kế tiếp nhận hạng 3 (1, 1, 3 theo BR-08).
3. **Xếp hạng toàn tập trước khi phân trang:**
   - Thuật toán xếp hạng chạy trên **toàn bộ** danh sách học sinh đã nộp bài của lớp trong bộ nhớ (hoặc MongoDB Aggregation Pipeline) để gán chính xác trường `rank` cho từng người.
   - Sau khi đã gán `rank`, mới áp dụng phân trang (`skip`, `limit`) để trả về cho client.
4. **Lọc thành viên hợp lệ:** Chỉ những học sinh đang có trạng thái `memberships.status === 'approved'` tại thời điểm truy vấn mới được đưa vào bảng xếp hạng (BR-04).

---

### 10.8. Bảo mật Dữ liệu, Quyền riêng tư & Media Audio

1. **Bảo mật DTO Sinh viên:** DTO trả về cho học sinh trước hạn deadline tuyệt đối không serialize các trường `correctIndex`, `explanation`, hay thống kê điểm của các thí sinh khác.
2. **Bảo vệ quyền riêng tư trên Bảng xếp hạng (BR-04):** Bảng xếp hạng công khai cho lớp chỉ hiển thị:
   - `displayName` (hoặc tên tài khoản nếu chưa đặt tên hiển thị);
   - `score` (điểm số làm tròn 2 chữ số thập phân khi hiển thị UI);
   - `durationSeconds` (thời gian làm bài tính theo phút:giây);
   - `rank` (thứ hạng).
   - **Tuyệt đối không hiển thị:** Email, Clerk ID, số điện thoại hoặc thông tin xác thực cá nhân.
3. **Bảo mật Audio đề thi:** Tái sử dụng cơ chế bảo mật authenticated media của Cloudinary từ V1. Audio câu hỏi nghe được cấp vé grant ngắn hạn (5 phút) và truyền phát qua proxy backend hỗ trợ HTTP 206 Partial Content.

---

### 10.9. Di chuyển dữ liệu, Backup & Rollback tương thích V1

1. **Khả năng tương thích:**
   - Toàn bộ collections V1 (`lessons`, `practiceAttempts`, `xpEvents`, `dailyActivities`, `classes`) giữ nguyên cấu trúc.
   - `xpEvents.type` kế thừa giá trị `'challenge_completion'` đã khai báo từ V1.
2. **Chiến lược Sao lưu (Backup):**
   - Bổ sung `weeklychallenges` và `challengeattempts` vào bộ công cụ sao lưu tự động [`.tools/backup.mjs`](../.tools/backup.mjs).
   - Quá trình backup BSON EJSON + gzip + AES-256-GCM tự động nhận diện và bảo vệ dữ liệu thi đua.
3. **Phương án Rollback:**
   - Nếu tính năng V2 gặp sự cố trên môi trường chạy, chỉ cần tắt menu Thử thách tuần trên UI hoặc ngừng phục vụ các routes V2 mà không gây ảnh hưởng tới vòng học luyện tập của V1.

---

### 10.10. Sau V2

Các tính năng tiếp tục hoãn sau V2:
- Submission/Assessment, rubric, ghi âm/ảnh viết tay thuộc phiên bản bài mở; cần microphone/MIME/playback và media privacy.
- TTS/import/OTP login có plan riêng khi bắt đầu phạm vi đó. Chưa chọn nhà cung cấp TTS hoặc tạo mẫu Excel/CSV.
- Bảng xếp hạng toàn trường/toàn nền tảng, thanh toán học sinh, AI chấm bài.

BR/AC V1/V2 giữ nguyên. Rà soát 2026-10-05 chỉnh mô tả boundary submit tại 10.2/10.5 về **strictly before deadline** theo PRD BR-07/AC-07 và contract thực tế, không sửa luật sản phẩm hay code.

## 11. Kỹ thuật V3 — bài mở, rubric và phản hồi (đề xuất)

Phạm vi người dùng xác nhận ngày 2026-10-05: bài nói ghi âm web hoặc upload; bài viết chữ Hán/ảnh theo research 21C; giáo viên chấm rubric và phản hồi. [PRD mục 3.3/7.3](./prd.md) xác định WHAT; [v3-design.md](./v3-design.md) và [contract V3](./v3-contract.md) mô tả HOW/fields/roles/state/routes/errors/index/rollback; [kanban-v3.md](./kanban-v3.md) điều phối. P0-01 Done audit; P0-02/03 đóng Done theo [ngoại lệ user](./validation/V3-P0-02-03-waiver.md), D06/D07 bản đầu đã khóa theo [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); P0 implementation readiness theo waiver+policy. P1-01 tầng dữ liệu đã triển khai tại [evidence V3-P1-01](./validation/V3-P1-01-progress.md); chưa có runtime luồng sản phẩm V3, không coi V2 đạt gate. [Biên bản P0-02](./validation/V3-P0-02-progress.md) ghi nguồn ba nhóm user đã duyệt.

Giữ stack/version nền V1/V2: Next.js/Tailwind, NestJS REST `/api/v1`, Atlas, Clerk, Cloudinary, Resend, Vercel/Render và pnpm. Không đổi provider, thêm OTP/TTS/import/game/AI hoặc xếp hạng bài mở. Các schema/API bên dưới và trong v3-design là **đề xuất, chưa tồn tại trong runtime**.

| Phần | Đề xuất kỹ thuật và điều kiện xác minh |
| --- | --- |
| Bài mở | Module Assignment/Submission/Assessment tách khỏi Activity/PracticeAttempt tự chấm; phiên bản đề/rubric bất biến, bài nộp/chấm tham chiếu snapshot. Không ép bài mở dùng `correctAnswer`. |
| Nháp/nộp | Slot activity/user pin version, teacher reopen cấp một revision kế tiếp; full snapshot OCC/operation fingerprint/receipt. Commit submission/day và lần thưởng V3 +10 XP đầu activity/user cùng transaction theo D08 đã duyệt, không gọi default completion V1. |
| Rubric | D01 đã duyệt: `100 × Σ(weight × score / max) / Σ(weight)`, raw total/half-up hai số hiển thị, validate exact IDs/range/finite. D04: draft assessment/công bố riêng/feedback tổng/regrade revision có reason; pending không score. |
| Media riêng | Authenticated upload/delivery bảo vệ original/derived/thumbnail; grant/Range owner/current teacher và reference hiện hành. Own submitted history sau leave có projection/media riêng, không đề/nháp/write lớp. Không scope `class`; intent/confirm trusted metadata/ref/backup hold/cleanup fence. |
| Ghi âm | HTTPS/microphone, feature detection và MIME spike trên browser thật; nghe lại và fallback upload khi không ghi được. Không dùng `isTypeSupported` thay bằng chứng ghi/phát/upload end-to-end. |
| Vận hành | Migration/index catalog thực, quota/retention/media restore, V1/V2 regression, thiết bị/browser/load thật, production acceptance và giáo viên thực hành bàn giao. Không suy backup Atlas thành backup binary. |

**Quyết định đã có nguồn user 2026-10-05:** D01/D02/D03/D04/D05/D08, placement/ngôn ngữ và privacy/history tại PRD §3.3. D06 chỉ duyệt candidate/ngân sách spike: 10 audio≤60s/5MiB + 10 ảnh≤2MiB, tổng≤70MiB và trong quota thực; D07 duyệt không auto-delete/TTL, orphan grace24h, block intent khi quota thiếu, mục tiêu binary recovery 7/RPO24h/RTO4h. **D06 limits và D07 storage/policy ceilings bản đầu đã khóa theo [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md); quota thực/codec/full recovery còn chưa kiểm chứng**. Giới hạn học liệu V1 hoặc fixture budget không là limits sản phẩm.

Contract HOW P0-02 giữ module V3 riêng; dùng auth/transaction/pagination/HTTP nền đã kiểm tra, receipt và ledger V3 riêng tương thích. P1-01 phải verify unique/index/EXPLAIN trên Atlas và additive migration, P1-02 phải cập nhật OpenAPI/error-filter theo contract cuối; không tự tạo schema/routes tại P0. Không TTL/history delete hoặc đổi provider/tier.

Ranh giới vận hành: artifact GitHub hiện có chỉ là ứng viên binary recovery cần số đo/storage decision; dump DB không thay binary. Rollback về tham chiếu 04d07b8 phải giữ data/media V3 và không cho cleanup V1/V2 coi file bài nộp là orphan. V2 13 Done/4 Blocked, QA thật/30 người/hiệu năng/production và bàn giao giáo viên vẫn chặn release; WHAT đã duyệt không là PASS runtime.


## Cập nhật đầu vào triển khai V3-P1-01 — 2026-10-05

User đã ủy quyền “tự chọn”/“Giao bạn chọn cấu hình ban đầu”; [cấu hình D06/D07](./validation/V3-P1-01-policy-decision.md) là nguồn D06/D07 cuối của bản đầu, ghi giá trị, rationale và phần chưa kiểm chứng. Snapshot policy version `v3-initial-2026-10-05`: audio5MiB/60s/1file; image2MiB/3files/4096px/16MP/JPEG-PNG-WebP; text NFC5.000 code points; JSON128KiB; intent15m/grant60s. Codec/container allowlist chi tiết ở biên bản, không dùng client MIME làm trusted metadata.

D07 chọn encrypted private GitHub Actions artifacts scope V3;7successful/90dexpiry, RPO24h/RTO4h targets; dataset50MiB/retained encrypted500MiB là policy ceilings, effective budget không vượt actual verified allowance, unknown quota chặn intent. Không đổi provider/tier, không nâng gói, chưa full binary workflow/drill. No TTL/history delete, orphan24h/refs/holds/fence giữ nguyên. Các dòng D06/D07 còn mở/readiness chưa đạt ở phần trên là lịch sử trước ủy quyền; nay P0 implementation readiness theo waiver+policy đã đủ cho ticket được giao. P1 checks và full release gates vẫn phải đạt.

**Thực thi kỹ thuật P1-01:** [evidence V3-P1-01](./validation/V3-P1-01-progress.md) và [model/migration runbook](./validation/V3-P1-01-migration.md) ghi 10 collection riêng, validator ổn định trước/sau model registration, 15 index/9unique, no autoCreate/autoIndex/TTL, pinned snapshot/hash, query/document CAS, sequential transaction, dry-run/idempotency/conflict abort và old/new/old bootstrap. Actual Atlas chỉ apply namespace QA sở hữu; kazhen_dev chỉ catalog/dry-run read. Chưa rollout, không thay architecture/providers hoặc collections/XP V1/V2.
