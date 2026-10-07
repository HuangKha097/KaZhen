"use client";
import { useCallback, useEffect, useState } from "react";
import { fetchMyOpenSubmissions, fetchOpenSubmission, fetchOpenSubmissionHistory, formatOpenActivityError, type OpenAssessment, type OpenSubmissionDetail, type OpenSubmissionSummary } from "./open-activities-api";
import { SubmittedOpenWork } from "./submitted-open-work";
import { useUi } from "./ui-provider";
import { Modal } from "./ui/modal";

export function StudentOpenHistory({ getToken }: { getToken: () => Promise<string | null> }) {
  const { t, locale } = useUi();
  const [rows, setRows] = useState<OpenSubmissionSummary[]>([]), [page, setPage] = useState(1), [totalPages, setTotalPages] = useState(1);
  const [detail, setDetail] = useState<OpenSubmissionDetail | null>(null);
  const [history, setHistory] = useState<(OpenSubmissionSummary & { publishedAssessments: OpenAssessment[] })[]>([]);
  const [error, setError] = useState(""), [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const token = await getToken(); if (!token) return; const result = await fetchMyOpenSubmissions(token, page); setRows(result.data); setTotalPages(result.meta.totalPages || 1); }
    catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  }, [getToken, page, locale]);
  useEffect(() => { void load(); const refresh = () => void load(); window.addEventListener("kazhen:practice-completed", refresh); return () => window.removeEventListener("kazhen:practice-completed", refresh); }, [load]);
  const open = async (id: string) => {
    setLoading(true); setError("");
    try { const token = await getToken(); if (!token) return; const [submission, revisions] = await Promise.all([fetchOpenSubmission(token, id), fetchOpenSubmissionHistory(token, id)]); setDetail(submission); setHistory(revisions); }
    catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  };
  return <section className="rounded-2xl bg-white p-6 shadow-card space-y-4">
    <div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-bold">{t("Bài đã nộp & phản hồi", "Submitted work & feedback")}</h3><button type="button" className="secondary min-h-11" disabled={loading} onClick={() => void load()}>{t("Tải lại kết quả", "Refresh results")}</button></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!rows.length && <p className="text-ink-muted">{loading ? t("Đang tải…", "Loading…") : t("Bạn chưa nộp bài nói / viết.", "No speaking / writing submissions yet.")}</p>}
    {rows.map(row => <div key={row.submissionId} className="flex flex-wrap justify-between items-center gap-3 rounded-xl border p-3"><p>{t("Lượt nộp", "Submission")} #{row.submissionRevision} · {new Date(row.submittedAt).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}</p><button type="button" className="secondary min-h-11" disabled={loading} onClick={() => void open(row.submissionId)}>{t("Xem bài & phản hồi", "View work & feedback")}</button></div>)}
    {totalPages > 1 && <div className="flex gap-3 items-center"><button type="button" className="secondary min-h-11" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>{t("Trước", "Previous")}</button><span>{page} / {totalPages}</span><button type="button" className="secondary min-h-11" disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>{t("Sau", "Next")}</button></div>}
    <Modal open={!!detail} onOpenChange={opened => { if (!opened) setDetail(null); }} title={t("Bài nộp & phản hồi của giáo viên", "Submission & teacher feedback")} closeLabel={t("Đóng", "Close")} wide>
      {detail && <div className="space-y-5"><SubmittedOpenWork submission={detail} getToken={getToken} />
        {detail.publishedAssessment ? <div className="rounded-xl bg-mint/30 p-4 space-y-3"><p className="text-xl font-bold">{detail.publishedAssessment.displayTotal}/100</p><p className="whitespace-pre-wrap break-words">{detail.publishedAssessment.overallFeedback}</p>{detail.publishedAssessment.criterionScores.map(s => <div key={s.criterionId}><p className="font-semibold">{detail.versionSnapshot.rubric.find(c => c.id === s.criterionId)?.name}: {s.score}/{detail.versionSnapshot.rubric.find(c => c.id === s.criterionId)?.maxScore}</p>{s.feedback && <p className="whitespace-pre-wrap break-words">{s.feedback}</p>}</div>)}</div> : <p className="rounded-xl bg-stone-50 p-4">{t("Đã nộp · Chờ giáo viên chấm và công bố kết quả.", "Submitted · Waiting for the teacher to grade and publish results.")}</p>}
        <div className="space-y-3"><h4 className="font-semibold">{t("Lịch sử bài nộp / điểm đã công bố", "Submission / published grade history")}</h4>{history.map(revision => <div key={revision.submissionId} className="rounded-xl border p-3 space-y-2"><button type="button" className="secondary min-h-11" disabled={loading} onClick={() => void open(revision.submissionId)}>{t("Xem lượt nộp", "View submission")} #{revision.submissionRevision}</button>{revision.publishedAssessments.map(a => <div key={a.assessmentId}><p>{t("Lần chấm", "Assessment")} #{a.assessmentRevision} · {a.displayTotal}/100 · {a.publishedAt && new Date(a.publishedAt).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}</p><p className="whitespace-pre-wrap break-words">{a.overallFeedback}</p>{a.regradeReason && <p className="text-sm whitespace-pre-wrap">{t("Lý do chấm lại:", "Regrade reason:")} {a.regradeReason}</p>}</div>)}</div>)}</div>
      </div>}
    </Modal>
  </section>;
}
