import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type Connection, type Model, Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { ClassesRepository } from "../classes/classes.repository.js";
import { MembershipsRepository } from "../classes/memberships.repository.js";
import { UsersRepository } from "../users/users.repository.js";
import { pageResult } from "../contract/pagination.js";
import { operationFingerprint } from "../contract/operations.js";
import { toVietnamLocalDate } from "../progress/vietnam-time.js";
import { StreakService } from "../progress/streak.service.js";
import { DailyActivitiesRepository } from "../progress/daily-activities.repository.js";
import { NotificationService } from "../notifications/notification.service.js";
import { OpenWorkAuthService } from "./auth.service.js";
import { OpenWorkMediaGatewayService } from "./media-gateway.service.js";
import { OpenWorkReconciliationService } from "./reconciliation.service.js";
import { initialOpenPolicySnapshot } from "./policy.js";
import { snapshotChecksum } from "./schemas.js";
import { scoreOpenRubric } from "./scoring.js";
import { validWritingMarks } from "./writing-marks.js";
import type {
  ArchiveOpenActivityDto,
  ConfirmMediaIntentDto,
  CreateOpenActivityDto,
  CreateOpenAssessmentDto,
  CreateOpenDraftDto,
  GetOpenActivityQueryDto,
  IssueMediaGrantDto,
  IssueMediaIntentDto,
  ListMySubmissionsQueryDto,
  ListOpenActivitiesQueryDto,
  PublishOpenActivityDto,
  PublishOpenAssessmentDto,
  RenewMediaGrantDto,
  ReopenSubmissionDto,
  SubmitOpenDraftDto,
  TeacherQueueQueryDto,
  UnlinkDraftAssetDto,
  UpdateOpenActivityDto,
  UpdateOpenAssessmentDto,
  UpdateOpenDraftDto,
} from "./dto.js";

// ---------------------------------------------------------------------------
// Authoring Validation Helpers
// ---------------------------------------------------------------------------

function validateCriterionList(rubric: any[]): void {
  if (!Array.isArray(rubric) || rubric.length === 0) {
    throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Rubric must have criteria." });
  }
  const idRegex = /^[A-Za-z0-9_-]{1,64}$/;
  const seenIds = new Set<string>();
  let totalWeight = 0;

  for (const c of rubric) {
    if (!c || typeof c !== "object") {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Invalid criterion definition." });
    }
    if (!c.id || typeof c.id !== "string" || !idRegex.test(c.id)) {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: `Invalid criterion ID: ${c.id}` });
    }
    if (seenIds.has(c.id)) {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: `Duplicate criterion ID: ${c.id}` });
    }
    seenIds.add(c.id);

    if (!c.name || typeof c.name !== "string" || !c.name.trim()) {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Criterion name must not be empty." });
    }
    const maxScore = Number(c.maxScore);
    if (!Number.isFinite(maxScore) || maxScore <= 0) {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Criterion maxScore must be positive finite number." });
    }
    const weight = Number(c.weight);
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Criterion weight must be positive finite number." });
    }
    totalWeight += weight;
  }

  if (totalWeight <= 0 || !Number.isFinite(totalWeight)) {
    throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Rubric total weight must be positive finite number." });
  }
}

function validateMethodPolicyForKind(kind: string, methodPolicy: string): void {
  if (kind === "speaking") {
    if (methodPolicy !== "audio") {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Speaking activity must use audio method policy." });
    }
  } else if (kind === "writing") {
    if (!["text", "image", "text_image"].includes(methodPolicy)) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Writing activity must use text, image, or text_image method policy." });
    }
  } else {
    throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: `Unknown activity kind: ${kind}` });
  }
}

function validateActivitySchedule(opensAt?: Date | null, deadline?: Date | null): void {
  if (opensAt && deadline) {
    if (opensAt.getTime() >= deadline.getTime()) {
      throw new BadRequestException({ code: "OPEN_SCHEDULE_INVALID", message: "Deadline must follow opening time." });
    }
  }
}

@Injectable()
export class OpenWorkService {
  readonly gateway: OpenWorkMediaGatewayService;
  readonly reconciliation: OpenWorkReconciliationService;

  constructor(
    @InjectModel("OpenActivity") private readonly activityModel: Model<any>,
    @InjectModel("OpenActivityVersion") private readonly versionModel: Model<any>,
    @InjectModel("OpenSubmissionHead") private readonly headModel: Model<any>,
    @InjectModel("OpenSubmissionDraft") private readonly draftModel: Model<any>,
    @InjectModel("OpenSubmission") private readonly submissionModel: Model<any>,
    @InjectModel("OpenAssessment") private readonly assessmentModel: Model<any>,
    @InjectModel("OpenOperationReceipt") private readonly receiptModel: Model<any>,
    @InjectModel("OpenMediaIntent") private readonly intentModel: Model<any>,
    @InjectModel("OpenSubmissionAsset") private readonly assetModel: Model<any>,
    @InjectModel("OpenRewardEvent") private readonly rewardModel: Model<any>,
    private readonly authService: OpenWorkAuthService,
    private readonly usersRepository: UsersRepository,
    private readonly classesRepository: ClassesRepository,
    private readonly membershipsRepository: MembershipsRepository,
    @Optional() private readonly mediaGateway?: OpenWorkMediaGatewayService,
    @Optional() private readonly reconciliationService?: OpenWorkReconciliationService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly streakService?: StreakService,
    @Optional() private readonly dailyActivitiesRepo?: DailyActivitiesRepository,
    @Optional() private readonly notifications?: NotificationService,
  ) {
    this.gateway = mediaGateway || new OpenWorkMediaGatewayService();
    this.reconciliation =
      reconciliationService ||
      new OpenWorkReconciliationService(
        this.intentModel,
        this.assetModel,
        this.draftModel,
        this.submissionModel,
        this.gateway,
      );
  }

  async getTotalMediaUsageBytes(): Promise<number> {
    const reservedIntents = await this.intentModel.find({ status: "reserved" }).select("reservedBytes").lean();
    const reservedBytes = reservedIntents.reduce((sum: number, doc: any) => sum + (doc.reservedBytes || 0), 0);
    const readyAssets = await this.assetModel.find({ status: "ready" }).select("metadata.bytes").lean();
    const assetBytes = readyAssets.reduce((sum: number, doc: any) => sum + (doc.metadata?.bytes || 0), 0);
    return reservedBytes + assetBytes;
  }

  // -------------------------------------------------------------------------
  // 1. Activities Authoring
  // -------------------------------------------------------------------------

  private async publishedActivityReceipt(receipt: any) {
    const version = await this.versionModel.findById(receipt.receipt.resourceId);
    return { activityId: receipt.resource.toString(), versionId: version._id.toString(), version: version.version,
      policyVersion: version.snapshot.policy.version, publishedAt: new Date(receipt.receipt.committedAt).toISOString() };
  }

  async createActivity(actorId: string, classId: string, dto: CreateOpenActivityDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.operationTransaction(async session => {
      const fingerprint = operationFingerprint(actorId, "create_activity", classId, JSON.parse(JSON.stringify(dto)));
      await this.authService.verifyTeacherOfClass(actorId, classId);

      if (!dto.title || !dto.title.trim()) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Title must not be empty." });
      }
      if (!dto.instructions || !dto.instructions.trim()) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Instructions must not be empty." });
      }
      if (!["speaking", "writing"].includes(dto.kind)) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Kind must be speaking or writing." });
      }

      if (dto.operationKey && this.receiptModel) {
        const existingReceipt = await this.sessionRead(this.receiptModel.findOne({
          actor: actorId,
          operation: "create_activity",
          resource: classId,
          key: dto.operationKey,
        }).lean(), session);
        if (existingReceipt) {
          if (existingReceipt.fingerprint !== fingerprint) throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation key was already used with a different payload." });
          return {activityId: existingReceipt.receipt.resourceId.toString(), classId, kind: dto.kind, status: "draft", title: dto.title.trim(), editingRevision: existingReceipt.receipt.revision, updatedAt: new Date(existingReceipt.receipt.committedAt).toISOString()};
        }
      }

      const methodPolicy = dto.methodPolicy ?? (dto.kind === "speaking" ? "audio" : "text_image");
      validateMethodPolicyForKind(dto.kind, methodPolicy);
      if (dto.rubric?.length) validateCriterionList(dto.rubric);
      const opensAt = dto.opensAt ? new Date(dto.opensAt) : null;
      const deadline = dto.deadline ? new Date(dto.deadline) : null;
      validateActivitySchedule(opensAt, deadline);

      const activityData = {
        classId: new Types.ObjectId(classId),
        teacherUserId: actorId,
        kind: dto.kind,
        status: "draft",
        editingRevision: 1,
        lessonId: dto.lessonRef ? new Types.ObjectId(dto.lessonRef) : null,
        draftSnapshot: {
          title: dto.title.trim(),
          instructions: dto.instructions.trim(),
          rubric: dto.rubric ?? [],
          methodPolicy,
          ...(dto.opensAt !== undefined ? { opensAt } : {}),
          ...(dto.deadline !== undefined ? { deadline } : {}),
        },
      };
      const activity = session ? (await this.activityModel.create([activityData], { session }))[0] : await this.activityModel.create(activityData);

      const result = {
        activityId: activity._id.toString(),
        classId,
        kind: activity.kind,
        status: activity.status,
        title: dto.title.trim(),
        editingRevision: activity.editingRevision,
        updatedAt: (activity.updatedAt || new Date()).toISOString(),
      };

      if (dto.operationKey && this.receiptModel) {
        const receipt = { actor: actorId, operation: "create_activity", resource: classId, key: dto.operationKey, fingerprint,
          receipt: { resourceId: activity._id, revision: activity.editingRevision, committedAt: activity.updatedAt || new Date(), xpDelta: 0, status: "draft" } };
        if (session) await this.receiptModel.create([receipt], { session }); else await this.receiptModel.create(receipt);
      }

      return result;
    });
  }

  async updateActivity(actorId: string, activityId: string, dto: UpdateOpenActivityDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const activity = await this.activityModel.findById(activityId);
    if (!activity) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
    }
    await this.authService.verifyTeacherOfClass(actorId, activity.classId.toString());

    if (activity.status === "archived") {
      throw new BadRequestException({ code: "OPEN_ACTIVITY_ARCHIVED", message: "Cannot edit archived activity." });
    }

    if (activity.editingRevision !== dto.expectedRevision) {
      throw new ConflictException({
        code: "OPEN_REVISION_CONFLICT",
        message: "Revision conflict on activity.",
        currentRevision: activity.editingRevision,
      });
    }

    if (dto.title !== undefined && (!dto.title || !dto.title.trim())) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Title must not be empty." });
    }
    if (dto.instructions !== undefined && (!dto.instructions || !dto.instructions.trim())) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Instructions must not be empty." });
    }

    if (dto.methodPolicy !== undefined) {
      validateMethodPolicyForKind(activity.kind, dto.methodPolicy);
    }

    if (dto.rubric !== undefined && dto.rubric.length > 0) {
      validateCriterionList(dto.rubric);
    }

    const draftSnapshot = activity.draftSnapshot || {};
    if (dto.title !== undefined) draftSnapshot.title = dto.title.trim();
    if (dto.instructions !== undefined) draftSnapshot.instructions = dto.instructions.trim();
    if (dto.rubric !== undefined) draftSnapshot.rubric = dto.rubric;
    if (dto.methodPolicy !== undefined) draftSnapshot.methodPolicy = dto.methodPolicy;

    const opensAtDate = dto.opensAt !== undefined ? (dto.opensAt ? new Date(dto.opensAt) : null) : draftSnapshot.opensAt;
    const deadlineDate = dto.deadline !== undefined ? (dto.deadline ? new Date(dto.deadline) : null) : draftSnapshot.deadline;
    validateActivitySchedule(opensAtDate, deadlineDate);

    if (dto.opensAt !== undefined) draftSnapshot.opensAt = opensAtDate;
    if (dto.deadline !== undefined) draftSnapshot.deadline = deadlineDate;

    activity.draftSnapshot = draftSnapshot;
    activity.editingRevision += 1;
    if (typeof activity.save === "function") {
      await activity.save();
    }

    return {
      activityId: activity._id.toString(),
      editingRevision: activity.editingRevision,
      savedAt: (activity.updatedAt || new Date()).toISOString(),
    };
  }

  async publishActivity(actorId: string, activityId: string, dto: PublishOpenActivityDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    let classId: string | undefined;
    const published = await this.operationTransaction(async session => {
      const fingerprint = operationFingerprint(actorId, "publish_activity", activityId, JSON.parse(JSON.stringify(dto)));
      const activity = await this.sessionRead(this.activityModel.findById(activityId), session);
      if (!activity) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
      }
      await this.authService.verifyTeacherOfClass(actorId, activity.classId.toString());
      classId = String(activity.classId);

      if (dto.operationKey && this.receiptModel) {
        const existingReceipt = await this.sessionRead(this.receiptModel.findOne({
          actor: actorId,
          operation: "publish_activity",
          resource: activityId,
          key: dto.operationKey,
        }).lean(), session);
        if (existingReceipt) {
          if (existingReceipt.fingerprint !== fingerprint) throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation key was already used with a different payload." });
          return await this.publishedActivityReceipt(existingReceipt);
        }
      }

      if (activity.status === "archived") {
        throw new BadRequestException({ code: "OPEN_ACTIVITY_ARCHIVED", message: "Cannot publish archived activity." });
      }

      if (activity.editingRevision !== dto.expectedRevision) {
        throw new ConflictException({
          code: "OPEN_REVISION_CONFLICT",
          message: "Revision conflict on publish.",
          currentRevision: activity.editingRevision,
        });
      }

      const draft = activity.draftSnapshot;
      if (!draft || !draft.title || !draft.title.trim()) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Activity must have title before publish." });
      }
      if (!draft.instructions || !draft.instructions.trim()) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Activity must have instructions before publish." });
      }

      const methodPolicy = draft.methodPolicy || (activity.kind === "speaking" ? "audio" : "text");
      validateMethodPolicyForKind(activity.kind, methodPolicy);

      validateCriterionList(draft.rubric);

      validateActivitySchedule(draft.opensAt, draft.deadline);

      // Determine next version number
      const lastVersion = await this.sessionRead(this.versionModel
        .findOne({ activityId: activity._id })
        .sort({ version: -1 })
        .select("version")
        .lean(), session);
      const nextVersion = lastVersion ? lastVersion.version + 1 : 1;

      const snapshot = {
        kind: activity.kind,
        title: draft.title.trim(),
        instructions: draft.instructions.trim(),
        rubric: draft.rubric,
        methodPolicy,
        opensAt: draft.opensAt || null,
        deadline: draft.deadline || null,
        policy: initialOpenPolicySnapshot(),
      };

      const versionData = {
        activityId: activity._id,
        version: nextVersion,
        snapshot,
        snapshotChecksum: snapshotChecksum(snapshot),
      };
      const versionDoc = session ? (await this.versionModel.create([versionData], { session }))[0] : await this.versionModel.create(versionData);

      activity.status = "published";
      activity.publishedVersionId = versionDoc._id;
      activity.editingRevision += 1;
      if (typeof activity.save === "function") {
        await activity.save(session ? { session } : undefined);
      }

      const result = {
        activityId: activity._id.toString(),
        versionId: versionDoc._id.toString(),
        version: nextVersion,
        policyVersion: initialOpenPolicySnapshot().version,
        publishedAt: (versionDoc.createdAt || new Date()).toISOString(),
      };

      if (dto.operationKey && this.receiptModel) {
        const receipt = { actor: actorId, operation: "publish_activity", resource: activityId, key: dto.operationKey, fingerprint,
          receipt: { resourceId: versionDoc._id, revision: nextVersion, committedAt: versionDoc.createdAt || new Date(), xpDelta: 0, status: "published" } };
        if (session) await this.receiptModel.create([receipt], { session }); else await this.receiptModel.create(receipt);
      }

      return result;
    });
    if (published.version === 1 && classId) await this.notifications?.emit({
      eventKey: `learning.activity:${activityId}`, type: "LEARNING", classId, actionUrl: `/classes?classId=${classId}`,
      title: "Bài tập mới trong lớp", message: "Vào lớp để xem yêu cầu và thời hạn nộp bài.",
      titleEn: "New class assignment", messageEn: "Visit your class to see the instructions and deadline.",
      eventRef: { kind: "ACTIVITY", id: activityId },
    });
    else if (published.version > 1) await this.notifications?.advanceQueued([`learning.activity:${activityId}`]);
    return published;
  }

  async archiveActivity(actorId: string, activityId: string, dto: ArchiveOpenActivityDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.operationTransaction(async session => {
      const fingerprint = operationFingerprint(actorId, "archive_activity", activityId, JSON.parse(JSON.stringify(dto)));
      const activity = await this.sessionRead(this.activityModel.findById(activityId), session);
      if (!activity) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
      }
      await this.authService.verifyTeacherOfClass(actorId, activity.classId.toString());

      if (dto.operationKey && this.receiptModel) {
        const existingReceipt = await this.sessionRead(this.receiptModel.findOne({
          actor: actorId,
          operation: "archive_activity",
          resource: activityId,
          key: dto.operationKey,
        }).lean(), session);
        if (existingReceipt) {
          if (existingReceipt.fingerprint !== fingerprint) throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation key was already used with a different payload." });
          return {activityId, status: "archived", editingRevision: existingReceipt.receipt.revision};
        }
      }

      if (activity.status === "archived") {
        throw new BadRequestException({ code: "OPEN_ACTIVITY_ARCHIVED", message: "Activity is already archived." });
      }

      if (activity.editingRevision !== dto.expectedRevision) {
        throw new ConflictException({
          code: "OPEN_REVISION_CONFLICT",
          message: "Revision conflict on archive.",
          currentRevision: activity.editingRevision,
        });
      }

      activity.status = "archived";
      activity.editingRevision += 1;
      if (typeof activity.save === "function") {
        await activity.save(session ? { session } : undefined);
      }

      const result = {
        activityId: activity._id.toString(),
        status: "archived",
        editingRevision: activity.editingRevision,
      };

      if (dto.operationKey && this.receiptModel) {
        const receipt = { actor: actorId, operation: "archive_activity", resource: activityId, key: dto.operationKey, fingerprint,
          receipt: { resourceId: activity._id, revision: activity.editingRevision, committedAt: activity.updatedAt || new Date(), xpDelta: 0, status: "archived" } };
        if (session) await this.receiptModel.create([receipt], { session }); else await this.receiptModel.create(receipt);
      }

      return result;
    });
  }

  async listActivities(actorId: string, role: string, classId: string, query: ListOpenActivitiesQueryDto) {
    this.authService.preventImpersonation(actorId, query as any);
    const filter: Record<string, unknown> = { classId: new Types.ObjectId(classId) };

    const cls = await this.classesRepository.findById(classId);
    if (!cls || cls.status !== "active") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Class not active or not available.",
      });
    }

    const isClassTeacher = cls.teacherId === actorId;

    if (isClassTeacher) {
      if (query.status) filter.status = query.status;
    } else {
      // Student or member of this class: approved member only AND only sees published activities!
      await this.authService.verifyApprovedStudentOfClass(actorId, classId);
      filter.status = "published";
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      this.activityModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.activityModel.countDocuments(filter),
    ]);

    const data = docs.map((doc: any) => ({
      activityId: doc._id.toString(),
      classId: doc.classId.toString(),
      kind: doc.kind,
      status: doc.status,
      title: doc.draftSnapshot?.title || "Untitled",
      publishedVersionId: doc.publishedVersionId ? doc.publishedVersionId.toString() : null,
      editingRevision: doc.editingRevision,
      updatedAt: doc.updatedAt.toISOString(),
    }));

    return pageResult(data, total, { page, limit });
  }

  async getActivityDetail(actorId: string, role: string, activityId: string, query?: GetOpenActivityQueryDto) {
    this.authService.preventImpersonation(actorId, query as any);
    const activity = await this.activityModel.findById(activityId);
    if (!activity) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
    }

    const classId = activity.classId.toString();
    const cls = await this.classesRepository.findById(classId);
    const isClassTeacher = cls && cls.teacherId === actorId;

    if (isClassTeacher) {
      // Teacher of this class has full detail access
    } else {
      await this.authService.verifyApprovedStudentOfClass(actorId, classId);
      if (activity.status !== "published") {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not published." });
      }
    }

    // If specific version requested or activity published
    let versionSnapshot = null;
    let versionId = null;
    if (query?.versionId) {
      const v = await this.versionModel.findById(query.versionId).lean();
      if (v) {
        versionSnapshot = v.snapshot;
        versionId = v._id.toString();
      }
    } else if (activity.publishedVersionId) {
      const v = await this.versionModel.findById(activity.publishedVersionId).lean();
      if (v) {
        versionSnapshot = v.snapshot;
        versionId = v._id.toString();
      }
    }

    const contentSource = versionSnapshot || activity.draftSnapshot || {};

    return {
      activityId: activity._id.toString(),
      classId,
      kind: activity.kind,
      status: activity.status,
      title: contentSource.title || "",
      instructions: contentSource.instructions || "",
      rubric: contentSource.rubric || [],
      methodPolicy: contentSource.methodPolicy || (activity.kind === "speaking" ? "audio" : "text"),
      opensAt: contentSource.opensAt ? contentSource.opensAt.toISOString() : null,
      deadline: contentSource.deadline ? contentSource.deadline.toISOString() : null,
      versionId,
      editingRevision: activity.editingRevision,
    };
  }

  // -------------------------------------------------------------------------
  // 2. Student Drafts & Working
  // -------------------------------------------------------------------------

  async createOrResumeDraft(actorId: string, role: string, activityId: string, dto: CreateOpenDraftDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const activity = await this.activityModel.findById(activityId);
    if (!activity) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
    }

    if (activity.status === "archived") {
      throw new BadRequestException({ code: "OPEN_ACTIVITY_ARCHIVED", message: "Activity is archived." });
    }

    if (activity.status !== "published" || !activity.publishedVersionId) {
      throw new BadRequestException({ code: "OPEN_NOT_YET_OPEN", message: "Activity is not published." });
    }

    const classId = activity.classId.toString();
    await this.authService.verifyApprovedStudentOfClass(actorId, classId);

    // Find or create Head
    let head = await this.headModel.findOne({ activityId: activity._id, userId: actorId });
    let draft = null;

    if (!head) {
      const slotId = new Types.ObjectId();
      const draftId = new Types.ObjectId();
      draft = await this.draftModel.create({
        _id: draftId,
        slotId,
        userId: actorId,
        classId: activity.classId,
        activityVersionId: activity.publishedVersionId,
        revision: 1,
        content: { text: "", audioAssetId: null, imageAssetIds: [] },
        policySnapshot: initialOpenPolicySnapshot(),
        savedAt: new Date(),
      });

      head = await this.headModel.create({
        _id: slotId,
        activityId: activity._id,
        classId: activity.classId,
        userId: actorId,
        pinnedVersionId: activity.publishedVersionId,
        headRevision: 1,
        draftId,
        nextSubmissionRevision: 1,
      });
    } else {
      draft = await this.draftModel.findById(head.draftId);
      if (!draft) {
        draft = await this.draftModel.create({
          slotId: head._id,
          userId: actorId,
          classId: activity.classId,
          activityVersionId: head.pinnedVersionId,
          revision: 1,
          content: { text: "", audioAssetId: null, imageAssetIds: [] },
          policySnapshot: initialOpenPolicySnapshot(),
          savedAt: new Date(),
        });
      }
    }

    return {
      slotId: head._id.toString(),
      draftId: draft._id.toString(),
      pinnedVersionId: head.pinnedVersionId.toString(),
      revision: draft.revision,
      content: draft.content,
    };
  }

  async getDraft(actorId: string, role: string, draftId: string) {
    const draft = await this.draftModel.findById(draftId);
    if (!draft) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
    }

    await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);

    return {
      draftId: draft._id.toString(),
      slotId: draft.slotId.toString(),
      classId: draft.classId.toString(),
      activityVersionId: draft.activityVersionId.toString(),
      revision: draft.revision,
      content: draft.content,
      savedAt: draft.savedAt.toISOString(),
    };
  }

  async updateDraft(actorId: string, role: string, draftId: string, dto: UpdateOpenDraftDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.assessmentTransaction(async session => {
      const normalizedText = (dto.content.text || "").normalize("NFC");
      if (Array.from(normalizedText).length > 5000) throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Text exceeds 5000 characters limit." });
      const draft = await this.sessionRead(this.draftModel.findById(draftId), session);
      if (!draft) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
      }

      await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);

      if (draft.revision !== dto.expectedRevision) {
        throw new ConflictException({
          code: "OPEN_REVISION_CONFLICT",
          message: "Revision conflict on draft.",
          currentRevision: draft.revision,
        });
      }

      const textMarks = dto.content.textMarks ?? (normalizedText === draft.content.text ? draft.content.textMarks : undefined);
      if (textMarks?.length && !validWritingMarks(normalizedText, textMarks)) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Invalid text formatting ranges." });
      }

      const draftHead = await this.sessionRead(this.headModel.findById(draft.slotId), session);
      if (draftHead?.activityId) {
        const parentActivity = await this.sessionRead(this.activityModel.findById(draftHead.activityId), session);
        if (parentActivity?.status === "archived") {
          throw new BadRequestException({
            code: "OPEN_ACTIVITY_ARCHIVED",
            message: "Cannot edit draft of archived activity.",
          });
        }
      }

      // Verify referenced assets if any (prevent cross-class/cross-owner association, and check deletionFence)
      if (dto.content.audioAssetId) {
        const asset = await this.sessionRead(this.assetModel.findById(dto.content.audioAssetId), session);
        if (!asset) {
          throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Audio asset not found." });
        }
        if (asset.deletionFence || asset.status !== "ready") {
          throw new ConflictException({
            code: "OPEN_STATE_CONFLICT",
            message: "Audio asset is locked for deletion or not ready.",
          });
        }
        this.authService.verifyAssetAssociation(actorId, draft.classId.toString(), asset);
      }

      if (dto.content.imageAssetIds && dto.content.imageAssetIds.length > 0) {
        for (const imgId of dto.content.imageAssetIds) {
          const asset = await this.sessionRead(this.assetModel.findById(imgId), session);
          if (!asset) {
            throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Image asset not found." });
          }
          if (asset.deletionFence || asset.status !== "ready") {
            throw new ConflictException({
              code: "OPEN_STATE_CONFLICT",
              message: "Image asset is locked for deletion or not ready.",
            });
          }
          this.authService.verifyAssetAssociation(actorId, draft.classId.toString(), asset);
        }
      }

      const oldAssetIds = [
        ...(draft.content.audioAssetId ? [draft.content.audioAssetId.toString()] : []),
        ...((draft.content.imageAssetIds || []).map((id: any) => id.toString())),
      ];
      const newAssetIds = [
        ...(dto.content.audioAssetId ? [dto.content.audioAssetId] : []),
        ...(dto.content.imageAssetIds || []),
      ];

      // Detach unlinked assets
      const removedIds = oldAssetIds.filter((id) => !newAssetIds.includes(id));
      for (const remId of removedIds) {
        const asset = await this.sessionRead(this.assetModel.findById(remId), session);
        if (asset) {
          asset.refs = (asset.refs || []).filter(
            (ref: any) => !(ref.kind === "draft" && ref.referenceId.toString() === draft._id.toString())
          );
          if (asset.refs.length === 0 && (asset.backupHolds || []).length === 0) {
            asset.orphanedAt = new Date();
          }
          asset.refRevision = (asset.refRevision || 1) + 1;
          if (typeof asset.save === "function") {
            await asset.save(session ? { session } : undefined);
          }
        }
      }

      // Attach newly added assets
      const addedIds = newAssetIds.filter((id) => !oldAssetIds.includes(id));
      for (const addId of addedIds) {
        const asset = await this.sessionRead(this.assetModel.findById(addId), session);
        if (asset) {
          const hasRef = (asset.refs || []).some(
            (ref: any) => ref.kind === "draft" && ref.referenceId.toString() === draft._id.toString()
          );
          if (!hasRef) {
            asset.refs = [...(asset.refs || []), { kind: "draft", referenceId: draft._id }];
          }
          asset.orphanedAt = null;
          asset.refRevision = (asset.refRevision || 1) + 1;
          if (typeof asset.save === "function") {
            await asset.save(session ? { session } : undefined);
          }
        }
      }

      draft.content = {
        text: normalizedText,
        ...(textMarks?.length ? { textMarks } : {}),
        audioAssetId: dto.content.audioAssetId ? new Types.ObjectId(dto.content.audioAssetId) : null,
        imageAssetIds: (dto.content.imageAssetIds || []).map((id) => new Types.ObjectId(id)),
      };
      draft.revision += 1;
      draft.savedAt = new Date();
      try {
        await draft.save(session ? { session } : undefined);
      } catch (err: any) {
        if (err.name === "VersionError") {
          const fresh = await this.sessionRead(this.draftModel.findById(draftId).lean(), session);
          throw new ConflictException({
            code: "OPEN_REVISION_CONFLICT",
            message: "Revision conflict on draft.",
            currentRevision: fresh?.revision ?? draft.revision,
          });
        }
        throw err;
      }

      return {
        draftId: draft._id.toString(),
        slotId: draft.slotId.toString(),
        classId: draft.classId.toString(),
        activityVersionId: draft.activityVersionId.toString(),
        revision: draft.revision,
        content: draft.content,
        savedAt: draft.savedAt.toISOString(),
      };
    });
  }

  async unlinkDraftAsset(actorId: string, role: string, draftId: string, assetId: string, dto: UnlinkDraftAssetDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const draft = await this.draftModel.findById(draftId);
    if (!draft) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
    await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);
    const result = await this.updateDraft(actorId, role, draftId, {
      expectedRevision: dto.expectedRevision,
      content: {
        text: draft.content.text,
        textMarks: draft.content.textMarks,
        audioAssetId: draft.content.audioAssetId?.toString() === assetId ? undefined : draft.content.audioAssetId?.toString(),
        imageAssetIds: (draft.content.imageAssetIds || []).map(String).filter((id: string) => id !== assetId),
      },
    });
    return { draftId: result.draftId, detachedAssetId: assetId, revision: result.revision };
  }

  async issueMediaIntent(actorId: string, role: string, draftId: string, dto: IssueMediaIntentDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const draft = await this.draftModel.findById(draftId);
    if (!draft) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
    }

    await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);

    if (draft.revision !== dto.expectedRevision) {
      throw new ConflictException({
        code: "OPEN_REVISION_CONFLICT",
        message: "Revision conflict on issue intent.",
        currentRevision: draft.revision,
      });
    }

    const head = await this.headModel.findById(draft.slotId);
    const activity = await this.activityModel.findById(head?.activityId || draft.activityId);
    if (activity && activity.status === "archived") {
      throw new BadRequestException({
        code: "OPEN_ACTIVITY_ARCHIVED",
        message: "Activity is archived. Cannot upload new media.",
      });
    }

    const policy = draft.policySnapshot || initialOpenPolicySnapshot();

    if (dto.purpose === "submission_audio") {
      if (dto.claimedBytes > policy.audioMaxBytes) {
        throw new HttpException({ code: "OPEN_FILE_TOO_LARGE", message: "Audio file exceeds 5MB limit." }, 413);
      }
      const audioMimes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "audio/mp4", "audio/x-m4a", "audio/webm"];
      const baseMime = (dto.claimedMime || "").split(";")[0].trim().toLowerCase();
      if (!audioMimes.includes(baseMime)) {
        throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: `Unsupported audio MIME type: ${dto.claimedMime}` }, 415);
      }
      if (draft.content.audioAssetId) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Draft already has an audio asset. Only 1 audio file allowed." });
      }
    } else {
      if (dto.claimedBytes > policy.imageMaxBytes) {
        throw new HttpException({ code: "OPEN_FILE_TOO_LARGE", message: "Image file exceeds 2MB limit." }, 413);
      }
      const imageMimes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
      const baseMime = (dto.claimedMime || "").split(";")[0].trim().toLowerCase();
      if (!imageMimes.includes(baseMime)) {
        throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: `Unsupported image MIME type: ${dto.claimedMime}` }, 415);
      }
      if ((draft.content.imageAssetIds || []).length >= (policy.maxImages || 3)) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Draft already reached max images limit of 3." });
      }
    }

    const currentUsage = await this.getTotalMediaUsageBytes();
    const datasetCap = policy.binaryBackup?.datasetMaxBytes || 52428800;
    if (currentUsage + dto.claimedBytes > datasetCap) {
      throw new HttpException({ code: "OPEN_QUOTA_EXCEEDED", message: "Media storage quota exceeded." }, 429);
    }
    const version = await this.versionModel.findById(draft.activityVersionId);
    const method = version?.snapshot?.methodPolicy;
    if (method && ((dto.purpose === "submission_audio" && method !== "audio") || (dto.purpose === "submission_image" && !["image", "text_image"].includes(method)))) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Media does not match assignment method." });
    }

    if (process.env.NODE_ENV !== "test") this.gateway.requireProviderConfiguration();
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || "fixture";
    const resourceType = dto.purpose === "submission_audio" ? "video" : "image";
    const publicId = `open_work/draft_${draft._id.toString()}_${dto.purpose}_${randomUUID().replaceAll("-", "")}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = this.gateway.signUploadParameters(publicId, timestamp, "authenticated");

    const intent = await this.intentModel.create({
      actor: actorId,
      draftId: draft._id,
      slotId: draft.slotId,
      activityVersionId: draft.activityVersionId,
      purpose: dto.purpose,
      reservedBytes: dto.claimedBytes,
      policySnapshot: policy,
      providerIdentity: {
        cloudName,
        publicId,
        resourceType,
        deliveryType: "authenticated",
      },
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      status: "reserved",
      revision: 1,
    });

    return {
      intentId: intent._id.toString(),
      providerPublicId: publicId,
      resourceType,
      deliveryType: "authenticated",
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
      apiKey: process.env.CLOUDINARY_API_KEY || (process.env.NODE_ENV === "test" ? "mock_api_key" : ""),
      signature,
      timestamp,
      expiresAt: intent.expiresAt.toISOString(),
    };
  }

  async confirmMediaIntent(actorId: string, role: string, intentId: string, dto: ConfirmMediaIntentDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const intent = await this.intentModel.findById(intentId);
    if (!intent) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Intent not found." });
    }

    if (intent.actor !== actorId) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Intent owned by another user." });
    }
    await this.getDraft(actorId, role, intent.draftId.toString());
    if (dto.providerPublicId !== intent.providerIdentity.publicId || dto.providerResourceType !== intent.providerIdentity.resourceType || dto.providerDeliveryType !== intent.providerIdentity.deliveryType) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Provider identity does not match the reserved intent." });
    }

    // Idempotency: if already confirmed, return existing ready asset
    if (intent.status === "confirmed" && intent.assetId) {
      const existingAsset = await this.assetModel.findById(intent.assetId);
      if (existingAsset?.status === "ready") {
        const currentDraft = await this.getDraft(actorId, role, intent.draftId.toString());
        return {
          assetId: existingAsset._id.toString(),
          status: "ready",
          metadata: existingAsset.metadata,
          revision: currentDraft.revision,
          savedAt: currentDraft.savedAt,
        };
      }
    }

    if (intent.expiresAt < new Date()) {
      intent.status = "expired";
      await intent.save();
      throw new BadRequestException({ code: "OPEN_INTENT_EXPIRED", message: "Upload intent has expired." });
    }

    // Public ID and resource type mismatch checks (prevent provider ID spoofing)
    if (dto.providerPublicId !== intent.providerIdentity.publicId) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Public ID does not match reserved intent." });
    }
    if (dto.providerResourceType !== intent.providerIdentity.resourceType) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Resource type does not match reserved intent." });
    }

    // Query trusted provider metadata
    const trusted = await this.gateway.fetchTrustedMetadata(
      intent.providerIdentity.publicId,
      intent.providerIdentity.resourceType
    );

    const policy = intent.policySnapshot || initialOpenPolicySnapshot();
    if ((intent.purpose === "submission_audio") !== (trusted.kind === "audio")) {
      throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Stored media kind does not match the upload purpose." });
    }

    // Verify format allowlist
    if (trusted.kind === "audio") {
      const normalizedAudioFormat = trusted.format === "mka" && trusted.codec === "opus" ? "webm" : trusted.format;
      if (!policy.audioFormats.includes(normalizedAudioFormat)) {
        throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: `Unsupported audio format: ${trusted.format}` }, 415);
      }
      if (!policy.audioVariants.some((variant: { format: string; codecs: string[] }) => variant.format === normalizedAudioFormat && variant.codecs.includes(trusted.codec || ""))) {
        throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: "Unsupported audio codec." }, 415);
      }
      if (trusted.bytes > policy.audioMaxBytes) {
        throw new HttpException({ code: "OPEN_FILE_TOO_LARGE", message: "Audio file exceeds 5MB limit." }, 413);
      }
      if (!trusted.durationSeconds || trusted.durationSeconds <= 0 || trusted.durationSeconds > policy.audioMaxDurationSeconds) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: `Audio duration must be > 0 and <= ${policy.audioMaxDurationSeconds} seconds.` });
      }
      if (trusted.width || trusted.height) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Audio resource unexpectedly contains video track." });
      }
    } else {
      const normalizedImgFormat = trusted.format === "jpg" ? "jpeg" : trusted.format;
      if (!policy.imageFormats.includes(normalizedImgFormat) && !policy.imageFormats.includes(trusted.format)) {
        throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: `Unsupported image format: ${trusted.format}` }, 415);
      }
      if (trusted.bytes > policy.imageMaxBytes) {
        throw new HttpException({ code: "OPEN_FILE_TOO_LARGE", message: "Image file exceeds 2MB limit." }, 413);
      }
      if (!trusted.width || !trusted.height || trusted.width > policy.imageMaxWidth || trusted.height > policy.imageMaxHeight || trusted.width * trusted.height > policy.imageMaxPixels) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Image dimensions exceed policy limits." });
      }
    }

    return this.assessmentTransaction(async session => {
      const freshIntent = await this.sessionRead(this.intentModel.findById(intentId), session);
      if (!freshIntent) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Intent not found." });
      if (freshIntent.status !== "confirmed" && (freshIntent.status !== "reserved" || freshIntent.expiresAt <= new Date())) {
        throw new BadRequestException({ code: "OPEN_INTENT_EXPIRED", message: "Upload intent is no longer valid. Start a new upload." });
      }
      const draft = await this.sessionRead(this.draftModel.findById(intent.draftId), session);
      if (!draft) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
      await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);
      const activityVersion = await this.sessionRead(this.versionModel.findById(draft.activityVersionId), session);
      const method = activityVersion?.snapshot?.methodPolicy;
      if (method && ((intent.purpose === "submission_audio" && method !== "audio") || (intent.purpose === "submission_image" && !["image", "text_image"].includes(method)))) {
        throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Media does not match assignment method." });
      }
      const head = await this.sessionRead(this.headModel.findById(draft.slotId), session);
      const activity = await this.sessionRead(this.activityModel.findById(head?.activityId), session);
      if (activity?.status === "archived") throw new BadRequestException({ code: "OPEN_ACTIVITY_ARCHIVED", message: "Activity archived." });
      if (freshIntent.status === "confirmed") {
        const existing = await this.sessionRead(this.assetModel.findById(freshIntent.assetId), session);
        return { assetId: existing._id.toString(), status: "ready", metadata: existing.metadata, revision: draft.revision, savedAt: draft.savedAt.toISOString() };
      }
      if (intent.purpose === "submission_audio" && draft.content.audioAssetId) throw new ConflictException({ code: "OPEN_STATE_CONFLICT", message: "Audio already attached." });
      if (intent.purpose === "submission_image" && (draft.content.imageAssetIds || []).length >= policy.maxImages) throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Image count limit reached." });
      const data = { _id: new Types.ObjectId(), ownerUserId: actorId, classId: draft.classId, purpose: intent.purpose,
        providerIdentity: intent.providerIdentity, metadata: trusted, status: "ready", refs: [{ kind: "draft", referenceId: draft._id }] };
      const asset = session ? (await this.assetModel.create([data], { session }))[0] : await this.assetModel.create(data);
      if (intent.purpose === "submission_audio") draft.content.audioAssetId = asset._id;
      else draft.content.imageAssetIds = [...(draft.content.imageAssetIds || []), asset._id];
      draft.revision += 1; draft.savedAt = new Date();
      await draft.save(session ? { session } : undefined);
      freshIntent.status = "confirmed"; freshIntent.assetId = asset._id;
      await freshIntent.save(session ? { session } : undefined);
      return { assetId: asset._id.toString(), status: "ready", metadata: asset.metadata, revision: draft.revision, savedAt: draft.savedAt.toISOString() };
    });
  }

  async submitDraft(actorId: string, role: string, draftId: string, dto: SubmitOpenDraftDto, nowOverride?: Date) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.operationTransaction(async session => {
      const draft = await this.sessionRead(this.draftModel.findById(draftId), session);
      if (!draft) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Draft not found." });
      }

      await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, draft);
      await this.authService.verifyApprovedStudentOfClass(actorId, draft.classId.toString());

      const fingerprint = operationFingerprint(actorId, "submit_draft", draftId, {
        expectedRevision: dto.expectedRevision,
        operationKey: dto.operationKey,
      });

      if (dto.operationKey && this.receiptModel) {
        const existingReceipt = await this.sessionRead(this.receiptModel.findOne({
          actor: actorId,
          operation: "submit_draft",
          resource: draft._id,
          key: dto.operationKey,
        }).lean(), session);

        if (existingReceipt) {
          if (existingReceipt.fingerprint !== fingerprint) {
            throw new ConflictException({
              code: "OPERATION_KEY_CONFLICT",
              message: "Operation key was already used with a different payload.",
            });
          }
          const committedAtIso =
            existingReceipt.receipt.committedAt instanceof Date
              ? existingReceipt.receipt.committedAt.toISOString()
              : new Date(existingReceipt.receipt.committedAt).toISOString();

          return {
            submissionId: existingReceipt.receipt.resourceId.toString(),
            submissionRevision: existingReceipt.receipt.revision,
            submittedAt: committedAtIso,
            receipt: {
              resourceId: existingReceipt.receipt.resourceId.toString(),
              revision: existingReceipt.receipt.revision,
              committedAt: committedAtIso,
              xpDelta: existingReceipt.receipt.xpDelta,
              status: existingReceipt.receipt.status,
            },
            activityRecorded: true,
            xpDelta: existingReceipt.receipt.xpDelta,
          };
        }
      }

      if (draft.revision !== dto.expectedRevision) {
        throw new ConflictException({
          code: "OPEN_REVISION_CONFLICT",
          message: "Revision conflict on submit.",
          currentRevision: draft.revision,
        });
      }

      const version = await this.sessionRead(this.versionModel.findById(draft.activityVersionId), session);
      if (!version || !version.snapshot) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Version snapshot not found." });
      }

      const head = await this.sessionRead(this.headModel.findById(draft.slotId), session);
      if (!head) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission slot head not found." });
      }

      const parentActivity = await this.sessionRead(this.activityModel.findById(head.activityId || draft.activityId), session);
      if (!parentActivity) {
        throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Activity not found." });
      }

      if (parentActivity.status === "archived") {
        throw new BadRequestException({
          code: "OPEN_ACTIVITY_ARCHIVED",
          message: "Activity is archived. Cannot submit.",
        });
      }

      if (head.currentSubmissionId && !head.reopenPermit) {
        throw new ConflictException({
          code: "OPEN_REOPEN_REQUIRED",
          message: "A submission already exists for this activity. A teacher must reopen it before resubmitting.",
        });
      }

      const now = nowOverride || new Date();
      if (version.snapshot.opensAt && now < new Date(version.snapshot.opensAt)) {
        throw new BadRequestException({
          code: "OPEN_NOT_YET_OPEN",
          message: "Submission window is not yet open.",
        });
      }
      if (version.snapshot.deadline && now >= new Date(version.snapshot.deadline)) {
        throw new BadRequestException({
          code: "OPEN_DEADLINE_PASSED",
          message: "Submission deadline has passed.",
        });
      }

      // Validate content against activity methodPolicy
      const methodPolicy = version.snapshot.methodPolicy;
      const hasText = Boolean(draft.content.text && draft.content.text.trim().length > 0);
      const hasAudio = Boolean(draft.content.audioAssetId);
      const imageCount = (draft.content.imageAssetIds || []).length;
      const hasImages = imageCount > 0;

      if (version.snapshot.kind === "speaking" || methodPolicy === "audio") {
        if (hasText || hasImages) {
          throw new BadRequestException({
            code: "OPEN_CONTENT_INVALID",
            message: "Speaking activity accepts audio only. Remove text or images before submitting.",
          });
        }
        if (!hasAudio) {
          throw new BadRequestException({
            code: "OPEN_CONTENT_INVALID",
            message: "Speaking activity requires an audio recording.",
          });
        }
      } else {
        if (hasAudio) {
          throw new BadRequestException({
            code: "OPEN_CONTENT_INVALID",
            message: "Writing activity cannot include audio.",
          });
        }
        if (methodPolicy === "text") {
          if (!hasText) {
            throw new BadRequestException({
              code: "OPEN_CONTENT_INVALID",
              message: "Writing activity with text policy requires text content.",
            });
          }
          if (hasImages) {
            throw new BadRequestException({
              code: "OPEN_CONTENT_INVALID",
              message: "Writing activity with text policy cannot include images.",
            });
          }
        } else if (methodPolicy === "image") {
          if (!hasImages) {
            throw new BadRequestException({
              code: "OPEN_CONTENT_INVALID",
              message: "Writing activity with image policy requires at least one image.",
            });
          }
          if (hasText) {
            throw new BadRequestException({
              code: "OPEN_CONTENT_INVALID",
              message: "Writing activity with image policy cannot include text.",
            });
          }
        } else if (methodPolicy === "text_image") {
          if (!hasText && !hasImages) {
            throw new BadRequestException({
              code: "OPEN_CONTENT_INVALID",
              message: "Writing activity requires either text or at least one image.",
            });
          }
        }
      }

      // Build media snapshots and check deletionFence & status
      const mediaSnapshots: any[] = [];
      const submittedAssets: any[] = [];
      if (draft.content.audioAssetId) {
        const asset = await this.sessionRead(this.assetModel.findById(draft.content.audioAssetId), session);
        if (!asset) {
          throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Audio asset not found." });
        }
        if (asset.deletionFence || asset.status !== "ready") {
          throw new ConflictException({
            code: "OPEN_STATE_CONFLICT",
            message: "Audio asset is locked for deletion or not ready.",
          });
        }
        this.authService.verifyAssetAssociation(actorId, draft.classId.toString(), asset);
        if (asset.metadata) {
          const metadata = typeof (asset.metadata as any).toObject === "function" ? (asset.metadata as any).toObject() : { ...asset.metadata };
          // Confirm already verified the original WebM DocType and Opus codec.
          // Pin its semantic container in the submission; the ready asset keeps
          // Cloudinary's exact MKA classification for authenticated download.
          if (metadata.format === "mka" && metadata.codec === "opus") metadata.format = "webm";
          mediaSnapshots.push({ assetId: asset._id, ownerUserId: actorId, metadata });
          submittedAssets.push(asset);
        }
      }
      for (const imgId of draft.content.imageAssetIds || []) {
        const asset = await this.sessionRead(this.assetModel.findById(imgId), session);
        if (!asset) {
          throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Image asset not found." });
        }
        if (asset.deletionFence || asset.status !== "ready") {
          throw new ConflictException({
            code: "OPEN_STATE_CONFLICT",
            message: "Image asset is locked for deletion or not ready.",
          });
        }
        this.authService.verifyAssetAssociation(actorId, draft.classId.toString(), asset);
        if (asset.metadata) {
          const metadata = typeof (asset.metadata as any).toObject === "function" ? (asset.metadata as any).toObject() : { ...asset.metadata };
          if (metadata.format === "jpg") metadata.format = "jpeg";
          mediaSnapshots.push({ assetId: asset._id, ownerUserId: actorId, metadata });
          submittedAssets.push(asset);
        }
      }

      const submissionRevision = head.reopenPermit?.submissionRevision ?? head.nextSubmissionRevision;

      // Check reward eligibility (D08: First valid submission of this activity by this student gets 10 XP; resubmissions/retry get 0)
      let xpDelta = 0;
      const existingReward = await this.sessionRead(this.rewardModel.findOne({
        activityId: parentActivity._id,
        userId: actorId,
      }), session);
      if (!existingReward) {
        xpDelta = 10;
      }

      const vietnamLocalDate = toVietnamLocalDate(now);

      let submission: any;
      if (session) {
        const membership = await this.membershipsRepository.lockApprovedForSubmit(actorId, draft.classId.toString(), session);
        if (!membership) throw new ForbiddenException({ code: "FORBIDDEN_CLASS_ACCESS", message: "Approved membership required." });
        // Serialize submission with archive/publication rather than relying on a snapshot read.
        parentActivity.editingRevision += 1;
        await parentActivity.save({ session });
      }
      // Write the draft fence in this transaction so concurrent saves cannot commit stale content.
      draft.revision += 1;
      await draft.save(session ? { session } : undefined);

        // 1. Create submission
        const submissionData = {
          slotId: draft.slotId,
          activityId: parentActivity._id,
          classId: draft.classId,
          userId: actorId,
          activityVersionId: draft.activityVersionId,
          submissionRevision,
          versionSnapshot: version.snapshot,
          content: draft.content,
          mediaSnapshots,
          submittedAt: now,
        };

        if (session) {
          const subDocs = await this.submissionModel.create([submissionData], { session });
          submission = Array.isArray(subDocs) ? subDocs[0] : subDocs;
        } else {
          const createdSub = await this.submissionModel.create(submissionData);
          submission = Array.isArray(createdSub) ? createdSub[0] : createdSub;
        }

        // 2. Link assets permanently
        for (const asset of submittedAssets) {
          const hasSubRef = (asset.refs || []).some(
            (ref: any) => ref.kind === "submission" && ref.referenceId.toString() === submission._id.toString()
          );
          if (!hasSubRef) {
            asset.refs = [...(asset.refs || []), { kind: "submission", referenceId: submission._id }];
          }
          asset.orphanedAt = null;
          asset.refRevision = (asset.refRevision || 1) + 1;
          if (typeof asset.save === "function") {
            await asset.save(session ? { session } : undefined);
          }
        }

        // 3. Update Head
        head.currentSubmissionId = submission._id;
        head.nextSubmissionRevision = Math.max(head.nextSubmissionRevision || 1, submissionRevision + 1);
        head.reopenPermit = null;
        head.headRevision = (head.headRevision || 0) + 1;
        if (typeof head.save === "function") {
          await head.save(session ? { session } : undefined);
        }

        // 4. Record Daily Activity for Streak immediately
        if (this.streakService) {
          await this.streakService.recordDailyActivity(actorId, now, session);
        } else if (this.dailyActivitiesRepo) {
          await this.dailyActivitiesRepo.recordActivity(actorId, vietnamLocalDate, now, session);
        } else if (this.connection && typeof this.connection.collection === "function") {
          await this.connection.collection("dailyActivities").updateOne(
            { userId: actorId, localDate: vietnamLocalDate },
            { $setOnInsert: { userId: actorId, localDate: vietnamLocalDate, firstCompletedAt: now } },
            { upsert: true, session }
          );
        }

        // 5. Record V3 Reward if eligible
        if (xpDelta === 10 && this.rewardModel) {
          const rewardData = {
            activityId: parentActivity._id,
            userId: actorId,
            submissionId: submission._id,
            source: "open_submission_completion",
            amount: 10,
            localDate: vietnamLocalDate,
          };
          if (session) {
            await this.rewardModel.create([rewardData], { session });
          } else {
            await this.rewardModel.create(rewardData);
          }
        }

        // 6. Record Operation Receipt for idempotency
        if (this.receiptModel && dto.operationKey) {
          const receiptData = {
            actor: actorId,
            operation: "submit_draft",
            resource: draft._id,
            key: dto.operationKey,
            fingerprint,
            receipt: {
              resourceId: submission._id,
              revision: submissionRevision,
              committedAt: now,
              xpDelta,
              status: "submitted",
            },
          };
          if (session) {
            await this.receiptModel.create([receiptData], { session });
          } else {
            await this.receiptModel.create(receiptData);
          }
        }
      const submittedAtIso =
        submission.submittedAt instanceof Date
          ? submission.submittedAt.toISOString()
          : new Date(submission.submittedAt).toISOString();

      return {
        submissionId: submission._id.toString(),
        submissionRevision,
        submittedAt: submittedAtIso,
        receipt: {
          resourceId: submission._id.toString(),
          revision: submissionRevision,
          committedAt: submittedAtIso,
          xpDelta,
          status: "submitted",
        },
        activityRecorded: true,
        xpDelta,
      };
    });
  }

  // -------------------------------------------------------------------------
  // 3. Submissions & Teacher Queue & Assessments
  // -------------------------------------------------------------------------

  async reopenSubmission(actorId: string, submissionId: string, dto: ReopenSubmissionDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const submission = await this.submissionModel.findById(submissionId);
    if (!submission) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
    }

    await this.authService.verifyTeacherOfClass(actorId, submission.classId.toString());

    const head = await this.headModel.findById(submission.slotId);
    if (!head) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Slot head not found." });
    }

    if (head.headRevision !== dto.expectedSlotRevision) {
      throw new ConflictException({
        code: "OPEN_REVISION_CONFLICT",
        message: "Slot head revision conflict.",
        currentRevision: head.headRevision,
      });
    }

    head.reopenPermit = {
      submissionRevision: head.nextSubmissionRevision,
      openedBy: actorId,
      openedAt: new Date(),
    };
    head.headRevision += 1;
    await head.save();

    return {
      slotId: head._id.toString(),
      slotRevision: head.headRevision,
      reopenPermit: head.reopenPermit,
      currentSubmittedRevision: submission.submissionRevision,
    };
  }

  async listMySubmissions(actorId: string, query: ListMySubmissionsQueryDto) {
    this.authService.preventImpersonation(actorId, query as any);
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { userId: actorId };
    if (query.kind) filter["versionSnapshot.kind"] = query.kind;
    const [docs, total] = await Promise.all([
      this.submissionModel.find(filter).sort({ submittedAt: -1, _id: -1 }).skip(skip).limit(limit)
        .select("classId activityId submissionRevision submittedAt versionSnapshot.title versionSnapshot.kind").lean(),
      this.submissionModel.countDocuments(filter),
    ]);

    if (!docs.length) return pageResult([], total, { page, limit });

    const [memberships, published] = await Promise.all([
      this.membershipsRepository.findByUserId(actorId),
      this.assessmentModel.find({ submissionId: { $in: docs.map(doc => doc._id) }, status: "published" })
        .sort({ assessmentRevision: -1 }).select("submissionId displayTotal").lean(),
    ]);
    const approved = new Set(memberships.filter(member => member.status === "approved").map(member => member.classId.toString()));
    const grades = new Map<string, string | null>();
    for (const assessment of published) {
      const id = assessment.submissionId.toString();
      if (!grades.has(id)) grades.set(id, assessment.displayTotal ?? null);
    }

    const data = docs.map((doc: any) => ({
      submissionId: doc._id.toString(),
      classId: doc.classId.toString(),
      activityId: doc.activityId.toString(),
      submissionRevision: doc.submissionRevision,
      submittedAt: doc.submittedAt.toISOString(),
      title: approved.has(doc.classId.toString()) ? (doc.versionSnapshot?.title ?? null) : null,
      kind: doc.versionSnapshot?.kind ?? null,
      graded: grades.has(doc._id.toString()),
      displayTotal: grades.get(doc._id.toString()) ?? null,
    }));

    return pageResult(data, total, { page, limit });
  }

  async getSubmission(actorId: string, role: string, submissionId: string) {
    const submission = await this.submissionModel.findById(submissionId);
    if (!submission) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
    }

    const { isOwner, isTeacher } = await this.authService.verifySubmissionAccess(
      { clerkUserId: actorId, role },
      submission
    );

    // Find the latest assessment for this submission
    const assessment = await this.assessmentModel
      .findOne({ submissionId: submission._id, ...(isTeacher ? {} : { status: "published" }) })
      .sort({ assessmentRevision: -1 })
      .lean();

    const publishedAssessment = assessment?.status === "published" ? this.assessmentResponse(assessment) : null;

    return {
      submissionId: submission._id.toString(),
      slotId: submission.slotId.toString(),
      classId: submission.classId.toString(),
      submissionRevision: submission.submissionRevision,
      content: submission.content,
      submittedAt: submission.submittedAt.toISOString(),
      publishedAssessment,
      versionSnapshot: await this.submissionSnapshotForActor(actorId, isOwner, submission),
      activityId: submission.activityId.toString(),
      mediaSnapshots: (submission.mediaSnapshots || []).map((media: any) => ({ assetId: media.assetId.toString(), metadata: media.metadata })),
      ...(isTeacher ? {
        submissionHeadRevision: (await this.headModel.findById(submission.slotId))?.headRevision,
        assessment: assessment ? this.assessmentResponse(assessment) : null,
      } : {}),
    };
  }

  private async submissionSnapshotForActor(actorId: string, isOwner: boolean, submission: any) {
    if (!isOwner) return submission.versionSnapshot;
    const membership = await this.membershipsRepository.find(actorId, submission.classId.toString());
    if (membership?.status === "approved") return submission.versionSnapshot;
    const snapshot = submission.versionSnapshot;
    // Own history after leaving retains the pinned rubric and own work, without class resources.
    return { kind: snapshot.kind, methodPolicy: snapshot.methodPolicy, rubric: snapshot.rubric };
  }

  async getSubmissionHistory(actorId: string, role: string, submissionId: string) {
    const submission = await this.submissionModel.findById(submissionId);
    if (!submission) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
    }

    const { isOwner, isTeacher } = await this.authService.verifySubmissionAccess(
      { clerkUserId: actorId, role },
      submission
    );

    // Find all submission revisions for this slot
    const submissions = await this.submissionModel
      .find({ slotId: submission.slotId })
      .sort({ submissionRevision: 1 })
      .lean();

    const data = await Promise.all(
      submissions.map(async (sub: any) => {
        const published = await this.assessmentModel.find({ submissionId: sub._id, status: "published" }).sort({ assessmentRevision: -1 }).lean();
        const assessment = published[0];

        return {
          submissionId: sub._id.toString(),
          submissionRevision: sub.submissionRevision,
          submittedAt: sub.submittedAt.toISOString(),
          publishedAssessments: published.map((a: any) => this.assessmentResponse(a)),
          publishedAssessment: assessment
            ? {
                assessmentId: assessment._id.toString(),
                assessmentRevision: assessment.assessmentRevision,
                displayTotal: assessment.displayTotal,
                overallFeedback: assessment.overallFeedback,
                publishedAt: assessment.publishedAt?.toISOString(),
              }
            : null,
        };
      })
    );

    return data;
  }

  async getTeacherQueue(actorId: string, classId: string, query: TeacherQueueQueryDto) {
    this.authService.preventImpersonation(actorId, query as any);
    await this.authService.verifyTeacherOfClass(actorId, classId);

    const filter: Record<string, unknown> = { classId: new Types.ObjectId(classId) };
    if (query.activityId) filter.activityId = new Types.ObjectId(query.activityId);

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [submissions, total] = await Promise.all([
      this.submissionModel.find(filter).sort({ submittedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.submissionModel.countDocuments(filter),
    ]);

    // Lookup users by clerkUserId to get displayName and MongoDB _id (internal ref)
    const clerkUserIds = [...new Set(submissions.map((s: any) => s.userId))];
    const users = await Promise.all(clerkUserIds.map((id) => this.usersRepository.findByClerkId(id)));
    const userMap = new Map<string, { _id: any; displayName: string }>();
    for (const u of users) {
      if (u) userMap.set(u.clerkUserId, { _id: u._id, displayName: u.displayName || "Học sinh" });
    }

    const data = await Promise.all(
      submissions.map(async (sub: any) => {
        const assessment = await this.assessmentModel
          .findOne({ submissionId: sub._id })
          .sort({ assessmentRevision: -1 })
          .select("status")
          .lean();

        const user = userMap.get(sub.userId);
        return {
          submissionId: sub._id.toString(),
          studentInternalRef: user?._id ? user._id.toString() : "0".repeat(24),
          displayName: user?.displayName || "Học sinh",
          activityId: sub.activityId.toString(),
          submissionRevision: sub.submissionRevision,
          submittedAt: sub.submittedAt.toISOString(),
          status: assessment?.status === "published" ? "assessed" : "unassessed",
        };
      })
    );

    return pageResult(data, total, { page, limit });
  }

  private assessmentResponse(a: any) {
    return {
      assessmentId: a._id.toString(), assessmentRevision: a.assessmentRevision,
      revision: (a.__v || 0) + 1, criterionScores: a.criterionScores,
      totalRaw: a.totalRaw, displayTotal: a.displayTotal, overallFeedback: a.overallFeedback,
      status: a.status, regradeReason: a.regradeReason || null,
      createdAt: a.createdAt?.toISOString(), publishedAt: a.publishedAt?.toISOString() || null,
    };
  }

  private async operationTransaction<T>(work: (session?: any) => Promise<T>): Promise<T> {
    try { return await this.assessmentTransaction(work); }
    catch (err: any) {
      // A concurrent identical key may commit while this transaction loses OCC/unique CAS.
      // Resolve from fresh state once; changed payload/stale writes still fail validation.
      if (err instanceof ConflictException && err.getResponse() && (err.getResponse() as any).code === "OPEN_REVISION_CONFLICT") {
        return this.assessmentTransaction(work);
      }
      throw err;
    }
  }

  private async assessmentTransaction<T>(work: (session?: any) => Promise<T>): Promise<T> {
    try {
      if (!this.connection) return await work();
      const session = await this.connection.startSession();
      try { return await session.withTransaction(() => work(session)); }
      finally { await session.endSession(); }
    } catch (err: any) {
      if (err.name === "VersionError" || err.code === 11000) {
        throw new ConflictException({ code: "OPEN_REVISION_CONFLICT", message: "Resource changed. Reload before saving." });
      }
      throw err;
    }
  }

  private async sessionRead(query: any, session?: any) {
    return session && typeof query.session === "function" ? query.session(session) : query;
  }

  async createAssessment(actorId: string, submissionId: string, dto: CreateOpenAssessmentDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.assessmentTransaction(async session => {
      const submission = await this.sessionRead(this.submissionModel.findById(submissionId), session);
      if (!submission) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
      await this.authService.verifyTeacherOfClass(actorId, submission.classId.toString());
      const fingerprint = operationFingerprint(actorId, "create_assessment", submissionId, JSON.parse(JSON.stringify(dto)));
      const receiptFilter = { actor: actorId, operation: "create_assessment", resource: submission._id, key: dto.operationKey };
      const prior = await this.sessionRead(this.receiptModel.findOne(receiptFilter), session);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation payload changed." });
        return this.assessmentResponse(await this.sessionRead(this.assessmentModel.findById(prior.receipt.resourceId), session));
      }
      const head = await this.sessionRead(this.headModel.findById(submission.slotId), session);
      if (!head || head.headRevision !== dto.expectedSubmissionHeadRevision) throw new ConflictException({ code: "OPEN_REVISION_CONFLICT", message: "Submission head changed." });
      const previous = await this.sessionRead(this.assessmentModel.findOne({ submissionId: submission._id }).sort({ assessmentRevision: -1 }), session);
      if (previous?.status === "draft") throw new ConflictException({ code: "OPEN_STATE_CONFLICT", message: "Edit the existing assessment draft." });
      if (previous && !dto.regradeReason?.trim()) throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "A regrade reason is required." });
      const rubric = submission.versionSnapshot?.rubric || [];
      const score = scoreOpenRubric(rubric, dto.criterionScores);
      const data = { submissionId: submission._id, assessmentRevision: (previous?.assessmentRevision || 0) + 1,
        teacherUserId: actorId, rubricSnapshot: rubric, rubricChecksum: snapshotChecksum(rubric),
        criterionScores: dto.criterionScores, ...score, formulaVersion: "weighted-normalized-100-v1",
        overallFeedback: dto.overallFeedback, regradeReason: dto.regradeReason?.trim() || null, status: "draft" };
      const assessment = session ? (await this.assessmentModel.create([data], { session }))[0] : await this.assessmentModel.create(data);
      head.headRevision += 1;
      await head.save(session ? { session } : undefined);
      const receipt = { ...receiptFilter, fingerprint, receipt: { resourceId: assessment._id, revision: assessment.assessmentRevision, committedAt: new Date(), xpDelta: 0, status: "draft" } };
      if (session) await this.receiptModel.create([receipt], { session }); else await this.receiptModel.create(receipt);
      return this.assessmentResponse(assessment);
    });
  }

  async updateAssessment(actorId: string, assessmentId: string, dto: UpdateOpenAssessmentDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    return this.assessmentTransaction(async session => {
      const assessment = await this.sessionRead(this.assessmentModel.findById(assessmentId), session);
      if (!assessment) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Assessment not found." });
      const submission = await this.sessionRead(this.submissionModel.findById(assessment.submissionId), session);
      if (!submission) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
      await this.authService.verifyTeacherOfClass(actorId, submission.classId.toString());
      if (assessment.status === "published") throw new ConflictException({ code: "OPEN_STATE_CONFLICT", message: "Published assessments are immutable. Create a regrade draft." });
      if ((assessment.__v || 0) + 1 !== dto.expectedRevision) throw new ConflictException({ code: "OPEN_REVISION_CONFLICT", message: "Assessment changed." });
      const score = scoreOpenRubric(assessment.rubricSnapshot, dto.criterionScores);
      assessment.criterionScores = dto.criterionScores;
      if (dto.overallFeedback !== undefined) assessment.overallFeedback = dto.overallFeedback;
      assessment.totalRaw = score.totalRaw; assessment.displayTotal = score.displayTotal;
      await assessment.save(session ? { session } : undefined);
      return this.assessmentResponse(assessment);
    });
  }

  async publishAssessment(actorId: string, assessmentId: string, dto: PublishOpenAssessmentDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    let target: { classId: string; targetUserKey: string } | undefined;
    const published = await this.assessmentTransaction(async session => {
      const assessment = await this.sessionRead(this.assessmentModel.findById(assessmentId), session);
      if (!assessment) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Assessment not found." });
      const submission = await this.sessionRead(this.submissionModel.findById(assessment.submissionId), session);
      if (!submission) throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Submission not found." });
      await this.authService.verifyTeacherOfClass(actorId, submission.classId.toString());
      target = { classId: String(submission.classId), targetUserKey: submission.userId };
      const receiptFilter = { actor: actorId, operation: "publish_assessment", resource: assessment._id, key: dto.operationKey };
      const fingerprint = operationFingerprint(actorId, "publish_assessment", assessmentId, JSON.parse(JSON.stringify(dto)));
      const prior = await this.sessionRead(this.receiptModel.findOne(receiptFilter), session);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation payload changed." });
        return this.assessmentResponse(assessment);
      }
      if (assessment.status !== "draft") throw new ConflictException({ code: "OPEN_STATE_CONFLICT", message: "Assessment is already published." });
      if ((assessment.__v || 0) + 1 !== dto.expectedRevision) throw new ConflictException({ code: "OPEN_REVISION_CONFLICT", message: "Assessment changed." });
      const score = scoreOpenRubric(assessment.rubricSnapshot, assessment.criterionScores, true);
      if (!assessment.overallFeedback?.trim()) throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Overall feedback is required for publication." });
      assessment.totalRaw = score.totalRaw; assessment.displayTotal = score.displayTotal;
      assessment.status = "published"; assessment.publishedAt = new Date();
      await assessment.save(session ? { session } : undefined);
      const head = await this.sessionRead(this.headModel.findById(submission.slotId), session);
      if (head && head.currentSubmissionId?.toString() === submission._id.toString()) {
        head.currentPublishedAssessmentId = assessment._id; head.headRevision += 1;
        await head.save(session ? { session } : undefined);
      }
      const receipt = { ...receiptFilter, fingerprint, receipt: { resourceId: assessment._id, revision: assessment.assessmentRevision, committedAt: assessment.publishedAt, xpDelta: 0, status: "published" } };
      if (session) await this.receiptModel.create([receipt], { session }); else await this.receiptModel.create(receipt);
      return this.assessmentResponse(assessment);
    });
    if (target) await this.notifications?.emit({
      ...target, eventKey: `learning.assessment:${assessmentId}`, type: "LEARNING", actionUrl: "/classes?tab=history",
      title: "Đã có kết quả bài nộp", message: "Mở mục Bài đã nộp để xem kết quả và phản hồi của giáo viên.",
      titleEn: "Submission feedback is available", messageEn: "Open your submissions to review the result and feedback.",
    });
    return published;
  }

  // -------------------------------------------------------------------------
  // 4. Asset Grants & Streaming
  // -------------------------------------------------------------------------

  private async verifyMediaReference(actorId: string, role: string, asset: any, kind: "draft" | "submission", referenceId: string) {
    const reference = await (kind === "draft" ? this.draftModel : this.submissionModel).findById(referenceId);
    const missing = () => new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Asset reference not found." });
    if (!reference || asset.status !== "ready" || asset.deletionFence) throw missing();
    if (kind === "draft") {
      await this.authService.verifyDraftAccess({ clerkUserId: actorId, role }, reference);
    } else {
      const user = await this.usersRepository.findByClerkId(actorId);
      if (!user || user.status !== "active") throw missing();
      await this.authService.verifySubmissionAccess({ clerkUserId: actorId, role: user?.role || "student" }, reference);
    }
    const inContent = reference.content?.audioAssetId?.toString() === asset._id.toString() ||
      (reference.content?.imageAssetIds || []).some((id: any) => id.toString() === asset._id.toString());
    const hasRef = (asset.refs || []).some((ref: any) => ref.kind === kind && ref.referenceId?.toString() === referenceId);
    if (!inContent || !hasRef || asset.ownerUserId !== reference.userId || asset.classId?.toString() !== reference.classId?.toString()) throw missing();
  }

  async issueMediaGrant(actorId: string, role: string, assetId: string, dto: IssueMediaGrantDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const asset = await this.assetModel.findById(assetId);
    if (!asset) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Asset not found." });
    }

    await this.verifyMediaReference(actorId, role, asset, dto.referenceKind, dto.referenceId);

    const { opaqueTicket, expiresAt } = this.gateway.issueGrant({
      assetId: asset._id.toString(),
      actorId,
      role,
      classId: asset.classId.toString(),
      referenceKind: dto.referenceKind,
      referenceId: dto.referenceId,
      durationSeconds: 60,
    });

    return {
      opaqueTicket,
      expiresAt: expiresAt.toISOString(),
      gatewayRoute: `/api/v1/open-submission-assets/${assetId}/stream?grantTicket=${opaqueTicket}`,
      durationSeconds: asset.metadata?.durationSeconds || null,
    };
  }

  async renewMediaGrant(actorId: string, role: string, assetId: string, dto: RenewMediaGrantDto) {
    this.authService.preventImpersonation(actorId, dto as any);
    const asset = await this.assetModel.findById(assetId);
    if (!asset) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Asset not found." });
    }

    await this.verifyMediaReference(actorId, role, asset, dto.referenceKind, dto.referenceId);

    const { opaqueTicket, expiresAt } = this.gateway.renewGrant(dto.oldGrantTicket, {
      assetId,
      actorId,
      role,
      classId: asset.classId.toString(),
      referenceKind: dto.referenceKind,
      referenceId: dto.referenceId,
      durationSeconds: 60,
    });

    return {
      opaqueTicket,
      expiresAt: expiresAt.toISOString(),
      gatewayRoute: `/api/v1/open-submission-assets/${assetId}/stream?grantTicket=${opaqueTicket}`,
    };
  }

  async streamMediaAsset(
    actorId: string | null,
    assetId: string,
    grantTicket?: string,
    rangeHeader?: string,
    method: "GET" | "HEAD" = "GET"
  ): Promise<{ statusCode: number; headers: Record<string, string>; buffer: Buffer | null }> {
    if (!grantTicket) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        message: "Playback grant ticket is required for streaming.",
      });
    }

    const grant = this.gateway.getGrant(grantTicket);
    if (!grant || grant.revoked) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        message: "Invalid or revoked grant ticket.",
      });
    }

    if (grant.expiresAt <= Date.now()) {
      throw new UnauthorizedException({
        code: "OPEN_GRANT_EXPIRED",
        message: "Playback grant has expired. Request a new grant.",
      });
    }

    // Cross-asset ticket check
    if (grant.assetId !== assetId) {
      throw new NotFoundException({
        code: "OPEN_RESOURCE_NOT_FOUND",
        message: "Asset not found.",
      });
    }

    const asset = await this.assetModel.findById(assetId);
    if (!asset || asset.status !== "ready" || asset.deletionFence) {
      throw new NotFoundException({ code: "OPEN_RESOURCE_NOT_FOUND", message: "Asset not found." });
    }
    await this.verifyMediaReference(grant.actorId, grant.role, asset, grant.referenceKind, grant.referenceId);

    const buffer = await this.gateway.fetchBinary(
        asset.providerIdentity?.publicId || asset._id.toString(),
        asset.providerIdentity?.resourceType || (asset.purpose === "submission_audio" ? "video" : "image"),
        asset.metadata?.format
      );

    const totalBytes = buffer.length;
    const contentType =
      asset.metadata?.mime ||
      (asset.purpose === "submission_audio" ? "audio/mpeg" : "image/jpeg");

    if (rangeHeader) {
      const match = /^bytes=(\d+)-(\d+)?$/.exec(rangeHeader);
      if (!match) {
        throw new HttpException({ code: "RANGE_NOT_SATISFIABLE" }, 416);
      }
      const start = parseInt(match[1], 10);
      const end = match[2] !== undefined ? parseInt(match[2], 10) : totalBytes - 1;
      if (start >= totalBytes || end >= totalBytes || start > end) {
        throw new HttpException({ code: "RANGE_NOT_SATISFIABLE" }, 416);
      }
      const chunk = buffer.subarray(start, end + 1);
      return {
        statusCode: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${totalBytes}`,
          "Content-Length": `${chunk.length}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "no-store, no-cache, must-revalidate, private",
          "Pragma": "no-cache",
        },
        buffer: method === "HEAD" ? null : chunk,
      };
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": `${totalBytes}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "Pragma": "no-cache",
      },
      buffer: method === "HEAD" ? null : buffer,
    };
  }
}
