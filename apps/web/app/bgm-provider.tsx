"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { audioCoordinator } from "./audio-coordinator";
import {
  BGM_TRACKS,
  DEFAULT_BGM_VOLUME,
  type BgmTrack,
} from "./bgm-tracks";

export { BGM_TRACKS, DEFAULT_BGM_VOLUME, type BgmTrack };

interface BgmContextValue {
  tracks: BgmTrack[];
  currentTrackIndex: number;
  currentTrack: BgmTrack;
  isPlaying: boolean;
  volume: number;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  nextTrack: () => void;
  prevTrack: () => void;
  selectTrack: (index: number) => void;
}

const BgmContext = createContext<BgmContextValue | null>(null);

export function BgmProvider({ children }: { children: ReactNode }) {
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(DEFAULT_BGM_VOLUME);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pausedByForegroundRef = useRef(false);
  const wantsPlayRef = useRef(true); // Default to wanting playback on entering app
  const previousVolumeRef = useRef(DEFAULT_BGM_VOLUME);

  const currentTrack = BGM_TRACKS[currentTrackIndex] || BGM_TRACKS[0]!;

  // Initialize audio element and attempt autoplay on app entry
  useEffect(() => {
    const audio = new Audio(currentTrack.src);
    audio.volume = DEFAULT_BGM_VOLUME;
    audio.preload = "metadata";
    audioRef.current = audio;

    const handleEnded = () => {
      // Loop across tracks: advance to next track when one finishes
      setCurrentTrackIndex((prev) => (prev + 1) % BGM_TRACKS.length);
    };

    const handlePause = () => {
      if (!pausedByForegroundRef.current && !wantsPlayRef.current) {
        setIsPlaying(false);
      }
    };

    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("pause", handlePause);

    // Attempt autoplay immediately
    const startAutoplay = () => {
      if (!wantsPlayRef.current || audioCoordinator.isForegroundPlaying()) return;

      audio
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          // If browser restricts unprompted autoplay, start on first user gesture anywhere
          const unlockGesture = () => {
            if (wantsPlayRef.current && audioRef.current && audioRef.current.paused && !audioCoordinator.isForegroundPlaying()) {
              audioRef.current
                .play()
                .then(() => setIsPlaying(true))
                .catch(() => {});
            }
            window.removeEventListener("click", unlockGesture);
            window.removeEventListener("pointerdown", unlockGesture);
            window.removeEventListener("keydown", unlockGesture);
          };

          window.addEventListener("click", unlockGesture, { once: true });
          window.addEventListener("pointerdown", unlockGesture, { once: true });
          window.addEventListener("keydown", unlockGesture, { once: true });
        });
    };

    startAutoplay();

    return () => {
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("pause", handlePause);
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, []);

  // When track index changes, update audio src and continue playback if active
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const newSrc = currentTrack.src;
    const isDifferentSrc = !audio.src.endsWith(newSrc);

    if (isDifferentSrc) {
      const wasPlaying = wantsPlayRef.current;
      audio.src = newSrc;
      if (wasPlaying && !audioCoordinator.isForegroundPlaying()) {
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {
            setIsPlaying(false);
            wantsPlayRef.current = false;
          });
      }
    }
  }, [currentTrack]);

  // Mutual exclusion: pause BGM when any lesson/foreground audio plays, resume when it finishes
  useEffect(() => {
    const unsubscribe = audioCoordinator.subscribe(() => {
      const audio = audioRef.current;
      if (!audio) return;

      const isForegroundActive = audioCoordinator.isForegroundPlaying();

      if (isForegroundActive) {
        // Pause pending playback too, and remember playback intent even if
        // autoplay was waiting for the recording button's user gesture.
        pausedByForegroundRef.current = wantsPlayRef.current;
        audio.pause();
        setIsPlaying(false);
      } else {
        // Foreground audio finished: resume BGM if it was auto-paused
        if (pausedByForegroundRef.current && wantsPlayRef.current) {
          pausedByForegroundRef.current = false;
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => {
              setIsPlaying(false);
            });
        }
      }
    });

    return unsubscribe;
  }, []);

  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    if (clamped > 0) {
      previousVolumeRef.current = clamped;
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (volume > 0) {
      previousVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(previousVolumeRef.current || DEFAULT_BGM_VOLUME);
    }
  }, [volume, setVolume]);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    wantsPlayRef.current = true;
    pausedByForegroundRef.current = false;

    // If lesson audio is active right now, queue resume for when lesson audio stops
    if (audioCoordinator.isForegroundPlaying()) {
      pausedByForegroundRef.current = true;
      setIsPlaying(false);
      return;
    }

    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      wantsPlayRef.current = false;
    }
  }, []);

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    wantsPlayRef.current = false;
    pausedByForegroundRef.current = false;
    audio.pause();
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(async () => {
    if (isPlaying) {
      pause();
    } else {
      await play();
    }
  }, [isPlaying, pause, play]);

  const selectTrack = useCallback((index: number) => {
    if (index >= 0 && index < BGM_TRACKS.length) {
      setCurrentTrackIndex(index);
    }
  }, []);

  const nextTrack = useCallback(() => {
    setCurrentTrackIndex((prev) => (prev + 1) % BGM_TRACKS.length);
  }, []);

  const prevTrack = useCallback(() => {
    setCurrentTrackIndex((prev) => (prev - 1 + BGM_TRACKS.length) % BGM_TRACKS.length);
  }, []);

  return (
    <BgmContext.Provider
      value={{
        tracks: BGM_TRACKS,
        currentTrackIndex,
        currentTrack,
        isPlaying,
        volume,
        setVolume,
        toggleMute,
        play,
        pause,
        togglePlay,
        nextTrack,
        prevTrack,
        selectTrack,
      }}
    >
      {children}
    </BgmContext.Provider>
  );
}

export function useBgm() {
  const context = useContext(BgmContext);
  if (!context) {
    throw new Error("useBgm must be used within a BgmProvider");
  }
  return context;
}
