"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createOpenAssessment, fetchOpenSubmission, fetchTeacherSubmissionQueue, formatOpenActivityError, publishOpenAssessment, updateOpenAssessment, type OpenSubmissionDetail, type OpenSubmissionSummary, type OpenAssessment } from "./open-activities-api";
import { SubmittedOpenWork } from "./submitted-open-work";
import { useUi } from "./ui-provider";
import { Modal } from "./ui/modal";

export function TeacherOpenGrading({ classId, getToken }: { classId: string; getToken: () => Promise<string | null> }) {
  const { t, locale } = useUi();
  const [rows, setRows] = useState<OpenSubmissionSummary[]>([]), [page, setPage] = useState(1), [totalPages, setTotalPages] = useState(1);
  const [detail, setDetail] = useState<OpenSubmissionDetail | null>(null), [assessment, setAssessment] = useState<OpenAssessment | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({}), [comments, setComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState(""), [reason, setReason] = useState("");
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [loading, setLoading] = useState(false);
  const operationRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const pendingPublication = useRef<{ id: string; expectedRevision: number; operationKey: string } | null>(null);
  const busyRef = useRef(false);
  const loadQueue = useCallback(async () => {
    if (!classId) return;
    setLoading(true); setError("");
    try { const token = await getToken(); if (!token) throw new Error(t("Vui lòng đăng nhập lại.", "Please sign in again.")); const result = await fetchTeacherSubmissionQueue(token, classId, page); setRows(result.data); setTotalPages(result.meta.totalPages || 1); }
    catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  }, [classId, getToken, page, locale, t]);
  useEffect(() => { void loadQueue(); }, [loadQueue]);
  const openSubmission = async (id: string) => {
    if (busyRef.current) return;
    setLoading(true); setError(""); setNotice("");
    try {
      const token = await getToken(); if (!token) throw new Error(t("Vui lòng đăng nhập lại.", "Please sign in again."));
      const result = await fetchOpenSubmission(token, id); setDetail(result);
      const current = result.assessment || null; setAssessment(current);
      setScores(Object.fromEntries((current?.criterionScores || []).map(s => [s.criterionId, String(s.score)])));
      setComments(Object.fromEntries((current?.criterionScores || []).map(s => [s.criterionId, s.feedback || ""])));
      setFeedback(current?.overallFeedback || ""); setReason(""); operationRef.current = null; pendingPublication.current = null;
    } catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  };
  const save = async (publish: boolean) => {
    if (!detail || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const token = await getToken(); if (!token) throw new Error(t("Vui lòng đăng nhập lại.", "Please sign in again."));
      if (pendingPublication.current) {
        const pending = pendingPublication.current;
        const confirmed = await publishOpenAssessment(token, pending.id, { expectedRevision: pending.expectedRevision, operationKey: pending.operationKey });
        pendingPublication.current = null;
        setAssessment(confirmed); setDetail(await fetchOpenSubmission(token, detail.submissionId));
        setNotice(t("Đã xác minh công bố thành công.", "Publication confirmed."));
        await loadQueue(); return;
      }
      const criterionScores = detail.versionSnapshot.rubric.filter(c => scores[c.id]?.trim()).map(c => ({ criterionId: c.id, score: Number(scores[c.id]), feedback: comments[c.id] || "" }));
      if (publish && (criterionScores.length !== detail.versionSnapshot.rubric.length || !feedback.trim())) throw new Error(t("Cần chấm đủ tiêu chí và nhập nhận xét tổng để công bố.", "Complete all criteria and overall feedback before publishing."));
      let saved = assessment;
      if (!saved || saved.status === "published") {
        const payload = { expectedSubmissionHeadRevision: detail.submissionHeadRevision!, criterionScores, overallFeedback: feedback, ...(saved ? { regradeReason: reason } : {}) };
        const fingerprint = JSON.stringify({ id: detail.submissionId, ...payload });
        if (operationRef.current?.fingerprint !== fingerprint) operationRef.current = { fingerprint, key: `assessment_${crypto.randomUUID()}` };
        saved = await createOpenAssessment(token, detail.submissionId, { ...payload, operationKey: operationRef.current!.key });
      } else {
        saved = await updateOpenAssessment(token, saved.assessmentId, { expectedRevision: saved.revision, criterionScores, overallFeedback: feedback });
      }
      setAssessment(saved);
      if (publish) {
        const payload = { expectedRevision: saved.revision };
        const fingerprint = JSON.stringify({ id: saved.assessmentId, ...payload });
        if (operationRef.current?.fingerprint !== fingerprint) operationRef.current = { fingerprint, key: `publish_${crypto.randomUUID()}` };
        pendingPublication.current = { id: saved.assessmentId, ...payload, operationKey: operationRef.current!.key };
        saved = await publishOpenAssessment(token, saved.assessmentId, { ...payload, operationKey: operationRef.current!.key });
        pendingPublication.current = null;
        setAssessment(saved);
      }
      // Keep form edits on error; refresh authoritative counters only on success.
      setDetail(await fetchOpenSubmission(token, detail.submissionId));
      setNotice(publish ? t("Đã công bố điểm và nhận xét cho học sinh.", "Published score and feedback to the student.") : t("Đã lưu chấm nháp. Học sinh chưa thấy điểm mới.", "Assessment draft saved. The student cannot see the new score yet."));
      await loadQueue();
    } catch (e: any) {
      // Definite rejection permits editing again; uncertain transport failures
      // keep the exact publication request for receipt recovery on retry.
      if (e.statusCode && e.statusCode < 500) pendingPublication.current = null;
      setError(formatOpenActivityError(e.code, e.message, locale));
    }
    finally { busyRef.current = false; setBusy(false); }
  };
  return <section className="rounded-2xl bg-white p-6 shadow-card space-y-4">
    <div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-bold">{t("Bài nộp & chấm rubric", "Submissions & rubric grading")}</h3><button className="secondary min-h-11" type="button" disabled={loading || busy} onClick={() => void loadQueue()}>{t("Tải lại bài nộp", "Refresh submissions")}</button></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {loading && <p role="status">{t("Đang tải bài nộp…", "Loading submissions…")}</p>}
    {!loading && !rows.length && <p className="text-ink-muted">{t("Chưa có bài nộp trong lớp này.", "No submissions in this class yet.")}</p>}
    {rows.map(row => <div key={row.submissionId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-semibold">{row.displayName} · {t("Lượt nộp", "Submission")} #{row.submissionRevision}</p><p className="text-sm text-ink-muted">{new Date(row.submittedAt).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")} · {row.status === "assessed" ? t("Đã công bố", "Published") : t("Chờ chấm / chưa công bố", "Pending / unpublished")}</p></div><button type="button" className="secondary min-h-11" disabled={busy || loading} onClick={() => void openSubmission(row.submissionId)}>{t("Mở bài & chấm", "Open & grade")}</button></div>)}
    <div className="flex gap-3 items-center"><button type="button" className="secondary min-h-11" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>{t("Trước", "Previous")}</button><span>{page} / {totalPages}</span><button type="button" className="secondary min-h-11" disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>{t("Sau", "Next")}</button></div>
    <Modal open={!!detail} onOpenChange={open => { if (!open && !busyRef.current) setDetail(null); }} title={t("Chấm bài nói / viết", "Grade speaking / writing")} closeLabel={t("Đóng", "Close")} wide>
      {detail && <div className="space-y-5"><SubmittedOpenWork submission={detail} getToken={getToken} />
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(false); }}>
          {detail.versionSnapshot.rubric.map(c => <fieldset key={c.id} disabled={busy || !!pendingPublication.current} className="rounded-xl border p-4 space-y-2"><legend className="font-semibold">{c.name} ({t("trọng số", "weight")} {c.weight})</legend><p className="text-sm text-ink-muted">{c.description}</p><label className="block space-y-1"><span>{t("Điểm", "Score")} (0–{c.maxScore})</span><input className="min-h-11 rounded-lg border p-2 w-full" type="number" min={0} max={c.maxScore} step="any" value={scores[c.id] ?? ""} onChange={e => setScores(s => ({ ...s, [c.id]: e.target.value }))} /></label><label className="block space-y-1"><span>{t("Nhận xét tiêu chí", "Criterion feedback")}</span><textarea className="w-full rounded-lg border p-2" maxLength={2000} value={comments[c.id] || ""} onChange={e => setComments(s => ({ ...s, [c.id]: e.target.value }))} /></label></fieldset>)}
          <label className="block space-y-1"><span className="font-semibold">{t("Nhận xét tổng (bắt buộc khi công bố)", "Overall feedback (required for publication)")}</span><textarea disabled={busy || !!pendingPublication.current} className="w-full rounded-lg border p-3" maxLength={5000} value={feedback} onChange={e => setFeedback(e.target.value)} /></label>
          {assessment?.status === "published" && <label className="block space-y-1"><span>{t("Lý do chấm lại (bắt buộc)", "Regrade reason (required)")}</span><textarea disabled={busy || !!pendingPublication.current} className="w-full rounded-lg border p-3" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>}
          <p role="status">{t("Điểm server đã lưu:", "Saved server score:")} {assessment?.displayTotal != null ? `${assessment.displayTotal}/100` : t("Chưa chấm đủ", "Incomplete")} · {assessment?.status === "published" ? t("Đã công bố", "Published") : t("Chưa công bố", "Unpublished")}</p>
          {notice && <p role="status" className="text-forest">{notice}</p>}{error && <p role="alert" className="text-red-700">{error} {t("Nếu có xung đột, mở lại bài để lấy phiên bản mới.", "For conflicts, reopen the submission to refresh its revision.")}</p>}
          <div className="flex flex-wrap gap-3"><button type="submit" className="secondary min-h-11" disabled={busy}>{t("Lưu chấm nháp", "Save assessment draft")}</button><button type="button" className="primary min-h-11" disabled={busy} onClick={() => void save(true)}>{t("Lưu & công bố", "Save & publish")}</button></div>
        </form></div>}
    </Modal>
  </section>;
}
