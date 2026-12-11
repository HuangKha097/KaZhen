"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createOpenAssessment, fetchOpenSubmission, fetchTeacherSubmissionQueue, formatOpenActivityError, publishOpenAssessment, updateOpenAssessment, type OpenSubmissionDetail, type OpenSubmissionSummary, type OpenAssessment } from "./open-activities-api";
import { SubmittedOpenWork } from "./submitted-open-work";
import { useUi } from "./ui-provider";
import { TeacherScreen, useTeacherRoute, useTeacherLeaveGuard } from "./teacher/workspace-route";
import { Mascot } from "./mascot/mascot";
import { LoadingState } from "./ui/loading-state";
import { assessmentFormSchema } from "./form-validation";

export function TeacherOpenGrading({ classId, getToken }: { classId: string; getToken: () => Promise<string | null> }) {
  const { t, locale } = useUi();
  const [rows, setRows] = useState<OpenSubmissionSummary[]>([]), [page, setPage] = useState(1), [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "assessed">("all");
  const [detail, setDetail] = useState<OpenSubmissionDetail | null>(null), [assessment, setAssessment] = useState<OpenAssessment | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({}), [comments, setComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState(""), [reason, setReason] = useState("");
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const operationRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const pendingPublication = useRef<{ id: string; expectedRevision: number; operationKey: string } | null>(null);
  const busyRef = useRef(false);
  const loadQueue = useCallback(async () => {
    if (!classId) return;
    setLoading(true); setError("");
    try { const token = await getToken(); if (!token) throw { code: "SESSION_EXPIRED" }; const result = await fetchTeacherSubmissionQueue(token, classId, page); setRows(result.data); setTotalPages(result.meta.totalPages || 1); }
    catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  }, [classId, getToken, page, locale, t]);
  useEffect(() => { void loadQueue(); }, [loadQueue]);
  const route = useTeacherRoute();
  const submissionId = route.screen === "grade" ? route.record : null;
  const openSubmission = useCallback(async (id: string) => {
    if (busyRef.current) return;
    setLoading(true); setError(""); setNotice(""); setFormError("");
    try {
      const token = await getToken(); if (!token) throw { code: "SESSION_EXPIRED" };
      const result = await fetchOpenSubmission(token, id);
      if (result.classId !== classId) throw { code: "OPEN_RESOURCE_NOT_FOUND" };
      setDetail(result);
      const current = result.assessment || null; setAssessment(current);
      setScores(Object.fromEntries((current?.criterionScores || []).map(s => [s.criterionId, String(s.score)])));
      setComments(Object.fromEntries((current?.criterionScores || []).map(s => [s.criterionId, s.feedback || ""])));
      setFeedback(current?.overallFeedback || ""); setReason(""); operationRef.current = null; pendingPublication.current = null;
    } catch (e: any) { setError(formatOpenActivityError(e.code, e.message, locale)); }
    finally { setLoading(false); }
  }, [getToken, locale, classId]);
  useEffect(() => { if (submissionId) void openSubmission(submissionId); }, [submissionId, openSubmission]);
  const [changed, setChanged] = useState(false);
  useTeacherLeaveGuard(!!submissionId && changed, busy);
  const save = async (publish: boolean) => {
    if (!detail || busyRef.current) return;
    const result = assessmentFormSchema(t, publish, assessment?.status === "published").safeParse({
      criteria: detail.versionSnapshot.rubric.map(criterion => ({
        criterionId: criterion.id,
        name: criterion.name,
        maxScore: criterion.maxScore,
        score: scores[criterion.id] ?? "",
        feedback: comments[criterion.id] ?? "",
      })),
      overallFeedback: feedback,
      reason,
    });
    if (!result.success && !pendingPublication.current) {
      setFormError(result.error.issues[0].message);
      setNotice("");
      return;
    }
    setFormError("");
    busyRef.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const token = await getToken(); if (!token) throw { code: "SESSION_EXPIRED" };
      if (pendingPublication.current) {
        const pending = pendingPublication.current;
        const confirmed = await publishOpenAssessment(token, pending.id, { expectedRevision: pending.expectedRevision, operationKey: pending.operationKey });
        pendingPublication.current = null;
        setAssessment(confirmed); setDetail(await fetchOpenSubmission(token, detail.submissionId));
        setNotice(t("Đã xác minh công bố thành công.", "Publication confirmed."));
        await loadQueue(); return;
      }
      if (!result.success) return;
      const { overallFeedback } = result.data;
      const criterionScores = result.data.criteria.filter(criterion => criterion.score !== "").map(criterion => ({
        criterionId: criterion.criterionId,
        score: Number(criterion.score),
        feedback: criterion.feedback,
      }));
      let saved = assessment;
      if (!saved || saved.status === "published") {
        const payload = { expectedSubmissionHeadRevision: detail.submissionHeadRevision!, criterionScores, overallFeedback, ...(saved ? { regradeReason: result.data.reason } : {}) };
        const fingerprint = JSON.stringify({ id: detail.submissionId, ...payload });
        if (operationRef.current?.fingerprint !== fingerprint) operationRef.current = { fingerprint, key: `assessment_${crypto.randomUUID()}` };
        saved = await createOpenAssessment(token, detail.submissionId, { ...payload, operationKey: operationRef.current!.key });
      } else {
        saved = await updateOpenAssessment(token, saved.assessmentId, { expectedRevision: saved.revision, criterionScores, overallFeedback });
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
      setChanged(false);
      await loadQueue();
    } catch (e: any) {
      // Definite rejection permits editing again; uncertain transport failures
      // keep the exact publication request for receipt recovery on retry.
      if (e.statusCode && e.statusCode < 500) pendingPublication.current = null;
      setError(formatOpenActivityError(e.code, e.message, locale));
    }
    finally { busyRef.current = false; setBusy(false); }
  };

  const filteredRows = rows.filter(r =>
    statusFilter === "all"
      ? true
      : statusFilter === "assessed"
        ? r.status === "assessed"
        : r.status !== "assessed"
  );

  return <section className="rounded-2xl bg-white p-6 shadow-card space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-lg font-bold">{t("Bài nộp & chấm rubric", "Submissions & rubric grading")}</h3>
        <p className="text-xs text-ink-muted">
          {t("Chọn bài nộp của học sinh để nghe/đọc và chấm điểm theo tiêu chí Rubric.", "Select a student submission to review and grade against rubric criteria.")}
        </p>
      </div>
      <button className="secondary min-h-11 text-xs font-semibold" type="button" disabled={loading || busy} onClick={() => void loadQueue()}>{t("Tải lại bài nộp", "Refresh submissions")}</button>
    </div>

    {rows.length > 0 && (
      <div className="ux-filter-pills" role="group" aria-label={t("Lọc trạng thái chấm bài", "Filter grading status")}>
        {(
          [
            { id: "all", label: t("Tất cả", "All"), count: rows.length },
            { id: "pending", label: t("Chờ chấm / Chưa công bố", "Pending / Unpublished"), count: rows.filter(r => r.status !== "assessed").length },
            { id: "assessed", label: t("Đã công bố", "Published"), count: rows.filter(r => r.status === "assessed").length },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className="ux-pill"
            aria-pressed={statusFilter === tab.id}
          >
            <span>{tab.label}</span>
            <span className="ml-1 opacity-75">({tab.count})</span>
          </button>
        ))}
      </div>
    )}

    {error && !detail && <p role="alert" className="text-red-700">{error}</p>}
    {loading && <LoadingState label={t("Đang tải bài nộp…", "Loading submissions…")} />}
    {!loading && !rows.length && <p className="text-ink-muted">{t("Chưa có bài nộp trong lớp này.", "No submissions in this class yet.")}</p>}
    <div className="space-y-3">
      {filteredRows.map(row => (
        <div key={row.submissionId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lavender bg-canvas/40 p-4 hover:border-forest/40 transition-colors">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold text-ink">{row.displayName} · {t("Lượt nộp", "Submission")} #{row.submissionRevision}</p>
              <span className={`badge text-xs font-semibold ${row.status === "assessed" ? "bg-mint text-forest" : "bg-[#fef3c7] text-[#92400e]"}`}>
                {row.status === "assessed" ? t("Đã công bố", "Published") : t("Chờ chấm / chưa công bố", "Pending / unpublished")}
              </span>
            </div>
            <p className="text-xs text-ink-muted">{new Date(row.submittedAt).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}</p>
          </div>
          <button type="button" className="secondary min-h-11 text-xs font-semibold" disabled={busy || loading} onClick={() => route.go(row.submissionId + "/grade", { class: classId })}>
            {t("Mở bài & chấm", "Open & grade")}
          </button>
        </div>
      ))}
    </div>
    {totalPages > 1 && (
      <div className="flex gap-3 items-center"><button type="button" className="secondary min-h-11" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>{t("Trước", "Previous")}</button><span>{page} / {totalPages}</span><button type="button" className="secondary min-h-11" disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>{t("Sau", "Next")}</button></div>
    )}
    <TeacherScreen open={!!submissionId} onOpenChange={() => route.go("", { class: classId })} title={t("Chấm bài nói / viết", "Grade speaking / writing")} closeLabel={t("Đóng", "Close")} wide>
      {error && !detail && <p role="alert">{error}</p>}
      {loading && !detail && <LoadingState label={t("Đang tải bài nộp…", "Loading submission…")}/>}
      {detail && detail.submissionId === submissionId && (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-4">
            <SubmittedOpenWork submission={detail} getToken={getToken} />
          </div>
          <form noValidate onChange={() => setChanged(true)} className="min-w-0 space-y-4 lg:col-span-7" onSubmit={e => { e.preventDefault(); void save(false); }}>
            <div className="rounded-xl border border-lavender bg-canvas p-3 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
              <p role="status">
                <strong>{assessment?.displayTotal != null
                  ? t(`Đã lưu điểm ${assessment.displayTotal}/100`, `Saved score ${assessment.displayTotal}/100`)
                  : t("Chưa chấm đủ tiêu chí", "Grading incomplete")}</strong>
                {" · "}{assessment?.status === "published" ? t("Đã công bố", "Published") : t("Chưa công bố", "Unpublished")}
              </p>
            </div>
            {detail.versionSnapshot.rubric.map(c => (
              <fieldset key={c.id} disabled={busy || !!pendingPublication.current} className="min-w-0 space-y-3 rounded-xl border border-lavender bg-white p-4">
                <legend className="max-w-full px-1 font-bold text-forest [overflow-wrap:anywhere]">{c.name} ({t("trọng số", "weight")} {c.weight})</legend>
                {c.description && <p className="text-xs text-ink-muted">{c.description}</p>}
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="grid min-w-0 content-start gap-2 text-xs font-semibold sm:col-span-1">
                    <span>{t("Điểm", "Score")} (0–{c.maxScore})</span>
                    <input className="min-h-11 rounded-lg border border-lavender p-2 w-full text-sm font-bold" type="number" min={0} max={c.maxScore} step="any" value={scores[c.id] ?? ""} onChange={e => setScores(s => ({ ...s, [c.id]: e.target.value }))} />
                  </label>
                  <label className="grid min-w-0 content-start gap-2 text-xs font-semibold sm:col-span-2">
                    <span>{t("Nhận xét tiêu chí", "Criterion feedback")}</span>
                    <textarea rows={2} className="w-full rounded-lg border border-lavender p-2 text-sm font-normal" maxLength={2000} value={comments[c.id] || ""} onChange={e => setComments(s => ({ ...s, [c.id]: e.target.value }))} />
                  </label>
                </div>
              </fieldset>
            ))}
            <label className="block space-y-1 text-sm"><span className="font-semibold">{t("Nhận xét tổng (bắt buộc khi công bố)", "Overall feedback (required for publication)")}</span><textarea rows={3} disabled={busy || !!pendingPublication.current} className="w-full rounded-lg border border-lavender p-3" maxLength={5000} value={feedback} onChange={e => setFeedback(e.target.value)} /></label>
            {assessment?.status === "published" && <label className="block space-y-1 text-sm"><span>{t("Lý do chấm lại (bắt buộc)", "Regrade reason (required)")}</span><textarea rows={2} disabled={busy || !!pendingPublication.current} className="w-full rounded-lg border border-lavender p-3" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>}
            {notice && <div role="status" className="flex items-center gap-3 rounded-xl bg-mint/40 p-3 text-sm font-semibold text-forest"><Mascot activity="grading" done size={64} />{notice}</div>}
            {(formError || error) && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{formError || error}</p>}
            <div className="flex flex-wrap justify-end gap-3 rounded-xl border border-lavender bg-canvas p-3">
              {busy && <div className="mr-auto flex items-center gap-2 text-sm text-ink-muted" role="status"><Mascot activity="grading" size={48} />{t("Đang ghi nhận bài chấm…", "Saving the assessment…")}</div>}
              <button type="submit" className="secondary min-h-11 text-xs font-semibold" disabled={busy}>{t("Lưu chấm nháp", "Save assessment draft")}</button>
              <button type="button" className="primary min-h-11 text-xs font-bold" disabled={busy} onClick={() => void save(true)}>{t("Lưu & công bố", "Save & publish")}</button>
            </div>
          </form>
        </div>
      )}
    </TeacherScreen>
  </section>;
}
