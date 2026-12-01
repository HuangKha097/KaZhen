import { createHash } from "node:crypto";
import { Schema, Types, type SchemaDefinition } from "mongoose";
import { validWritingMarks, WRITING_STYLES, type WritingMark } from "./writing-marks.js";

const objectId = () => ({ type: Schema.Types.ObjectId, required: true });
const text = () => ({ type: String, required: true, trim: true });
const integer = (min = 1) => ({ type: Number, required: true, min, validate: Number.isSafeInteger });
const finite = (min = 0) => ({ type: Number, required: true, min, validate: Number.isFinite });
const hash = () => ({ type: String, required: true, match: /^[a-f0-9]{64}$/ });
const checksumHash = () => ({ type: String, required: true, match: /^[a-f0-9]{32,64}$/ });
// Embedded snapshots share the parent's OCC key. A nested default __v has no
// schema path and breaks Mongoose 9.10.2 transaction abort state restoration.
const sub = (fields: SchemaDefinition) => new Schema(fields, { _id: false, versionKey: false, strict: "throw" });
const nullableId = () => ({ type: Schema.Types.ObjectId, default: null });
const nullableDate = () => ({ type: Date, default: null });

/** Canonical hashes contain content only, not Mongoose generated IDs/timestamps. */
export function canonicalSnapshot(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value instanceof Types.ObjectId) return JSON.stringify(value.toHexString());
  if (Array.isArray(value)) return `[${value.map(canonicalSnapshot).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown> & { toObject?: () => Record<string, unknown> };
    const plain = typeof object.toObject === "function" ? object.toObject() : object;
    return `{${Object.keys(plain).filter(k => plain[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonicalSnapshot(plain[k])}`).join(",")}}`;
  }
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Invalid snapshot number");
  return JSON.stringify(value);
}

export function snapshotChecksum(value: unknown): string {
  return createHash("sha256").update(canonicalSnapshot(value)).digest("hex");
}

const BackupPolicySchema = sub({
  storage: { type: String, required: true, enum: ["private_github_actions_artifact"] },
  successfulCopies: integer(), expiryDays: integer(), datasetMaxBytes: integer(), retainedBudgetBytes: integer(),
  rpoSeconds: integer(), rtoSeconds: integer(),
  encryptionRequired: { type: Boolean, required: true, validate: (v: boolean) => v === true },
  unknownQuotaBlocksIntents: { type: Boolean, required: true, validate: (v: boolean) => v === true },
});
export const OpenPolicySchema = sub({
  version: text(), audioMaxBytes: integer(), audioMaxDurationSeconds: finite(Number.MIN_VALUE),
  maxAudioFiles: { type: Number, required: true, enum: [1] },
  audioFormats: { type: [String], required: true, validate: (v: string[]) => v.length > 0 },
  audioCodecs: { type: [String], required: true, validate: (v: string[]) => v.length > 0 },
  audioVariants: { type: [sub({ format: text(), codecs: { type: [String], required: true, validate: (v: string[]) => v.length > 0 && v.every(Boolean) } })], required: true, validate: (v: unknown[]) => v.length > 0 },
  imageFormats: { type: [String], required: true, validate: (v: string[]) => v.length > 0 },
  imageMaxBytes: integer(), imageMaxWidth: integer(), imageMaxHeight: integer(), imageMaxPixels: integer(),
  maxImages: integer(), maxTextCodePoints: integer(), jsonMaxBytes: integer(), intentTtlSeconds: integer(), grantTtlSeconds: integer(),
  orphanGraceSeconds: { type: Number, required: true, enum: [86400] },
  firstSubmissionXp: { type: Number, required: true, enum: [10] },
  textNormalization: { type: String, required: true, enum: ["NFC"] },
  historyRetention: { type: String, required: true, enum: ["retain"] },
  binaryBackup: { type: BackupPolicySchema, required: true },
});
OpenPolicySchema.pre("validate", function () {
  const variants = (this.get("audioVariants") ?? []) as { format: string; codecs: string[] }[];
  const formats = (this.get("audioFormats") ?? []) as string[], codecs = (this.get("audioCodecs") ?? []) as string[];
  if (new Set(variants.map(v => v.format)).size !== variants.length || variants.length !== formats.length || variants.some(v => !formats.includes(v.format) || v.codecs.some(c => !codecs.includes(c))) || codecs.some(c => !variants.some(v => v.codecs.includes(c)))) this.invalidate("audioVariants", "Container/codec variants must match allowlist");
});
const CriterionSchema = sub({ id: text(), name: text(), description: { type: String, default: "" }, maxScore: finite(Number.MIN_VALUE), weight: finite(Number.MIN_VALUE) });
const rubric = () => ({
  type: [CriterionSchema], required: true,
  validate: (v: { id: string; weight: number }[]) => v.length > 0 && new Set(v.map(c => c.id)).size === v.length && Number.isFinite(v.reduce((n, c) => n + c.weight, 0)),
});
export const OpenVersionSnapshotSchema = sub({
  kind: { type: String, required: true, enum: ["speaking", "writing"] },
  title: text(), instructions: text(), rubric: rubric(),
  methodPolicy: { type: String, required: true, enum: ["audio", "text", "image", "text_image"] },
  opensAt: nullableDate(), deadline: nullableDate(),
  policy: { type: OpenPolicySchema, required: true },
});
OpenVersionSnapshotSchema.pre("validate", function () {
  if ((this.get("kind") === "speaking") !== (this.get("methodPolicy") === "audio")) this.invalidate("methodPolicy", "Method does not match activity kind");
  const opensAt = this.get("opensAt"), deadline = this.get("deadline");
  if (opensAt && deadline && opensAt >= deadline) this.invalidate("deadline", "Deadline must follow opening time");
});
const DraftAuthoringSchema = sub({
  title: { type: String, default: "" }, instructions: { type: String, default: "" },
  rubric: { type: [CriterionSchema], default: [] },
  methodPolicy: { type: String, enum: ["audio", "text", "image", "text_image"] },
  opensAt: nullableDate(), deadline: nullableDate(),
});
export const OpenContentSchema = sub({
  text: { type: String, default: "", set: (v: string) => v.normalize("NFC") },
  textMarks: {
    type: [sub({ from: integer(0), to: integer(), style: { type: String, required: true, enum: WRITING_STYLES } })],
    default: undefined,
  },
  audioAssetId: nullableId(), imageAssetIds: { type: [Schema.Types.ObjectId], default: [] },
});
const ProviderIdentitySchema = sub({
  cloudName: text(), publicId: text(),
  resourceType: { type: String, required: true, enum: ["video", "image"] },
  deliveryType: { type: String, required: true, enum: ["authenticated"] },
});
const MediaMetadataSchema = sub({
  kind: { type: String, required: true, enum: ["audio", "image"] },
  format: text(), codec: { type: String, default: null }, mime: text(), bytes: integer(), checksum: checksumHash(),
  durationSeconds: { ...finite(Number.MIN_VALUE), required: false, default: null, validate: (v: number | null) => v === null || Number.isFinite(v) },
  width: { ...integer(), required: false, default: null, validate: (v: number | null) => v === null || Number.isSafeInteger(v) },
  height: { ...integer(), required: false, default: null, validate: (v: number | null) => v === null || Number.isSafeInteger(v) },
});
MediaMetadataSchema.pre("validate", function () {
  if (this.get("kind") === "audio" && (!this.get("codec") || !this.get("durationSeconds"))) this.invalidate("durationSeconds", "Audio requires decoded codec/duration");
  if (this.get("kind") === "image" && (!this.get("width") || !this.get("height"))) this.invalidate("width", "Image requires decoded dimensions");
});
const MediaSnapshotSchema = sub({ assetId: objectId(), ownerUserId: text(), metadata: { type: MediaMetadataSchema, required: true } });
const ReopenPermitSchema = sub({ submissionRevision: integer(), openedBy: text(), openedAt: { type: Date, required: true } });
const ReferenceSchema = sub({ kind: { type: String, required: true, enum: ["draft", "submission"] }, referenceId: objectId() });

function modelSchema(collection: string, definition: SchemaDefinition): Schema {
  // Declare the OCC field before model compilation so standalone migration and
  // Nest model registration generate the same server JSON validator.
  return new Schema({ ...definition, __v: { ...integer(0), default: 0 }, schemaVersion: { type: Number, required: true, default: 1, enum: [1] } }, {
    collection, timestamps: true, strict: "throw", autoIndex: false, autoCreate: false,
    optimisticConcurrency: true, versionKey: "__v",
  });
}
function appendOnly(schema: Schema, snapshotPath?: string) {
  if (snapshotPath) schema.pre("validate", function () {
    if (this.isNew) this.set("snapshotChecksum", snapshotChecksum(this.get(snapshotPath)));
  });
  schema.pre("save", function () {
    if (!this.isNew && this.isModified()) throw new Error("OPEN_IMMUTABLE_DOCUMENT");
  });
  schema.pre(["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"], function () {
    throw new Error("OPEN_IMMUTABLE_DOCUMENT");
  });
  schema.pre("deleteOne", { document: true, query: false }, function () { throw new Error("OPEN_IMMUTABLE_DOCUMENT"); });
  schema.pre("bulkWrite", function () { throw new Error("OPEN_IMMUTABLE_DOCUMENT"); });
  // Create() validates/hash-hooks each document. Avoid insertMany bypassing those hooks.
  schema.pre("insertMany", function () { throw new Error("OPEN_USE_CREATE_FOR_IMMUTABLE_DOCUMENT"); });
}
type ContentPolicy = {
  maxTextCodePoints: number; maxImages: number; audioMaxBytes: number; audioMaxDurationSeconds: number;
  audioFormats: string[]; audioCodecs: string[]; audioVariants: { format: string; codecs: string[] }[]; imageMaxBytes: number; imageFormats: string[]; imageMaxWidth: number; imageMaxHeight: number; imageMaxPixels: number;
};
type SavedContent = { text: string; textMarks?: WritingMark[]; audioAssetId: Types.ObjectId | null; imageAssetIds: Types.ObjectId[] };
type SavedMedia = { assetId: Types.ObjectId; ownerUserId: string; metadata: { kind: string; bytes: number; durationSeconds: number; codec: string; format: string; width: number; height: number } };
function contentValidation(schema: Schema, submitted: boolean) {
  schema.pre("validate", function () {
    const snapshot = this.get("versionSnapshot") as { policy: ContentPolicy; methodPolicy: string } | undefined;
    const policy = (submitted ? snapshot?.policy : this.get("policySnapshot")) as ContentPolicy | undefined;
    const content = this.get("content") as SavedContent | undefined; if (!policy || !content) return;
    if (Array.from(content.text ?? "").length > policy.maxTextCodePoints) this.invalidate("content.text", "Text limit exceeded");
    if (content.textMarks?.length && !validWritingMarks(content.text ?? "", content.textMarks)) {
      this.invalidate("content.textMarks", "Formatting ranges exceed the text");
    }
    const images = content.imageAssetIds ?? [];
    if (images.length > policy.maxImages || new Set(images.map(String)).size !== images.length) this.invalidate("content.imageAssetIds", "Invalid image refs");
    if (!submitted) return;
    const method = snapshot?.methodPolicy, hasText = Boolean(content.text?.trim()), hasImages = images.length > 0;
    if (method === "audio") {
      if (!content.audioAssetId || hasText || hasImages) this.invalidate("content", "Speaking requires exactly one audio");
    } else if (content.audioAssetId || (method === "text" && (!hasText || hasImages)) || (method === "image" && (!hasImages || hasText)) || (method === "text_image" && !hasText && !hasImages)) {
      this.invalidate("content", "Content does not match method policy");
    }
    const refs = [...images, ...(content.audioAssetId ? [content.audioAssetId] : [])].map(String);
    const media = (this.get("mediaSnapshots") ?? []) as SavedMedia[];
    if (media.length !== refs.length || new Set(media.map((m: { assetId: unknown }) => String(m.assetId))).size !== refs.length || media.some((m: { assetId: unknown; ownerUserId: string }) => !refs.includes(String(m.assetId)) || m.ownerUserId !== this.get("userId"))) this.invalidate("mediaSnapshots", "Media refs/owner mismatch");
    for (const m of media) {
      const meta = m.metadata;
      const isAudio = meta.kind === "audio";
      if (isAudio !== (String(m.assetId) === String(content.audioAssetId))) this.invalidate("mediaSnapshots", "Wrong media kind");
      if (isAudio && (meta.bytes > policy.audioMaxBytes || meta.durationSeconds > policy.audioMaxDurationSeconds || !policy.audioFormats.includes(meta.format) || !policy.audioCodecs.includes(meta.codec) || !policy.audioVariants.some(v => v.format === meta.format && v.codecs.includes(meta.codec)))) this.invalidate("mediaSnapshots", "Audio exceeds policy");
      if (!isAudio && (meta.bytes > policy.imageMaxBytes || !policy.imageFormats.includes(meta.format) || meta.width > policy.imageMaxWidth || meta.height > policy.imageMaxHeight || meta.width * meta.height > policy.imageMaxPixels)) this.invalidate("mediaSnapshots", "Image exceeds policy");
    }
  });
}

const ActivitySchema = modelSchema("openActivities", {
  classId: objectId(), teacherUserId: text(), lessonId: nullableId(),
  kind: { type: String, required: true, enum: ["speaking", "writing"] },
  status: { type: String, required: true, enum: ["draft", "published", "archived"], default: "draft" },
  editingRevision: { ...integer(), default: 1 }, publishedVersionId: nullableId(),
  draftSnapshot: { type: DraftAuthoringSchema, default: () => ({}) },
});
ActivitySchema.index({ classId: 1, status: 1, updatedAt: -1, _id: -1 }, { name: "open_activity_list" });
const VersionSchema = modelSchema("openActivityVersions", {
  activityId: objectId(), version: integer(), snapshot: { type: OpenVersionSnapshotSchema, required: true }, snapshotChecksum: hash(),
});
VersionSchema.index({ activityId: 1, version: 1 }, { unique: true, name: "open_activity_version_unique" });
appendOnly(VersionSchema, "snapshot");
const HeadSchema = modelSchema("openSubmissionHeads", {
  activityId: objectId(), classId: objectId(), userId: text(), pinnedVersionId: objectId(),
  headRevision: { ...integer(), default: 1 }, draftId: objectId(), currentSubmissionId: nullableId(),
  currentPublishedAssessmentId: nullableId(), nextSubmissionRevision: { ...integer(), default: 1 },
  reopenPermit: { type: ReopenPermitSchema, default: null },
});
HeadSchema.index({ activityId: 1, userId: 1 }, { unique: true, name: "open_slot_unique" });
const DraftSchema = modelSchema("openSubmissionDrafts", {
  slotId: objectId(), userId: text(), classId: objectId(), activityVersionId: objectId(),
  revision: { ...integer(), default: 1 }, content: { type: OpenContentSchema, default: () => ({}) },
  policySnapshot: { type: OpenPolicySchema, required: true }, savedAt: { type: Date, required: true },
});
DraftSchema.index({ slotId: 1 }, { unique: true, name: "open_draft_slot_unique" });
DraftSchema.index({ userId: 1, activityVersionId: 1 }, { name: "open_draft_lookup" });
contentValidation(DraftSchema, false);
const SubmissionSchema = modelSchema("openSubmissions", {
  slotId: objectId(), activityId: objectId(), classId: objectId(), userId: text(), activityVersionId: objectId(),
  submissionRevision: integer(), versionSnapshot: { type: OpenVersionSnapshotSchema, required: true },
  content: { type: OpenContentSchema, required: true }, mediaSnapshots: { type: [MediaSnapshotSchema], default: [] },
  submittedAt: { type: Date, required: true }, snapshotChecksum: hash(),
});
SubmissionSchema.index({ slotId: 1, submissionRevision: 1 }, { unique: true, name: "open_submission_revision_unique" });
SubmissionSchema.index({ userId: 1, submittedAt: -1, _id: -1 }, { name: "open_student_history" });
SubmissionSchema.index({ classId: 1, submittedAt: -1, _id: -1 }, { name: "open_teacher_queue" });
contentValidation(SubmissionSchema, true);
SubmissionSchema.pre("validate", function () {
  if (this.isNew) this.set("snapshotChecksum", snapshotChecksum({ versionSnapshot: this.get("versionSnapshot"), content: this.get("content"), mediaSnapshots: this.get("mediaSnapshots") }));
});
appendOnly(SubmissionSchema);
const ScoresSchema = sub({ criterionId: text(), score: finite(), feedback: { type: String, default: "" } });
const AssessmentSchema = modelSchema("openAssessments", {
  submissionId: objectId(), assessmentRevision: integer(), teacherUserId: text(),
  rubricSnapshot: rubric(), rubricChecksum: hash(),
  criterionScores: { type: [ScoresSchema], default: [] },
  totalRaw: { type: Number, default: null, min: 0, max: 100, validate: (v: number | null) => v === null || Number.isFinite(v) },
  displayTotal: { type: String, default: null, match: /^(?:100\.00|(?:\d|[1-9]\d)\.\d{2})$/ },
  formulaVersion: { type: String, required: true, enum: ["weighted-normalized-100-v1"] },
  overallFeedback: { type: String, default: "" }, regradeReason: { type: String, default: null },
  status: { type: String, required: true, enum: ["draft", "published"], default: "draft" },
  publishedAt: nullableDate(),
});
AssessmentSchema.index({ submissionId: 1, assessmentRevision: 1 }, { unique: true, name: "open_assessment_revision_unique" });
AssessmentSchema.pre("validate", function () {
  const rubric = this.get("rubricSnapshot") as { id: string; maxScore: number }[] | undefined;
  const scores = (this.get("criterionScores") ?? []) as { criterionId: string; score: number }[];
  if (this.isNew) this.set("rubricChecksum", snapshotChecksum(rubric));
  if (new Set(scores.map((s: { criterionId: string }) => s.criterionId)).size !== scores.length || scores.some((s: { criterionId: string; score: number }) => {
    const c = rubric?.find((c: { id: string }) => c.id === s.criterionId); return !c || s.score > c.maxScore;
  })) this.invalidate("criterionScores", "Invalid criterion scores");
  if ((this.get("assessmentRevision") as number) > 1 && !(this.get("regradeReason") as string | null)?.trim()) this.invalidate("regradeReason", "Revision requires reason");
  if (this.get("status") === "published" && (scores.length !== rubric?.length || !(this.get("overallFeedback") as string)?.trim() || !this.get("publishedAt") || this.get("totalRaw") === null || !this.get("displayTotal"))) this.invalidate("status", "Incomplete publication snapshot");
});
// A published record is frozen through model writes; draft edits/publication must use CAS.
AssessmentSchema.pre("save", async function () {
  if (!this.isNew && this.isModified()) {
    if (["submissionId", "assessmentRevision", "teacherUserId", "rubricSnapshot", "rubricChecksum", "formulaVersion", "regradeReason"].some(p => this.isModified(p))) throw new Error("OPEN_IMMUTABLE_ASSESSMENT_IDENTITY");
    const prior = await this.$model("OpenAssessment").findById(this._id).select("status").session(this.$session()).lean<{ status: string }>();
    if (prior?.status === "published") throw new Error("OPEN_IMMUTABLE_DOCUMENT");
  }
});
// Save() checks the whole draft/publication and uses __v CAS; query modifiers bypass it.
AssessmentSchema.pre(["updateOne", "findOneAndUpdate", "updateMany", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"], function () { throw new Error("OPEN_USE_DOCUMENT_SAVE_FOR_ASSESSMENT"); });
AssessmentSchema.pre("deleteOne", { document: true, query: false }, function () { throw new Error("OPEN_IMMUTABLE_DOCUMENT"); });
AssessmentSchema.pre("bulkWrite", function () { throw new Error("OPEN_IMMUTABLE_DOCUMENT"); });
AssessmentSchema.pre("insertMany", function () { throw new Error("OPEN_USE_CREATE_FOR_ASSESSMENT"); });

const ReceiptSchema = modelSchema("openOperationReceipts", {
  actor: text(), operation: text(), resource: objectId(), key: text(), fingerprint: hash(),
  receipt: { type: sub({ resourceId: objectId(), revision: integer(), committedAt: { type: Date, required: true }, xpDelta: { type: Number, required: true, enum: [0, 10] }, status: text() }), required: true },
});
ReceiptSchema.index({ actor: 1, operation: 1, resource: 1, key: 1 }, { unique: true, name: "open_operation_key_unique" });
appendOnly(ReceiptSchema);
const IntentSchema = modelSchema("openMediaIntents", {
  actor: text(), draftId: objectId(), slotId: objectId(), activityVersionId: objectId(),
  purpose: { type: String, required: true, enum: ["submission_audio", "submission_image"] },
  reservedBytes: integer(), policySnapshot: { type: OpenPolicySchema, required: true },
  providerIdentity: { type: ProviderIdentitySchema, required: true }, expiresAt: { type: Date, required: true },
  status: { type: String, required: true, enum: ["reserved", "confirmed", "released", "expired", "failed"], default: "reserved" },
  revision: { ...integer(), default: 1 }, assetId: nullableId(),
});
const providerKey = { "providerIdentity.cloudName": 1, "providerIdentity.resourceType": 1, "providerIdentity.deliveryType": 1, "providerIdentity.publicId": 1 } as const;
IntentSchema.index(providerKey, { unique: true, name: "open_intent_provider_unique" });
IntentSchema.index({ status: 1, expiresAt: 1, _id: 1 }, { name: "open_intent_expiry_scan" });
IntentSchema.pre("validate", function () {
  const audio = this.get("purpose") === "submission_audio";
  const policy = this.get("policySnapshot") as ContentPolicy | undefined;
  if (policy && (this.get("reservedBytes") as number) > (audio ? policy.audioMaxBytes : policy.imageMaxBytes)) this.invalidate("reservedBytes", "Reservation exceeds pinned policy");
  if ((this.get("providerIdentity") as { resourceType: string } | undefined)?.resourceType !== (audio ? "video" : "image")) this.invalidate("providerIdentity", "Provider type does not match purpose");
});
const AssetSchema = modelSchema("openSubmissionAssets", {
  ownerUserId: text(), classId: objectId(), purpose: { type: String, required: true, enum: ["submission_audio", "submission_image"] },
  providerIdentity: { type: ProviderIdentitySchema, required: true }, metadata: { type: MediaMetadataSchema, default: null },
  status: { type: String, required: true, enum: ["pending", "ready", "deleting", "deleted", "failed"], default: "pending" },
  refs: { type: [ReferenceSchema], default: [] }, refRevision: { ...integer(), default: 1 }, backupHolds: { type: [String], default: [] },
  deletionFence: nullableId(), orphanedAt: nullableDate(),
});
AssetSchema.index(providerKey, { unique: true, name: "open_asset_provider_unique" });
AssetSchema.index({ status: 1, updatedAt: 1, _id: 1 }, { name: "open_orphan_scan" });
AssetSchema.pre("validate", function () {
  if (this.get("status") === "ready" && !this.get("metadata")) this.invalidate("metadata", "Ready requires trusted metadata");
  const audio = this.get("purpose") === "submission_audio", metadata = this.get("metadata") as { kind: string } | null;
  if ((this.get("providerIdentity") as { resourceType: string } | undefined)?.resourceType !== (audio ? "video" : "image") || (metadata && metadata.kind !== (audio ? "audio" : "image"))) this.invalidate("metadata", "Media kind/provider type does not match purpose");
  if (["deleting", "deleted"].includes(this.get("status") as string) && ((this.get("refs") as unknown[])?.length || (this.get("backupHolds") as unknown[])?.length)) this.invalidate("status", "Referenced/held asset cannot be deleted");
});
// Confirmation may fill metadata once. Subsequent model saves freeze it; query writes
// cannot bypass the whole-document refs/hold/status checks or optimistic concurrency.
AssetSchema.pre("save", async function () {
  if (!this.isNew && this.isModified("metadata")) {
    const prior = await this.$model("OpenSubmissionAsset").findById(this._id).select("metadata").session(this.$session()).lean<{ metadata?: unknown }>();
    if (prior?.metadata) throw new Error("OPEN_PINNED_IDENTITY");
  }
});
AssetSchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function () { throw new Error("OPEN_USE_DOCUMENT_SAVE_FOR_ASSET"); });
const RewardSchema = modelSchema("openRewardEvents", {
  activityId: objectId(), userId: text(), submissionId: objectId(),
  source: { type: String, required: true, enum: ["open_submission_completion"] }, amount: { type: Number, required: true, enum: [10] },
  localDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
});
RewardSchema.index({ activityId: 1, userId: 1 }, { unique: true, name: "open_reward_once" });
appendOnly(RewardSchema);

function freezeIdentity(schema: Schema, paths: string[], revisionPath: string) {
  const frozen = (key: string) => paths.some(p => key === p || key.startsWith(`${p}.`));
  schema.pre("save", function () {
    if (!this.isNew && paths.some(p => this.isModified(p))) throw new Error("OPEN_PINNED_IDENTITY");
    if (!this.isNew && this.isModified() && !this.isModified(revisionPath)) {
      const next = (this.get(revisionPath) as number) + 1;
      if (!Number.isSafeInteger(next)) throw new Error("OPEN_REVISION_OVERFLOW");
      this.set(revisionPath, next);
    }
  });
  schema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function () {
    const update = this.getUpdate();
    if (Array.isArray(update)) throw new Error("OPEN_UPDATE_PIPELINE_UNSUPPORTED");
    for (const [op, value] of Object.entries(update ?? {})) {
      if (frozen(op) || (op.startsWith("$") && value && typeof value === "object" && Object.keys(value).some(frozen))) throw new Error("OPEN_PINNED_IDENTITY");
      if (op === "$rename" && Object.values(value as Record<string, unknown>).some(v => typeof v === "string" && frozen(v))) throw new Error("OPEN_PINNED_IDENTITY");
    }
    // Explicit API revision and Mongoose document OCC must advance together:
    // mixing save() and query CAS cannot allow either stale writer to win.
    const expected = this.getFilter()[revisionPath];
    if (!Number.isSafeInteger(expected) || expected < 1 || this.getOptions().upsert) throw new Error("OPEN_EXPECTED_REVISION_REQUIRED");
    const modifiers = (update ?? {}) as Record<string, Record<string, unknown>>;
    for (const [op, values] of Object.entries(modifiers)) {
      if (!op.startsWith("$") || (op !== "$inc" && (revisionPath in values || "__v" in values)) || (op === "$inc" && [revisionPath, "__v"].some(p => p in values && values[p] !== 1))) throw new Error("OPEN_INVALID_REVISION_WRITE");
    }
    const inc = modifiers.$inc ?? {};
    this.setUpdate({ ...modifiers, $inc: { ...inc, [revisionPath]: 1, __v: 1 } });
    this.setOptions({ strict: "throw", runValidators: true });
  });
  schema.pre(["replaceOne", "findOneAndReplace"], function () { throw new Error("OPEN_PINNED_IDENTITY"); });
  schema.pre("bulkWrite", function () { throw new Error("OPEN_USE_VALIDATED_WRITES"); });
}
freezeIdentity(ActivitySchema, ["classId", "teacherUserId"], "editingRevision");
freezeIdentity(HeadSchema, ["activityId", "classId", "userId", "pinnedVersionId", "draftId"], "headRevision");
freezeIdentity(DraftSchema, ["slotId", "userId", "classId", "activityVersionId", "policySnapshot"], "revision");
freezeIdentity(IntentSchema, ["actor", "draftId", "slotId", "activityVersionId", "purpose", "reservedBytes", "policySnapshot", "providerIdentity", "expiresAt"], "revision");
freezeIdentity(AssetSchema, ["ownerUserId", "classId", "purpose", "providerIdentity"], "refRevision");

export const OPEN_WORK_MODELS = [
  { name: "OpenActivity", schema: ActivitySchema }, { name: "OpenActivityVersion", schema: VersionSchema },
  { name: "OpenSubmissionHead", schema: HeadSchema }, { name: "OpenSubmissionDraft", schema: DraftSchema },
  { name: "OpenSubmission", schema: SubmissionSchema }, { name: "OpenAssessment", schema: AssessmentSchema },
  { name: "OpenOperationReceipt", schema: ReceiptSchema }, { name: "OpenMediaIntent", schema: IntentSchema },
  { name: "OpenSubmissionAsset", schema: AssetSchema }, { name: "OpenRewardEvent", schema: RewardSchema },
];
