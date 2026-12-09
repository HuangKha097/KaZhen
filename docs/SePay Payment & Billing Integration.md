# KaZhen — SePay Payment & Billing Integration

**Yêu cầu gửi Agent:**

```text
Read this README in full and implement the SePay integration in the current KaZhen repository.
Audit the existing source code, dependencies, business rules and baseline tests first.
Reuse and extend existing modules. Preserve backwards compatibility and all unrelated functionality.
Follow the security, testing, skills and delivery requirements in this document.
Proceed with implementation, not just planning. Report actual results and unresolved blockers.
```

## Cấu hình SePay trước khi chạy

Người dùng đã cấu hình Webhook HMAC-SHA256 và khởi chạy Ngrok. Endpoint dự kiến là `POST /api/webhooks/sepay`, port local dự kiến là `3001`; Agent phải xác minh với source code thực tế. Cấu hình ngân hàng và mã nhận diện thanh toán vẫn cần đối chiếu trên SePay trước khi kiểm thử.

| Biến môi trường đề xuất | Nguồn lấy thông tin |
| --- | --- |
| `SEPAY_WEBHOOK_SECRET` | SePay → Webhooks → Bảo mật → Secret Key HMAC-SHA256. |
| `SEPAY_BANK_NAME` | Mã ngân hàng nhận tiền được QR provider hỗ trợ (ví dụ `MB` cho MBBank; xác minh alias theo tài liệu). |
| `SEPAY_ACCOUNT_NUMBER` | Số tài khoản nhận tiền hoặc VA đã liên kết, khớp với cấu hình Webhook. Lưu dạng chuỗi để giữ số 0 đầu. |
| `SEPAY_ACCOUNT_NAME` | Tên chủ tài khoản nhận tiền theo ứng dụng ngân hàng hoặc thông tin tài khoản trên SePay. |
| `SEPAY_PAYMENT_PREFIX` | Tiền tố đã cấu hình tại SePay → Công ty → Cấu hình chung → Nhận diện mã thanh toán. Đề xuất `KZ`. |

Ví dụ cấu hình **placeholder**, không chứa thông tin ngân hàng thật hay Secret Key:

```dotenv
SEPAY_ENABLED=false
SEPAY_ENVIRONMENT=sandbox
SEPAY_BANK_NAME=MB
SEPAY_ACCOUNT_NUMBER=
SEPAY_ACCOUNT_NAME=""
SEPAY_PAYMENT_PREFIX=KZ
SEPAY_WEBHOOK_SECRET=
SEPAY_ORDER_EXPIRY_MINUTES=15
SEPAY_WEBHOOK_TOLERANCE_SECONDS=300
```

- Các tên biến là đề xuất; Agent phải dùng convention thực tế của dự án. Chỉ bật `SEPAY_ENABLED` sau khi đã điền cấu hình hợp lệ và tách biệt sandbox/live.
- Mã thanh toán đề xuất: `KZ` + 8 ký tự chữ/số (ví dụ `KZ8A92BC71`). Kiểm tra Dashboard SePay trước khi chốt định dạng.
- Không cần API Token nếu chỉ dùng Dynamic VietQR và webhook HMAC; chỉ bổ sung khi cần gọi Transaction API hoặc reconciliation API.
- Không commit `.env`, Secret Key hoặc dữ liệu tài khoản thật vào repository. URL Ngrok trong tài liệu dành cho local development; nếu chia sẻ tài liệu công khai, thay bằng placeholder.

### Kiểm thử webhook local

Sau khi Agent triển khai endpoint, chạy Backend bằng script thực tế của dự án và mở một terminal riêng:

```powershell
ngrok http 3001
```

Kiểm tra `Forwarding` khớp URL đã cấu hình trên SePay. Nếu port thực tế khác, điều chỉnh tunnel tương ứng. Dùng SePay Test Mode với tài khoản và secret sandbox, không dùng dữ liệu production. Mở `http://127.0.0.1:4040` để xem HTTP request/response; kiểm tra logs SePay, trạng thái order và subscription. Ngrok online không chứng minh Backend hoặc webhook hoạt động. Không mở cổng MongoDB hoặc dịch vụ AI ra Internet.

## Mục lục kỹ thuật

- [01. ROLE & OBJECTIVE](#section-01)
- [02. PROJECT CONTEXT](#section-02)
- [02A. SOURCE CODE COMPATIBILITY & NON-BREAKING INTEGRATION — MANDATORY](#section-02a)
- [03. REQUIRED SKILLS, PLUGINS & MCP](#section-03)
- [04. PHASE 1 — SYSTEM AUDIT](#section-04)
- [05. PAYMENT PROVIDER STRATEGY](#section-05)
- [06. OFFICIAL SEPAY DOCUMENTATION](#section-06)
- [07. PRICING & BUSINESS RULES](#section-07)
- [08. AUTHORIZATION & ROLE MANAGEMENT](#section-08)
- [09. CLEAN ARCHITECTURE & PROJECT STRUCTURE](#section-09)
- [10. DATABASE DESIGN](#section-10)
- [11. PAYMENT ORDER CREATION](#section-11)
- [12. PAYMENT CODE GENERATION](#section-12)
- [13. DYNAMIC VIETQR](#section-13)
- [14. SECURE SEPAY WEBHOOK](#section-14)
- [15. WEBHOOK PROCESSING & IDEMPOTENCY](#section-15)
- [16. PAYMENT STATE MACHINE](#section-16)
- [17. SUBSCRIPTION ACTIVATION & RENEWAL](#section-17)
- [18. MODERN BILLING UI/UX](#section-18)
- [19. CHECKOUT PAGE](#section-19)
- [20. REAL-TIME PAYMENT STATUS](#section-20)
- [21. SUBSCRIPTION EXPIRATION](#section-21)
- [22. ADMIN PAYMENT MANAGEMENT](#section-22)
- [23. PAYMENT SECURITY REQUIREMENTS](#section-23)
- [24. ENVIRONMENT CONFIGURATION](#section-24)
- [25. SANDBOX & PRODUCTION ISOLATION](#section-25)
- [26. LOCAL DEVELOPMENT & NGROK](#section-26)
- [27. RELIABILITY & PAYMENT RECONCILIATION](#section-27)
- [28. TESTING STRATEGY](#section-28)
- [29. SECURITY AUDIT](#section-29)
- [30. CODE OPTIMIZATION](#section-30)
- [31. FINAL BUILD & VERIFICATION](#section-31)
- [32. DEFINITION OF DONE](#section-32)
- [33. FINAL DELIVERY REPORT](#section-33)
- [34. EXECUTION ORDER](#section-34)

---

<a id="section-01"></a>

## 01. ROLE & OBJECTIVE

Act as a Senior Full-stack Engineer, Software Architect, Payment Integration Engineer, UI/UX Engineer and Application Security Engineer.

Nhiệm vụ là tích hợp hoàn chỉnh hệ thống thanh toán SePay vào dự án KaZhen hiện tại, bao gồm Frontend, Backend, Database, Webhook, Subscription, Billing, Admin Management, Security và Testing.

Triển khai code thực tế, không chỉ phân tích hoặc đưa ra đề xuất.

Hệ thống phải đáp ứng:

- Production-ready architecture.
- Secure payment processing.
- Clean code và SOLID principles.
- Separation of concerns.
- Modern Billing & Checkout UX/UI.
- Idempotency và transaction consistency.
- Maintainability và scalability.
- Không overengineering.
- Không sinh code, dependency hoặc documentation dư thừa.

<a id="section-02"></a>

## 02. PROJECT CONTEXT

Dự án: KaZhen — nền tảng học tiếng Trung tích hợp AI.

Công nghệ hiện tại dự kiến:

- Frontend: Next.js.
- Backend: Node.js.
- Database: MongoDB.
- Authentication: Clerk.
- Payment Provider: SePay.
- Development Environment: Windows, Local Development, Docker và Ngrok.

Phải kiểm tra source code để xác nhận framework, workspace, package manager, database driver và cấu trúc thực tế trước khi triển khai.

Dự án đã có hệ thống Billing, Premium, Subscription, phân quyền và Credit hoặc các logic tương đương.

Không xây dựng lại những chức năng đang hoạt động tốt.

Người quản trị đã:

- Đăng ký tài khoản SePay.
- Cấu hình Webhook.
- Chọn HMAC-SHA256.
- Cài đặt và khởi chạy Ngrok.

Ngrok hiện tại:

https://prescribe-vindicate-marvelous.ngrok-free.dev

Forwarding:

http://localhost:3001

Webhook endpoint dự kiến:

POST /api/webhooks/sepay

Webhook URL:

https://prescribe-vindicate-marvelous.ngrok-free.dev/api/webhooks/sepay

Ưu tiên tương thích với URL đã cấu hình. Nếu routing hoặc port hiện tại không tương thích, phải báo cáo rõ thay đổi cần thiết.

Không yêu cầu người dùng đăng ký hoặc cài đặt lại các dịch vụ đã chuẩn bị.

<a id="section-02a"></a>

## 02A. SOURCE CODE COMPATIBILITY & NON-BREAKING INTEGRATION — MANDATORY

### 1. Core Principle — Extend, Do Not Rewrite

Nhiệm vụ là tích hợp SePay vào hệ thống KaZhen hiện tại, không phải xây dựng lại hệ thống Billing hoặc tái cấu trúc toàn bộ dự án.

Existing source code is the primary source of truth for architecture, implementation conventions and existing business logic.

Các yêu cầu nghiệp vụ và bảo mật trong Master Prompt vẫn phải được đảm bảo, nhưng cách triển khai phải tương thích với kiến trúc thực tế.

Ưu tiên theo thứ tự:

1. Reuse existing implementation.
2. Extend existing functionality.
3. Modify existing implementation only when necessary.
4. Create new modules only when no suitable implementation exists.

Không áp đặt cấu trúc thư mục, design pattern hoặc kiến trúc mới lên dự án một cách máy móc.

### 2. Mandatory Source Code Audit

Trước khi chỉnh sửa bất kỳ file nào, phải phân tích source code hiện tại và xác định mối quan hệ giữa các thành phần liên quan.

Kiểm tra:

- Project architecture và monorepo structure.
- Frontend và Backend.
- Existing Billing system.
- Pricing configuration.
- Subscription lifecycle.
- Premium membership.
- Free trial.
- AI Credit management.
- Entitlement management.
- Clerk Authentication.
- Authorization và RBAC.
- Teacher approval.
- Classroom và member limits.
- Admin Frontend và Backend.
- Database schemas, indexes và relationships.
- API contracts.
- Middleware execution order.
- Shared packages và shared types.
- Existing services, hooks, utilities và components.
- Environment variables.
- Docker configuration.
- Existing testing infrastructure.
- Skills, Plugins và MCP Servers đã cài đặt.

Không dựa vào tên file hoặc tên thư mục để suy đoán chức năng. Phải đọc implementation, dependencies và các nơi đang sử dụng logic đó.

### 3. Dependency & Impact Analysis

Trước mỗi thay đổi quan trọng, xác định:

- Module nào đang phụ thuộc vào logic cần chỉnh sửa.
- API nào đang sử dụng service hoặc model đó.
- Frontend components nào phụ thuộc vào API response.
- Database fields nào đang được sử dụng.
- Authentication và Authorization có bị ảnh hưởng hay không.
- Subscription, Credit và Entitlement có bị ảnh hưởng hay không.
- Các chức năng hiện tại có nguy cơ regression hay không.

Không thay đổi shared logic nếu có thể giải quyết bằng cách mở rộng phạm vi Payment/Billing.

Không sửa một lỗi cục bộ bằng cách refactor toàn bộ hệ thống.

### 4. Source Code Compatibility Rules

Bắt buộc tuân thủ:

- Existing coding conventions.
- Existing naming conventions.
- Existing folder structure.
- Existing API response formats.
- Existing error handling.
- Existing validation mechanisms.
- Existing authentication middleware.
- Existing database access patterns.
- Existing state management.
- Existing design system.
- Existing component library.
- Existing package manager.
- Existing TypeScript configuration.

Nếu source code đã có BillingService, SubscriptionService, PaymentService hoặc EntitlementService, ưu tiên mở rộng các service này.

Không tạo service mới có trách nhiệm trùng lặp.

Không tạo database collection mới nếu collection hiện tại có thể được mở rộng an toàn.

Không tạo API mới nếu API hiện tại có thể đáp ứng yêu cầu mà không phá vỡ contract.

Không tạo component, hook, utility hoặc type mới nếu đã có implementation tương đương.

### 5. Business Logic Preservation

Phải giữ nguyên các business rules hiện tại không thuộc phạm vi SePay integration.

Đặc biệt bảo vệ:

- Student/Teacher/Admin roles.
- Teacher approval workflow.
- Student Plus và Teacher Pro.
- Free trial eligibility.
- Monthly và Yearly billing.
- Current subscription status.
- AI Credit allocation.
- Credit deduction và renewal.
- Gemini integration.
- Local AI integration.
- Classroom management.
- Learning features.
- Admin permissions.
- Existing notification system.

SePay chỉ đóng vai trò xác nhận thanh toán và kích hoạt hoặc gia hạn subscription thông qua business logic hiện có.

Không để SePay trở thành một hệ thống Premium độc lập song song với hệ thống Premium hiện tại.

Không tạo hai nguồn dữ liệu khác nhau cùng quản lý trạng thái Premium.

Không ghi đè quyền lợi hiện có hoặc reset Credit ngoài quy tắc đã được định nghĩa.

### 6. Conflict Detection & Resolution

Nếu phát hiện yêu cầu trong Master Prompt không phù hợp với source code thực tế:

1. Xác định chính xác điểm xung đột.
2. Phân tích nguyên nhân.
3. Đánh giá ảnh hưởng.
4. Chọn phương án tương thích có phạm vi thay đổi nhỏ nhất.
5. Giữ nguyên business logic hiện có nếu logic đó đúng và an toàn.
6. Đảm bảo vẫn đáp ứng các yêu cầu bảo mật thanh toán.
7. Ghi rõ quyết định và lý do trong báo cáo cuối cùng.

Không triển khai song song hai hệ thống để né tránh xung đột.

Không workaround bằng hardcode.

Không bypass authentication, validation hoặc authorization để khiến code hoạt động.

Nếu logic hiện tại có lỗi bảo mật hoặc có thể dẫn đến sai lệch tài chính, phải khắc phục trong phạm vi cần thiết.

Nếu phát hiện xung đột nghiệp vụ nghiêm trọng chưa có chính sách rõ ràng, không tự ý thay đổi hành vi tài chính. Giữ phần liên quan ở trạng thái an toàn, báo cáo vấn đề và tiếp tục những phần không bị ảnh hưởng.

### 7. Backward Compatibility

Đảm bảo tương thích ngược với:

- Existing user accounts.
- Existing subscriptions.
- Existing database documents.
- Existing Billing data.
- Existing Premium users.
- Existing Credit balances.
- Existing API consumers.
- Existing Frontend components.

Khi cần bổ sung database fields:

- Ưu tiên additive changes.
- Sử dụng safe defaults phù hợp.
- Hỗ trợ dữ liệu cũ chưa có field mới.
- Validate migration trước khi thực hiện.
- Không thực hiện destructive migration.
- Không reset database.
- Không xóa dữ liệu người dùng.

Không làm mất Premium hoặc Credit của những tài khoản đã được cấp quyền trước khi tích hợp SePay.

### 8. Git & Change Scope Protection

Kiểm tra Git status và Git diff trước khi triển khai.

Không ghi đè những thay đổi chưa commit của người dùng.

Không xóa, di chuyển hoặc đổi tên file ngoài phạm vi tích hợp nếu không cần thiết.

Không thực hiện repository-wide refactoring.

Không chạy formatter trên toàn bộ repository nếu chỉ một số module được thay đổi.

Không tự ý commit, push hoặc deploy.

Mỗi thay đổi phải có mục đích rõ ràng và liên quan trực tiếp đến Payment, Billing hoặc dependency cần thiết.

### 9. Mandatory Skills & Plugins Workflow

Sử dụng Ponytail Skill xuyên suốt quá trình audit, planning và implementation để hạn chế code thừa và tránh overengineering.

Sử dụng UI/UX và Dashboard Design Skills đã cài đặt khi cập nhật Billing, Checkout và Admin UI.

Sử dụng Shrink Anything trong phạm vi code vừa triển khai để tối ưu cấu trúc và loại bỏ logic dư thừa.

Sử dụng MCP Safe để kiểm tra bảo mật, đặc biệt là những thay đổi ảnh hưởng đến Payment, Authentication, Authorization và Database.

Sử dụng Browser MCP, Playwright hoặc testing tools hiện có để kiểm tra UI và business flow.

Phải đọc hướng dẫn thực tế của từng công cụ trước khi sử dụng.

Không tự ý cài thêm dependencies hoặc plugins nếu chưa cần thiết.

Không giả vờ đã sử dụng công cụ nếu công cụ không khả dụng.

### 10. Baseline & Regression Testing

Trước khi implementation:

- Run existing lint.
- Run existing type checking.
- Run relevant existing tests.
- Kiểm tra baseline build nếu môi trường cho phép.
- Ghi nhận các lỗi đã tồn tại.

Sau khi implementation, ngoài việc kiểm thử SePay, bắt buộc regression test các chức năng hiện tại:

- Authentication.
- Registration và login.
- Role-based permissions.
- Teacher approval.
- Billing.
- Premium membership.
- Free trial.
- Subscription.
- AI Credit.
- Classroom creation.
- Classroom member management.
- Admin management.
- Existing learning features.
- Existing API contracts.

So sánh kết quả trước và sau implementation.

Không được xem tính năng thanh toán là hoàn thành nếu nó khiến chức năng hiện tại bị regression.

Sau khi sử dụng Shrink Anything hoặc thực hiện security fixes, phải chạy lại các test liên quan và production build.

### 11. Acceptance Criteria

Implementation chỉ được xem là hoàn thành khi:

- SePay hoạt động đúng với kiến trúc hiện tại.
- Payment integration không tạo logic Premium trùng lặp.
- Existing business rules được bảo toàn.
- Existing users không mất dữ liệu hoặc quyền lợi.
- Không có API contract bị phá vỡ ngoài thay đổi đã được đánh giá và xử lý tương thích.
- Không có dependency conflict mới.
- Không có regression do implementation gây ra.
- Payment security requirements được đáp ứng.
- Code structure sạch, nhất quán và dễ bảo trì.
- Các tests và production build liên quan thành công hoặc có báo cáo trung thực về blockers.

### 12. Final Compatibility Report

Trong báo cáo cuối cùng, bổ sung:

- Existing modules reused.
- Existing modules extended.
- New modules created and justification.
- Detected conflicts.
- Conflict resolutions.
- Database compatibility changes.
- Preserved business logic.
- Baseline test results.
- Regression test results.
- Security audit results.
- Remaining risks.

Do not claim compatibility without verification.

Inspect first. Reuse before creating. Extend before rewriting. Validate every change. Preserve existing behavior. Integrate SePay securely without breaking KaZhen.

<a id="section-03"></a>

## 03. REQUIRED SKILLS, PLUGINS & MCP

Trước khi chỉnh sửa source code, kiểm tra các Skills, Plugins, MCP Servers và CLI tools đã được cài đặt.

### Ponytail Skill

Bắt buộc sử dụng Ponytail xuyên suốt quá trình triển khai nếu có sẵn.

Mục tiêu:

- Hạn chế code generation không cần thiết.
- Ưu tiên giải pháp đơn giản.
- Tái sử dụng code hiện có.
- Không tạo abstraction nếu chưa thực sự cần.
- Không tạo component, helper hoặc service dư thừa.
- Không làm phức tạp cấu trúc dự án.

### Shrink Anything

Sử dụng Shrink Anything sau khi hoàn thành implementation.

Mục tiêu:

- Phát hiện code trùng lặp.
- Đơn giản hóa logic dư thừa.
- Tối ưu code vừa triển khai.
- Loại bỏ unused imports và dead code trong phạm vi thay đổi.
- Giữ nguyên toàn bộ business logic và security controls.

Không chạy refactoring diện rộng hoặc tự ý xóa file ngoài phạm vi Payment/Billing.

### MCP Safe

Sử dụng MCP Safe đã được cài đặt để thực hiện security audit, trong phạm vi tính năng công cụ thực sự hỗ trợ.

Kiểm tra các nhóm vấn đề:

- Authentication.
- Authorization.
- Webhook security.
- Secret exposure.
- API vulnerabilities.
- Business logic vulnerabilities.
- Injection.
- Race conditions.
- Replay attack.
- IDOR/BOLA.
- Privilege escalation.
- Payment manipulation.
- Sensitive data leakage.

### UI/UX Skills

Sử dụng UI/UX, Dashboard Design hoặc Frontend Design Skills hiện có để thiết kế Billing, Checkout và Admin Payment Management.

### Browser & Testing Tools

Sử dụng Browser MCP, Playwright hoặc các công cụ kiểm thử trình duyệt đã được cài đặt để kiểm tra giao diện và luồng thanh toán end-to-end.

Không tự ý cài thêm công cụ bên ngoài nếu công cụ hiện tại đã đáp ứng.

Nếu một Skill, Plugin hoặc MCP không khả dụng:

- Không giả vờ đã sử dụng.
- Sử dụng giải pháp thay thế phù hợp.
- Ghi rõ trong báo cáo cuối cùng.

<a id="section-04"></a>

## 04. PHASE 1 — SYSTEM AUDIT

Trước khi viết code, phân tích các thành phần hiện có:

- Billing pages.
- Pricing components.
- Premium plans.
- Subscription models.
- User models.
- Clerk authentication.
- Teacher approval.
- Student/Teacher roles.
- Entitlement services.
- Credit management.
- Free trial logic.
- Classroom limits.
- Admin Frontend và Backend.
- API routing.
- Middleware.
- MongoDB connection.
- Environment configuration.
- Docker configuration.
- Existing tests.

Kiểm tra Git working tree và giữ nguyên các thay đổi đang thực hiện của người dùng.

Xác định:

1. Thành phần có thể tái sử dụng.
2. Thành phần cần mở rộng.
3. Thành phần cần bổ sung.
4. Các security risks hiện tại liên quan đến Billing.
5. Port Backend thực tế.
6. Endpoint Webhook phù hợp.
7. MongoDB có hỗ trợ multi-document transactions hay không.

Lập implementation plan ngắn gọn, sau đó tiếp tục triển khai.

Không dừng lại ở việc phân tích.

Không tạo hàng loạt file Markdown hoặc tài liệu trung gian.

<a id="section-05"></a>

## 05. PAYMENT PROVIDER STRATEGY

Sử dụng SePay theo mô hình:

Dynamic VietQR + Bank Transfer + Authenticated Webhook.

Không triển khai thêm Stripe, PayPal, VNPay hoặc các payment gateway khác.

Không sử dụng Payment Gateway redirect nếu không cần thiết.

Không yêu cầu người dùng nhập thông tin thẻ ngân hàng.

Luồng chính:

User chọn gói → Backend tạo payment order → Hiển thị VietQR → User chuyển khoản → SePay nhận giao dịch → Webhook gửi đến Backend → Xác thực giao dịch → Cập nhật Subscription → Cập nhật Entitlements → Frontend xác nhận thành công.

Tiền được chuyển trực tiếp vào tài khoản ngân hàng đã cấu hình.

Không giả lập trạng thái thanh toán thành công từ Frontend.

Không triển khai automatic recurring debit vì luồng VietQR không tự động trừ tiền định kỳ.

<a id="section-06"></a>

## 06. OFFICIAL SEPAY DOCUMENTATION

Bắt buộc đọc tài liệu SePay chính thức trước khi triển khai.

Webhook:

https://docs.sepay.vn/tich-hop-webhooks.html

Webhook Integration:

https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook

HMAC Authentication:

https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc

Dynamic QR:

https://docs.sepay.vn/tao-qr-code-vietqr-dong.html

Payment Code:

https://docs.sepay.vn/cau-hinh-chung.html

Sandbox:

https://docs.sepay.vn/test-mode.html

Transaction Simulation:

https://docs.sepay.vn/gia-lap-giao-dich.html

Không sử dụng API contract cũ nếu tài liệu chính thức đã cập nhật.

Không tự suy đoán payload, signature format, response format hoặc API endpoints.

Nếu có khác biệt giữa implementation dự kiến và tài liệu chính thức, ưu tiên contract chính thức của SePay.

<a id="section-07"></a>

## 07. PRICING & BUSINESS RULES

Giữ nguyên hệ thống Pricing hiện tại của KaZhen.

Giá tháng đã thống nhất:

Student Free: 0 VND.

Student Plus: 89.000 VND/tháng.

Teacher Free: 0 VND.

Teacher Pro: 199.000 VND/tháng.

Hỗ trợ Monthly và Yearly billing cycles.

Đọc giá năm từ cấu hình Billing hiện tại.

Nếu chưa có giá năm, sử dụng giá đề xuất:

- Student Plus: 890.000 VND/năm.
- Teacher Pro: 1.990.000 VND/năm.

Các mức giá trên tương đương giảm khoảng 16,67% so với thanh toán từng tháng.

Không hardcode pricing ở nhiều nơi.

Backend phải là single source of truth đối với:

- Plan.
- Billing cycle.
- Price.
- Discounts.
- Free trial eligibility.
- Subscription duration.
- Entitlements.

Frontend không được quyết định số tiền thanh toán.

Không chấp nhận amount, discount, role hoặc subscription expiration do client tự cung cấp.

Lưu snapshot của giá và gói tại thời điểm tạo đơn hàng.

Không thay đổi số tiền của đơn hàng đã tạo khi bảng giá được cập nhật.

### Free Trial

Giữ nguyên chính sách tháng đầu miễn phí đã được triển khai.

Kiểm tra eligibility từ Backend.

Nếu chưa có logic hoàn chỉnh, bổ sung cơ chế nhận ưu đãi nguyên tử và mỗi tài khoản đủ điều kiện chỉ sử dụng được một lần.

Không cho nhận ưu đãi lặp lại bằng concurrent requests.

Nếu order có giá trị 0 VND:

- Không tạo QR.
- Không tạo giao dịch ngân hàng giả.
- Kích hoạt trial bằng Backend transaction.
- Lưu lịch sử claim và entitlement.

Không tự ý thay đổi cách áp dụng ưu đãi tháng đầu cho gói năm nếu business rule hiện tại đã quy định.

Không thêm yêu cầu xác minh số điện thoại hoặc thay đổi Clerk authentication khi chưa được yêu cầu.

<a id="section-08"></a>

## 08. AUTHORIZATION & ROLE MANAGEMENT

Phân biệt rõ:

- User role.
- Subscription plan.
- Subscription status.
- Feature entitlement.

Student Plus không được cấp quyền Teacher.

Teacher Pro không được tự động cấp role Teacher cho Student.

Teacher phải hoàn tất quy trình xét duyệt hiện tại trước khi mua gói Teacher Pro.

Thực hiện toàn bộ kiểm tra quyền ở Backend.

Frontend chỉ dùng để hiển thị trạng thái, không được xem là security boundary.

Không ghi đè role Clerk hoặc quyền Admin thông qua payment webhook.

Giữ nguyên giới hạn Teacher Free:

- Tối đa 5 lớp học.
- Tối đa 10 học sinh mỗi lớp.

Khi Teacher Pro hết hạn:

- Không xóa lớp học.
- Không xóa học sinh.
- Không xóa bài tập.
- Không xóa điểm số.
- Không phá vỡ dữ liệu hiện tại.
- Áp dụng lại các giới hạn tạo lớp và thêm thành viên theo gói Free.

Tái sử dụng entitlement services hiện có thay vì viết logic kiểm tra Premium rải rác.

<a id="section-09"></a>

## 09. CLEAN ARCHITECTURE & PROJECT STRUCTURE

Tuân thủ cấu trúc source code hiện tại.

Phân tách trách nhiệm giữa:

- Payment order management.
- SePay provider integration.
- Webhook authentication.
- Webhook processing.
- Subscription management.
- Entitlement management.
- Payment reconciliation.

Cấu trúc tham khảo, chỉ sử dụng nếu phù hợp với dự án:

```text
payment/
  payment.controller.ts
  payment.service.ts
  payment.repository.ts
  payment.schema.ts
  sepay/
    sepay.service.ts
    sepay-webhook.controller.ts
    sepay-signature.ts

subscription/
  existing subscription modules

billing/
  existing billing modules
```

Không bắt buộc tạo toàn bộ file theo cấu trúc trên.

Nếu dự án đang có module Billing hoặc Payment, ưu tiên mở rộng module đó.

Controllers chỉ chịu trách nhiệm request/response.

Business logic nằm trong service hoặc domain layer phù hợp.

Database operations phải nhất quán với repository/data-access pattern hiện có.

Không tạo microservice thanh toán mới.

Không thêm Redis, Kafka, RabbitMQ hoặc message broker nếu chưa thực sự cần thiết.

Không duplicate models, schemas, services hoặc types.

<a id="section-10"></a>

## 10. DATABASE DESIGN

Audit database hiện tại trước khi tạo schema.

Hệ thống cần quản lý các nhóm dữ liệu sau, có thể tái sử dụng collection hiện có.

### Payment Order

Thông tin tối thiểu:

- Internal order ID.
- Unique payment code.
- User ID.
- Plan ID.
- Billing cycle.
- Pricing snapshot.
- Original amount.
- Discount amount.
- Final payable amount.
- Currency: VND.
- Payment provider.
- Payment status.
- Created at.
- Expires at.
- Paid at.
- Updated at.

### Payment Transaction

Thông tin tối thiểu:

- Provider transaction ID.
- Provider reference code.
- Payment order reference nếu tìm thấy.
- Amount.
- Transfer type.
- Receiving bank account reference.
- Transaction timestamp.
- Processing status.
- Reconciliation reason nếu có.
- Created at.
- Processed at.

Chỉ lưu các trường cần thiết cho đối soát.

Không lưu toàn bộ raw payload vô thời hạn nếu không cần thiết.

### Subscription

Tái sử dụng Subscription hiện có.

Phải hỗ trợ:

- Plan.
- Billing cycle.
- Current period start.
- Current period end.
- Trial eligibility.
- Subscription status.
- Payment order reference hoặc activation reference.
- Renewal history nếu cần.

### Database Constraints

Tạo unique indexes phù hợp cho:

- Payment code.
- Provider + provider transaction ID.
- Subscription activation/payment application reference.
- Free trial claim reference.
- Client idempotency key theo user nếu sử dụng.

Sử dụng index phục vụ truy vấn:

- Payment history.
- Pending orders.
- Subscription expiration.
- Admin transaction search.
- Reconciliation.

Không dùng floating-point để xử lý tiền.

VND phải được lưu và tính dưới dạng số nguyên hợp lệ.

Không sử dụng TTL index để xóa payment orders hoặc lịch sử tài chính chỉ vì checkout đã hết hạn.

### Data Consistency

Xác nhận MongoDB deployment có hỗ trợ transactions.

Nếu có:

- Cập nhật payment transaction, order, subscription và activation record trong transaction phù hợp.
- Rollback toàn bộ nếu có lỗi.
- Xử lý transaction retry an toàn.

Nếu MongoDB local đang chạy standalone:

- Đánh giá việc sử dụng replica set tương thích với môi trường hiện tại.
- Hoặc sử dụng durable, recoverable và idempotent processing mechanism có kiểm thử crash recovery.

Không được dùng chuỗi update rời rạc rồi gọi đó là atomic transaction.

Không âm thầm triển khai một luồng có thể ghi nhận đã trả tiền nhưng không cấp Subscription.

Không xóa hoặc migrate dữ liệu phá hủy dữ liệu cũ.

<a id="section-11"></a>

## 11. PAYMENT ORDER CREATION

Tạo hoặc mở rộng API để khởi tạo thanh toán.

Ví dụ:

POST /api/billing/orders

Client chỉ gửi dữ liệu cần thiết như:

- planId.
- billingCycle.
- Idempotency key nếu áp dụng.

Backend thực hiện:

1. Xác thực Clerk session.
2. Xác định user từ authentication context.
3. Kiểm tra role.
4. Kiểm tra plan hợp lệ.
5. Kiểm tra subscription hiện tại.
6. Kiểm tra ưu đãi.
7. Tính số tiền.
8. Kiểm tra pending order tương đương.
9. Tạo mã thanh toán duy nhất.
10. Lưu pricing snapshot.
11. Tạo QR payment information.
12. Trả về checkout data.

Ngăn tạo trùng đơn khi:

- User double-click.
- Browser gửi lại request.
- Network timeout.
- User mở nhiều tab.
- Concurrent requests.

Áp dụng rate limiting phù hợp.

Không cho client cung cấp userId để tạo đơn thay cho người khác.

<a id="section-12"></a>

## 12. PAYMENT CODE GENERATION

Mã thanh toán phải:

- Được sinh từ Backend.
- Sử dụng cryptographically secure random generator.
- Không thể dự đoán dễ dàng.
- Không chứa email, Clerk ID hoặc thông tin cá nhân.
- Có unique index.
- Khớp cấu hình nhận diện mã thanh toán trên SePay.

Tiền tố dự kiến: KZ.

Ví dụ:

KZ8A92BC71

Sử dụng biến môi trường cho prefix và cấu hình độ dài nếu cần.

Không tự động giả định tiền tố và độ dài đang sử dụng trên SePay.

Phải báo cáo cấu hình mã mà Dashboard SePay cần tương thích.

Không tạo mã thanh toán dựa riêng vào timestamp.

Khi collision xảy ra, tạo lại mã một cách an toàn.

<a id="section-13"></a>

## 13. DYNAMIC VIETQR

Sử dụng Dynamic VietQR theo tài liệu chính thức của SePay.

Thông tin QR phải được tạo từ order đã lưu:

- Receiving bank.
- Account number.
- Exact payable amount.
- Unique payment code.
- Account holder information nếu cần hiển thị.

Sử dụng QR service được tài liệu chính thức hỗ trợ.

Ví dụ format theo tài liệu:

https://vietqr.app/img?acc=ACCOUNT&bank=BANK&amount=AMOUNT&des=PAYMENT_CODE

Kiểm tra lại endpoint và các parameters trước khi sử dụng.

Encode query parameters đúng cách.

Không cho client thay đổi account number hoặc số tiền chính thức của order.

Không gửi thông tin cá nhân không cần thiết đến QR provider.

QR code chỉ hỗ trợ thực hiện chuyển khoản, không phải bằng chứng giao dịch đã thành công.

Có fallback hiển thị thông tin chuyển khoản thủ công nếu QR service lỗi.

<a id="section-14"></a>

## 14. SECURE SEPAY WEBHOOK

Implement endpoint:

POST /api/webhooks/sepay

Endpoint phải có thể nhận request từ SePay mà không yêu cầu Clerk session.

Chỉ miễn Clerk authentication cho đúng webhook route.

Webhook phải sử dụng HMAC-SHA256 bắt buộc.

Không sử dụng unsigned webhook.

Không fallback sang no-authentication khi signature verification thất bại.

### Request Authentication

SePay gửi các headers:

X-SePay-Signature

X-SePay-Timestamp

Theo tài liệu hiện hành, signed message được tạo từ timestamp, dấu chấm và raw request body nguyên bản.

Signature có định dạng:

sha256=HEX_DIGEST

Sử dụng Node.js native crypto hoặc thư viện chuẩn phù hợp với framework.

Phải:

1. Đọc raw request bytes trước khi JSON parser thay đổi nội dung.
2. Validate timestamp header.
3. Validate signature format.
4. Kiểm tra timestamp freshness.
5. Tính HMAC-SHA256 bằng Secret Key.
6. So sánh bằng constant-time comparison.
7. Chỉ parse và xử lý payload sau khi authentication thành công.

Replay protection window mặc định: 300 giây, theo hướng dẫn hiện hành của SePay.

Cho phép clock skew trong phạm vi phù hợp.

Kiểm tra độ dài Buffer trước khi sử dụng timingSafeEqual.

Không sử dụng JSON.stringify(req.body) để tái tạo nội dung đã ký.

Không trim, normalize hoặc thay đổi raw payload trước khi xác minh.

Không log Secret Key.

Không trả về expected signature hoặc thông tin nội bộ khi authentication thất bại.

### Framework Compatibility

Nếu sử dụng Express:

- Kiểm tra thứ tự middleware.
- Đảm bảo route nhận được raw body trước global JSON parser.

Nếu sử dụng NestJS:

- Sử dụng raw body support phù hợp với framework.

Nếu sử dụng Next.js Route Handler:

- Đọc request body nguyên bản bằng API phù hợp trước khi parse.

Chỉ áp dụng phương án đúng với framework thực tế.

Không thay đổi global middleware theo cách làm hỏng các API khác.

### Payload Validation

Validate các trường SePay theo contract chính thức, bao gồm các trường cần thiết:

- id.
- gateway.
- transactionDate.
- accountNumber.
- subAccount.
- code.
- content.
- transferType.
- transferAmount.
- referenceCode.

Xử lý đúng nullable fields và optional fields.

Áp dụng schema validation sau khi xác thực HMAC.

Từ chối malformed payload, invalid content type hoặc oversized request.

Chỉ xử lý giao dịch tiền vào hợp lệ cho tài khoản ngân hàng hoặc VA được cấu hình.

Không kích hoạt Premium cho giao dịch tiền ra.

Không tin tưởng amount, plan hoặc user identity chỉ vì có trong payload.

Đối chiếu toàn bộ với order trong database.

<a id="section-15"></a>

## 15. WEBHOOK PROCESSING & IDEMPOTENCY

Xử lý theo thứ tự:

1. Verify authentication.
2. Validate payload.
3. Identify provider transaction.
4. Kiểm tra idempotency.
5. Xác định payment order.
6. Kiểm tra tài khoản nhận tiền.
7. Kiểm tra mã thanh toán.
8. Kiểm tra số tiền.
9. Kiểm tra trạng thái và thời hạn order.
10. Xác định payment outcome.
11. Cập nhật database một cách nhất quán.
12. Kích hoạt subscription nếu giao dịch hợp lệ.
13. Ghi audit event.
14. Trả về response đúng contract SePay.

Idempotency phải đảm bảo ở cấp database, không chỉ kiểm tra bằng JavaScript.

Cùng một provider transaction ID không được:

- Cấp Premium nhiều lần.
- Cộng thêm thời hạn nhiều lần.
- Cộng thêm Credit nhiều lần.
- Tạo nhiều payment records không hợp lệ.

Phải xử lý được trường hợp nhiều webhook giống nhau đến đồng thời.

Phân biệt:

- Transaction đã tiếp nhận.
- Transaction đang xử lý.
- Transaction đã hoàn tất.
- Transaction cần đối soát.
- Transaction cần retry do lỗi tạm thời.

Không bỏ qua một transaction đã lưu nhưng chưa hoàn thành subscription activation.

### Webhook Response

Trả HTTP 200 hoặc 201 kèm JSON thành công theo tài liệu SePay, ưu tiên HTTP 201 nếu phù hợp.

```json
{
  "success": true
}
```

Chỉ trả acknowledgment thành công sau khi giao dịch đã được ghi nhận bền vững và có cơ chế xử lý hoặc phục hồi đáng tin cậy.

Webhook hợp lệ nhưng cần đối soát:

- Lưu transaction và reconciliation reason.
- Acknowledge thành công sau khi dữ liệu được lưu an toàn.
- Không kích hoạt Premium.

Webhook giả mạo hoặc authentication không hợp lệ:

- Trả HTTP 401 hoặc status phù hợp.
- Không thực hiện business mutation.

Lỗi database tạm thời:

- Không trả thành công giả.
- Trả retryable error phù hợp.
- Đảm bảo xử lý lại an toàn.

Webhook processing phải nhanh.

Không gọi AI, gửi email đồng bộ hoặc thực hiện tác vụ không cần thiết trước khi acknowledge webhook.

<a id="section-16"></a>

## 16. PAYMENT STATE MACHINE

Sử dụng state machine rõ ràng cho payment order.

Các trạng thái tham khảo:

- PENDING.
- PAID.
- EXPIRED.
- CANCELLED.
- NEEDS_REVIEW.

Tái sử dụng enum hiện tại nếu tương thích.

Tách biệt payment status, transaction processing status và subscription status.

Các trường hợp:

Đúng số tiền, đúng mã, đúng tài khoản và đủ điều kiện:

- PAID.
- Activate subscription.

Chuyển thiếu tiền:

- Record transaction.
- NEEDS_REVIEW.
- Không kích hoạt Premium.

Chuyển dư tiền:

- Record transaction.
- NEEDS_REVIEW.
- Không tự động cấp thêm thời hạn.

Sai hoặc thiếu mã:

- Lưu unmatched transaction.
- Chờ đối soát.

Webhook trùng:

- Không cấp quyền lợi lần nữa.
- Phản hồi thành công nếu đã xử lý hoàn tất.

Hai giao dịch khác nhau cho cùng một order:

- Không cấp Premium hai lần.
- Đưa giao dịch thừa vào đối soát.

User hủy order nhưng vẫn chuyển khoản:

- NEEDS_REVIEW.

Webhook đến muộn:

- Phân biệt thời điểm chuyển khoản và thời điểm webhook được nhận.
- Nếu giao dịch thực tế xảy ra trong thời hạn order và đáp ứng điều kiện, có thể xử lý thành công theo chính sách.
- Nếu chuyển tiền sau khi order hết hạn, đưa vào đối soát.

Không được làm mất giao dịch hợp lệ chỉ vì SePay gửi webhook chậm.

Không tự động hoàn tiền hoặc chuyển tiền ra khỏi tài khoản ngân hàng.

<a id="section-17"></a>

## 17. SUBSCRIPTION ACTIVATION & RENEWAL

Subscription chỉ được kích hoạt sau khi:

- Payment transaction được xác thực.
- Order matching thành công.
- Amount chính xác.
- Receiving account chính xác.
- Database consistency được đảm bảo.

Hỗ trợ:

- Monthly subscription.
- Yearly subscription.
- Trial subscription.
- Manual renewal.
- Expired subscription.

Nếu gia hạn cùng plan khi subscription còn hiệu lực:

- Cộng thời hạn vào ngày hết hạn hiện tại.

Nếu subscription đã hết hạn:

- Bắt đầu thời hạn mới từ thời điểm kích hoạt.

Sử dụng calendar-based billing period phù hợp.

Không mặc định mọi tháng đều có 30 ngày hoặc mọi năm đều có 365 ngày.

Kiểm tra các edge cases như cuối tháng và năm nhuận.

Nếu user đang có subscription khác hoặc chuyển billing cycle:

- Áp dụng business rules hiện tại.
- Nếu chưa có chính sách chuyển gói rõ ràng, không tự ý triển khai proration, refund hoặc ghi đè entitlement đang còn hiệu lực.

Không cho phép activation mới làm giảm thời hạn gói đã mua.

Không reset hoặc cấp trùng Credit khi webhook retry.

Không thay đổi cơ chế AI, Gemini, AI Local hoặc Credit đã triển khai.

Chỉ kết nối subscription activation với entitlement/credit lifecycle hiện tại.

<a id="section-18"></a>

## 18. MODERN BILLING UI/UX

Sử dụng design system hiện tại của KaZhen.

Giữ brand color cam KaZhen kết hợp neutral colors.

Không lạm dụng màu cam, gradient, border hoặc shadow.

Không thiết kế giao diện theo phong cách AI-generated thiếu nhất quán.

Không viết lại toàn bộ Billing page nếu giao diện hiện tại đã tốt.

### Billing Page Sections

Section 1 — Current Membership

- Current plan.
- Subscription status.
- Expiration date.
- Remaining subscription period.
- Upgrade hoặc Renew action phù hợp.

Section 2 — Pricing Plans

- Monthly/Yearly toggle ở vị trí phù hợp.
- Giá chính xác.
- Discount theo năm.
- Free trial eligibility.
- Feature comparison.
- Highlight current plan.
- Disable invalid plan purchases.

Section 3 — Payment History

- Order ID.
- Plan.
- Billing cycle.
- Amount.
- Created date.
- Payment status.
- View transaction details.

Section 4 — Payment Support

- Hướng dẫn thanh toán.
- Hướng dẫn khi đã chuyển khoản nhưng chưa được xác nhận.
- Mã đơn hàng để liên hệ hỗ trợ.
- Thông tin về việc gia hạn thủ công.

Không hiển thị fake transaction data hoặc fake revenue.

### Responsive Design

Hỗ trợ Desktop, Tablet và Mobile.

Đảm bảo:

- Accessibility.
- Keyboard navigation.
- Focus states.
- Proper contrast.
- Screen reader labels.
- Consistent spacing.
- Loading skeletons.
- Empty states.
- Error states.
- Không layout shift không cần thiết.

<a id="section-19"></a>

## 19. CHECKOUT PAGE

Tạo Checkout page hoặc mở rộng flow hiện có.

Ưu tiên trang Checkout riêng, tránh modal lồng nhiều lớp.

Desktop: two-column layout.

Mobile: single-column layout.

### Checkout Header

- Breadcrumb hoặc nút quay lại.
- Tiêu đề thanh toán.
- Secure payment indicator.

### Payment QR Section

Hiển thị:

- VietQR.
- Exact amount.
- Bank name.
- Account holder.
- Account number.
- Payment content.
- Copy buttons.
- QR countdown.
- Payment status.

### Order Summary Section

Hiển thị:

- Selected plan.
- Billing cycle.
- Original price.
- Discount.
- Trial benefit nếu đủ điều kiện.
- Final payable amount.
- Subscription duration.

### Payment Status Section

Hỗ trợ:

- Waiting for payment.
- Verifying payment.
- Payment confirmed.
- Expired order.
- Cancelled order.
- Reconciliation required.
- Network error.

Khi pending:

Hiển thị nội dung tự nhiên:

"KaZhen đang chờ xác nhận giao dịch của bạn."

Khi thành công:

"Thanh toán thành công! Gói thành viên của bạn đã được kích hoạt."

Không hiển thị thành công trước khi Backend xác nhận subscription activation.

### Countdown

Order expiration mặc định đề xuất: 15 phút.

Sử dụng expiresAt từ server.

Không sử dụng countdown của client làm nguồn xác định order expiration.

Reload hoặc đóng trình duyệt không được làm reset expiration.

Không tự động tạo order mới sau khi hết hạn nếu user chưa yêu cầu.

<a id="section-20"></a>

## 20. REAL-TIME PAYMENT STATUS

Ưu tiên polling nhẹ, không tạo WebSocket service riêng chỉ để cập nhật payment.

Ví dụ:

GET /api/billing/orders/:orderId

Polling interval: khoảng 3–5 giây khi checkout đang pending.

Tái sử dụng React Query, SWR hoặc data-fetching solution hiện tại nếu có.

Yêu cầu:

- Không polling khi order đã hoàn tất.
- Dừng khi component unmount.
- Giảm hoặc dừng polling khi tab không hoạt động.
- Áp dụng backoff khi network error.
- Không tạo nhiều polling loops.
- Không cache payment status bằng public/shared cache.
- Refetch subscription và entitlement sau khi thành công.

Khi user reload hoặc mở lại checkout:

- Khôi phục trạng thái từ Backend.
- Không tạo order trùng.

Nút "Tôi đã chuyển khoản", nếu có, chỉ được trigger kiểm tra trạng thái.

Không được trực tiếp đánh dấu order PAID.

<a id="section-21"></a>

## 21. SUBSCRIPTION EXPIRATION

Backend phải kiểm tra subscription expiration khi truy cập protected features.

Không phụ thuộc hoàn toàn vào scheduled jobs hoặc Frontend state.

Khi hết hạn:

- Áp dụng quyền lợi Free.
- Giữ nguyên dữ liệu đã tạo.
- Cập nhật trạng thái Billing.
- Chặn tính năng vượt entitlement.

Tái sử dụng scheduled tasks hoặc notification system hiện tại nếu đã có.

Nếu chưa có, ưu tiên hiển thị thông báo gia hạn trong Billing thay vì thêm background infrastructure phức tạp.

Có thể hỗ trợ nhắc gia hạn trước 7, 3 và 1 ngày nếu phù hợp với hệ thống notification hiện có.

Không hiển thị nội dung gây hiểu lầm rằng gói sẽ tự động trừ tiền.

<a id="section-22"></a>

## 22. ADMIN PAYMENT MANAGEMENT

Tích hợp vào hệ thống Admin Frontend và Backend hiện tại.

Không xây dựng một Admin application mới.

### Dashboard Overview

Hiển thị dữ liệu thực:

- Total confirmed payments.
- Collected revenue.
- Active paid subscriptions.
- Trial subscriptions.
- Pending orders.
- Unmatched transactions.
- Transactions requiring reconciliation.

Không tính free trial là doanh thu.

Không tính pending orders là doanh thu.

Phân biệt tổng tiền nhận được và doanh thu từ đơn hàng đã xác nhận.

### Payment Orders Table

Các cột phù hợp:

- Order ID.
- User.
- Plan.
- Billing cycle.
- Expected amount.
- Payment status.
- Created date.
- Paid date.
- Actions.

Hỗ trợ:

- Search.
- Filters.
- Pagination.
- Date range.
- Status filtering.
- Plan filtering.
- Transaction details.

### Reconciliation Section

Admin có thể:

- Xem giao dịch chưa khớp.
- Xem giao dịch thiếu hoặc dư tiền.
- Xem giao dịch đến muộn.
- Xem duplicate payment.
- Xem reason và processing history.
- Đối chiếu transaction với order.

Manual reconciliation phải kiểm tra quyền Admin và sử dụng transaction thực đã được ghi nhận.

Không triển khai nút Mark as Paid có thể tùy ý tạo giao dịch giả.

Nếu cần cấp gói thủ công, sử dụng admin entitlement grant riêng biệt, không ghi nhận là doanh thu hoặc giao dịch ngân hàng.

Mọi manual adjustment cần:

- Admin identity.
- Reason.
- Timestamp.
- Previous state.
- New state.
- Audit log.

Không cho Admin frontend bỏ qua Backend authorization.

Không cho phép sửa hoặc xóa payment history tùy ý.

<a id="section-23"></a>

## 23. PAYMENT SECURITY REQUIREMENTS

Áp dụng security best practices phù hợp với OWASP.

### Authentication & Authorization

- Clerk session verification.
- RBAC.
- Object-level authorization.
- Order ownership validation.
- Admin permission verification.
- Prevent IDOR/BOLA.
- Prevent privilege escalation.

### Webhook Protection

- HMAC-SHA256.
- Raw body verification.
- Timestamp verification.
- Constant-time signature comparison.
- Replay protection.
- Payload validation.
- Request size limits.
- Database-level idempotency.
- Safe retry mechanism.

### Payment Integrity

- Server-side pricing.
- Immutable order pricing snapshot.
- Exact amount validation.
- Currency validation theo phương thức VND đã cấu hình.
- Bank account validation.
- Payment code validation.
- Order state validation.
- Atomic hoặc recoverable activation.
- Race condition prevention.

### API Security

- Rate limiting.
- Input validation.
- NoSQL injection prevention.
- Mass assignment prevention.
- CORS configuration phù hợp.
- CSRF protection khi sử dụng cookie-based authentication.
- Secure response headers.
- Generic error responses.
- Không expose internal stack traces.

Không tin tưởng X-Forwarded-For hoặc proxy headers nếu trusted proxy configuration chưa chính xác.

IP allowlist nếu sử dụng chỉ là lớp bảo vệ bổ sung, không thay thế HMAC.

Không áp dụng rate limiting quá thấp khiến SePay retry hợp lệ bị chặn.

### Secret Management

- Secret Key chỉ tồn tại ở Backend.
- Không sử dụng NEXT_PUBLIC_ cho Secret Key.
- Không commit secret.
- Không gửi secret vào browser.
- Không ghi secret vào logs.
- Không đưa secret vào test reports.
- Không đọc hoặc in toàn bộ file .env trong báo cáo.

Nếu phát hiện secret đã bị commit:

- Báo cáo nguy cơ.
- Yêu cầu rotate secret.
- Không tự ý rewrite Git history.

### Logging & Privacy

Sử dụng structured logging hiện tại.

Chỉ log thông tin cần thiết:

- Request ID.
- Order ID.
- Provider transaction ID.
- Processing outcome.
- Error category.
- Processing duration.

Mask thông tin tài chính và dữ liệu cá nhân khi phù hợp.

Không log toàn bộ request headers hoặc raw bank transaction payload trong production.

<a id="section-24"></a>

## 24. ENVIRONMENT CONFIGURATION

Sử dụng server-side environment variables.

Các biến đề xuất:

```dotenv
SEPAY_ENABLED=false
SEPAY_ENVIRONMENT=sandbox
SEPAY_WEBHOOK_SECRET=
SEPAY_BANK_NAME=
SEPAY_ACCOUNT_NUMBER=
SEPAY_ACCOUNT_NAME=
SEPAY_PAYMENT_PREFIX=KZ
SEPAY_ORDER_EXPIRY_MINUTES=15
SEPAY_WEBHOOK_TOLERANCE_SECONDS=300
```

Điều chỉnh tên biến theo convention hiện tại.

Chỉ bổ sung biến thực sự được sử dụng.

Không tự ý ghi đè .env hiện có.

Cập nhật .env.example bằng placeholder, không chứa dữ liệu bí mật.

Kiểm tra .gitignore để đảm bảo file môi trường thật không bị commit.

Validate required configuration khi bật payment.

Nếu thiếu configuration:

- Payment feature phải fail closed.
- Không cho tạo checkout không hợp lệ.
- Không bypass webhook authentication.
- Hiển thị thông báo dịch vụ thanh toán chưa khả dụng.

Không làm crash toàn bộ ứng dụng chỉ vì payment chưa được cấu hình trong môi trường development không bật tính năng.

API Token SePay chỉ cần bổ sung nếu thực sự triển khai chức năng gọi Transaction API hoặc reconciliation API.

Không yêu cầu API Token nếu chỉ sử dụng VietQR và webhook.

<a id="section-25"></a>

## 25. SANDBOX & PRODUCTION ISOLATION

Tách biệt sandbox và live bằng:

- Environment configuration.
- Webhook secrets.
- Database hoặc dữ liệu môi trường tách biệt.
- Bank account configuration phù hợp.
- Provider transaction namespace nếu cần.

Không cho sandbox webhook kích hoạt Premium trên production.

Không cho phép frontend tự chọn sandbox/live mode để bypass security.

Không sử dụng development bypass authentication trong production.

Không thêm mock payment success route công khai.

Test fixtures và fake payment data chỉ được sử dụng trong môi trường test.

<a id="section-26"></a>

## 26. LOCAL DEVELOPMENT & NGROK

Ngrok đã được cấu hình.

Public domain:

https://prescribe-vindicate-marvelous.ngrok-free.dev

Local forwarding:

http://localhost:3001

Expected webhook:

POST /api/webhooks/sepay

Không hardcode Ngrok domain trong production business logic.

Không cần cài đặt lại Ngrok.

Kiểm tra Backend có listen đúng port và endpoint có accessible qua tunnel.

Đảm bảo các middleware hoặc reverse proxy không làm thay đổi raw request body.

Có thể bổ sung script dev:payment nếu phù hợp với cấu trúc scripts hiện tại, nhưng không bắt buộc tạo thêm dependency chỉ để chạy Ngrok.

Không tự động expose MongoDB, AI service hoặc development debugging endpoints.

Nếu sử dụng Docker, chỉ cập nhật configuration cần thiết để Backend nhận request.

Ngrok inspection UI có thể sử dụng:

http://127.0.0.1:4040

Không chia sẻ dữ liệu tài chính hoặc secret từ inspection logs.

<a id="section-27"></a>

## 27. RELIABILITY & PAYMENT RECONCILIATION

Webhook delivery không được xem là đảm bảo tuyệt đối.

Hệ thống phải xử lý:

- Backend offline.
- Network timeout.
- Database timeout.
- Duplicate delivery.
- Manual webhook replay.
- Delayed delivery.
- Processing interruption.
- Application restart.

Tái sử dụng SePay webhook retry mechanism.

Tham khảo tài liệu chính thức về retry limits.

Không giả định SePay sẽ retry vô thời hạn.

Cung cấp quy trình đối soát giao dịch bị bỏ sót thông qua:

- SePay webhook logs và manual resend.
- Admin reconciliation.
- Transaction API nếu được cấu hình và thực sự cần thiết.

Không triển khai periodic reconciliation API worker nếu chưa có API credentials và chưa cần thiết.

Không đánh dấu payment hoàn tất nếu subscription activation chưa được xử lý hoặc chưa có cơ chế phục hồi bền vững.

<a id="section-28"></a>

## 28. TESTING STRATEGY

Phải sử dụng test framework hiện có.

Không tạo test infrastructure trùng lặp.

### Unit Tests

Kiểm thử:

- Price calculation.
- Monthly/Yearly billing.
- Trial eligibility.
- Payment code generation.
- QR URL generation.
- HMAC signature verification.
- Timestamp validation.
- Payment state transitions.
- Subscription activation.
- Subscription renewal.
- Calendar-based expiration.
- Entitlement validation.

### Webhook Security Tests

Kiểm thử:

- Valid HMAC signature.
- Missing signature.
- Invalid signature.
- Incorrect Secret Key.
- Modified raw body.
- Different JSON whitespace.
- Unicode payload.
- Missing timestamp.
- Invalid timestamp.
- Expired timestamp.
- Future timestamp ngoài tolerance.
- Invalid signature length.
- Malformed JSON.
- Oversized request.
- Unsupported content type.
- Replay request.

### Payment Integration Tests

Kiểm thử:

- Successful Student Plus payment.
- Successful Teacher Pro payment.
- Monthly payment.
- Yearly payment.
- Free trial claim.
- Duplicate order creation.
- Duplicate provider transaction.
- Concurrent identical webhooks.
- Concurrent different transactions for one order.
- Incorrect amount.
- Underpayment.
- Overpayment.
- Wrong payment code.
- Missing payment code.
- Wrong receiving account.
- Outgoing bank transaction.
- Unknown order.
- Cancelled order.
- Expired order.
- Valid transfer with delayed webhook.
- Database failure.
- Retry after failure.
- Application interruption during activation.
- Subscription already active.
- Renewal after expiration.

### Authorization Tests

Kiểm thử:

- User chưa đăng nhập.
- User truy cập order của người khác.
- Student mua Teacher Pro trái quyền.
- User gọi Admin endpoint.
- Client thay đổi amount.
- Client thay đổi userId.
- Client thay đổi role.
- Client tự gửi payment success status.
- Sandbox webhook gửi vào production.
- Concurrent free trial claims.

### UI & E2E Tests

Sử dụng Browser MCP hoặc Playwright nếu khả dụng.

Kiểm thử:

- Chọn plan.
- Monthly/Yearly toggle.
- Checkout creation.
- QR display.
- Copy payment information.
- Countdown.
- Pending state.
- Reload checkout.
- Polling lifecycle.
- Payment confirmation.
- Subscription update.
- Payment history.
- Expired order.
- Error recovery.
- Admin transaction details.
- Reconciliation UI.
- Mobile responsiveness.
- Accessibility.

Không thực hiện chuyển tiền thật.

Không sử dụng production database để test.

Không giả mạo test result.

<a id="section-29"></a>

## 29. SECURITY AUDIT

Sau implementation, sử dụng MCP Safe và các security tools hiện có.

Thực hiện audit đặc biệt đối với:

- Webhook endpoint.
- Payment creation endpoint.
- Order status endpoint.
- Subscription activation.
- Admin reconciliation.
- Authentication middleware.
- Secret configuration.
- Database transaction handling.

Kiểm tra dependency vulnerabilities bằng package manager phù hợp.

Không chạy lệnh force-upgrade dependencies gây breaking changes mà chưa đánh giá.

Sửa các lỗi security thuộc phạm vi triển khai.

Phân loại findings:

- Critical.
- High.
- Medium.
- Low.

Không tuyên bố hệ thống production-ready nếu còn Critical hoặc High vulnerabilities chưa xử lý.

<a id="section-30"></a>

## 30. CODE OPTIMIZATION

Sử dụng Ponytail xuyên suốt và Shrink Anything ở giai đoạn cuối nếu khả dụng.

Kiểm tra:

- Duplicate logic.
- Unnecessary abstractions.
- Unused components.
- Redundant API calls.
- Polling overhead.
- Unnecessary state.
- Repeated database queries.
- Missing indexes.
- Unused imports.
- Unnecessary dependencies.
- Overly complex functions.

Không tối ưu bằng cách loại bỏ:

- HMAC verification.
- Input validation.
- Authorization.
- Unique constraints.
- Transaction consistency.
- Audit logging.
- Idempotency.
- Error handling.
- Security tests.

Sau optimization phải chạy lại tests.

Không làm thay đổi chức năng ngoài phạm vi Billing và Payment.

<a id="section-31"></a>

## 31. FINAL BUILD & VERIFICATION

Sau khi triển khai:

1. Run formatter cho các file đã chỉnh sửa.
2. Run lint.
3. Run type checking.
4. Run unit tests.
5. Run integration tests.
6. Run webhook security tests.
7. Run E2E tests nếu môi trường hỗ trợ.
8. Run security audit.
9. Run dependency audit.
10. Run production build cho các workspace liên quan.
11. Kiểm tra environment configuration.
12. Kiểm tra Git diff.
13. Kiểm tra không có secret hoặc file tạm bị thêm vào Git.

Sử dụng package manager và scripts thực tế của dự án.

Không tự ý thay đổi toàn bộ workspace để sửa unrelated errors.

Nếu phát hiện lỗi tồn tại trước implementation, phân biệt với lỗi do thay đổi mới gây ra.

Không tự động git commit, git push hoặc deploy.

<a id="section-32"></a>

## 32. DEFINITION OF DONE

Chỉ xem tính năng hoàn thành khi các điều kiện trong phạm vi local development đã được xác minh:

- Tạo được payment order hợp lệ.
- Backend quyết định chính xác giá.
- VietQR chứa đúng dữ liệu.
- Webhook HMAC được xác minh đúng.
- Invalid webhook bị từ chối.
- Duplicate webhook không cấp quyền lợi nhiều lần.
- Payment và Subscription consistency được đảm bảo.
- Giao dịch bất thường được lưu để đối soát.
- User được cập nhật Premium đúng gói và đúng thời hạn.
- Free trial không bị claim trùng.
- Billing UI hiển thị trạng thái thực.
- Payment history hoạt động.
- Admin quản lý được giao dịch.
- Role và entitlement được bảo vệ.
- Existing AI/Credit logic không bị thay đổi ngoài phạm vi tích hợp.
- Không expose secrets.
- Không có lỗi Critical/High chưa được xử lý trong phần triển khai.
- Tests và production build liên quan thành công.

Phân biệt rõ:

- Implementation complete.
- Local automated tests passed.
- Sandbox integration verified.
- Live payment verified.
- Production deployment ready.

Không đánh đồng các trạng thái trên.

<a id="section-33"></a>

## 33. FINAL DELIVERY REPORT

Khi hoàn thành, cung cấp báo cáo ngắn gọn gồm:

### Implementation Summary

Những tính năng đã triển khai.

### Architecture Changes

Modules, database schemas và API routes đã thay đổi.

### Files Changed

Các file quan trọng được thêm hoặc chỉnh sửa.

### Security Summary

Security controls và security findings.

### Testing Results

Bảng kết quả:

Test Suite | Passed | Failed | Skipped | Notes.

### Tools Used

Báo cáo thực tế:

- Ponytail.
- Shrink Anything.
- MCP Safe.
- UI/UX Skills.
- Browser/Testing Tools.

Chỉ đánh dấu đã sử dụng nếu thực sự sử dụng.

### Environment Variables

Các biến người dùng cần tự điền, không hiển thị giá trị bí mật.

### SePay Configuration

Xác nhận:

- Webhook URL.
- Backend port.
- Authentication method.
- Payment code format.
- Sandbox/live environment.
- Required retry configuration.

### Manual Verification

Hướng dẫn người dùng:

1. Điền environment variables.
2. Khởi động Backend.
3. Khởi động Ngrok.
4. Tạo checkout từ KaZhen.
5. Dùng SePay Test Mode để mô phỏng giao dịch.
6. Kiểm tra webhook logs.
7. Kiểm tra payment status.
8. Kiểm tra subscription.
9. Kiểm tra Admin payment history.

### Remaining Issues

Báo cáo rõ:

- Blockers.
- Tests chưa chạy.
- Configuration chưa có.
- Security concerns còn tồn tại.
- Các quyết định nghiệp vụ cần người dùng xác nhận.

Không che giấu lỗi build hoặc test failures.

Không tạo thêm tài liệu dài trong repository nếu không cần.

<a id="section-34"></a>

## 34. EXECUTION ORDER

Thực hiện tuần tự:

Phase 1: Audit existing source code.

Phase 2: Create concise implementation plan.

Phase 3: Implement database and payment domain.

Phase 4: Integrate SePay VietQR and secure webhook.

Phase 5: Integrate subscription and entitlement.

Phase 6: Implement Billing and Checkout UI.

Phase 7: Integrate Admin Payment Management.

Phase 8: Execute automated tests.

Phase 9: Perform MCP Safe security audit.

Phase 10: Optimize code with Ponytail and Shrink Anything.

Phase 11: Run final tests and production build.

Phase 12: Deliver implementation report.

Start implementation now.

Do not stop after analysis.

Do not ask the user to repeat configuration that has already been provided.

Preserve existing functionality, maintain clean architecture, and prioritize financial correctness and security over implementation speed.
