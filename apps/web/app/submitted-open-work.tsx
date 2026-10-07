"use client";
import { useEffect, useState } from "react";
import { buildMediaStreamUrl, issueMediaGrant, formatOpenActivityError, type OpenSubmissionDetail } from "./open-activities-api";
import { useUi } from "./ui-provider";

export function SubmittedOpenWork({ submission, getToken }: { submission: OpenSubmissionDetail; getToken: () => Promise<string | null> }) {
  const { t, locale } = useUi();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => { setUrls({}); setError(""); }, [submission.submissionId]);
  const loadMedia = async () => {
    setLoading(true); setError("");
    try {
      const token = await getToken(); if (!token) throw new Error(t("Vui lòng đăng nhập lại.", "Please sign in again."));
      const refs = [...(submission.content.audioAssetId ? [{ id: submission.content.audioAssetId, purpose: "submission_audio" as const }] : []), ...submission.content.imageAssetIds.map(id => ({ id, purpose: "submission_image" as const }))];
      const pairs = await Promise.all(refs.map(async ref => {
        const grant = await issueMediaGrant(token, ref.id, { referenceKind: "submission", referenceId: submission.submissionId, purpose: ref.purpose });
        return [ref.id, buildMediaStreamUrl(grant.gatewayRoute)] as const;
      }));
      setUrls(Object.fromEntries(pairs));
    } catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  };
  const audioId = submission.content.audioAssetId;
  const seconds = submission.mediaSnapshots.find(m => m.assetId === audioId)?.metadata.durationSeconds;
  return <div className="space-y-4">
    <p className="font-semibold">{submission.versionSnapshot.title} · {t("Lượt nộp", "Submission")} #{submission.submissionRevision}</p>
    <p className="whitespace-pre-wrap text-sm text-ink-muted">{submission.versionSnapshot.instructions}</p>
    {submission.content.text && <p lang="zh" className="rounded-xl bg-stone-50 p-4 whitespace-pre-wrap break-words">{submission.content.text}</p>}
    {(audioId || submission.content.imageAssetIds.length > 0) && <button type="button" className="secondary min-h-11" disabled={loading} onClick={() => void loadMedia()}>{loading ? t("Đang tải…", "Loading…") : t("Mở / tải lại audio và ảnh", "Open / refresh audio and images")}</button>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {audioId && urls[audioId] && <div className="space-y-2">
      {seconds != null && <p className="text-sm">{t("Thời lượng bản nộp:", "Submitted duration:")} {seconds.toFixed(1)} {t("giây", "seconds")}</p>}
      <audio controls preload="metadata" src={urls[audioId]} className="w-full" onError={() => setError(t("Không phát được audio hoặc phiên nghe đã hết hạn. Nhấn tải lại để thử lại.", "Audio playback failed or expired. Refresh media to retry."))} />
    </div>}
    <div className="grid gap-3 sm:grid-cols-2">{submission.content.imageAssetIds.map((id, i) => urls[id] && <a key={id} href={urls[id]} target="_blank" rel="noopener noreferrer" aria-label={t(`Xem ảnh bài viết ${i + 1}`, `View writing image ${i + 1}`)}><img src={urls[id]} alt={t(`Ảnh bài viết ${i + 1}`, `Writing image ${i + 1}`)} className="max-h-80 w-full rounded-xl border object-contain" onError={() => setError(t("Không tải được ảnh hoặc phiên xem đã hết hạn. Nhấn tải lại.", "Image loading failed or expired. Refresh media."))} /></a>)}</div>
  </div>;
}
