"use client";

import { useAuth } from "@clerk/nextjs";
import { TeacherBreadcrumb, useTeacherLeaveGuard, useTeacherRoute } from "./teacher/workspace-route";
import { useEffect, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { fetchTeacherClasses, formatClassError, type TeacherClass } from "./classes-api";
import { TeacherAudioField } from "./teacher-audio-field";
import { useUi } from "./ui-provider";

type SessionAudio = { id: string; name: string; audience: string };

export function TeacherAudioSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [scope, setScope] = useState<"public" | "class">("public");
  const [classId, setClassId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [classError, setClassError] = useState("");
  const [uploaded, setUploaded] = useState<SessionAudio[]>([]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    async function loadClasses() {
      setLoadingClasses(true);
      setClassError("");
      try {
        const token = await getToken();
        if (!token) throw { code: "SESSION_EXPIRED" };
        const list = await fetchTeacherClasses(token);
        if (!active) return;
        setClasses(list);
        setClassId(current => current || list[0]?.id || "");
      } catch (error) {
        const failure = error as { code?: string; message?: string };
        if (active) setClassError(formatClassError(failure.code || "ERROR", failure.message || "", locale));
      } finally {
        if (active) setLoadingClasses(false);
      }
    }
    void loadClasses();
    return () => { active = false; };
  }, [getToken, locale, userId]);

  const route = useTeacherRoute();
  useTeacherLeaveGuard(false, uploading);
  const audience = scope === "public"
    ? t("Công khai", "Public")
    : classes.find(item => item.id === classId)?.name ?? t("Lớp học riêng", "Private class");

  return (
    <div className="space-y-6">
      {route.section === "audio" && <TeacherBreadcrumb/>}
      <section className="surface space-y-4 p-4 sm:p-6" aria-labelledby="audio-upload-title">
        <div>
          <h2 id="audio-upload-title" className="text-xl font-extrabold">{t("Tải âm thanh", "Upload audio")}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t("Để gắn âm thanh vào bài đọc hoặc câu hỏi, hãy chọn tệp ngay trong phần soạn bài.", "To attach audio to a reading or question, choose a file in the lesson editor.")}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
            {t("Ai có thể nghe?", "Who can listen?")}
            <select value={scope} disabled={uploading} onChange={event => setScope(event.target.value as "public" | "class")}
              className="w-full rounded-xl border border-line bg-white px-3">
              <option value="public">{t("Mọi người", "Everyone")}</option>
              <option value="class">{t("Chỉ học viên trong lớp", "Class members only")}</option>
            </select>
          </label>
          {scope === "class" && (
            <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
              {t("Lớp học", "Class")}
              <select value={classId} disabled={uploading || loadingClasses} onChange={event => setClassId(event.target.value)}
                className="w-full rounded-xl border border-line bg-white px-3">
                <option value="">{loadingClasses ? t("Đang tải lớp…", "Loading classes…") : t("Chọn lớp học", "Select a class")}</option>
                {classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {scope === "class" && classError && <p role="alert" className="text-sm text-red-700">{classError}</p>}
        <TeacherAudioField title={t("Tệp âm thanh", "Audio file")} getToken={getToken}
          scope={scope} classId={classId} onBusyChange={setUploading}
          onChange={(id, name) => {
            if (id && name) setUploaded(items => [{ id, name, audience }, ...items]);
          }}
        />
      </section>
      {uploaded.length > 0 && (
        <section className="surface space-y-3 p-4 sm:p-6" aria-labelledby="uploaded-audio-title">
          <h2 id="uploaded-audio-title" className="text-lg font-bold" role="status">
            {t(`Đã tải ${uploaded.length} tệp trong phiên này`, `${uploaded.length} files uploaded in this session`)}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {uploaded.map(item => (
              <li key={item.id} className="min-w-0 space-y-2 rounded-xl border border-line p-3">
                <p className="font-bold">{item.name}</p>
                <p className="text-xs text-ink-muted">{item.audience}</p>
                <AudioPlayer assetId={item.id} title={item.name} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
