# KaZhen

### AI-Powered Chinese Learning Platform

KaZhen là nền tảng học tiếng Trung tích hợp trí tuệ nhân tạo, được xây dựng nhằm kết nối người học và giáo viên trong một hệ sinh thái học tập thông minh, tương tác và cá nhân hóa.

Thay vì chỉ cung cấp các bài học truyền thống, KaZhen ứng dụng AI vào quá trình xây dựng học liệu, luyện tập, giải đáp kiến thức và hỗ trợ người dùng trong toàn bộ quá trình sử dụng nền tảng.

<img width="1903" height="946" alt="image" src="https://github.com/user-attachments/assets/7d02bddc-2d0e-4f84-8b72-c2d30d985f89" />

---

## Tổng quan sản phẩm

KaZhen hướng đến giải quyết những vấn đề thường gặp trong quá trình dạy và học ngoại ngữ:

| Vấn đề | Giải pháp của KaZhen |
|---|---|
| Giáo viên mất nhiều thời gian soạn bài | Tự động tạo học liệu từ tài liệu PDF bằng AI |
| Hình thức học thiếu tương tác | Luyện tập thông qua Mini Learning Games |
| Người học gặp khó khăn khi tự học | Trợ lý AI hỗ trợ theo ngữ cảnh |
| Khó quản lý tiến độ học tập | Theo dõi kết quả và bài tập |
| Chi phí sử dụng AI | Triển khai mô hình AI trên hạ tầng riêng |

## Tính năng nổi bật

### 01. AI-Powered Lesson Generation

Hệ thống hỗ trợ giáo viên chuyển đổi tài liệu giảng dạy thành nội dung luyện tập thông qua mô hình AI.

- Phân tích và trích xuất nội dung từ tài liệu PDF.
- Nhận diện văn bản trong tài liệu hình ảnh bằng OCR.
- Khai thác kiến thức từ vựng, ngữ pháp và cấu trúc câu tiếng Trung.
- Tự động tạo bản nháp bài tập dựa trên học liệu.
- Cho phép giáo viên kiểm tra và điều chỉnh nội dung trước khi giao bài.

Quy trình xử lý:

**PDF → Text Extraction / OCR → AI Analysis → Lesson Generation → Teacher Review → Publish**

### 02. Context-Aware AI Assistant

Trợ lý AI chuyên biệt được định hướng hoạt động trong phạm vi dữ liệu, kiến thức và nghiệp vụ của KaZhen.

Khác với chatbot hỏi đáp thông thường, trợ lý AI hướng đến khả năng hiểu ngữ cảnh trang đang truy cập và hỗ trợ người dùng dựa trên thông tin liên quan trong hệ thống.

| Hỗ trợ học tập | Hỗ trợ hệ thống |
|---|---|
| Giải thích câu hỏi đang làm | Hướng dẫn quản lý tài khoản |
| Tóm tắt nội dung bài học | Giải đáp về gói thành viên |
| Gợi ý lời giải | Hướng dẫn đăng ký làm giáo viên |
| Tra cứu bài tập chưa hoàn thành | Hướng dẫn sử dụng chức năng |
| Hỗ trợ theo dõi tiến độ | Giải đáp nghiệp vụ theo vai trò |

Mục tiêu là xây dựng một trợ lý AI có khả năng đồng hành cùng người dùng mà không cần rời khỏi trang đang học hoặc làm việc.

### 03. Interactive Learning Experience

KaZhen mang đến trải nghiệm học tập tương tác thông qua các dạng bài luyện tập và Mini Learning Games.

- Luyện tập từ vựng và ngữ pháp.
- Ghép cặp và nhận diện kiến thức.
- Luyện nghe và phản xạ ngôn ngữ.
- Phản hồi kết quả bằng mascot KaZhen.
- Theo dõi tiến độ và phần thưởng học tập.

Giao diện luyện tập được thiết kế nhất quán, kết hợp phản hồi trực quan nhằm tạo động lực và duy trì thói quen học tập.

### 04. Classroom Management

Cung cấp môi trường hỗ trợ giáo viên tổ chức và quản lý hoạt động giảng dạy trên cùng một nền tảng.

- Tạo và quản lý lớp học.
- Quản lý học viên.
- Đăng tải tài liệu giảng dạy.
- Soạn bài và giao bài tập.
- Theo dõi kết quả học tập.
- Chấm bài nói và viết theo tiêu chí đánh giá.

### 05. Gamification

Tích hợp các yếu tố trò chơi nhằm tăng mức độ tương tác và tạo động lực học tập.

- Weekly Challenge.
- Bảng xếp hạng trong lớp.
- Hệ thống phần thưởng.
- Theo dõi tiến độ học tập.
- Mascot tương tác theo kết quả luyện tập.

### 06. Membership & Access Control

Hệ thống được tổ chức theo ba nhóm người dùng chính:

| Vai trò | Chức năng |
|---|---|
| Student | Học tập, luyện tập và sử dụng trợ lý AI |
| Teacher | Quản lý lớp, soạn bài, giao bài và đánh giá |
| Administrator | Quản lý người dùng và vận hành hệ thống |

Định hướng tích hợp gói thành viên, quản lý hạn mức sử dụng AI và thanh toán nhằm hỗ trợ mô hình vận hành lâu dài.

---

## Artificial Intelligence

KaZhen sử dụng Local AI thay vì phụ thuộc hoàn toàn vào các dịch vụ mô hình ngôn ngữ thương mại.

| Thành phần | Vai trò |
|---|---|
| Qwen | Phân tích học liệu và sinh nội dung |
| PaddleOCR | Nhận diện văn bản từ hình ảnh |
| AI Service | Trung gian kết nối ứng dụng với mô hình AI |
| Context-Aware Assistant | Hỗ trợ học tập và nghiệp vụ theo ngữ cảnh |

Cách tiếp cận này hướng đến khả năng chủ động kiểm soát hạ tầng, dữ liệu, chi phí và phạm vi hoạt động của AI.

## System Architecture

KaZhen được phát triển theo kiến trúc Monorepo, phân tách các thành phần giao diện, nghiệp vụ và xử lý AI thành những ứng dụng riêng biệt.

**Web Application — Next.js**

Phụ trách giao diện, trải nghiệm học tập, quản lý lớp học và tương tác người dùng.

**Backend API — NestJS**

Xử lý nghiệp vụ, quản lý dữ liệu, xác thực, phân quyền và giao tiếp giữa các thành phần hệ thống.

**AI Service**

Đóng vai trò trung gian kết nối Backend API với mô hình AI local và các công cụ xử lý tài liệu.

**Local AI Infrastructure**

Cung cấp khả năng suy luận mô hình ngôn ngữ và nhận diện văn bản phục vụ các tính năng AI.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, Tailwind CSS |
| Backend | NestJS, Node.js, REST API |
| Database | MongoDB |
| Authentication | Clerk |
| Artificial Intelligence | Qwen |
| Optical Character Recognition | PaddleOCR |
| Workspace | pnpm, Monorepo |
| Infrastructure | Docker, Docker Compose |
| Deployment | Vercel, Render configuration |

## Repository Structure

| Directory / File | Description |
|---|---|
| apps/web | Web application |
| apps/api | Backend API |
| apps/ai-service | AI integration service |
| docs | Product and technical documentation |
| .github/workflows | Automation workflows |
| compose.yaml | Application containers |
| compose.ai.yaml | AI infrastructure containers |
| start-local.ps1 | Local startup automation |

## Engineering Practices

Dự án hướng đến các nguyên tắc phát triển phần mềm có khả năng bảo trì và mở rộng:

- Separation of Concerns.
- Modular Architecture.
- Role-based Access Control.
- API Contract Validation.
- Database Integration Testing.
- Containerized Development.
- Product Requirements & Technical Documentation.

## Development Status

| Giai đoạn | Phạm vi | Trạng thái |
|---|---|---|
| V1 | Học tập, luyện tập, audio và tiến độ | Đã nghiệm thu phạm vi V1 B |
| V2 | Weekly Challenge và bảng xếp hạng | Đã có tính năng, còn các hạng mục cần xác minh |
| V3 | Bài nói, bài viết và đánh giá | Đang rà soát và hoàn thiện |
| AI Lesson Generation | Soạn bài từ PDF bằng Local AI | Đã có luồng tạo bản nháp |
| AI Assistant | Trợ lý theo ngữ cảnh và nghiệp vụ | Đang phát triển |

Trạng thái tham chiếu theo tài liệu dự án ngày 04/12/2026.

## Documentation

| Document | Description |
|---|---|
| [Product Requirements](docs/prd.md) | Phạm vi và yêu cầu sản phẩm |
| [System Architecture](docs/plan.md) | Kiến trúc hệ thống |
| [Design Guidelines](docs/design-guidelines.md) | Nguyên tắc thiết kế giao diện |
| [API Contract](docs/api/contract.md) | Đặc tả API |
| [Database Design](docs/api/database.md) | Thiết kế cơ sở dữ liệu |
| [Teacher Operations](docs/teacher-operations-manual.md) | Nghiệp vụ giáo viên |
| [Local AI Guide](docs/pdf-review-local.md) | Cấu hình và vận hành AI local |
| [Deployment Guide](docs/deployment.md) | Hướng dẫn triển khai |
| [QA & Validation](docs/validation/practice-pdf-2026-12-04.md) | Kết quả kiểm thử |

## Project Vision

KaZhen hướng đến xây dựng một nền tảng giáo dục nơi trí tuệ nhân tạo không chỉ hỗ trợ giải đáp kiến thức mà còn tham gia vào quá trình xây dựng học liệu, cá nhân hóa trải nghiệm và vận hành hệ thống.

Dự án là sự kết hợp giữa Fullstack Development, Artificial Intelligence, Software Architecture và User Experience.

---

### Author

**Quách Hoàng Kha**

[GitHub](https://github.com/HuangKha097)

**KaZhen — Learn smarter, grow together.**
