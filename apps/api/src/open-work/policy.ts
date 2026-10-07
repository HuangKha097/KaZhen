/** Agent-selected initial policy under user delegation, 2026-10-05. Not measured quota. */
export const INITIAL_OPEN_POLICY = {
  version: "v3-initial-2026-10-05",
  audioMaxBytes: 5 * 1024 * 1024,
  audioMaxDurationSeconds: 60,
  maxAudioFiles: 1,
  audioFormats: ["mp3", "wav", "m4a", "mp4", "webm"],
  audioCodecs: ["mp3", "pcm_s16le", "pcm_s24le", "pcm_f32le", "aac", "opus"],
  audioVariants: [
    { format: "mp3", codecs: ["mp3"] },
    { format: "wav", codecs: ["pcm_s16le", "pcm_s24le", "pcm_f32le"] },
    { format: "m4a", codecs: ["aac"] },
    { format: "mp4", codecs: ["aac", "opus"] },
    { format: "webm", codecs: ["opus"] },
  ],
  imageFormats: ["jpeg", "png", "webp"],
  imageMaxBytes: 2 * 1024 * 1024,
  imageMaxWidth: 4096,
  imageMaxHeight: 4096,
  imageMaxPixels: 16_000_000,
  maxImages: 3,
  maxTextCodePoints: 5000,
  jsonMaxBytes: 128 * 1024,
  intentTtlSeconds: 900,
  grantTtlSeconds: 60,
  orphanGraceSeconds: 86400,
  firstSubmissionXp: 10,
  textNormalization: "NFC",
  historyRetention: "retain",
  binaryBackup: {
    storage: "private_github_actions_artifact",
    successfulCopies: 7,
    expiryDays: 90,
    datasetMaxBytes: 50 * 1024 * 1024,
    retainedBudgetBytes: 500 * 1024 * 1024,
    rpoSeconds: 86400,
    rtoSeconds: 14400,
    encryptionRequired: true,
    unknownQuotaBlocksIntents: true,
  },
} as const;

export function initialOpenPolicySnapshot() {
  return structuredClone(INITIAL_OPEN_POLICY);
}
