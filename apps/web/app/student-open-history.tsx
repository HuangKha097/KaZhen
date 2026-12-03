"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StudentMembership } from "./classes-api";
import {
  fetchMyOpenSubmissions, fetchOpenSubmission, fetchOpenSubmissionHistory, formatOpenActivityError,
  type MyOpenSubmission, type OpenActivityKind, type OpenAssessment, type OpenSubmissionDetail, type OpenSubmissionSummary,
} from "./open-activities-api";
import { SubmittedOpenWork } from "./submitted-open-work";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import "./classroom.css";

type GetToken = () => Promise<string | null>;

export function StudentOpenHistory({ getToken, memberships, showHeading = true }: {
  getToken: GetToken;
  memberships: StudentMembership[];
  showHeading?: boolean;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const kind = params.get("kind");
  const filter = kind === "speaking" || kind === "writing" ? kind : undefined;
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1);
  const submissionId = params.get("submission");
  const listParams = new URLSearchParams(params);
  listParams.delete("submission");
  const listHref = pathname + "?" + listParams;
  const detailHref = (id: string) => {
    const query = new URLSearchParams(listParams);
    query.set("submission", id);
    return pathname + "?" + query;
  };
  const listLink = (kind?: OpenActivityKind, page = 1) => {
    const query = new URLSearchParams(listParams);
    if (kind) query.set("kind", kind);
    else query.delete("kind");
    if (page > 1) query.set("page", String(page));
    else query.delete("page");
    return pathname + "?" + query;
  };
  if (submissionId) return <SubmissionDetails key={submissionId} id={submissionId} getToken={getToken}
    backHref={listHref} detailHref={detailHref} />;

  return <SubmissionList key={String(filter) + ":" + page} getToken={getToken} filter={filter}
    page={page} memberships={memberships} showHeading={showHeading} listLink={listLink} detailHref={detailHref} />;
}

function SubmissionList({ getToken, filter, page, memberships, showHeading, listLink, detailHref }: {
  getToken: GetToken;
  filter?: OpenActivityKind;
  page: number;
  memberships: StudentMembership[];
  showHeading: boolean;
  listLink: (kind?: OpenActivityKind, page?: number) => string;
  detailHref: (id: string) => string;
}) {
  const { t, locale } = useUi();
  const [rows, setRows] = useState<MyOpenSubmission[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };
      const result = await fetchMyOpenSubmissions(token, page, filter);
      if (id !== request.current) return;
      setRows(result.data);
      setTotalPages(result.meta.totalPages || 1);
    } catch (error: any) {
      if (id === request.current) setError(formatOpenActivityError(error.code, error.message, locale));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [getToken, page, filter, locale]);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("kazhen:practice-completed", refresh);
    return () => { request.current += 1; window.removeEventListener("kazhen:practice-completed", refresh); };
  }, [load]);

  const classes = new Map(memberships.filter(member => member.status === "approved").map(member => [member.classId, member.className]));
  const filters = [[undefined, t("Tất cả", "All")], ["speaking", t("Bài nói", "Speaking")], ["writing", t("Bài viết", "Writing")]] as const;
  return <section className="surface space-y-4 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {showHeading && <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <span className="grid size-9 place-items-center rounded-xl bg-peach/60"><AppIcon name="progress" size={18} /></span>
          {t("Bài đã nộp", "Submitted work")}
        </h2>}
        <nav className="flex flex-wrap rounded-xl border border-line bg-white p-0.5" aria-label={t("Lọc loại bài nộp", "Filter submissions")}>
          {filters.map(([kind, label]) => <Link key={kind ?? "all"} href={listLink(kind)} scroll={false} aria-current={kind === filter ? "true" : undefined}
            className="rounded-lg px-3 py-2 text-xs font-bold text-ink-muted hover:text-forest aria-[current=true]:bg-peach aria-[current=true]:text-forest">{label}</Link>)}
        </nav>
      </div>
      <button type="button" className="secondary text-xs" disabled={loading} onClick={() => void load()}>
        <AppIcon name="refresh" size={16} /> {t("Tải lại", "Refresh")}
      </button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {loading && !rows.length ? <LoadingState label={t("Đang tải lịch sử bài nộp…", "Loading submissions…")} />
      : !error && !rows.length ? <p className="rounded-xl border border-dashed border-line bg-canvas p-6 text-center text-sm text-ink-muted">
        {t("Chưa có bài nộp trong mục này.", "No submissions in this view.")}
      </p> : null}
    {rows.length > 0 && <div className="overflow-x-auto rounded-xl" tabIndex={0} role="region" aria-label={t("Danh sách bài đã nộp", "Submitted work list")}>
      <table className="w-full min-w-[570px] border-collapse text-sm">
        <thead className="bg-canvas text-left text-xs text-ink-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5">{t("Bài tập", "Assignment")}</th>
            <th scope="col" className="px-3 py-2.5">{t("Ngày nộp", "Submitted")}</th>
            <th scope="col" className="px-3 py-2.5">{t("Trạng thái", "Status")}</th>
            <th scope="col" className="px-3 py-2.5">{t("Điểm", "Score")}</th>
            <th scope="col" className="px-3 py-2.5"><span className="sr-only">{t("Chi tiết", "Details")}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/80">
          {rows.map(row => {
            const skill = row.kind === "speaking" ? t("Bài nói", "Speaking") : row.kind === "writing" ? t("Bài viết", "Writing") : null;
            const className = classes.get(row.classId);
            return <tr key={row.submissionId}>
              <th scope="row" className="px-3 py-2 text-left font-bold">
                <span className="flex items-center gap-2.5">
                  <span className={"grid size-8 shrink-0 place-items-center rounded-lg " + (row.kind === "speaking" ? "bg-violet-100 text-violet-800" : "bg-lime-100 text-lime-900")}>
                    <AppIcon name={row.kind === "speaking" ? "micro" : row.kind === "writing" ? "writing" : "book"} size={16} />
                  </span>
                  <span>{row.title || t("Lượt nộp", "Submission") + " #" + row.submissionRevision}
                    {(skill || className) && <small className="block font-medium text-ink-muted">{[skill, className].filter(Boolean).join(" · ")}</small>}
                  </span>
                </span>
              </th>
              <td className="whitespace-nowrap px-3 py-2"><time dateTime={row.submittedAt}>{new Date(row.submittedAt).toLocaleDateString(locale)}</time></td>
              <td className="whitespace-nowrap px-3 py-2">{row.graded === undefined ? "—" : <span className={"badge " + (row.graded ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900")}>
                {row.graded ? t("Đã chấm", "Graded") : t("Chờ chấm", "Pending")}
              </span>}</td>
              <td className="whitespace-nowrap px-3 py-2 font-bold tabular-nums">{row.displayTotal != null ? row.displayTotal + " / 100" : "—"}</td>
              <td className="px-3 py-2 text-right">
                <Link href={detailHref(row.submissionId)} className="classroom-text-link whitespace-nowrap">
                  {row.graded ? t("Xem phản hồi", "View feedback") : t("Xem bài", "View work")} <AppIcon name="next" size={15} />
                </Link>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>}
    {(page > 1 || totalPages > 1) && <nav className="flex flex-wrap items-center justify-between gap-3" aria-label={t("Phân trang bài đã nộp", "Submission pages")}>
      {page > 1 && <Link href={listLink(filter, page - 1)} scroll={false} className="secondary">{t("Trang trước", "Previous")}</Link>}
      <span className="text-xs text-ink-muted">{t("Trang", "Page")} {page} / {totalPages}</span>
      {page < totalPages && <Link href={listLink(filter, page + 1)} scroll={false} className="secondary">{t("Trang sau", "Next")}</Link>}
    </nav>}
  </section>;
}

function SubmissionDetails({ id, getToken, backHref, detailHref }: {
  id: string;
  getToken: GetToken;
  backHref: string;
  detailHref: (id: string) => string;
}) {
  const { t, locale } = useUi();
  const [detail, setDetail] = useState<OpenSubmissionDetail | null>(null);
  const [history, setHistory] = useState<(OpenSubmissionSummary & { publishedAssessments: OpenAssessment[] })[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw { code: "SESSION_EXPIRED" };
        const [submission, revisions] = await Promise.all([
          fetchOpenSubmission(token, id), fetchOpenSubmissionHistory(token, id),
        ]);
        if (active) { setDetail(submission); setHistory(revisions); }
      } catch (error: any) {
        if (active) setError(formatOpenActivityError(error.code, error.message, locale));
      }
    })();
    return () => { active = false; };
  }, [getToken, id, attempt, locale]);

  return <section className="surface space-y-4 p-4 sm:p-6">
    <Link href={backHref} className="classroom-text-link"><AppIcon name="back" size={17} /> {t("Về bài đã nộp", "Back to submissions")}</Link>
    <h2 className="text-xl font-extrabold">{t("Bài nộp & phản hồi", "Submission & feedback")}</h2>
    {error ? <div role="alert" className="space-y-2 text-sm text-rose-800"><p>{error}</p>
      <button type="button" className="secondary" onClick={() => setAttempt(value => value + 1)}>{t("Thử lại", "Retry")}</button>
    </div> : !detail ? <LoadingState label={t("Đang tải bài nộp…", "Loading submission…")} /> :
      <div className="space-y-5">
        <SubmittedOpenWork submission={detail} getToken={getToken} />

        {detail.publishedAssessment ? (
          <div className="rounded-2xl border border-forest/25 bg-mint/20 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-forest/15 pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-forest">
                  {t("Kết quả chấm điểm đã công bố", "Published Grading Result")}
                </span>
                <h4 className="text-lg font-extrabold text-ink mt-0.5">
                  {t("Đánh giá từ giáo viên", "Teacher Assessment")}
                </h4>
              </div>
              <div className="rounded-xl bg-white px-4 py-2 border border-forest/20 text-right shadow-xs">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Tổng điểm", "Total Score")}
                </span>
                <span className="text-2xl font-extrabold text-forest tabular-nums">
                  {detail.publishedAssessment.displayTotal}
                </span>
                <span className="text-xs font-semibold text-ink-muted"> / 100</span>
              </div>
            </div>

            {detail.publishedAssessment.overallFeedback && (
              <div className="rounded-xl bg-white p-3.5 border border-line">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-1">
                  {t("Nhận xét chung", "Overall Feedback")}
                </p>
                <p className="text-sm text-ink whitespace-pre-wrap break-words leading-relaxed">
                  {detail.publishedAssessment.overallFeedback}
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {t("Chi tiết theo tiêu chí Rubric", "Rubric Criteria Breakdown")}
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {detail.publishedAssessment.criterionScores.map((s) => {
                  const crit = detail.versionSnapshot.rubric.find(
                    (c) => c.id === s.criterionId
                  );
                  return (
                    <div
                      key={s.criterionId}
                      className="rounded-xl bg-white p-3.5 border border-line space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          {crit?.name || s.criterionId}
                        </span>
                        <span className="badge bg-mint/60 text-forest text-xs font-bold">
                          {s.score} / {crit?.maxScore ?? "—"}
                        </span>
                      </div>
                      {s.feedback && (
                        <p className="text-xs text-ink-muted whitespace-pre-wrap break-words">
                          {s.feedback}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-center gap-3 text-sm text-amber-950">
            <AppIcon name="clock" size={20} />
            <span>
              {t(
                "Đã nộp thành công · Đang chờ giáo viên chấm điểm và công bố kết quả.",
                "Submitted · Waiting for the teacher to grade and publish results."
              )}
            </span>
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-3 border-t border-line pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              {t(
                "Lịch sử các lượt nộp & điểm đã công bố",
                "Submission & published grade history"
              )}
            </h4>
            <div className="space-y-2.5">
              {history.map((revision) => (
                <div
                  key={revision.submissionId}
                  className="rounded-xl border border-line bg-canvas p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      {t("Lượt nộp", "Submission")} #{revision.submissionRevision}
                    </span>
                    <Link href={detailHref(revision.submissionId)} className="secondary min-h-9 text-xs py-1.5 px-3">
                      {t("Xem lượt nộp", "View submission")} #{revision.submissionRevision}
                    </Link>
                  </div>
                  {revision.publishedAssessments.map((a) => (
                    <div
                      key={a.assessmentId}
                      className="rounded-lg bg-white border border-line/80 p-3 text-xs space-y-1"
                    >
                      <p className="font-bold text-forest">
                        {t("Lần chấm", "Assessment")} #{a.assessmentRevision} ·{" "}
                        {a.displayTotal}/100{" "}
                        {a.publishedAt
                          ? `· ${new Date(a.publishedAt).toLocaleString(
                              locale === "vi" ? "vi-VN" : "en-US"
                            )}`
                          : ""}
                      </p>
                      <p className="text-ink whitespace-pre-wrap break-words">
                        {a.overallFeedback}
                      </p>
                      {a.regradeReason && (
                        <p className="text-ink-muted whitespace-pre-wrap pt-1 border-t border-line/50">
                          <strong>{t("Lý do chấm lại:", "Regrade reason:")}</strong>{" "}
                          {a.regradeReason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>}
  </section>;
}
