# P5-01 — Tiến độ triển khai & Nghiệm thu Preview Online (Vercel & Render)

Ngày cập nhật: 2026-10-01  
Trạng thái: **In Progress** (Backend Render & Vercel Web đã online; 8/8 probe tests ĐẠT; đang hướng dẫn đồng bộ biến môi trường client build trên Vercel)  
Ticket: **P5-01 — Deploy phiên bản ứng dụng đầy đủ lên một preview ổn định Vercel/Render; environment, health và pipeline phù hợp budget.**  
Tham chiếu: [kanban.md](../kanban.md) Phase 5, [plan.md](../plan.md) §7.1, §7.2, §7.3, §9.2, [AGENTS.md](../../AGENTS.md) §6  
Bằng chứng máy đọc được: [P5-01-preview-evidence.json](./P5-01-preview-evidence.json)  

---

## 1. Mục tiêu và phạm vi ticket

- **Mục tiêu:** Đưa toàn bộ ứng dụng KaZhen V1 B (gồm Backend API NestJS và Frontend Web Next.js) lên một môi trường preview online công khai, ổn định trong ngân sách **0 USD/tháng** (Render Free Singapore + Vercel Hobby), sử dụng domain mặc định (`*.onrender.com` và `*.vercel.app`) theo Quyết định 7A, 9A.
- **Ràng buộc nghiêm ngặt (Plan §7.3 & AGENTS.md §6):**
  - Không bịa đặt hoặc giả định URL deployment nếu chưa kiểm chứng trực tiếp trên môi trường thực tế.
  - CORS allowlist và Clerk `authorizedParties` phải khớp chính xác domain frontend, tuyệt đối cấm wildcard `*.vercel.app`.
  - Giữ bí mật toàn bộ keys/secrets, không commit secrets vào Git.
  - Sử dụng Clerk Development instance (tối đa 100 users) và MongoDB Atlas cụm AWS Singapore M0.

---

## 2. Kết quả kiểm chứng tự động môi trường thực tế (Live Probe)

Đã chạy kiểm chứng trực tiếp bằng script [`.tools/preview-probe.mjs`](../../.tools/preview-probe.mjs) giữa 2 URL thực tế do người dùng cung cấp:
- **Backend API:** `https://kazhen-api.onrender.com/api/v1`
- **Frontend Web:** `https://ka-zhen.vercel.app`

Kết quả ghi nhận tại [`P5-01-preview-evidence.json`](./P5-01-preview-evidence.json):

| Kịch bản kiểm tra | Endpoint / Thao tác | Kết quả thực tế | Trạng thái |
| --- | --- | --- | :---: |
| **1. API Health Check** | `GET https://kazhen-api.onrender.com/api/v1/health` | HTTP 200, Envelope `{"data":{"status":"ok","service":"api"}}`, latency 826ms | **PASS (ĐẠT)** |
| **2. CORS Allowlist** | Header `Origin: https://ka-zhen.vercel.app` | Header `Access-Control-Allow-Origin: https://ka-zhen.vercel.app` | **PASS (ĐẠT)** |
| **3. CORS Preflight OPTIONS** | `OPTIONS /api/v1/health` với Allow-Headers/Methods | HTTP 204 No Content, Methods: `GET,POST,PUT,PATCH,DELETE,OPTIONS` | **PASS (ĐẠT)** |
| **4. CORS Rejection** | Origin lạ `https://unauthorized-attacker.example.com` | Không trả header `Access-Control-Allow-Origin` (chặn thành công) | **PASS (ĐẠT)** |
| **5. Kết nối Atlas Database** | `GET https://kazhen-api.onrender.com/api/v1/lessons` | HTTP 200, query thành công dữ liệu bài học thật từ MongoDB Atlas Singapore (`kazhen_dev`) | **PASS (ĐẠT)** |
| **6. Frontend Web Root** | `GET https://ka-zhen.vercel.app` | HTTP 200, render SSR/HTML đầy đủ 22.181 ký tự | **PASS (ĐẠT)** |
| **7. Frontend Sign-In Route** | `GET https://ka-zhen.vercel.app/sign-in` | HTTP 200, trang đăng nhập Clerk sẵn sàng | **PASS (ĐẠT)** |
| **8. Frontend Teacher Route** | `GET https://ka-zhen.vercel.app/teacher` | HTTP 200, không gian giáo viên sẵn sàng | **PASS (ĐẠT)** |

**Đánh giá:** 8/8 kịch bản probe hạ tầng cloud Vercel $\rightarrow$ Render $\rightarrow$ MongoDB Atlas **hoàn toàn ĐẠT 100%**.

---

## 3. Chẩn đoán nguyên nhân Vercel chưa fetch được data ở trình duyệt

Khi mở trình duyệt tại `https://ka-zhen.vercel.app`, client báo lỗi không tải được dữ liệu bài học. Qua phân tích nội dung gói client bundle thực tế trên Vercel (`https://ka-zhen.vercel.app/_next/static/immutable/chunks/00n9jny_6e649.js`), phát hiện:

```javascript
// Trích xuất trực tiếp từ chunk JS đang phục vụ trên Vercel:
let a = "http://localhost:3001/api/v1";
if (!a) throw { statusCode: 500, code: "API_UNAVAILABLE" };
```

### Nguyên nhân kỹ thuật:
1. Trong kiến trúc Next.js App Router, các biến môi trường có tiền tố `NEXT_PUBLIC_*` (như `NEXT_PUBLIC_API_BASE_URL`) được Next.js **inlined tĩnh (nhúng chết)** vào các file JavaScript client tại **thời điểm build (`next build`)**.
2. Khi Vercel build lần đầu, biến `NEXT_PUBLIC_API_BASE_URL` chưa được khai báo trong phần Environment Variables của Vercel (hoặc chỉ mới được thêm vào sau khi bản build đã hoàn thành).
3. Do đó, Next.js đã lấy giá trị fallback mặc định là `http://localhost:3001/api/v1`.
4. Khi người dùng truy cập web trên trình duyệt thật, mã JavaScript cố gắng gọi API tới máy local của người dùng (`http://localhost:3001/api/v1/lessons`) thay vì gọi tới Render (`https://kazhen-api.onrender.com/api/v1`). Vì máy người dùng không mở port 3001, trình duyệt báo lỗi kết nối và web không hiện bài học.

---

## 4. Hướng dẫn khắc phục trên Vercel (chỉ 1 phút)

1. Đăng nhập [Vercel Dashboard](https://vercel.com/dashboard) $\rightarrow$ chọn Project **ka-zhen**.
2. Vào **Settings** $\rightarrow$ **Environment Variables**:
   - Thêm/kiểm tra biến:
     - **Key:** `NEXT_PUBLIC_API_BASE_URL`
     - **Value:** `https://kazhen-api.onrender.com/api/v1`
     - **Environments:** Chọn cả Production, Preview, Development.
   - Thêm các biến Clerk (nếu chưa có):
     - **Key:** `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | **Value:** Khóa `pk_test_...` từ Clerk
     - **Key:** `CLERK_SECRET_KEY` | **Value:** Khóa `sk_test_...` từ Clerk
3. **BƯỚC QUAN TRỌNG NHẤT (BẮT BUỘC):**
   - Vào tab **Deployments** trên Vercel Dashboard.
   - Bấm vào biểu tượng dấu **`...`** (menu thao tác) ở bản deployment mới nhất.
   - Chọn **Redeploy** (không tick "Use existing Build Cache" để Next.js build sạch hoàn toàn).
4. Sau khi Vercel build xong (~1 phút), mở lại `https://ka-zhen.vercel.app`, trình duyệt sẽ gọi đúng `https://kazhen-api.onrender.com/api/v1` và tải danh sách bài học ngay lập tức.
