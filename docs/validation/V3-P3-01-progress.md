# V3-P3-01 — assessment/server scoring/publication

Ngày 2026-10-07. **In Review**, triển khai trong yêu cầu người dùng rà soát luồng nộp nói/viết và giáo viên nhận/chấm bài.

Server đã kiểm criterion/snapshot/range, normalized weighted total và half-up, partial draft null, OCC counter độc lập với history revision, create/publish receipt và regrade có reason/audit. Nháp không lộ cho học sinh; published history giữ nguyên; không phát XP khi chấm/công bố/chấm lại.

Nguồn: V3-AC-05/07, D01/D03/D04/D08; `docs/v3-contract.md`. Files, validation, thất bại đã sửa, cleanup và handoff: [audit/sửa lỗi](./V3-open-work-repair-progress.md), [Atlas/provider](./V3-open-work-repair-atlas-evidence.json).

Đã kiểm oracle và concurrent create/stale update trên Atlas cách ly. Chưa Done: Exit P2 đang revalidation sau regression; chưa full current-rights/privacy/race acceptance, chưa kiểm deployment với Clerk thật. Không chuyển P3-03/gate V2/P4/P5.
