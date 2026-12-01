"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import { formatLessonError, grantAudioAccess, type AudioGrantResponse } from "./lessons-api";

interface AudioPlayerProps {
  assetId: string;
  title?: string;
  autoPlay?: boolean;
  className?: string;
}

export function AudioPlayer({ assetId, title, className = "" }: AudioPlayerProps) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const playerTitle = title || t("Âm thanh bài học", "Lesson audio");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grant, setGrant] = useState<AudioGrantResponse | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadGrant = useCallback(async () => {
    if (!assetId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await grantAudioAccess(token, assetId, userId || "guest");
      setGrant(res);
    } catch (err: any) {
      setError(err?.code ? formatLessonError(err.code, err.message, locale) : t("Không mở được âm thanh. Vui lòng thử lại.", "Could not open the audio. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [assetId, getToken, userId, locale, t]);

  useEffect(() => {
    loadGrant();
  }, [loadGrant]);

  const getFullStreamUrl = (streamUrl: string): string => {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL || "";
    try {
      const origin = new URL(base).origin;
      return `${origin}${streamUrl}`;
    } catch {
      return streamUrl;
    }
  };

  const handlePlayPause = async () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      try {
        await audioRef.current.play();
      } catch (e: any) {
        if (e.name === "NotAllowedError") {
          setError(t("Trình duyệt chặn tự động phát. Vui lòng bấm để phát.", "Autoplay blocked. Please click play."));
        } else {
          // Token might have expired, reload grant
          await loadGrant();
        }
      }
    }
  };

  const formatSeconds = (sec: number) => {
    if (isNaN(sec) || !isFinite(sec)) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  if (!assetId) {
    return null;
  }

  return (
    <div
      className={`rounded-xl border border-mint/60 bg-white p-3 shadow-xs ${className}`}
      aria-label={t(`Trình phát âm thanh: ${playerTitle}`, `Audio player: ${playerTitle}`)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={handlePlayPause}
            disabled={loading || Boolean(error)}
            aria-label={isPlaying ? t("Tạm dừng", "Pause") : t("Phát âm thanh", "Play audio")}
            className="grid size-11 shrink-0 place-items-center rounded-full border border-mint bg-mint/30 text-forest transition-transform hover:scale-105 active:scale-95 disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-block size-4 animate-spin rounded-full border-2 border-forest border-t-transparent" />
            ) : isPlaying ? (
              <AppIcon name="pause" size={28} />
            ) : (
              <AppIcon name="play" size={28} />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-forest [overflow-wrap:anywhere]">
                <span aria-hidden="true"><AppIcon name="speaker" size={20} /> </span>
                {playerTitle}
              </span>
              <span className="rounded bg-mint/50 px-1.5 py-0.5 font-mono text-[10px] text-forest">
                MP3
              </span>
            </div>
            <div className="text-[11px] text-ink-muted">
              {loading ? (
                <LoadingState scope="action" label={t("Đang chuẩn bị âm thanh…", "Preparing audio…")} />
              ) : error ? (
                <span role="alert" className="text-red-700">{error}</span>
              ) : (
                <span>
                  {formatSeconds(currentTime)} / {formatSeconds(duration || 0)}
                </span>
              )}
            </div>
          </div>
        </div>

        {error && (
          <button
            type="button"
            onClick={loadGrant}
            className="rounded-lg bg-lavender px-3 py-1 text-xs font-medium text-forest hover:bg-mint/40"
          >
            {t("Thử lại", "Retry")}
          </button>
        )}
      </div>

      {grant && (
        <audio
          ref={audioRef}
          src={getFullStreamUrl(grant.streamUrl)}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onTimeUpdate={() => {
            if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
          }}
          onLoadedMetadata={() => {
            if (audioRef.current) setDuration(audioRef.current.duration);
          }}
          onError={() => {
            setIsPlaying(false);
            setError(t("Không phát được âm thanh. Hãy thử tải lại.", "Audio could not play. Try loading it again."));
          }}
          className="hidden"
        />
      )}

      {duration > 0 && (
        <div className="mt-2">
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setCurrentTime(val);
              if (audioRef.current) audioRef.current.currentTime = val;
            }}
            aria-label={t("Tua thời gian", "Seek audio time")}
            className="h-11 w-full cursor-pointer accent-forest"
          />
        </div>
      )}
    </div>
  );
}
