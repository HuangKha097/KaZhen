"use client";

import { useEffect, useRef, useState } from "react";
import { useBgm } from "./bgm-provider";
import { useUi } from "./ui-provider";

export function BgmPlayer({ className }: { className?: string }) {
  const {
    currentTrack,
    isPlaying,
    volume,
    setVolume,
    toggleMute,
    togglePlay,
    nextTrack,
    prevTrack,
  } = useBgm();

  const { t, locale } = useUi();
  const [isHovered, setIsHovered] = useState(false);
  const [isSlidingVolume, setIsSlidingVolume] = useState(false);
  const leaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleMouseEnter = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
    }
    // 350ms grace period prevents rapid jitter/flicker when moving between buttons
    leaveTimerRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 350);
  };

  useEffect(() => {
    const handleMouseUp = () => setIsSlidingVolume(false);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("touchend", handleMouseUp);
    return () => {
      if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("touchend", handleMouseUp);
    };
  }, []);

  const isExpanded = isHovered || isSlidingVolume;

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative h-10 w-10 shrink-0 ${className ?? ""} items-center justify-end select-none`}
      aria-label={t("Trình phát nhạc nền", "Background music player")}
    >
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`absolute right-0 top-0 h-10 rounded-xl border border-peach/90 bg-white/95 shadow-xs backdrop-blur-xs flex items-center transition-all duration-300 ease-out z-30 ${
          isExpanded
            ? "w-max max-w-[420px] px-3 gap-2 shadow-md border-forest/30 overflow-visible"
            : "w-10 justify-center px-0 overflow-hidden cursor-pointer hover:border-forest/40"
        }`}
        title={
          isExpanded
            ? undefined
            : `${locale === "vi" ? currentTrack.titleVi : currentTrack.titleEn} (${isPlaying ? t("Đang phát", "Playing") : t("Tạm dừng", "Paused")})`
        }
      >
        {/* Sóng nhạc nhỏ (Sound Wave) */}
        <button
          type="button"
          onClick={() => {
            if (!isExpanded) togglePlay();
          }}
          className="!min-h-0 size-8 w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer focus:outline-none"
          aria-label={
            isPlaying
              ? t("Tạm dừng nhạc nền", "Pause background music")
              : t("Phát nhạc nền", "Play background music")
          }
        >
          <span className="flex items-end gap-0.5 h-3.5 w-3.5 justify-center" aria-hidden="true">
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-full animate-[pulse_0.8s_ease-in-out_infinite]" : "h-1"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-2.5 animate-[pulse_1.1s_ease-in-out_infinite]" : "h-2"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-3.5 animate-[pulse_0.9s_ease-in-out_infinite]" : "h-1.5"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-2 animate-[pulse_1.3s_ease-in-out_infinite]" : "h-1"
              }`}
            />
          </span>
        </button>

        {/* Expanded Content: Track title + Controls + Volume */}
        <div
          className={`flex items-center transition-all duration-300 ease-out ${
            isExpanded
              ? "opacity-100 max-w-[360px] gap-2 pointer-events-auto"
              : "opacity-0 max-w-0 pointer-events-none overflow-hidden"
          }`}
        >
          {/* Track Title */}
          <div
            className="flex items-center text-xs font-bold text-ink pr-1 border-r border-line/60 whitespace-nowrap"
            title={`${locale === "vi" ? currentTrack.titleVi : currentTrack.titleEn} - ${locale === "vi" ? currentTrack.subtitleVi : currentTrack.subtitleEn}`}
          >
            <span className="truncate max-w-[110px] leading-none">
              {locale === "vi" ? currentTrack.titleVi : currentTrack.titleEn}
            </span>
          </div>

          {/* Playback Controls: < | Play/Pause | > */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Previous Button (<) */}
            <button
              type="button"
              onClick={prevTrack}
              className="!min-h-0 size-7 w-7 h-7 rounded-full flex shrink-0 items-center justify-center text-ink-muted hover:text-forest hover:bg-mint/40 transition-colors active:scale-95 text-xs font-bold leading-none"
              title={t("Bài trước (<)", "Previous track (<)")}
              aria-label={t("Bài trước", "Previous track")}
            >
              ‹
            </button>

            {/* Play / Pause Button: Strictly 32x32 circle, no height distortion */}
            <button
              type="button"
              onClick={togglePlay}
              className={`!min-h-0 size-8 w-8 h-8 rounded-full flex shrink-0 items-center justify-center shadow-xs transition-all active:scale-95 ${
                isPlaying
                  ? "bg-forest text-white hover:bg-forest/90"
                  : "bg-peach text-forest hover:bg-forest hover:text-white"
              }`}
              title={isPlaying ? t("Tạm dừng", "Pause") : t("Phát nhạc", "Play")}
              aria-label={
                isPlaying
                  ? t("Tạm dừng nhạc nền", "Pause background music")
                  : t("Phát nhạc nền", "Play background music")
              }
            >
              {isPlaying ? (
                <svg
                  className="size-3.5 fill-current"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <rect x="6" y="4" width="4" height="16" rx="1.5" />
                  <rect x="14" y="4" width="4" height="16" rx="1.5" />
                </svg>
              ) : (
                <svg
                  className="size-3.5 fill-current translate-x-0.5"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              )}
            </button>

            {/* Next Button (>) */}
            <button
              type="button"
              onClick={nextTrack}
              className="!min-h-0 size-7 w-7 h-7 rounded-full flex shrink-0 items-center justify-center text-ink-muted hover:text-forest hover:bg-mint/40 transition-colors active:scale-95 text-xs font-bold leading-none"
              title={t("Bài tiếp theo (>)", "Next track (>)")}
              aria-label={t("Bài tiếp theo", "Next track")}
            >
              ›
            </button>
          </div>

          {/* Volume Control with hover slider */}
          <div className="group/volume relative flex items-center pl-1 border-l border-line/60 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              className="!min-h-0 size-7 w-7 h-7 rounded-full flex shrink-0 items-center justify-center text-ink-muted hover:text-forest transition-colors"
              title={`${t("Âm lượng", "Volume")}: ${Math.round(volume * 100)}%`}
              aria-label={t("Âm lượng", "Volume")}
            >
              {volume === 0 ? (
                <svg
                  className="size-4 fill-none stroke-current"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : volume < 0.5 ? (
                <svg
                  className="size-4 fill-none stroke-current"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
              ) : (
                <svg
                  className="size-4 fill-none stroke-current"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>

            {/* Expandable slider on volume group hover */}
            <div className="flex items-center w-0 opacity-0 group-hover/volume:w-18 group-hover/volume:opacity-100 group-focus-within/volume:w-18 group-focus-within/volume:opacity-100 transition-all duration-200 overflow-hidden">
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onMouseDown={() => setIsSlidingVolume(true)}
                onMouseUp={() => setIsSlidingVolume(false)}
                onTouchStart={() => setIsSlidingVolume(true)}
                onTouchEnd={() => setIsSlidingVolume(false)}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                aria-label={t("Thanh chỉnh âm lượng", "Volume slider")}
                className="w-16 h-1.5 cursor-pointer accent-forest bg-peach rounded-lg ml-1"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BgmDropdownCard() {
  const {
    currentTrack,
    isPlaying,
    volume,
    setVolume,
    toggleMute,
    togglePlay,
    nextTrack,
    prevTrack,
  } = useBgm();
  const { t, locale } = useUi();

  return (
    <div className="sm:hidden px-3 py-2.5 mb-2 rounded-xl bg-peach/40 border border-line/60">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="flex items-end gap-0.5 h-3.5 w-3.5 justify-center shrink-0" aria-hidden="true">
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-full animate-[pulse_0.8s_ease-in-out_infinite]" : "h-1"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-2.5 animate-[pulse_1.1s_ease-in-out_infinite]" : "h-2"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-3.5 animate-[pulse_0.9s_ease-in-out_infinite]" : "h-1.5"
              }`}
            />
            <span
              className={`w-0.5 bg-forest rounded-full transition-all duration-200 ${
                isPlaying ? "h-2 animate-[pulse_1.3s_ease-in-out_infinite]" : "h-1"
              }`}
            />
          </span>
          <span className="text-xs font-bold text-ink truncate leading-none">
            {locale === "vi" ? currentTrack.titleVi : currentTrack.titleEn}
          </span>
        </div>
        <span className="text-[10px] font-semibold text-ink-muted shrink-0">
          {isPlaying ? t("Đang phát", "Playing") : t("Tạm dừng", "Paused")}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={prevTrack}
            className="!min-h-0 size-7 w-7 h-7 rounded-lg bg-white/90 shadow-2xs flex items-center justify-center text-ink-muted hover:text-forest active:scale-95 text-xs font-bold border border-line/40 leading-none"
            title={t("Bài trước", "Previous track")}
            aria-label={t("Bài trước", "Previous track")}
          >
            ‹
          </button>
          <button
            type="button"
            onClick={togglePlay}
            className={`!min-h-0 size-7 w-7 h-7 rounded-full flex items-center justify-center shadow-xs transition-all active:scale-95 ${
              isPlaying
                ? "bg-forest text-white"
                : "bg-peach text-forest hover:bg-forest hover:text-white"
            }`}
            title={isPlaying ? t("Tạm dừng", "Pause") : t("Phát nhạc", "Play")}
            aria-label={
              isPlaying
                ? t("Tạm dừng nhạc nền", "Pause background music")
                : t("Phát nhạc nền", "Play background music")
            }
          >
            {isPlaying ? (
              <svg className="size-3 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="6" y="4" width="4" height="16" rx="1.5" />
                <rect x="14" y="4" width="4" height="16" rx="1.5" />
              </svg>
            ) : (
              <svg className="size-3 fill-current translate-x-0.5" viewBox="0 0 24 24" aria-hidden="true">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={nextTrack}
            className="!min-h-0 size-7 w-7 h-7 rounded-lg bg-white/90 shadow-2xs flex items-center justify-center text-ink-muted hover:text-forest active:scale-95 text-xs font-bold border border-line/40 leading-none"
            title={t("Bài tiếp theo", "Next track")}
            aria-label={t("Bài tiếp theo", "Next track")}
          >
            ›
          </button>
        </div>

        <button
          type="button"
          onClick={toggleMute}
          className="!min-h-0 size-7 w-7 h-7 rounded-lg bg-white/90 shadow-2xs flex items-center justify-center text-ink-muted hover:text-forest border border-line/40"
          title={`${t("Âm lượng", "Volume")}: ${Math.round(volume * 100)}%`}
          aria-label={t("Âm lượng", "Volume")}
        >
          {volume === 0 ? (
            <svg className="size-3.5 fill-none stroke-current" viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg className="size-3.5 fill-none stroke-current" viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            </svg>
          )}
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[10px] text-ink-muted font-medium shrink-0">
          {Math.round(volume * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className="flex-1 h-1.5 accent-forest bg-white/80 rounded-lg cursor-pointer"
          aria-label={t("Thanh chỉnh âm lượng", "Volume slider")}
        />
      </div>
    </div>
  );
}
