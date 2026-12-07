"use client";

import { useAuth } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { requestApiData, type ApiError } from "../../api-response";
import { applicationFields, applicationStates, downloadProof, type ApplicationRecord, type ApplicationStatus } from "../../teacher-application-api";
import { useUi } from "../../ui-provider";

type List = { items: Pick<ApplicationRecord, "id" | "status" | "revision" | "submittedAt">[]; next: string | null };
type Summary = List["items"][number] & { fullName?: string };
type Detail = ApplicationRecord & { mail: { status: "queued" | "sent" | "failed"; attempts: number } | null };

export function TeacherApplicationsReview() {
  const { userId } = useAuth();
  return <ReviewPanel key={userId ?? "guest"} />;
}

function ReviewPanel() {
  const { getToken } = useAuth();
  const { t, profile } = useUi();
  const fromEmail = useSearchParams().get("application");
  const [selected, setSelected] = useState<string | null>(fromEmail);
  const [detail, setDetail] = useState<Detail>();
  const [status, setStatus] = useState<ApplicationStatus | "">("PENDING");
  const [rows, setRows] = useState<Summary[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const saveLock = useRef(false);
  const path = "/teacher-applications";

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ ...(status ? { status } : {}), ...(cursor ? { after: cursor } : {}) });
    setRows(undefined);
    setError("");
    void requestApiData<{ items: Summary[]; next: string | null }>(getToken, `${path}?${query}`,
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) }).then(result => {
      if (!controller.signal.aborted) { setRows(result.items); setNext(result.next); }
    }).catch(cause => {
      if (!controller.signal.aborted) setError((cause as ApiError).message || t("Chưa tải được danh sách.", "Could not load applications."));
    });
    return () => controller.abort();
  }, [getToken, status, cursor, refresh, profile?.canReviewTeachers, t]);

  useEffect(() => {
    setDetail(undefined);
    setNote("");
    if (!selected) return;
    const controller = new AbortController();
    void requestApiData<Detail>(getToken, `${path}/${encodeURIComponent(selected)}`,
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) }).then(result => {
      if (!controller.signal.aborted) setDetail(result);
    }).catch(cause => {
      if (!controller.signal.aborted) setError((cause as ApiError).message || t("Chưa tải được chi tiết hồ sơ.", "Could not load the application."));
    });
    return () => controller.abort();
  }, [getToken, selected, refresh, profile?.canReviewTeachers, t]);

  async function review(action: "APPROVED" | "REJECTED" | "NEEDS_REVISION" | "SUSPENDED") {
    if (!detail || saveLock.current || (action !== "APPROVED" && !note.trim())) return;
    saveLock.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await requestApiData(getToken, `${path}/${encodeURIComponent(detail.id)}/review`, {
        method: "POST", body: JSON.stringify({ action, note: note.trim(), revision: detail.revision }),
      });
      setFeedback(t("Đã lưu quyết định xét duyệt.", "Review decision saved."));
      setRefresh(value => value + 1);
    } catch (cause) {
      setError((cause as ApiError).message || t("Chưa lưu được quyết định.", "Could not save the decision."));
    } finally { saveLock.current = false; setBusy(false); }
  }

  return <div className="space-y-4">
    <div className="learning-intro"><h1>{t("Xét duyệt giảng viên", "Teacher applications")}</h1></div>
    {error && <div role="alert" className="surface p-4 text-sm text-rose-800">{error}{" "}
      <button type="button" className="underline" onClick={() => setRefresh(value => value + 1)}>{t("Tải lại", "Reload")}</button></div>}
    {feedback && <p role="status" className="text-forest">{feedback}</p>}
    {!!rows && <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <section className="surface space-y-3 p-4">
        <label className="grid gap-1 font-bold">{t("Trạng thái", "Status")}
          <select className="secondary" value={status} onChange={event => { setCursor(null); setStatus(event.target.value as typeof status); }}>
            <option value="">{t("Tất cả hồ sơ", "All applications")}</option>
            {(Object.keys(applicationStates) as ApplicationStatus[]).filter(key => key !== "DRAFT").map(key =>
              <option key={key} value={key}>{t(applicationStates[key][0], applicationStates[key][1])}</option>)}
          </select>
        </label>
        {!rows.length ? <p className="text-sm text-ink-muted">{t("Không có hồ sơ trong mục này.", "No applications match this filter.")}</p>
          : <ul className="grid gap-2">{rows.map(row => <li key={row.id}>
            <button type="button" className="secondary w-full justify-start text-left" aria-pressed={selected === row.id}
              onClick={() => { if (!busy) { setError(""); setSelected(row.id); } }}>
              <span>{row.fullName || row.id}<small className="block text-ink-muted">{t(applicationStates[row.status][0], applicationStates[row.status][1])}</small></span>
            </button>
          </li>)}</ul>}
        {(next || cursor) && <div className="flex gap-2">
          {cursor && <button type="button" className="secondary" onClick={() => setCursor(null)}>{t("Trang đầu", "First page")}</button>}
          {next && <button type="button" className="secondary" onClick={() => setCursor(next)}>{t("Trang tiếp", "Next page")}</button>}
        </div>}
      </section>
      {detail && <article className="surface min-w-0 space-y-4 p-4 sm:p-6">
        <header className="space-y-1">
          <h2 className="text-xl font-black">{detail.profile?.fullName}</h2>
          <p className="break-all text-sm">{detail.profile?.email} · {detail.profile?.phone}</p>
          <p className="badge bg-peach text-forest">{t(applicationStates[detail.status][0], applicationStates[detail.status][1])} · #{detail.revision}</p>
        </header>
        <dl className="grid gap-3 sm:grid-cols-2">{Object.entries(applicationFields).map(([key, labels]) => <div key={key} className="min-w-0">
          <dt className="text-sm font-bold">{t(labels[0], labels[1])}</dt>
          <dd className="break-words whitespace-pre-wrap">{detail.professional[key as keyof typeof applicationFields] || "—"}</dd>
        </div>)}</dl>
        <section>
          <h3 className="font-bold">{t("Tài liệu minh chứng", "Supporting documents")}</h3>
          <ul className="mt-1 grid gap-1">{detail.proofs.map(file => <li key={file.id}>
            <button type="button" className="secondary max-w-full break-all" onClick={() => void downloadProof(getToken, detail.id, file)
              .catch(() => setError(t("Chưa tải được tài liệu.", "Could not download this document.")))}>{file.name}</button>
          </li>)}</ul>
        </section>
        {detail.mail && <p className="text-sm text-ink-muted">{t("Email báo hồ sơ", "Application email")} · {
          detail.mail.status === "sent" ? t("Đã gửi", "Sent") : detail.mail.status === "failed" ? t("Gửi lỗi", "Failed") : t("Đang chờ", "Queued")
        }</p>}
        <details><summary className="cursor-pointer font-bold">{t("Lịch sử xét duyệt", "Review history")}</summary>
          <ol className="mt-2 space-y-2 text-sm">{detail.history.slice().reverse().map((event, index) => <li key={`${event.at}-${index}`}>
            {t(applicationStates[event.status][0], applicationStates[event.status][1])} · #{event.revision} · {new Date(event.at).toLocaleString()}
            {event.note && <p className="break-words whitespace-pre-wrap">{event.note}</p>}
          </li>)}</ol>
        </details>
        {["APPROVED", "PENDING"].includes(detail.status) && <>
          <label className="grid gap-1 text-sm font-bold">{t("Ghi chú xét duyệt", "Review note")}
            <textarea className="rounded-xl border border-line p-2 font-normal" rows={3} maxLength={1_000} value={note}
              onChange={event => setNote(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {detail.status === "PENDING" ? <>
              <button className="primary" type="button" disabled={busy} onClick={() => void review("APPROVED")}>{t("Duyệt hồ sơ", "Approve")}</button>
              <button className="secondary" type="button" disabled={busy || !note.trim()} onClick={() => void review("NEEDS_REVISION")}>{t("Yêu cầu bổ sung", "Request revision")}</button>
              <button className="secondary" type="button" disabled={busy || !note.trim()} onClick={() => void review("REJECTED")}>{t("Từ chối", "Reject")}</button>
            </> : <button className="secondary" type="button" disabled={busy || !note.trim()} onClick={() => void review("SUSPENDED")}>{t("Đình chỉ quyền giảng viên", "Suspend teacher access")}</button>}
          </div>
        </>}
      </article>}
    </div>}
    {!rows && !error && <p role="status">{t("Đang tải hồ sơ…", "Loading applications…")}</p>}
  </div>;
}
