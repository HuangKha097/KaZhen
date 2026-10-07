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
import { Modal } from "./ui/modal";

export interface WritingImageUploaderProps {
  draftId: string;
  expectedRevision: number;
  currentImageAssetIds: string[];
  getToken: () => Promise<string | null>;
  prepareMutation: () => Promise<number>;
  onMutationFinished: () => void;
  onAssetAttached: (assetId: string, newRevision: number) => void;
  onAssetDetached: (detachedAssetId: string, newRevision: number) => void;
  disabled?: boolean;
  maxImages?: number;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MiB per D06 policy
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

async function prepareImageForUpload(file: File): Promise<{ blob: Blob; mime: string; size: number }> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { blob: file, mime: file.type || "image/jpeg", size: file.size };
  }

  return new Promise<{ blob: Blob; mime: string; size: number }>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      const { naturalWidth: width, naturalHeight: height } = img;
      const MAX_DIMENSION = 3840; // Safely below 4096px policy ceiling

      const exceedsDimensions = width > MAX_DIMENSION || height > MAX_DIMENSION;
      const exceedsBytes = file.size > 2 * 1024 * 1024;

      if (!exceedsDimensions && !exceedsBytes) {
        resolve({ blob: file, mime: file.type || "image/jpeg", size: file.size });
        return;
      }

      let targetWidth = width;
      let targetHeight = height;
      if (exceedsDimensions) {
        if (width >= height) {
          targetWidth = MAX_DIMENSION;
          targetHeight = Math.round((height * MAX_DIMENSION) / width);
        } else {
          targetHeight = MAX_DIMENSION;
          targetWidth = Math.round((width * MAX_DIMENSION) / height);
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ blob: file, mime: file.type || "image/jpeg", size: file.size });
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const outMime = "image/jpeg";
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve({ blob: file, mime: file.type || "image/jpeg", size: file.size });
            return;
          }
          resolve({ blob, mime: outMime, size: blob.size });
        },
        outMime,
        0.88
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ blob: file, mime: file.type || "image/jpeg", size: file.size });
    };

    img.src = url;
  });
}

export function WritingImageUploader({
  draftId,
  expectedRevision,
  currentImageAssetIds,
  getToken,
  prepareMutation,
  onMutationFinished,
  onAssetAttached,
  onAssetDetached,
  disabled = false,
  maxImages = 3,
}: WritingImageUploaderProps) {
  const { t, locale } = useUi();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mounted = useRef(true);
  const activeDraftId = useRef(draftId);
  activeDraftId.current = draftId;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);

  // Map of assetId -> private streaming URL (with 60s grantTicket)
  const [grantUrls, setGrantUrls] = useState<Record<string, string>>({});
  const [loadingGrants, setLoadingGrants] = useState<Record<string, boolean>>({});
  const [failedGrants, setFailedGrants] = useState<Record<string, boolean>>({});
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  // Load private playback grant tickets for attached assets
  const fetchGrantForAsset = useCallback(
    async (assetId: string, refresh = false) => {
      if (loadingGrants[assetId] || (!refresh && grantUrls[assetId])) return;
      setLoadingGrants((prev) => ({ ...prev, [assetId]: true }));
      try {
        const token = await getToken();
        if (!token) throw new Error(t("Vui lòng đăng nhập lại.", "Please sign in again."));

        const res = await issueMediaGrant(token, assetId, {
          referenceKind: "draft",
          referenceId: draftId,
          purpose: "submission_image",
        });

        setGrantUrls((prev) => ({
          ...prev,
          [assetId]: buildMediaStreamUrl(res.gatewayRoute),
        }));
        setFailedGrants(prev => ({ ...prev, [assetId]: false }));
      } catch (err: any) {
        setFailedGrants(prev => ({ ...prev, [assetId]: true }));
        setErrorMessage(formatOpenActivityError(err.code, err.message, locale));
      } finally {
        setLoadingGrants((prev) => ({ ...prev, [assetId]: false }));
      }
    },
    [draftId, getToken, grantUrls, loadingGrants, locale, t]
  );

  useEffect(() => {
    for (const assetId of currentImageAssetIds) {
      if (!grantUrls[assetId] && !loadingGrants[assetId] && !failedGrants[assetId]) {
        void fetchGrantForAsset(assetId);
      }
    }
  }, [currentImageAssetIds, fetchGrantForAsset, grantUrls, loadingGrants, failedGrants]);

  // Handle file selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset file input so selecting the same file again triggers onChange
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file || uploading || unlinkingId || disabled) return;

    if (currentImageAssetIds.length >= maxImages) {
      setErrorMessage(
        t(
          `Đã đạt giới hạn tối đa ${maxImages} ảnh cho bài viết.`,
          `Reached maximum limit of ${maxImages} images for this submission.`
        )
      );
      return;
    }

    // MIME type validation
    const fileMime = file.type.toLowerCase().split(";")[0].trim();
    if (!ALLOWED_MIME_TYPES.includes(fileMime)) {
      setErrorMessage(
        t(
          "Chỉ chấp nhận định dạng ảnh JPEG, PNG hoặc WebP.",
          "Only JPEG, PNG, or WebP images are allowed."
        )
      );
      return;
    }

    setUploading(true);
    setErrorMessage(null);
    let mutationAcquired = false;
    const isActive = () => mounted.current && activeDraftId.current === draftId;

    try {
      // Lock this draft before image decoding/compression can yield to navigation.
      const revision = await prepareMutation();
      mutationAcquired = true;
      if (!isActive()) return;
      // Auto-scale & optimize image to fit dimensions <= 3840px and size <= 2MB
      const prepared = await prepareImageForUpload(file);
      if (!isActive()) return;
      if (prepared.size > MAX_IMAGE_BYTES) {
        setErrorMessage(
          t(
            "Ảnh vượt quá giới hạn 2MB cho phép. Vui lòng nén hoặc chọn ảnh nhỏ hơn.",
            "Image exceeds 2MB limit. Please compress or choose a smaller image."
          )
        );
        return;
      }

      const token = await getToken();
      if (!isActive()) return;
      if (!token) throw new Error("UNAUTHENTICATED");

      // 1. Issue media intent on draft
      const cleanMime = prepared.mime.split(";")[0].trim().toLowerCase();
      const intent = await issueDraftMediaIntent(token, draftId, {
        expectedRevision: revision,
        operationKey: `intent_img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        purpose: "submission_image",
        claimedMime: cleanMime,
        claimedBytes: prepared.size,
      });
      if (!isActive()) return;

      // 2. Upload binary directly to provider
      await uploadMediaToProvider(prepared.blob, intent);
      if (!isActive()) return;

      // 3. Confirm media intent with server (reads trusted metadata)
      const confirmRes = await confirmMediaIntent(token, intent.intentId, {
        operationKey: `confirm_img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        providerPublicId: intent.providerPublicId,
        providerResourceType: "image",
        providerDeliveryType: "authenticated",
      });
      if (!isActive()) return;

      // 4. Server CAS bumps revision by 1 and attaches asset to draft
      onAssetAttached(confirmRes.assetId, confirmRes.revision);
    } catch (err: any) {
      if (isActive()) setErrorMessage(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      if (isActive()) setUploading(false);
      if (mutationAcquired) onMutationFinished();
    }
  };

  // Remove attached image from draft
  const handleRemoveImage = async (assetId: string) => {
    if (unlinkingId || disabled) return;
    if (
      !confirm(
        t("Bạn có chắc chắn muốn gỡ bỏ ảnh này khỏi bài làm?", "Are you sure you want to remove this image?")
      )
    ) {
      return;
    }

    setUnlinkingId(assetId);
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

      const res = await unlinkStudentDraftAsset(token, draftId, assetId, {
        expectedRevision: revision,
        operationKey: `unlink_img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      });
      if (!isActive()) return;

      // Clean up local grant URL
      setGrantUrls((prev) => {
        const next = { ...prev };
        delete next[assetId];
        return next;
      });

      if (previewAssetId === assetId) {
        setPreviewAssetId(null);
      }

      onAssetDetached(assetId, res.revision);
    } catch (err: any) {
      if (isActive()) setErrorMessage(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      if (isActive()) setUnlinkingId(null);
      if (mutationAcquired) onMutationFinished();
    }
  };

  const isMaxReached = currentImageAssetIds.length >= maxImages;

  return (
    <div className="rounded-2xl border border-lavender/50 bg-stone-50/50 p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lavender/30 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            <AppIcon name="writing" size={18} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-ink">
              {t("Ảnh chụp bài viết tay", "Handwritten essay photos")}
            </h4>
            <span className="text-xs text-ink-muted">
              {currentImageAssetIds.length} / {maxImages} {t("ảnh", "images")} (JPEG, PNG, WebP ≤ 2MB/ảnh)
            </span>
          </div>
        </div>

        {/* Upload Trigger Button */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={disabled || uploading || isMaxReached}
            className="hidden"
            id="writing-image-upload-input"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || uploading || isMaxReached}
            className="inline-flex items-center gap-2 rounded-xl bg-forest px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-forest/90 active:scale-95 disabled:opacity-50"
          >
            {uploading ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                {t("Đang tải lên…", "Uploading…")}
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                {t("Thêm ảnh bài viết", "Add essay photo")}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Guidelines & Policy Banner (No OCR) */}
      <div className="rounded-xl border border-lavender/40 bg-white/70 p-3 text-xs text-ink-muted flex items-start gap-2">
        <span className="text-base shrink-0">ℹ️</span>
        <p className="leading-relaxed">
          {t(
            "Ảnh bài viết tay sẽ được giáo viên chấm trực tiếp theo rubric. Hệ thống bảo mật toàn bộ ảnh và không sử dụng OCR tự động.",
            "Handwritten photos will be graded directly by teachers based on rubrics. All images are securely kept and no automatic OCR is used."
          )}
        </p>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center justify-between gap-2" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-500 hover:text-red-800 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Image Thumbnails Grid */}
      {currentImageAssetIds.length === 0 ? (
        <div
          onClick={() => {
            if (!disabled && !uploading && !isMaxReached) {
              fileInputRef.current?.click();
            }
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-lavender/70 bg-white/50 p-6 text-center transition cursor-pointer hover:border-forest/50 hover:bg-white ${
            disabled ? "opacity-50 cursor-not-allowed" : ""
          }`}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest/10 text-forest mb-2">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p className="text-xs font-semibold text-ink">
            {t("Chưa có ảnh bài viết nào", "No handwritten photos attached")}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Nhấn để tải lên ảnh chụp bài viết tay của bạn (tối đa 3 ảnh)", "Click to upload photos of your handwritten essay (up to 3 images)")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {currentImageAssetIds.map((assetId, idx) => {
            const streamUrl = grantUrls[assetId];
            const isLoading = loadingGrants[assetId];
            const isDeleting = unlinkingId === assetId;

            return (
              <div
                key={assetId}
                className="group relative flex flex-col rounded-xl border border-lavender/60 bg-white overflow-hidden shadow-sm"
              >
                {/* Image Container */}
                <div className="relative aspect-4/3 w-full bg-stone-100 flex items-center justify-center overflow-hidden">
                  {isLoading ? (
                    <div className="flex flex-col items-center gap-1.5 text-xs text-ink-muted">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-forest border-t-transparent" />
                      <span>{t("Đang tải…", "Loading…")}</span>
                    </div>
                  ) : streamUrl && !failedGrants[assetId] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={streamUrl}
                      alt={`Bài viết tay trang ${idx + 1}`}
                      className="h-full w-full object-cover cursor-pointer transition group-hover:scale-105"
                      onClick={() => setPreviewAssetId(assetId)}
                      onError={() => setFailedGrants(prev => ({ ...prev, [assetId]: true }))}
                    />
                  ) : (
                    <button type="button" className="secondary min-h-11" onClick={() => void fetchGrantForAsset(assetId, true)}>{t("Tải lại ảnh", "Refresh image")}</button>
                  )}

                  {/* Badge Index */}
                  <span className="absolute top-2 left-2 rounded-md bg-ink/75 px-2 py-0.5 text-2xs font-bold text-white backdrop-blur-sm">
                    {t("Ảnh", "Photo")} {idx + 1}
                  </span>
                </div>

                {/* Card Actions Footer */}
                <div className="flex items-center justify-between p-2.5 bg-stone-50 border-t border-lavender/30">
                  <button
                    type="button"
                    onClick={() => { if (!streamUrl || failedGrants[assetId]) void fetchGrantForAsset(assetId, true); else setPreviewAssetId(assetId); }}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted hover:text-ink hover:bg-lavender/20"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    {t("Xem ảnh", "View")}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveImage(assetId)}
                    disabled={isDeleting || disabled}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50 active:scale-95 disabled:opacity-50"
                  >
                    {isDeleting ? (
                      <span className="h-3 w-3 animate-spin rounded-full border border-red-600 border-t-transparent" />
                    ) : (
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    )}
                    {t("Gỡ bỏ", "Remove")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox / Full Image Preview Modal */}
      <Modal
        open={!!previewAssetId}
        onOpenChange={(open) => {
          if (!open) setPreviewAssetId(null);
        }}
        title={t("Chi tiết ảnh bài viết tay", "Handwritten essay photo view")}
        closeLabel={t("Đóng", "Close")}
      >
        {previewAssetId && grantUrls[previewAssetId] && (
          <div className="flex flex-col items-center justify-center space-y-3">
            <div className="max-h-[70vh] max-w-full overflow-auto rounded-xl border border-lavender/40 bg-stone-100 p-2 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={grantUrls[previewAssetId]}
                alt="Ảnh chi tiết bài viết tay"
                className="max-h-[65vh] w-auto max-w-full object-contain rounded-lg"
              />
            </div>
            <div className="w-full flex justify-end">
              <button type="button" className="secondary min-h-11 mr-2" onClick={() => void fetchGrantForAsset(previewAssetId, true)}>{t("Tải lại ảnh", "Refresh image")}</button>
              <button
                type="button"
                onClick={() => setPreviewAssetId(null)}
                className="rounded-xl bg-forest px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-forest/90"
              >
                {t("Đóng", "Close")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
