# Khung bài học và phân trang cố định — 2026-10-03

Phạm vi: yêu cầu trực tiếp của người dùng giữ box danh sách ổn định và phân trang sát đáy kể cả ít nội dung. Chỉ đổi UI danh sách bài học tại home; không đổi số bài mỗi trang (6), API hoặc quyền truy cập.

Khung dùng flex column, vùng bài học cuộn riêng và footer phân trang không co lại. Footer luôn hiện khi một trang/empty/loading/error; control bị disable khi không khả dụng. Desktop giới hạn số nút trang và dùng dấu …; mobile giữ Trước / trang hiện tại / Sau. Trang hiển thị được clamp khi dữ liệu thay đổi, đổi trang/bộ lọc chỉ reset scroll vùng bài học.

Production build và typecheck thành công. Chrome headless local với 5 bài công khai hiện có:

| Viewport | Chiều cao khung (5 / 1 / 0 bài) | Khoảng đáy footer tới viền khung | Tràn ngang |
| --- | --- | --- | --- |
| 1280 px | 660 / 660 / 660 px | 1 px | Không |
| 768 px | 660 / 660 / 660 px | 1 px | Không |
| 390 px | 736 / 736 / 736 px | 1 px | Không |
| 320 px | 736 / 736 / 736 px | 1 px | Không |

Tìm “caffe” còn 1 bài; tìm từ khóa không tồn tại có 0 bài, footer ghi đúng “0 bài học” và mọi nút disabled. Reset bộ lọc khôi phục danh sách. Axe ở 320 px: 0 violations, 0 incomplete. Shell giữ DOM khi đi sang Classes; auth/practice có một main, không có workspace header.

Bằng chứng: [JSON](lesson-pagination-fixed-box-2026-10-03.json), [desktop](lesson-pagination-1280.png), [mobile](lesson-pagination-320.png), [desktop empty](lesson-pagination-empty-1280.png), [mobile empty](lesson-pagination-empty-320.png).

Giới hạn: dữ liệu công khai local chỉ có một trang nên chưa kiểm tra runtime chuyển giữa nhiều trang của danh sách học sinh. Không tạo dữ liệu giả trong database. Không suy rộng kiểm tra Chrome local sang thiết bị thật, bàn phím ảo, mọi browser hoặc deployment.
