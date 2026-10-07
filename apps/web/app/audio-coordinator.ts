/**
 * Global Audio Playback Coordinator
 *
 * Coordinates mutual exclusion between foreground learning audio (AudioPlayer)
 * and ambient background music (BGM), including speaking recording sessions.
 *
 * Rule: Whenever any lesson/practice/test audio starts playing, background music
 * pauses until the learning audio finishes or pauses, then automatically resumes.
 */

type AudioListener = () => void;

class AudioCoordinator {
  private activeForegroundCount = 0;
  private listeners = new Set<AudioListener>();

  /** Keep BGM paused until the owner releases its recording/workspace hold. */
  holdBackgroundMusic(): () => void {
    let released = false;
    this.notifyForegroundPlay();
    return () => {
      if (released) return;
      released = true;
      this.notifyForegroundPause();
    };
  }

  notifyForegroundPlay(): void {
    this.activeForegroundCount++;
    this.emit();
  }

  notifyForegroundPause(): void {
    this.activeForegroundCount = Math.max(0, this.activeForegroundCount - 1);
    this.emit();
  }

  isForegroundPlaying(): boolean {
    return this.activeForegroundCount > 0;
  }

  subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error("AudioCoordinator listener error:", err);
      }
    }
  }
}

export const audioCoordinator = new AudioCoordinator();
