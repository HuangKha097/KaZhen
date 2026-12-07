"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { requestApiData, type ApiError } from "../api-response";
import { applicationFields, applicationStates, downloadProof, type ApplicationProfile, type ApplicationRecord } from "../teacher-application-api";
import { useUi } from "../ui-provider";

const missingLabels = {
  fullName: ["Họ và tên", "Full name"], verifiedEmail: ["Email chính đã xác minh", "Verified primary email"],
  phone: ["Số điện thoại chính", "Primary phone number"], verifiedPhone: ["Xác minh số điện thoại", "Phone verification"],
  activeAccount: ["Tài khoản đang hoạt động", "Active account"],
} as const;

type OwnApplication = { profile: ApplicationProfile; role: "student" | "teacher"; missing: (keyof typeof missingLabels)[]; application: ApplicationRecord | null };

export function TeacherApplication() {
  const { getToken } = useAuth();
  const { t } = useUi();
  const [data, setData] = useState<OwnApplication>();
  const [professional, setProfessional] = useState<Partial<ApplicationRecord["professional"]>>({});
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [accuracy, setAccuracy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const application = data?.application;
  const status = application?.status;
  const editable = data?.role === "student" && (!status || ["DRAFT", "NEEDS_REVISION", "REJECTED"].includes(status));

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    setError("");
    void requestApiData<OwnApplication>(getToken, "/teacher-applications/me", { signal }).then(next => {
      if (controller.signal.aborted) return;
      setData(next);
      setProfessional(next.application?.professional ?? {});
    }).catch(() => {
      if (!controller.signal.aborted) setError(t("Chưa tải được hồ sơ giảng viên.", "Could not load your teacher application."));
    });
    return () => controller.abort();
  }, [getToken, reload, t]);

  async function save(intent: "draft" | "submit") {
    if (!editable || saving.current || (intent === "submit" && (data.missing.length || !form.current?.reportValidity()))) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const body = new FormData();
      body.append("application", JSON.stringify({ ...professional, intent, consent, accuracy }));
      if (intent === "submit") files.forEach(file => body.append("proofs", file));
      const saved = await requestApiData<ApplicationRecord>(getToken, "/teacher-applications/me", { method: "POST", body,
        signal: AbortSignal.timeout(45_000) });
      setData({ ...data, application: saved });
      setFeedback(intent === "draft" ? t("Đã lưu bản nháp.", "Draft saved.") : t("Hồ sơ đã chuyển sang chờ xét duyệt.", "Application submitted for review."));
      if (intent === "submit") {
        setFiles([]);
        if (fileInput.current) fileInput.current.value = "";
      }
    } catch (cause) {
      setError((cause as ApiError).message || t("Chưa lưu được hồ sơ.", "Could not save the application."));
      if ((cause as ApiError).code === "TEACHER_APPLICATION_PROFILE_INCOMPLETE") setReload(value => value + 1);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <section className="surface space-y-4 p-4 sm:p-6" id="teacher-application">
    <header>
      <h2 className="text-xl font-black">{t("Trở thành giảng viên", "Become a teacher")}</h2>
      <p className="text-sm text-ink-muted">{t("Chia sẻ kiến thức và xây dựng trải nghiệm học tiếng Trung cùng KaZhen.", "Share your knowledge and help learners study Chinese with KaZhen.")}</p>
    </header>
    {error && <p role="alert" className="text-sm text-rose-800">{error}{" "}<button className="underline" type="button" onClick={() => setReload(value => value + 1)}>{t("Tải lại", "Reload")}</button></p>}
    {feedback && <p role="status" className="text-sm text-forest">{feedback}</p>}
    {!data && !error && <p role="status">{t("Đang kiểm tra hồ sơ Clerk…", "Checking your Clerk profile…")}</p>}
    {status && <p className="badge bg-peach text-forest">{t(applicationStates[status][0], applicationStates[status][1])} {application.revision > 0 && `· #${application.revision}`}</p>}
    {data?.role === "teacher" && !status && <p>{t("Tài khoản của bạn đã có quyền giảng viên.", "Your account already has teacher access.")}</p>}
    {editable && <>
      {!!data.missing.length && <div className="space-y-2 rounded-xl border border-line bg-canvas p-3 text-sm">
        <p className="font-bold">{t("Bổ sung thông tin Clerk trước khi gửi hồ sơ", "Complete your Clerk profile before submitting")}</p>
        <ul className="list-inside list-disc">{data.missing.map(key => <li key={key}>{t(missingLabels[key][0], missingLabels[key][1])}</li>)}</ul>
        <Link href="/profile?tab=security" className="secondary">{t("Mở cài đặt hồ sơ", "Open profile settings")}</Link>
        <button type="button" className="secondary ml-2" onClick={() => setReload(value => value + 1)}>{t("Kiểm tra lại", "Check again")}</button>
      </div>}
      {!data.missing.length && <p className="text-sm text-ink-muted">
        {data.profile.fullName} · {data.profile.email} · {data.profile.phone}
      </p>}
      <form ref={form} className="space-y-4" onSubmit={event => { event.preventDefault(); void save("submit"); }}>
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(applicationFields).map(([label, field]) => {
            const key = label as keyof typeof applicationFields;
            const props = { required: field[3], maxLength: field[2], value: professional[key] ?? "",
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setProfessional(current => ({ ...current, [key]: event.target.value })),
              className: "w-full rounded-xl border border-line bg-white p-2 font-normal" };
            return <label className="grid content-start gap-1 text-sm font-bold" key={key}>{t(field[0], field[1])}{field[3] && " *"}
              {field[2] >= 1000 ? <textarea {...props} rows={3} /> : <input {...props} type={key === "portfolio" ? "url" : "text"} />}
            </label>;
          })}
        </div>
        <label className="grid gap-1 text-sm font-bold">
          {t("Tài liệu minh chứng", "Supporting documents")}
          <span className="font-normal text-ink-muted">{t("PDF, JPG hoặc PNG · Tối đa 3 tệp · 2 MiB mỗi tệp", "PDF, JPG or PNG · Up to 3 files · 2 MiB each")}</span>
          {application?.proofs.length ? <span className="font-normal text-ink-muted">{t("Tệp tải mới sẽ thay thế các tệp của lần gửi trước.", "New uploads replace files from the previous submission.")}</span> : null}
          <input ref={fileInput} type="file" className="secondary" accept="application/pdf,image/jpeg,image/png" multiple onChange={event => {
            const chosen = Array.from(event.target.files ?? []);
            if (chosen.length > 3 || chosen.some(file => file.size > 2 * 1024 * 1024)) {
              setError(t("Tối đa 3 tệp, mỗi tệp không quá 2 MiB.", "Choose up to 3 files of 2 MiB each."));
              event.target.value = ""; setFiles([]); return;
            }
            setError(""); setFiles(chosen);
          }} />
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={accuracy} onChange={event => setAccuracy(event.target.checked)} />
          {t("Tôi xác nhận thông tin đã cung cấp là chính xác.", "I confirm the information I provided is accurate.")}</label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} />
          {t("Tôi đồng ý để người phụ trách KaZhen dùng thông tin và minh chứng này để xét duyệt quyền giảng viên.", "I agree that KaZhen reviewers may use this information and evidence to assess my teaching application.")}</label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary" disabled={busy} onClick={() => void save("draft")}>{t("Lưu bản nháp", "Save draft")}</button>
          <button type="submit" className="primary" disabled={busy || data.missing.length > 0}>{busy ? t("Đang lưu…", "Saving…") : t("Gửi xét duyệt", "Submit for review")}</button>
        </div>
      </form>
    </>}
    {application && <>
      {!!application.proofs.length && <ul className="space-y-1 text-sm">{application.proofs.map(file => <li key={file.id}>
        <button type="button" className="secondary" onClick={() => void downloadProof(getToken, application.id, file)
          .catch(() => setError(t("Không tải được minh chứng.", "Could not download the document.")))}>{file.name}</button>
      </li>)}</ul>}
      {!!application.history.length && <details><summary className="cursor-pointer font-bold">{t("Lịch sử xét duyệt", "Review history")}</summary>
        <ol className="mt-2 space-y-2 text-sm">{application.history.slice().reverse().map((event, index) => <li key={`${event.at}-${index}`}>
          {t(applicationStates[event.status][0], applicationStates[event.status][1])} · {new Date(event.at).toLocaleString()} {event.note && <p>{event.note}</p>}
        </li>)}</ol>
      </details>}
    </>}
  </section>;
}
