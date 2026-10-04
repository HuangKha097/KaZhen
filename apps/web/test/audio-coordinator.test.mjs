import test from "node:test";
import assert from "node:assert/strict";
import { audioCoordinator } from "../app/audio-coordinator.ts";
import { BGM_TRACKS, DEFAULT_BGM_VOLUME } from "../app/bgm-tracks.ts";

test("audioCoordinator manages foreground audio count and listener notifications", () => {
  let callCount = 0;
  const unsubscribe = audioCoordinator.subscribe(() => {
    callCount++;
  });

  assert.equal(audioCoordinator.isForegroundPlaying(), false);

  // First foreground audio starts
  audioCoordinator.notifyForegroundPlay();
  assert.equal(audioCoordinator.isForegroundPlaying(), true);
  assert.equal(callCount, 1);

  // Second foreground audio starts concurrently
  audioCoordinator.notifyForegroundPlay();
  assert.equal(audioCoordinator.isForegroundPlaying(), true);
  assert.equal(callCount, 2);

  // First finishes
  audioCoordinator.notifyForegroundPause();
  assert.equal(audioCoordinator.isForegroundPlaying(), true);
  assert.equal(callCount, 3);

  // Second finishes
  audioCoordinator.notifyForegroundPause();
  assert.equal(audioCoordinator.isForegroundPlaying(), false);
  assert.equal(callCount, 4);

  // Over-pausing does not make count negative
  audioCoordinator.notifyForegroundPause();
  assert.equal(audioCoordinator.isForegroundPlaying(), false);

  // Unsubscribe stops notifications
  unsubscribe();
  audioCoordinator.notifyForegroundPlay();
  assert.equal(callCount, 5); // no new subscriber call
  audioCoordinator.notifyForegroundPause();
});

test("BGM configuration matches requirements (2 tracks, 60% default volume)", () => {
  assert.equal(BGM_TRACKS.length, 2);
  assert.equal(DEFAULT_BGM_VOLUME, 0.6);

  assert.equal(BGM_TRACKS[0].id, "track-1");
  assert.equal(BGM_TRACKS[0].src, "/audio/bgm/track-1.mp3");

  assert.equal(BGM_TRACKS[1].id, "track-2");
  assert.equal(BGM_TRACKS[1].src, "/audio/bgm/track-2.mp3");
});
