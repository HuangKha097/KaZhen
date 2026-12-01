"use client";

import { useId, useRef, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { audioFileSchema } from "./form-validation";
import { formatLessonError, uploadAudio } from "./lessons-api";
import { AppIcon } from "./ui/app-icon";
import { useUi } from "./ui-provider";

export function TeacherAudioField({
  title, getToken, scope, classId, assetId, onChange, onBusyChange, disabled = false,
}: {
  title: string;
  getToken: () => Promise<string | null>;
  scope: "public" | "class";
  classId?: string;
  assetId?: string | null;
  onChange: (assetId: string | null, fileName?: string) => void;
  onBusyChange: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useUi();
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploaded, setUploaded] = useState<{ id: string; name: string }>();
  const needsClass = scope === "class" && !classId;

  async function attach(file: File) {
    if (disabled || busy || needsClass) return;
    setError("");
    const result = audioFileSchema(t).safeParse(file);
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setBusy(true);
    onBusyChange(true);
    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Could not read audio file"));
        reader.readAsDataURL(result.data.file);
      });
      const asset = await uploadAudio(token, base64, result.data.mime, { scope, classId: scope === "class" ? classId : undefined });
      setUploaded({ id: asset.assetId, name: file.name });
      onChange(asset.assetId, file.name);
    } catch (error) {
      const failure = error as { code?: string; message?: string };
      setError(formatLessonError(failure.code || "UPLOAD_FAILED", failure.message || "", locale));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2.5 rounded-xl border border-line bg-white p-3 sm:p-4" aria-busy={busy}>
      <p className="text-sm font-bold">{title}</p>
      <p id={hintId} className="text-xs leading-relaxed text-ink-muted">
        {needsClass ? t("Chọn lớp học trước khi tải tệp.", "Select the class before uploading.")
          : t("MP3, WAV hoặc M4A · Tối đa 20 MB và 5 phút", "MP3, WAV, or M4A · Up to 20 MB and 5 minutes")}
      </p>
      <input ref={input} type="file" hidden accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void attach(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="secondary text-xs" disabled={disabled || busy || needsClass}
          aria-describedby={hintId} onClick={() => input.current?.click()}>
          <AppIcon name="upload" size={16} />
          {assetId ? t("Đổi tệp", "Replace file") : t("Chọn tệp từ máy", "Choose a file")}
        </button>
        {assetId && (
          <button type="button" className="secondary text-xs" disabled={disabled || busy}
            onClick={() => { setError(""); onChange(null); }}>{t("Gỡ tệp", "Remove file")}</button>
        )}
        {busy && <span className="text-sm text-ink-muted" role="status">{t("Đang tải âm thanh…", "Uploading audio…")}</span>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {assetId && (
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-semibold [overflow-wrap:anywhere]" role="status">
            {uploaded?.id === assetId ? uploaded.name : t("Đã đính kèm âm thanh", "Audio attached")}
          </p>
          <AudioPlayer key={assetId} assetId={assetId} title={title} />
        </div>
      )}
    </div>
  );
}
