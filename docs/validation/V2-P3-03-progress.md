# V2-P3-03 — Backup/restore dữ liệu V2

Trạng thái: **Done**, nghiệm thu ngày 2026-10-05. Runner đã có trên default branch, manual backup/restore và lịch backup tự động đều PASS; 7 artifact mới nhất đã được download và xác thực độc lập. Chỉ thực hiện ticket V2-P3-03. Dependency V2-P3-01 đã Done theo evidence workspace, không thực hiện ticket khác.

Đã đối chiếu AGENTS.md; kanban-v2; PRD BR-02/03/06/07/08 và AC-07/08/10; plan §7.4/7.5 (15A/19A), §10.9; review D-07; evidence V2-P3-01 và P5-04. PRD/plan/exit gate Phase 3 được giữ nguyên.

## Thay đổi và nguồn dữ liệu

- `.tools/backup-core.mjs`, `backup.mjs`, `restore.mjs`: canonical BSON EJSON (đọc promoteValues=false), gzip, AES-256-GCM với IV 96 bit/tag 128 bit, SHA-256 sidecar. Manifest/hash records nằm trong ciphertext. Đọc tất cả collections có thật, phân biệt chữ hoa/thường (xpEvents/xpevents, dailyActivities/dailyactivities), khai báo weeklychallenges/challengeattempts trong danh sách managed. Không ghi dữ liệu/đáp án/token vào logs/evidence.
- Tất cả records được đọc trong cùng transaction readConcern=snapshot. Catalog/options/indexes được đối chiếu trước/sau; lỗi đọc hoặc thay đổi catalog làm backup fail, không biến lỗi thành collection rỗng. Publish file sau verify GCM/hash; runner không đọc/ghi DB production.
- Restore chỉ vào namespace `kazhen_test_*` <=38 bytes, phải rỗng và có opt-in `ENABLE_DB_FIXTURES=true`, NODE_ENV khác production. Không drop dữ liệu có sẵn. Giữ collection options và index key order, name/unique/sparse/partial/collation/TTL; so hash canonical records và index definitions sau restore.
- Format 2.0 bảo toàn numeric BSON subtypes. [Legacy check](V2-P3-03-legacy-envelope-check.json) xác thực envelope V1 hiện có; legacy relaxed EJSON không thể tái tạo subtype đã mất, ghi rõ `canonicalTypeFidelity=false`, vẫn yêu cầu checksum và target cách ly.
- `.github/workflows/backup.yml`: checkout sạch + Node 24 + pnpm 12.6.0 + frozen lockfile; nguồn **preview `kazhen_dev`**, không suy là production. Daily 18:00 UTC (01:00 VN). Monthly drill 19:00 UTC ngày 1 (02:00 VN ngày 2); manual flag restore_drill. Hai repository secrets dùng đúng giá trị hiện có, được người dùng đồng ý rõ ngày 2026-10-04; không đổi khóa hay lộ giá trị.
- `.tools/backup-retention.mjs`: artifact riêng theo run/attempt, lọc private repo + đúng workflow + scope + backup job success; sort timestamps, giữ 7 và kiểm tra lại sau DELETE. GitHub expiration 90 ngày là ràng buộc độc lập, không đồng nghĩa 7 bản thành công. Artifact validation/drill có retention riêng; không xóa artifacts workflow khác.

## Kết quả kiểm chứng thực tế

- **5 contract tests PASS**: BSON numeric/date/binary roundtrip, ciphertext/key/hash tamper, target guard, index options/order, count retention và không prune failed/foreign workflow artifacts.
- [Local Atlas drill](V2-P3-03-local-drill.json) PASS; restore fixture 6.422s, đến xác minh hành vi 11.154s. Namespace drill đã drop.
- [GitHub clean runner drill trên main](V2-P3-03-actions-drill.json), [run 37204317369](https://github.com/HuangKha097/KaZhen/actions/runs/37204317369), commit 9162c8109dd7cfa4d3675f6fa199e5f573cff5a9: clone sạch, cài frozen/build API, download artifact preview thực, decrypt/restore/verify 20 collections, 274 records, 61 indexes. Fixture 30 records/27 indexes dùng schemas ứng dụng; không chạy seed/migration vào preview đang hoạt động. Backup job 111442225833, retention 111442328803, drill 111442328773 đều success. Ba namespace đã drop=true.
- Snapshot đồng thời một submit transaction thật: attempt/XP/day vẫn thuộc cùng snapshot. Draft sửa còn nguyên lựa chọn/mốc start. Private answers còn trong backup mã hóa; leaderboard service sau restore bằng trước backup, raw score 66.66666666666667 và hạng 1-1-3, member revoked bị loại.
- Replay cùng operationKey sau restore/hạn không tăng XP/day, không sửa submittedAt/answers. Unique attempt/reward index từ restore từ chối write trùng và concurrent inserts. BSON ObjectId/Date/Int32/Double/Long/Decimal128/Binary, TTL/partial/unique/collation có hash/index evidence thực.
- [12 run/job records và prune](V2-P3-03-actions-runs.json): 12 backup jobs thật thành công, 11 workflow success. Run đầu 37202737333 backup/drill PASS nhưng retention FAIL do API URL dấu `/` cuối; đã sửa, giữ failure trong evidence. Tám bản đầu thiết lập retention; các run tiếp theo tiếp tục prune đúng scope. Bản đầu artifact 11303875686 bị prune khi có bản thứ 8; scheduled run cuối prune 11304115105, giữ đúng 7.
- [Bootstrap 7 artifact](V2-P3-03-retention-evidence.json) là bằng chứng lịch sử. [7 artifact cuối được download và xác thực](V2-P3-03-final-retention-evidence.json), kiểm lúc 2026-10-05T04:52:39.252Z: 7 checksum khác nhau, GCM/hash/source DB/runId/commit đều PASS; tổng ZIP 169300 bytes, repository artifacts 183080 bytes. RPO dùng timestamp **snapshot** trong manifest, không lấy cron/mtime làm bằng chứng. Age bản mới nhất 29024347ms (~8.06 giờ), <=24h.
- RPO trong main restore drill 62975ms; RTO preview 24140ms (24.140s, bao gồm read/decrypt/connect/insert/index/hash verify). Fixture RTO 11063ms, đến behavior 18047ms. Cả hai dưới 4h. Không tuyên bố RPO/RTO là SLA tương lai.
- [Scheduled run 37233516776](https://github.com/HuangKha097/KaZhen/actions/runs/37233516776) trên main cùng commit đã chạy tự nhiên: event=schedule, backup/retention success, daily drill skipped đúng điều kiện. Snapshot 2026-10-04T20:48:54.906Z, artifact 11314459457. Lịch 18:00 UTC thực tế chạy trễ 2h48; ghi rõ best-effort thay vì khẳng định chạy đúng giờ. Workflow 370249074 đang active trên main.
- [Quota GitHub UI](V2-P3-03-github-actions-quota.png): existing Pro, 3/3000 phút và 0/2 GB (UI làm tròn), billable $0 tại lần đọc; không nâng gói. Kiểm vẫn dùng trần bảo thủ 500 MiB/2000 phút của plan. Account billing có độ trễ, không coi số UI là realtime/exact bytes; repository bytes đo API riêng.

## Giới hạn đúng phạm vi

- Preview hiện có challenge collections chỉ index _id_; runner giữ thực trạng, không tự thêm index vào DB hoạt động. Unique/rank/XP index được phục hồi và thử trên fixture schema hiện hành. Không dùng điều này để PASS readiness production.
- Dump Atlas chứa media metadata/tham chiếu, không chứa binary Cloudinary hoặc credential/identity/session của Clerk. Phải giữ audio gốc và danh tính/khóa dịch vụ riêng; giữ khóa AES độc lập với artifact, mất khóa sẽ không decrypt được.
- GitHub schedule best-effort; khi run fail hoặc latest snapshot >24h thì mục tiêu chưa đạt, cần operator xử lý/rerun. Daily đã quan sát chạy tự nhiên; monthly được cấu hình và cùng job đã PASS manual trên main, chưa quan sát lần chạy monthly tự nhiên.
- Không cập nhật trạng thái P3-02/P3-04 hoặc kết luận exit gate/phát hành V2. Đổi backup không triển khai code ứng dụng/tier/provider.

## Runbook và handoff

1. Kiểm tra Actions → Scheduled Encrypted Database Backup: backup job success, artifact đúng scope, snapshot timestamp <=24h; retention summary phải giữ 7 sau bootstrap. Run failed/không có snapshot mới thì không báo backup thành công.
2. Rerun đúng nguồn preview: `gh workflow run backup.yml --ref main -f reason=recovery -f restore_drill=true`. Không sửa SOURCE_DB_NAME thành production trong ticket này.
3. Restore thủ công: checkout sạch, `pnpm install --filter @kazhen/api --frozen-lockfile`; download JSON + SHA256 từ artifact private; dùng đúng URI/khóa hiện có qua môi trường. Bật `ENABLE_DB_FIXTURES=true`, NODE_ENV=test; chạy `node .tools/restore.mjs <file.json> <kazhen_test_namespace_rong>`. Target khác source/DB đang dùng, <=38 bytes. CLI không tự drop target có dữ liệu.
4. Automated drill dùng `node .tools/v2-p303-drill.mjs <folder_downloaded>` sau build API; tự claim namespace rỗng ngẫu nhiên, xác minh và drop đúng các namespace do drill tạo. Evidence phải có cleanup dropped=true; lỗi cleanup cần điều tra, không tự drop namespace khác.
5. Source branch QA giữ để truy vết. PR #1 backup-only chứa riêng 7 file backup, đã merge; evidence cuối từ main và scheduled run đã kiểm chứng. Giữ khóa AES độc lập với artifact; không commit bản dump hoặc plaintext vào Git.

File ticket: bảy file runner/workflow nêu trên; docs/validation/V2-P3-03-* và riêng hàng/status/evidence của V2-P3-03 trong kanban-v2. Những thay đổi cũ trong workspace được giữ nguyên.

## Activation và bảo toàn ứng dụng

- Bản cuối backup-only 71eb34d, [premerge drill](V2-P3-03-premerge-drill.json) / run 37203925538 PASS. Người dùng đã đồng ý merge và xác minh main. [PR #1](https://github.com/HuangKha097/KaZhen/pull/1) merge lúc 2026-10-04T13:04:17Z thành 9162c8109dd7cfa4d3675f6fa199e5f573cff5a9, chỉ đổi 7 file backup, message có [skip render]. Main clean-runner và daily tự nhiên đã PASS.
- [Deployment evidence](V2-P3-03-deployment-preservation.json): Render vẫn Live e95bc7b, không deploy commit backup. Vercel tùy chọn skip-unaffected đã Enabled nhưng thực tế vẫn build 9162c81 (deployment 4N9pqqBpB) và đổi ka-zhen.vercel.app. Giả định giữ alias tự động đã không đúng; không sửa plan để che mâu thuẫn.
- Automatic approval review chặn rollback vì còn tác động tạm ngăn auto-promote. Người dùng xác nhận rõ ngày 2026-10-05: Instant Rollback về 8GrKaQhW9/f63d388, chấp nhận tạm ngăn production auto-promotion. Đã thực hiện, xác minh Ready/Current Domains chứa ka-zhen.vercel.app; [screenshot](V2-P3-03-vercel-rollback.png). Backup trên main vẫn active. Không gỡ rollback trong ticket này; operator cần quyết định trước lần promotion app tiếp theo.

## Đối chiếu điều kiện Done

| Điều kiện ticket | Kết luận và bằng chứng |
| --- | --- |
| Runner tái lập trên checkout sạch, nguồn đúng môi trường | PASS — 7 file trên main, frozen install/build, preview kazhen_dev, workflow active |
| Artifact thực mã hóa đủ V2/private answers/attempt/reward | PASS — main artifact, GCM/SHA256/canonical hashes, không plaintext answer/token trong Git/logs |
| Retention 7 bản thành công, độ mới <=24h | PASS — download/xác thực 7 bản độc lập, 8.06h tại phép đo; prune thực ở scheduled run |
| Restore đủ records/types/indexes trong namespace cách ly | PASS — preview 20/274/61, fixture 30/27, BSON/options/unique race, từ chối target có dữ liệu, cleanup true |
| Challenge → attempt → XP và xếp hạng đúng | PASS — snapshot submit đồng thời, draft/edit/clock, replay không thưởng trùng, actual service rank 1-1-3 và revoked membership |
| RPO <=24h, RTO <=4h theo đo | PASS — latest age 8.06h; drill RPO 62.975s, preview RTO 24.140s, fixture behavior 18.047s |
| Không suy Atlas metadata thay binary audio/Clerk identity | PASS — ranh giới và runbook ghi rõ ở trên |

Nghiệm thu chỉ V2-P3-03. Không còn validation bắt buộc thiếu trong ticket. P3-02/P3-04 và exit gate không được đổi; readiness production chưa được kết luận.
