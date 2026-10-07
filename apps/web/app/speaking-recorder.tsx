"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildMediaStreamUrl,
  confirmMediaIntent,
  formatOpenActivityError,
  issueDraftMediaIntent,
  issueMediaGrant,
  unlinkStudentDraftAsset,
  uploadMediaToProvider,
} from "./open-activities-api";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { addRecordedWebmDuration } from "./webm-duration";
import { LatestRequest } from "./latest-request";

export interface SpeakingRecorderProps {
  draftId: string;
  expectedRevision: number;
  currentAudioAssetId: string | null;
  getToken: () => Promise<string | null>;
  /** Pause background music; returned callback rolls back a failed attempt. */
  onRecordingStart: () => () => void;
  prepareMutation: () => Promise<number>;
  onMutationFinished: () => void;
  onAssetAttached: (assetId: string, newRevision: number) => void;
  onAssetDetached: (detachedAssetId: string, newRevision: number) => void;
  disabled?: boolean;
}

type RecorderState =
  | "idle"
  | "requesting_permission"
  | "recording"
  | "stopping"
  | "local_preview"
  | "uploading";

function formatSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function inferAudioMimeType(file: Blob | File): string {
  if (file.type && file.type.trim()) {
    const raw = file.type.split(";")[0].trim().toLowerCase();
    // Browsers commonly label an audio-only MP4 as video/mp4. The server
    // still checks the stored codec and rejects actual video tracks.
    if (raw === "video/mp4") return "audio/mp4";
    if (raw && raw !== "application/octet-stream") return raw;
  }
  if ("name" in file && typeof file.name === "string") {
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "mp3") return "audio/mpeg";
    if (ext === "wav") return "audio/wav";
    if (ext === "m4a") return "audio/mp4";
    if (ext === "webm") return "audio/webm";
    if (ext === "mp4") return "audio/mp4";
  }
  return "audio/webm";
}

function getSupportedMimeType(): string | null {
  if (typeof window === "undefined" || !window.MediaRecorder) return null;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",

  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

export function SpeakingRecorder({
  draftId,
  expectedRevision,
  currentAudioAssetId,
  getToken,
  onRecordingStart,
  prepareMutation,
  onMutationFinished,
  onAssetAttached,
  onAssetDetached,
  disabled = false,
}: SpeakingRecorderProps) {
  const { t, locale } = useUi();

  const [state, setState] = useState<RecorderState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Private Playback for attached server asset
  const [grantStreamUrl, setGrantStreamUrl] = useState<string | null>(null);
  const [attachedDuration, setAttachedDuration] = useState<number | null>(null);
  const [loadingGrant, setLoadingGrant] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  // Upload Fallback Tab / Mode
  const [mode, setMode] = useState<"record" | "upload">("record");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Audio recording refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAt = useRef(0);
  const mounted = useRef(true);
  const activeDraftId = useRef(draftId);
  const activeAudioAssetId = useRef(currentAudioAssetId);
  activeDraftId.current = draftId;
  activeAudioAssetId.current = currentAudioAssetId;
  const grantRequest = useRef(new LatestRequest());

  // Browser feature detection
  const isBrowser = typeof window !== "undefined";
  const hasGetUserMedia = isBrowser && !!navigator.mediaDevices?.getUserMedia;
  const supportedMime = isBrowser ? getSupportedMimeType() : null;
  const isDirectRecordingSupported = hasGetUserMedia && !!supportedMime;

  // Cleanup helper
  const cleanupResources = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    const recorder = mediaRecorderRef.current;
    if (recorder) { recorder.onstop = null; recorder.ondataavailable = null; recorder.onerror = null; if (recorder.state !== "inactive") recorder.stop(); }
    cleanupResources();
  }; }, [cleanupResources]);
  useEffect(() => () => { if (localBlobUrl) URL.revokeObjectURL(localBlobUrl); }, [localBlobUrl]);
  useEffect(() => () => { if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl); }, [filePreviewUrl]);

  // Load private playback grant stream url for current attached asset
  const loadGrantPlayback = useCallback(async (assetId: string) => {
    const generation = grantRequest.current.begin();
    const isActive = () => mounted.current && activeDraftId.current === draftId &&
      activeAudioAssetId.current === assetId && grantRequest.current.isCurrent(generation);
    setLoadingGrant(true);
    try {
      const token = await getToken();
      if (!isActive()) return;
      if (!token) return;
      const res = await issueMediaGrant(token, assetId, {
        referenceKind: "draft",
        referenceId: draftId,
        purpose: "submission_audio",
      });
      if (!isActive()) return;
      setGrantStreamUrl(buildMediaStreamUrl(res.gatewayRoute));
      setAttachedDuration(res.durationSeconds || null);
    } catch (err: any) {
      if (isActive()) setErrorMessage(t("Không thể tạo phiên nghe riêng tư.", "Could not create private audio playback grant."));
    } finally {
      if (isActive()) setLoadingGrant(false);
    }
  }, [draftId, getToken, t]);

  useEffect(() => {
    grantRequest.current.invalidate();
    setGrantStreamUrl(null);
    setAttachedDuration(null);
    setLoadingGrant(false);
    if (currentAudioAssetId) {
      void loadGrantPlayback(currentAudioAssetId);
    }
    return () => { grantRequest.current.invalidate(); };
  }, [currentAudioAssetId, loadGrantPlayback]);

  // Start recording
  const handleStartRecording = async () => {
    if (!isDirectRecordingSupported) {
      setErrorMessage(
        t(
          "Trình duyệt không hỗ trợ ghi âm trực tiếp. Vui lòng sử dụng tính năng tải lên tệp âm thanh.",
          "Direct recording is not supported in this browser. Please use the file upload option."
        )
      );
      setMode("upload");
      return;
    }

    setErrorMessage(null);
    setState("requesting_permission");
    const cancelMusicPause = onRecordingStart();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        cancelMusicPause();
        return;
      }

      mediaStreamRef.current = stream;
      chunksRef.current = [];

      // Create MediaRecorder with supported MIME
      const mime = supportedMime!;
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onerror = (e) => {
        cleanupResources();
        cancelMusicPause();
        setState("idle");
        setErrorMessage(t("Quá trình ghi âm bị lỗi gián đoạn.", "Recording interrupted with an error."));
      };

      recorder.onstop = async () => {
        cleanupResources();
        const blob = await addRecordedWebmDuration(new Blob(chunksRef.current, { type: mime }), performance.now() - recordingStartedAt.current);
        if (!mounted.current) return;
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setLocalBlobUrl(url);
        setState("local_preview");
      };

      // Handle track ended unexpectedly (e.g. mic unplugged or background pause)
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (recorder.state === "recording") {
            recorder.stop();
          }
        };
      });

      recorder.start(250); // Emit chunk every 250ms
      recordingStartedAt.current = performance.now();
      setState("recording");
      setRecordingSeconds(0);

      // 60-second limit countdown timer
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 60) {
            // Hit 60s ceiling -> auto-stop
            if (recorder.state === "recording") {
              recorder.stop();
            }
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      cleanupResources();
      cancelMusicPause();
      setState("idle");
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setErrorMessage(
          t(
            "Bạn đã từ chối quyền truy cập Microphone. Vui lòng cấp quyền trong cài đặt trình duyệt để tiếp tục hoặc chọn tải lên tệp âm thanh.",
            "Microphone permission was denied. Please allow microphone access in browser settings or upload an audio file."
          )
        );
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setErrorMessage(
          t(
            "Không tìm thấy thiết bị Microphone trên máy của bạn. Vui lòng kết nối micro hoặc chọn tải lên tệp âm thanh.",
            "No microphone device found. Please connect a microphone or upload an audio file."
          )
        );
      } else if (err.name === "NotReadableError" || err.name === "TrackStartError") {
        setErrorMessage(
          t(
            "Thiết bị Microphone đang bận hoặc đang được ứng dụng khác sử dụng.",
            "Microphone is busy or being used by another application."
          )
        );
      } else {
        setErrorMessage(err.message || t("Không thể khởi động ghi âm.", "Failed to start audio recording."));
      }
    }
  };

  // Stop recording manually
  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      setState("stopping");
      mediaRecorderRef.current.stop();
    }
  };

  // Discard and re-record
  const handleResetRecording = () => {
    if (localBlobUrl) {
      URL.revokeObjectURL(localBlobUrl);
      setLocalBlobUrl(null);
    }
    setRecordedBlob(null);
    setRecordingSeconds(0);
    setState("idle");
    setErrorMessage(null);
  };

  // Upload and confirm audio (for both recorded blob and uploaded file)
  const handleUploadAudio = async (blobToUpload: Blob, mimeType: string) => {
    if (disabled || state === "uploading" || unlinking) return;
    const cleanMime = inferAudioMimeType(blobToUpload) || mimeType.split(";")[0].trim().toLowerCase();
    setState("uploading");
    setErrorMessage(null);
    let mutationAcquired = false;
    const isActive = () => mounted.current && activeDraftId.current === draftId;

    try {
      const revision = await prepareMutation();
      mutationAcquired = true;
      if (!isActive()) return;
      const token = await getToken();
      if (!isActive()) return;
      if (!token) throw new Error("UNAUTHENTICATED");

      // 1. Issue media intent
      const intent = await issueDraftMediaIntent(token, draftId, {
        expectedRevision: revision,
        operationKey: `intent_audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        purpose: "submission_audio",
        claimedMime: cleanMime,
        claimedBytes: blobToUpload.size,
      });
      if (!isActive()) return;

      // 2. Upload binary to provider
      await uploadMediaToProvider(blobToUpload, intent);
      if (!isActive()) return;

      // 3. Confirm media intent
      const confirmRes = await confirmMediaIntent(token, intent.intentId, {
        operationKey: `confirm_audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        providerPublicId: intent.providerPublicId,
        providerResourceType: intent.resourceType,
        providerDeliveryType: intent.deliveryType,
      });
      if (!isActive()) return;

      // 4. Reset local preview state and notify parent
      handleResetRecording();
      if (filePreviewUrl) {
        URL.revokeObjectURL(filePreviewUrl);
        setFilePreviewUrl(null);
      }
      setSelectedFile(null);

      // Increment draft revision by 1 (server CAS confirm increments revision)
      onAssetAttached(confirmRes.assetId, confirmRes.revision);
    } catch (err: any) {
      if (isActive()) {
        setState(blobToUpload === recordedBlob ? "local_preview" : "idle");
        setErrorMessage(formatOpenActivityError(err.code, err.message, locale));
      }
    } finally { if (mutationAcquired) onMutationFinished(); }
  };

  // File selection for fallback upload
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage(t("Tệp âm thanh vượt quá giới hạn 5MB cho phép.", "Audio file exceeds 5MB limit."));
      return;
    }

    const url = URL.createObjectURL(file);
    const tempAudio = new Audio(url);
    tempAudio.onloadedmetadata = () => {
      if (Number.isFinite(tempAudio.duration) && tempAudio.duration > 60) {
        setErrorMessage(
          t(
            `Thời lượng tệp âm thanh vượt quá giới hạn 60 giây (tệp của bạn dài ${Math.round(tempAudio.duration)} giây). Vui lòng cắt ngắn hoặc chọn tệp dưới 60s.`,
            `Audio duration exceeds 60 seconds limit (your file is ${Math.round(tempAudio.duration)}s). Please choose a file under 60s.`
          )
        );
        setSelectedFile(null);
        URL.revokeObjectURL(url);
      } else {
        if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
        setSelectedFile(file);
        setFilePreviewUrl(url);
        setErrorMessage(null);
      }
    };
    tempAudio.onerror = () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
      setSelectedFile(file);
      setFilePreviewUrl(url);
      setErrorMessage(null);
    };
  };

  // Unlink attached audio from draft
  const handleUnlinkAudio = async () => {
    if (!currentAudioAssetId || unlinking || disabled || state === "uploading") return;
    if (!confirm(t("Bạn có chắc chắn muốn gỡ bỏ bản ghi âm này khỏi bài làm?", "Are you sure you want to remove this recording?"))) {
      return;
    }

    setUnlinking(true);
    setErrorMessage(null);
    let mutationAcquired = false;
    const isActive = () => mounted.current && activeDraftId.current === draftId;

    try {
      const revision = await prepareMutation();
      mutationAcquired = true;
      if (!isActive()) return;
      const token = await getToken();
      if (!isActive()) return;
      if (!token) throw new Error("UNAUTHENTICATED");

      const res = await unlinkStudentDraftAsset(token, draftId, currentAudioAssetId, {
        expectedRevision: revision,
        operationKey: `unlink_audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      });
      if (!isActive()) return;

      grantRequest.current.invalidate();
      setGrantStreamUrl(null);
      setAttachedDuration(null);
      onAssetDetached(currentAudioAssetId, res.revision);
    } catch (err: any) {
      if (isActive()) setErrorMessage(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      if (isActive()) setUnlinking(false);
      if (mutationAcquired) onMutationFinished();
    }
  };

  return (
    <div className="rounded-2xl border border-lavender/50 bg-stone-50/50 p-4 space-y-4">
      {/* Header and Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lavender/30 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
            <AppIcon name="micro" size={18} />
          </div>
          <span className="text-sm font-bold text-ink">
            {t("Bản ghi âm bài nói", "Speaking audio recording")}
          </span>
        </div>

        {!currentAudioAssetId && (
          <div className="flex items-center rounded-lg border border-lavender/60 bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              disabled={disabled || ["recording", "stopping", "uploading", "requesting_permission"].includes(state)}
              onClick={() => {
                setMode("record");
                setErrorMessage(null);
              }}
              className={`rounded-md px-2.5 py-1 transition ${
                mode === "record"
                  ? "bg-forest text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {t("Thu âm trực tiếp", "Record mic")}
            </button>
            <button
              type="button"
              disabled={disabled || ["recording", "stopping", "uploading", "requesting_permission"].includes(state)}
              onClick={() => {
                setMode("upload");
                setErrorMessage(null);
              }}
              className={`rounded-md px-2.5 py-1 transition ${
                mode === "upload"
                  ? "bg-forest text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {t("Tải tệp âm thanh", "Upload file")}
            </button>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
          {errorMessage}
        </div>
      )}

      {/* Case 1: Audio is ALREADY ATTACHED to Server Draft */}
      {currentAudioAssetId ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-xs">
                ✓
              </span>
              <span className="text-xs font-bold text-emerald-900">
                {t("Đã lưu bản ghi âm trong bài làm", "Audio attached to draft")}
              </span>
            </div>

            <button
              type="button"
              onClick={handleUnlinkAudio}
              disabled={disabled || unlinking}
              className="text-xs font-bold text-red-600 hover:text-red-700 disabled:opacity-50"
            >
              {unlinking ? t("Đang gỡ…", "Removing…") : t("Gỡ bỏ bản ghi", "Remove audio")}
            </button>
          </div>

          {/* Secure Private Streaming Playback */}
          <div className="bg-white rounded-lg p-2.5 border border-emerald-100">
            {loadingGrant ? (
              <p className="text-xs text-ink-muted animate-pulse">
                {t("Đang khởi tạo phiên nghe bảo mật…", "Initializing secure playback grant…")}
              </p>
            ) : grantStreamUrl ? (
              <audio controls preload="metadata" className="w-full h-9" src={grantStreamUrl} onError={() => {
                setGrantStreamUrl(null);
                setErrorMessage(t("Không phát được audio hoặc phiên nghe đã hết hạn. Nhấn tải lại phiên nghe.", "Audio playback failed or expired. Refresh the playback session."));
              }}>
                {t("Trình duyệt không hỗ trợ thẻ audio.", "Your browser does not support audio playback.")}
              </audio>
            ) : (
              <button
                type="button"
                onClick={() => void loadGrantPlayback(currentAudioAssetId)}
                className="text-xs font-semibold text-forest underline"
              >
                {t("Nhấn để tải phiên nghe bảo mật", "Click to load secure player")}
              </button>
            )}
            {attachedDuration != null && <p className="text-xs mt-2">{t("Thời lượng đã lưu:", "Saved duration:")} {attachedDuration.toFixed(1)} {t("giây", "seconds")}</p>}
            {grantStreamUrl && <button type="button" className="secondary min-h-11 mt-2" disabled={loadingGrant} onClick={() => void loadGrantPlayback(currentAudioAssetId)}>{t("Tải lại phiên nghe", "Refresh playback")}</button>}
          </div>
        </div>
      ) : mode === "record" ? (
        /* Case 2: DIRECT MICROPHONE RECORDING MODE */
        <div className="space-y-4">
          {!isDirectRecordingSupported && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {t(
                "Trình duyệt không hỗ trợ thu âm trực tiếp qua Microphone. Vui lòng chuyển sang tab 'Tải tệp âm thanh'.",
                "Browser does not support direct microphone recording. Please switch to 'Upload file' tab."
              )}
            </div>
          )}

          {state === "idle" && (
            <div className="text-center py-5 space-y-3">
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={disabled || !isDirectRecordingSupported}
                className="inline-flex items-center gap-2 rounded-2xl bg-sky-600 px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-sky-700 active:scale-95 disabled:opacity-50"
              >
                <AppIcon name="micro" size={20} />
                {t("Bắt đầu ghi âm", "Start recording")}
              </button>
              <p className="text-xs text-ink-muted">
                {t("Thời lượng tối đa: 60 giây. Giữ yên tĩnh khi ghi âm.", "Maximum duration: 60 seconds. Speak clearly.")}
              </p>
            </div>
          )}

          {state === "requesting_permission" && (
            <div className="text-center py-6 space-y-2">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-sky-600 border-r-transparent" />
              <p className="text-xs font-semibold text-ink">
                {t("Đang yêu cầu quyền truy cập Microphone…", "Requesting microphone permission…")}
              </p>
            </div>
          )}

          {state === "recording" && (
            <div className="rounded-xl border border-red-200 bg-red-50/50 p-5 text-center space-y-4">
              <div className="flex items-center justify-center gap-3">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600" />
                </span>
                <span className="text-2xl font-mono font-bold text-red-700 tracking-wider">
                  {formatSeconds(recordingSeconds)} / 01:00
                </span>
              </div>

              {/* Pulsing visualizer simulation */}
              <div className="flex items-center justify-center gap-1.5 h-8">
                {[12, 24, 32, 18, 28, 14, 26, 30, 20, 16].map((h, i) => (
                  <span
                    key={i}
                    className="w-1.5 rounded-full bg-red-500 animate-pulse"
                    style={{ height: `${h}px`, animationDelay: `${i * 0.1}s` }}
                  />
                ))}
              </div>

              {recordingSeconds >= 50 && (
                <p className="text-xs font-bold text-red-600 animate-bounce">
                  ⚠️ {t("Sắp hết thời gian thu âm (tối đa 60s)!", "Approaching 60-second recording limit!")}
                </p>
              )}

              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
              >
                ■ {t("Dừng thu âm", "Stop recording")}
              </button>
            </div>
          )}

          {state === "local_preview" && recordedBlob && localBlobUrl && (
            <div className="rounded-xl border border-lavender bg-white p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span className="font-semibold text-ink">
                  {t("Nghe lại bản vừa ghi:", "Preview recording:")}
                </span>
                <span>
                  {(recordedBlob.size / 1024).toFixed(1)} KB · {formatSeconds(recordingSeconds)}
                </span>
              </div>

              <audio controls className="w-full h-9" src={localBlobUrl} />

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-lavender/30">
                <button
                  type="button"
                  onClick={handleResetRecording}
                  disabled={disabled}
                  className="rounded-lg border border-lavender px-3 py-1.5 text-xs font-semibold text-ink hover:bg-stone-50"
                >
                  {t("Thu âm lại", "Re-record")}
                </button>
                <button
                  type="button"
                  onClick={() => handleUploadAudio(recordedBlob, inferAudioMimeType(recordedBlob))}
                  disabled={disabled}
                  className="rounded-lg bg-forest px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-forest/90 active:scale-95"
                >
                  {t("Lưu bản ghi này", "Save to draft")}
                </button>
              </div>
            </div>
          )}

          {state === "uploading" && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-6 text-center space-y-2">
              <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-sky-600 border-r-transparent" />
              <p className="text-xs font-bold text-sky-900">
                {t("Đang tải lên và xử lý bản ghi âm…", "Uploading and processing audio recording…")}
              </p>
              <p className="text-[11px] text-sky-700">
                {t("Chưa nộp bài — âm thanh đang được lưu vào bản nháp của bạn.", "Not submitted — audio is being saved to your draft.")}
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Case 3: FILE UPLOAD FALLBACK MODE */
        <div className="space-y-4">
          <div className="rounded-xl border-2 border-dashed border-lavender bg-white p-6 text-center space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.mp4,.webm,audio/mpeg,audio/wav,audio/mp4,audio/webm"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || state === "uploading"}
              className="inline-flex items-center gap-2 rounded-xl bg-forest/10 px-4 py-2.5 text-xs font-bold text-forest transition hover:bg-forest/20 active:scale-95 disabled:opacity-50"
            >
              📁 {t("Chọn tệp âm thanh từ thiết bị", "Choose audio file from device")}
            </button>

            <p className="text-xs text-ink-muted">
              {t("Định dạng hỗ trợ: MP3, WAV, M4A, WebM (Tối đa 5MB).", "Supported formats: MP3, WAV, M4A, WebM (Max 5MB).")}
            </p>
          </div>

          {selectedFile && filePreviewUrl && (
            <div className="rounded-xl border border-lavender bg-white p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span className="font-semibold text-ink truncate max-w-[200px]">
                  {selectedFile.name}
                </span>
                <span>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</span>
              </div>

              <audio controls className="w-full h-9" src={filePreviewUrl} />

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-lavender/30">
                <button
                  type="button"
                  onClick={() => {
                    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
                    setSelectedFile(null);
                    setFilePreviewUrl(null);
                  }}
                  disabled={disabled || state === "uploading"}
                  className="rounded-lg border border-lavender px-3 py-1.5 text-xs font-semibold text-ink hover:bg-stone-50"
                >
                  {t("Hủy bỏ", "Cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => handleUploadAudio(selectedFile, inferAudioMimeType(selectedFile))}
                  disabled={disabled || state === "uploading"}
                  className="rounded-lg bg-forest px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-forest/90 active:scale-95"
                >
                  {state === "uploading"
                    ? t("Đang tải lên…", "Uploading…")
                    : t("Lưu tệp này vào bài", "Save this audio to draft")}
                </button>
              </div>
            </div>
          )}

          {state === "uploading" && !selectedFile && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-center text-xs font-bold text-sky-900 animate-pulse">
              {t("Đang tải lên và xử lý tệp…", "Uploading and processing file…")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
