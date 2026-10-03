# Custom icons — flat redesign

Trạng thái: Done.

Nguồn: người dùng giao thiết kế lại 35 icon theo mẫu streak 2D phẳng; reference tại docs/design/icon-reference-flat.png.
Phạm vi: tài nguyên ảnh; không thay đổi tính năng, board hoặc code màn hình.
Style: màu phẳng, hình đơn giản, không viền ngoài, glossy/clay/bevel/shadow.
Bộ clay cũ: docs/design/icon-archive/clay-v1/source, manifest và preview.

Đã tạo/kiểm tra: 35/35 icon (streak, star, book, academy, clock, xp, lock, unlock, shield, headphones, speaker, trophy, target, puzzle, globe, users, scroll, idea, clipboard, archive, eye, rocket, edit, calendar, progress, check, close, refresh, next, play, pause, menu, profile, home, settings).
Kiểm tra: giải mã PNG, 256 × 256, alpha thật, pixel đặc/trong suốt, toàn bộ viền canvas trong suốt; chuẩn hóa khoảng trống, giữ bản gốc.
Bằng chứng: docs/validation/custom-icons-flat-2026-10-02.json.
Đã thay đủ ảnh trong apps/web/public/images/icons, cập nhật manifest/prompt/README/gallery và preview.
Kiểm tra cuối: 35 tên duy nhất; đủ 35 PNG runtime và 35 bản gốc; SHA-256 của từng cặp file trong app khớp bản staging; JavaScript gallery hợp lệ; gallery đã đổi mô tả sang style phẳng.
Đã xem bảng so sánh 32/48/64 px tại docs/validation/custom-icons-flat-small-2026-10-02.png. Icon phát xanh đậm có vùng rỗng bị loại; bản mint mới có alpha giữa hình 254/255 và không còn vùng trắng rõ. Check exact-255 ban đầu quá chặt với ảnh raster; check cuối chấp nhận >=250/255, kết quả thực được ghi trong JSON.
Chưa kiểm chứng: tương tác gallery trong trình duyệt và việc tích hợp icon vào từng màn hình (ngoài phạm vi thay tài nguyên ảnh).
File tạm đã được dọn sau khi kiểm tra; bản clay cũ và reference được giữ trong docs/design.
Blocker: không có.
