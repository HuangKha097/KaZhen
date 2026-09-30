# P2-04 — Media upload, confirm, playback và cleanup

Ngày nghiệm thu: 2026-09-30. Trạng thái: Done.

## Phạm vi và nguồn

Ticket `docs/kanban.md` P2-04; FR-13 và BR-04 trong `docs/prd.md`; mục 5.1/5.2 và quyết định 10A–14A trong `docs/plan.md`. Đã đọc bằng chứng dependency P0-05, P2-01 và P2-03. P2-04 chỉ hoàn thiện backend media; giao diện soạn/nghe bài thuộc P2-05/P2-06.

## Triển khai

- Thay route spike nhận identity trong body bằng `POST /media/upload-signature` và `POST /media/confirm`. AuthGuard + RolesGuard lấy giáo viên từ Clerk token và role MongoDB; lớp riêng phải là lớp active thuộc giáo viên. DTO kiểm tra MIME/size khai báo trước khi cấp chữ ký. Chữ ký cố định `resource_type=video`, `type=authenticated`, eager MP3, `overwrite=false`; API secret chỉ ở backend.
- Confirm đọc metadata Cloudinary thực tế (`media_metadata=true`), kiểm tra public ID, delivery type, MP3/M4A/WAV, audio codec, không có video, `bytes <= 20.000.000` và `duration <= 300`; yêu cầu bản MP3 đã sẵn sàng. File sai bị xóa và không vào trạng thái ready. Publish bài kiểm tra mọi `audioAssetId` là asset ready, đúng giáo viên/phạm vi/lớp.
- Cấp vé nghe 300 giây cho phiên bản bài đã xuất bản hiện hành. Bài public cho khách; bài class kiểm tra membership approved hoặc giáo viên chủ sở hữu. Stream proxy kiểm tra lại trên từng yêu cầu Range, gồm sau khi rời/bị thu hồi. Renew cấp vé mới sau khi kiểm tra quyền, giữ vị trí tua do client chọn; vé hết hạn không phát được.
- Original và MP3 trên Cloudinary đều ở delivery type `authenticated`; client chỉ nhận đường stream backend. File chưa liên kết quá 24 giờ được dọn lúc khởi động và mỗi giờ khi API còn chạy; trạng thái claim tránh dọn đồng thời, file còn bất kỳ version/activity tham chiếu được giữ lại. Grant hết hạn có TTL index nhưng mỗi request vẫn so hạn thật. Lỗi provider 429/502 trả envelope có thể xử lý.
- Gỡ các route fixture `/media/upload`, `/media/membership/set-status`, `DELETE /media/:assetId`; bỏ JSON body limit 30 MB vốn chỉ dành cho upload base64 spike. Cập nhật contract và OpenAPI nội bộ.

## Bằng chứng

- `apps/api/test/media-contract.test.mjs`: HTTP auth/DTO, chặn student, token thiếu, body giả mạo identity, loại bỏ route spike: pass 1/1.
- `apps/api/test/media-live.test.mjs` và `P2-04-live-evidence.json`: signed upload WAV class và M4A public thật trên Cloudinary; Atlas database `kazhen_test_p204_*` cách ly; bảo vệ original/MP3 qua CDN 401; confirm owner và từ chối video giả MIME trên file thật. Biên 20.000.000/20.000.001 bytes và 300/300.001 giây được kiểm tra bằng metadata Cloudinary giả lập trong test, không tải file 20 MB thật; pending/lớp khác bị chặn; Range 0-1 và 500-1500 trả 206; revoked/left chặn ngay Range tiếp; expiry và renew; cleanup chỉ xóa file không liên kết. Pass 1/1 với exit code 0 sau thay đổi cuối. Kiểm tra Atlas còn 0 database fixture P2-04.
- Nest AppModule development khởi tạo/đóng thành công (`APP_CONTEXT_OK`), xác nhận DI và tạo index. `pnpm -r build` pass; `pnpm --filter @kazhen/api typecheck` pass; toàn bộ API suite pass **82/82**. Sau điều chỉnh quyền teacher cuối, API build và focused live media test tiếp tục pass.
- `git diff --check` pass sau khi hoàn tất.

## Giới hạn đã ghi nhận

- Không gây hết quota Cloudinary thật để kiểm chứng phản hồi 429 từ provider; nhánh xử lý đã có nhưng tình huống quota thực tế **Chưa kiểm chứng**.
- Không kiểm thử browser player mới hay triển khai UI trong P2-04. P0-05 đã kiểm chứng seek/Range trên Chrome và Safari iPhone cho spike; UI tích hợp thuộc ticket sau.
- Không deploy production hoặc xác nhận quota/bandwidth production trong ticket này.

Điều kiện Done của P2-04 đạt với bằng chứng thực tế cho giới hạn file, quyền giáo viên, bảo vệ original/MP3, expiry, Range và thu hồi trên membership thật. Không thực hiện P2-05/P2-06.

