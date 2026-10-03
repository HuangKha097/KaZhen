"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import { AudioPlayer } from "./audio-player";
import { uploadAudio, formatLessonError, type UploadedMediaAsset } from "./lessons-api";
import { fetchTeacherClasses, type TeacherClass } from "./classes-api";

export function TeacherAudioSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);

  // Upload Form State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [scope, setScope] = useState<"public" | "class">("public");
  const [classId, setClassId] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string>("");
  const [uploadSuccess, setUploadSuccess] = useState<string>("");

  // Session uploaded assets
  const [uploadedAssets, setUploadedAssets] = useState<UploadedMediaAsset[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    if (!userId) return;
    setClassesLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const list = await fetchTeacherClasses(token);
      setClasses(list);
      if (list.length > 0 && !classId) {
        setClassId(list[0]!.id);
      }
    } catch {
      // non-fatal
    } finally {
      setClassesLoading(false);
    }
  }, [userId, getToken, classId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError("");
    setUploadSuccess("");
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const validTypes = ["audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/m4a", "audio/x-m4a"];
    const ext = file.name.split(".").pop()?.toLowerCase();
    const isExtValid = ["mp3", "wav", "m4a"].includes(ext || "");

    if (!validTypes.includes(file.type) && !isExtValid) {
      setUploadError(
        t(
          "Chỉ hỗ trợ định dạng MP3, WAV hoặc M4A. Vui lòng chọn lại.",
          "Only MP3, WAV, or M4A formats are supported. Please select another file."
        )
      );
      setSelectedFile(null);
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setUploadError(
        t(
          "Dung lượng file vượt quá giới hạn 20MB. Vui lòng nén hoặc chọn file khác.",
          "File size exceeds 20MB limit. Please select a smaller file."
        )
      );
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    if (scope === "class" && !classId) {
      setUploadError(t("Vui lòng chọn lớp học áp dụng.", "Please select an assigned class."));
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadSuccess("");

    try {
      const token = await getToken();
      if (!token) throw new Error(t("Phiên đăng nhập hết hạn.", "Session expired."));

      // Read file to base64
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const res = reader.result as string;
          const commaIdx = res.indexOf(",");
          resolve(commaIdx !== -1 ? res.substring(commaIdx + 1) : res);
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(selectedFile);
      const base64Data = await base64Promise;

      const asset = await uploadAudio(token, base64Data, selectedFile.type || "audio/mpeg", {
        scope,
        classId: scope === "class" ? classId : undefined,
        ownerId: userId || undefined,
      });

      setUploadedAssets((prev) => [asset, ...prev]);
      setUploadSuccess(
        t(
          `Tải lên thành công! Mã asset: ${asset.assetId}`,
          `Upload successful! Asset ID: ${asset.assetId}`
        )
      );
      setSelectedFile(null);
      // Reset input element
      const fileInput = document.getElementById("audio-file-input") as HTMLInputElement;
      if (fileInput) fileInput.value = "";
    } catch (err: any) {
      setUploadError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    } finally {
      setUploading(false);
    }
  };

  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="space-y-8">
      {/* Upload Box */}
      <section className="surface p-4 sm:p-6" aria-labelledby="audio-upload-title">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="badge bg-mint text-forest">{t("Quản lý Audio", "Audio Management")}</span>
            <h2 id="audio-upload-title" className="mt-2 text-xl font-bold">
              {t("Tải lên file âm thanh mới", "Upload New Audio File")}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t(
                "Định dạng MP3, WAV, M4A. Tối đa 20MB và thời lượng tối đa 5 phút (300 giây).",
                "Formats: MP3, WAV, M4A. Max 20MB and duration up to 5 minutes (300s)."
              )}
            </p>
          </div>
        </div>

        <form onSubmit={handleUpload} className="mt-6 space-y-5">
          <div>
            <label htmlFor="audio-file-input" className="block text-sm font-semibold">
              {t("Chọn file âm thanh", "Select audio file")} <span className="text-red-700">*</span>
            </label>
            <input
              id="audio-file-input"
              type="file"
              accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-m4a,audio/mp4"
              onChange={handleFileChange}
              disabled={uploading}
              className="mt-2 block w-full rounded-xl border border-gray-300 p-2.5 text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-mint/40 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-forest hover:file:bg-mint/60"
            />
            {selectedFile && (
              <p className="mt-1.5 text-xs text-forest">
                <AppIcon name="check" size={20} /> {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="audio-scope-select" className="block text-sm font-semibold">
                {t("Phạm vi truy cập", "Access scope")}
              </label>
              <select
                id="audio-scope-select"
                value={scope}
                onChange={(e) => setScope(e.target.value as "public" | "class")}
                disabled={uploading}
                className="mt-2 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
              >
                <option value="public">{t("Công khai (Mọi người có thể nghe)", "Public (Anyone can listen)")}</option>
                <option value="class">{t("Lớp học riêng (Chỉ học sinh đã duyệt)", "Private class (Approved members only)")}</option>
              </select>
            </div>

            {scope === "class" && (
              <div>
                <label htmlFor="audio-class-select" className="block text-sm font-semibold">
                  {t("Lớp học áp dụng", "Assigned class")} <span className="text-red-700">*</span>
                </label>
                <select
                  id="audio-class-select"
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  disabled={uploading || classesLoading || classes.length === 0}
                  className="mt-2 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                >
                  {classes.length === 0 ? (
                    <option value="">{t("Bạn chưa có lớp học nào", "No classes created yet")}</option>
                  ) : (
                    classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {uploadError && (
            <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
              <span className="font-semibold"><AppIcon name="close" size={20} /> {t("Lỗi tải lên: ", "Upload failed: ")}</span>
              {uploadError}
            </div>
          )}

          {uploadSuccess && (
            <div role="status" className="rounded-xl bg-mint/30 p-4 text-sm text-forest">
              <span className="font-semibold"><AppIcon name="check" size={20} /> {t("Thành công: ", "Success: ")}</span>
              {uploadSuccess}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="primary inline-flex min-h-[44px] items-center gap-2"
            >
              {uploading ? (
                <>
                  <LoadingState scope="action" label={t("Đang tải âm thanh…", "Uploading audio…")} />
                </>
              ) : (
                <>
                  <span aria-hidden="true">⬆</span>
                  {t("Tải lên âm thanh", "Upload Audio")}
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* List of uploaded audios */}
      <section className="surface p-4 sm:p-6" aria-labelledby="audio-list-title">
        <h3 id="audio-list-title" className="text-lg font-bold">
          {t("Audio vừa tải lên trong phiên làm việc", "Audio Uploaded in Current Session")}
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
          {t(
            "Sao chép Mã Asset ID để gắn vào nội dung bài đọc hoặc câu hỏi nghe.",
            "Copy the Asset ID to link into reading text or listening questions."
          )}
        </p>

        {uploadedAssets.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-ink-muted">
            {t("Chưa có file audio nào được tải lên trong phiên này.", "No audio files uploaded in this session.")}
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {uploadedAssets.map((asset) => (
              <div
                key={asset.assetId}
                className="flex flex-col gap-4 rounded-xl border border-lavender bg-canvas/40 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-forest">
                      {asset.assetId}
                    </span>
                    <span className="badge bg-lavender text-xs uppercase">
                      {asset.format}
                    </span>
                    <span className="badge bg-mint/40 text-xs text-forest">
                      {asset.scope === "public" ? t("Công khai", "Public") : t("Lớp riêng", "Class-scoped")}
                    </span>
                    {asset.duration ? (
                      <span className="text-xs text-ink-muted">
                        ~{Math.round(asset.duration)}s
                      </span>
                    ) : null}
                  </div>

                  <AudioPlayer assetId={asset.assetId} title={asset.assetId} />
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleCopy(asset.assetId)}
                    className="secondary inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold"
                    title={t("Sao chép mã ID", "Copy asset ID")}
                  >
                    {copiedId === asset.assetId ? (
                      <>
                        <span aria-hidden="true" className="text-forest"><AppIcon name="check" size={20} /></span>
                        {t("Đã sao chép!", "Copied!")}
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true"><AppIcon name="clipboard" size={20} /></span>
                        {t("Sao chép ID", "Copy ID")}
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
