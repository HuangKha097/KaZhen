"use client";

import { useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { lessonActivitySchema } from "../form-validation";
import { formatLessonError, updateActivity, type Activity } from "../lessons-api";
import { TeacherScreen, useTeacherLeaveGuard } from "../teacher/workspace-route";
import { useUi } from "../ui-provider";

export function ActivityDetails({ lessonId, activity, close, saved }: {
  lessonId: string; activity: Activity; close: () => void; saved: () => void;
}) {
  const { getToken } = useAuth();
  const { locale, t } = useUi();
  const [title, setTitle] = useState(activity.title);
  const [instructions, setInstructions] = useState(activity.instructions ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useTeacherLeaveGuard(title !== activity.title || instructions !== (activity.instructions ?? ""), busy);
  return <TeacherScreen open title={t("Chỉnh sửa hoạt động", "Edit activity")} closeLabel={t("Quay lại", "Back")} onOpenChange={close}>
    <form className="grid gap-4" onSubmit={async event => {
      event.preventDefault();
      if (pending.current) return;
      const values = lessonActivitySchema(t).safeParse({ title, instructions });
      if (!values.success) { setError(values.error.issues[0].message); return; }
      pending.current = true; setBusy(true); setError("");
      try {
        const token = await getToken();
        if (!token) throw { code: "SESSION_EXPIRED" };
        await updateActivity(token, lessonId, activity.id, values.data);
        saved();
      } catch (err) {
        const failure = err as { code?: string; message?: string };
        setError(formatLessonError(failure.code ?? "ERROR", failure.message ?? "", locale));
      } finally { pending.current = false; setBusy(false); }
    }}>
      <label>{t("Tiêu đề hoạt động", "Activity title")}<input className="input" required maxLength={200} value={title} onChange={e => setTitle(e.target.value)}/></label>
      <label>{t("Hướng dẫn", "Instructions")}<textarea className="input" rows={4} maxLength={1000} value={instructions} onChange={e => setInstructions(e.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary justify-self-start" disabled={busy}>{busy ? t("Đang lưu…", "Saving…") : t("Lưu hoạt động", "Save activity")}</button>
    </form></TeacherScreen>;
}
