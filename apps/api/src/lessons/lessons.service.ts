import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { LessonsRepository } from "./lessons.repository.js";
import { LessonVersionsRepository } from "./lesson-versions.repository.js";
import { ActivitiesRepository } from "./activities.repository.js";
import { ClassesRepository } from "../classes/classes.repository.js";
import { ClassesService } from "../classes/classes.service.js";
import { MediaService } from "../media/media.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import type {
  ActivityUnitDto,
  CreateActivityDto,
  CreateLessonDto,
  UpdateActivityDto,
  UpdateLessonDto,
} from "./lessons.dto.js";
import { pdfReviewError } from "../pdf-review/pdf-review-document.js";
import { deletePdfQuestionImage, uploadPdfQuestionImage } from "../pdf-review/pdf-review-images.js";
import { deletePdfSource, uploadPdfSource, type PdfSource, type PdfSourceFile } from "../pdf-review/pdf-review-sources.js";
import { DICTATION_PLAYBACK_RATES, learnerActivityUnit, validateNewActivityUnits } from "./activity-content.js";
import type { ActivityType } from "./schemas/activity.schema.js";
import { HybridStore } from "../pdf-review/hybrid-store.js";
import { InjectConnection } from "@nestjs/mongoose";
import type { Connection } from "mongoose";

type PracticeKind = "listening" | "reading" | ActivityType;

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

function normalizeActivityUnit(unit: ActivityUnitDto, pdfImageId?: string) {
  return {
    ...(unit.knowledgeId ? { knowledgeId: unit.knowledgeId } : {}),
    id: unit.id,
    prompt: unit.prompt.trim(),
    pinyin: unit.pinyin?.trim() ?? "",
    translation: unit.translation?.trim() ?? "",
    audioAssetId: unit.audioAssetId?.trim() ?? null,
    options: unit.options?.map((o) => o.trim()) ?? [],
    correctAnswer: unit.correctAnswer.trim(),
    explanation: unit.explanation?.trim() ?? "",
    requiresAudio: Boolean(unit.requiresAudio),
    ...(pdfImageId ? { pdfImageId } : {}),
  };
}

@Injectable()
export class LessonsService {
  constructor(
    private readonly lessonsRepository: LessonsRepository,
    private readonly lessonVersionsRepository: LessonVersionsRepository,
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly classesRepository: ClassesRepository,
    private readonly classesService: ClassesService,
    private readonly mediaService: MediaService,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() private readonly hybridStore?: HybridStore,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  private reviewSettings(dto: Pick<UpdateLessonDto, "opensAt" | "closesAt" | "passScore">,
    current?: { opensAt?: Date | null; closesAt?: Date | null; passScore?: number | null }) {
    const opensAt = dto.opensAt === undefined ? current?.opensAt : dto.opensAt ? new Date(dto.opensAt) : null;
    const closesAt = dto.closesAt === undefined ? current?.closesAt : dto.closesAt ? new Date(dto.closesAt) : null;
    if (opensAt && closesAt && opensAt >= closesAt) {
      throw new BadRequestException({ code: "LESSON_REVIEW_SCHEDULE", message: "Opening time must be before closing time." });
    }
    return { opensAt: opensAt ?? null, closesAt: closesAt ?? null, passScore: dto.passScore === undefined ? current?.passScore ?? null : dto.passScore };
  }

  async createLesson(teacherId: string, dto: CreateLessonDto) {
    if (dto.scope === "class") {
      if (!dto.classId) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "classId is required when lesson scope is 'class'.",
        });
      }
      const cls = await this.classesRepository.findById(dto.classId);
      if (!cls || cls.teacherId !== teacherId) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Class not found or does not belong to you.",
        });
      }
    }

    const baseSlug = slugify(dto.title);
    const slug = `${baseSlug || "bai-hoc"}-${Date.now().toString(36)}`;

    const lesson = await this.lessonsRepository.create({
      ...this.reviewSettings(dto),
      teacherId,
      title: dto.title.trim(),
      slug,
      description: dto.description?.trim() ?? "",
      scope: dto.scope ?? "public",
      classId: dto.scope === "class" ? dto.classId : null,
      status: "draft",
      currentVersion: 1,
      publishedVersion: null,
    });

    const lessonVersion = await this.lessonVersionsRepository.create({
      lessonId: lesson._id.toString(),
      version: 1,
      status: "draft",
      title: lesson.title,
      description: lesson.description,
      visibility: lesson.scope,
      allowedClassIds: lesson.classId ? [lesson.classId] : [],
      content: dto.content ? {
        text: dto.content.text ?? "",
        pinyin: dto.content.pinyin ?? "",
        translation: dto.content.translation ?? "",
        audioAssetId: dto.content.audioAssetId ?? null,
      } : {},
    });

    return {
      id: lesson._id.toString(),
      teacherId: lesson.teacherId,
      title: lesson.title,
      slug: lesson.slug,
      description: lesson.description,
      scope: lesson.scope,
      classId: lesson.classId,
      status: lesson.status,
      currentVersion: lesson.currentVersion,
      publishedVersion: lesson.publishedVersion,
      activeVersion: {
        id: lessonVersion._id.toString(),
        version: lessonVersion.version,
        status: lessonVersion.status,
        content: lessonVersion.content,
      },
      createdAt: (lesson as any).createdAt,
      updatedAt: (lesson as any).updatedAt,
    };
  }

  async updateLesson(teacherId: string, lessonId: string, dto: UpdateLessonDto) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to edit this lesson.",
      });
    }

    if (lesson.status === "archived") {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Cannot edit an archived lesson.",
      });
    }

    const draftVersion = await this.lessonVersionsRepository.findDraft(lessonId);
    if (!draftVersion) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Published lesson cannot be modified directly. Create a new draft version first.",
      });
    }

    const updateLessonData: Partial<typeof lesson> = {};
    if (dto.opensAt !== undefined || dto.closesAt !== undefined || dto.passScore !== undefined) {
      if (lesson.publishedVersion != null) {
        throw new BadRequestException({ code: "LESSON_REVIEW_SETTINGS_LOCKED", message: "Review settings are locked after publication." });
      }
      Object.assign(updateLessonData, this.reviewSettings(dto, lesson));
    }
    if (dto.title !== undefined) updateLessonData.title = dto.title.trim();
    if (dto.description !== undefined) updateLessonData.description = dto.description.trim();

    if (dto.scope !== undefined) {
      updateLessonData.scope = dto.scope;
      if (dto.scope === "class") {
        const classId = dto.classId ?? lesson.classId;
        if (!classId) {
          throw new BadRequestException({
            code: "VALIDATION_ERROR",
            message: "classId is required when lesson scope is 'class'.",
          });
        }
        const cls = await this.classesRepository.findById(classId);
        if (!cls || cls.teacherId !== teacherId) {
          throw new BadRequestException({
            code: "VALIDATION_ERROR",
            message: "Class not found or does not belong to you.",
          });
        }
        updateLessonData.classId = classId;
      } else {
        updateLessonData.classId = null;
      }
    } else if (dto.classId !== undefined && lesson.scope === "class") {
      const cls = await this.classesRepository.findById(dto.classId);
      if (!cls || cls.teacherId !== teacherId) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Class not found or does not belong to you.",
        });
      }
      updateLessonData.classId = dto.classId;
    }

    const updatedLesson = await this.lessonsRepository.update(lessonId, updateLessonData);

    const updateVersionData: Partial<typeof draftVersion> = {};
    if (dto.title !== undefined) updateVersionData.title = dto.title.trim();
    if (dto.description !== undefined) updateVersionData.description = dto.description.trim();
    if (dto.scope !== undefined) updateVersionData.visibility = dto.scope;
    if (updateLessonData.classId !== undefined) {
      updateVersionData.allowedClassIds = updateLessonData.classId ? [updateLessonData.classId] : [];
    }
    if (dto.content !== undefined) {
      updateVersionData.content = {
        text: dto.content.text ?? draftVersion.content?.text ?? "",
        pinyin: dto.content.pinyin ?? draftVersion.content?.pinyin ?? "",
        translation: dto.content.translation ?? draftVersion.content?.translation ?? "",
        audioAssetId: dto.content.audioAssetId === undefined ? draftVersion.content?.audioAssetId ?? null : dto.content.audioAssetId,
      };
    }

    const updatedVersion = await this.lessonVersionsRepository.update(
      draftVersion._id.toString(),
      updateVersionData
    );

    return {
      id: updatedLesson!._id.toString(),
      teacherId: updatedLesson!.teacherId,
      title: updatedLesson!.title,
      slug: updatedLesson!.slug,
      description: updatedLesson!.description,
      scope: updatedLesson!.scope,
      classId: updatedLesson!.classId,
      opensAt: updatedLesson!.opensAt,
      closesAt: updatedLesson!.closesAt,
      passScore: updatedLesson!.passScore,
      status: updatedLesson!.status,
      currentVersion: updatedLesson!.currentVersion,
      publishedVersion: updatedLesson!.publishedVersion,
      activeVersion: {
        id: updatedVersion!._id.toString(),
        version: updatedVersion!.version,
        status: updatedVersion!.status,
        content: updatedVersion!.content,
      },
      updatedAt: (updatedLesson as any).updatedAt,
    };
  }

  async createDraftVersion(teacherId: string, lessonId: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to edit this lesson.",
      });
    }

    if (lesson.status !== "published") {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Can only create a new draft version for already published lessons.",
      });
    }

    const existingDraft = await this.lessonVersionsRepository.findDraft(lessonId);
    if (existingDraft) {
      return {
        id: lesson._id.toString(),
        version: existingDraft.version,
        status: existingDraft.status,
        lessonVersionId: existingDraft._id.toString(),
        reused: true,
      };
    }

    const currentPublished = await this.lessonVersionsRepository.findPublished(lessonId);
    const nextVersionNumber = lesson.currentVersion + 1;

    const newDraftVersion = await this.lessonVersionsRepository.create({
      lessonId: lesson._id.toString(),
      version: nextVersionNumber,
      status: "draft",
      title: currentPublished?.title ?? lesson.title,
      description: currentPublished?.description ?? lesson.description,
      visibility: lesson.scope,
      allowedClassIds: lesson.classId ? [lesson.classId] : [],
      content: currentPublished?.content ? { ...currentPublished.content } : {},
    });

    if (currentPublished) {
      const oldActivities = await this.activitiesRepository.findByLessonVersionId(
        currentPublished._id.toString()
      );
      for (const act of oldActivities) {
        await this.activitiesRepository.create({
          lessonVersionId: newDraftVersion._id.toString(),
          type: act.type,
          ...(act.readingText ? { readingText: act.readingText } : {}),
          ...(act.pdfSources?.length ? { pdfSources: act.pdfSources } : {}),
          title: act.title,
          instructions: act.instructions,
          order: act.order,
          units: typeof act.toObject === "function" ? act.toObject().units : act.units.map((u) => ({ ...u })),
        });
      }
    }

    await this.lessonsRepository.update(lessonId, { currentVersion: nextVersionNumber });

    return {
      id: lesson._id.toString(),
      version: newDraftVersion.version,
      status: newDraftVersion.status,
      lessonVersionId: newDraftVersion._id.toString(),
      reused: false,
    };
  }

  async getActivityDraft(teacherId: string, lessonId: string, expectedDraftVersionId?: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to edit this lesson.",
      });
    }

    const draftVersion = await this.lessonVersionsRepository.findDraft(lessonId);
    if (expectedDraftVersionId && (lesson.status === "archived" || draftVersion?._id.toString() !== expectedDraftVersionId)) {
      throw pdfReviewError("DRAFT_CHANGED", "The lesson draft has changed. Reopen the draft before continuing.", 409);
    }
    if (!draftVersion) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Must create a new draft version before adding activities.",
      });
    }

    return draftVersion;
  }

  async addActivity(teacherId: string, lessonId: string, dto: CreateActivityDto, files: PdfSourceFile[] = []) {
    const draftVersion = await this.getActivityDraft(teacherId, lessonId, dto.expectedDraftVersionId);
    const readingText = dto.type === "quiz" ? dto.readingText?.trim() : undefined;
    const images = [...new Set(dto.units.flatMap(unit => unit.pdfImage ? [unit.pdfImage] : []))];
    const uploaded = new Map<string, string>();
    const pdfSources: PdfSource[] = [];
    if (images.length && (dto.type !== "quiz" || !dto.expectedDraftVersionId)) {
      throw pdfReviewError("IMAGE_INVALID", "Attach PDF crops to a specific quiz draft.");
    }

    let created;
    try {
      for (const image of images) uploaded.set(image, await uploadPdfQuestionImage(image));
      const units = dto.units.map(unit => normalizeActivityUnit(unit, unit.pdfImage ? uploaded.get(unit.pdfImage) : undefined));
      validateNewActivityUnits(dto.type, units);
      for (const file of files) pdfSources.push(await uploadPdfSource(file, this.connection));
      if (uploaded.size || pdfSources.length) await this.getActivityDraft(teacherId, lessonId, dto.expectedDraftVersionId);
      const data = {
        lessonVersionId: draftVersion._id.toString(),
        type: dto.type,
        ...(readingText ? { readingText } : {}),
        ...(pdfSources.length ? { pdfSources } : {}),
        title: dto.title.trim(),
        instructions: dto.instructions?.trim() ?? "",
        order: dto.order ?? 0,
        units,
      };
      created = this.hybridStore && units.some(unit => unit.knowledgeId)
        ? await this.hybridStore.withReferences(teacherId, units, files, session => this.activitiesRepository.create(data, session))
        : await this.activitiesRepository.create(data);
    } catch (error) {
      await Promise.all([...uploaded.values()].map(deletePdfQuestionImage).concat(pdfSources.map(file => deletePdfSource(file, this.connection))));
      throw error;
    }

    return {
      id: created._id.toString(),
      lessonVersionId: created.lessonVersionId,
      type: created.type,
      ...(created.readingText ? { readingText: created.readingText } : {}),
      title: created.title,
      instructions: created.instructions,
      order: created.order,
      unitsCount: created.units.length,
      createdAt: (created as any).createdAt,
    };
  }

  async updateActivity(
    teacherId: string,
    lessonId: string,
    activityId: string,
    dto: UpdateActivityDto
  ) {
    const activity = await this.getEditableActivity(teacherId, lessonId, activityId, "Cannot modify activities of a published or archived version. Create a draft version first.");

    const updateData: Partial<typeof activity> = {};
    if (dto.title !== undefined) updateData.title = dto.title.trim();
    if (dto.instructions !== undefined) updateData.instructions = dto.instructions.trim();
    if (dto.order !== undefined) updateData.order = dto.order;
    if (dto.units !== undefined) {
      const imageIds = new Map(activity.units.filter(unit => unit.pdfImageId).map(unit => [unit.id, unit.pdfImageId]));
      updateData.units = dto.units.map(unit => normalizeActivityUnit(unit, imageIds.get(unit.id)));
      validateNewActivityUnits(activity.type, updateData.units);
    }

    const updated = this.hybridStore && updateData.units?.some(unit => unit.knowledgeId)
      ? await this.hybridStore.withReferences(teacherId, updateData.units, [], session => this.activitiesRepository.update(activityId, updateData, session))
      : await this.activitiesRepository.update(activityId, updateData);

    return {
      id: updated!._id.toString(),
      lessonVersionId: updated!.lessonVersionId,
      type: updated!.type,
      title: updated!.title,
      instructions: updated!.instructions,
      order: updated!.order,
      unitsCount: updated!.units.length,
      updatedAt: (updated as any).updatedAt,
    };
  }

  async deleteActivity(teacherId: string, lessonId: string, activityId: string) {
    await this.getEditableActivity(teacherId, lessonId, activityId, "Cannot delete activities of a published or archived version.");

    await this.activitiesRepository.delete(activityId);
    return { success: true, deletedActivityId: activityId };
  }

  private async getEditableActivity(teacherId: string, lessonId: string, activityId: string, draftError: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to edit this lesson.",
      });
    }

    const activity = await this.activitiesRepository.findById(activityId);
    if (!activity) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Activity with id '${activityId}' not found.`,
      });
    }

    const draftVersion = await this.lessonVersionsRepository.findDraft(lessonId);
    if (!draftVersion || activity.lessonVersionId.toString() !== draftVersion._id.toString()) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: draftError,
      });
    }
    return activity;
  }

  /**
   * Publish Lesson with strict BR-05 & FR-12 validation:
   * 1. Must have at least 1 activity.
   * 2. For quiz units: prompt, >= 2 options, correctAnswer in options, explanation required.
   * 3. If requiresAudio is true: audioAssetId must be present.
   * 4. For matching units: >= 2 pairs, prompt and match required.
   * 5. Scope 'class' requires valid classId owned by teacher.
   * 6. Older published versions become archived and are never mutated.
   */
  async publishLesson(teacherId: string, lessonId: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to publish this lesson.",
      });
    }

    if (lesson.status === "archived") {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Cannot publish an archived lesson.",
      });
    }

    if (lesson.scope === "class") {
      if (!lesson.classId) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "classId is required for class-scoped lesson.",
        });
      }
      const cls = await this.classesRepository.findById(lesson.classId);
      if (!cls || cls.teacherId !== teacherId) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Class assigned to this lesson is invalid or does not belong to you.",
        });
      }
    }

    const draftVersion = await this.lessonVersionsRepository.findDraft(lessonId);
    if (!draftVersion) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "No draft version available to publish for this lesson.",
      });
    }

    const activities = await this.activitiesRepository.findByLessonVersionId(
      draftVersion._id.toString()
    );

    if (activities.length === 0) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Cannot publish lesson: at least one activity is required.",
      });
    }

    const dictationAudioIds: string[] = [];
    for (const activity of activities) {
      if (!activity.units || activity.units.length === 0) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: `Cannot publish lesson: activity '${activity.title}' has no question units.`,
        });
      }

      if (activity.type === "quiz") {
        for (const unit of activity.units) {
          if (!unit.prompt || !unit.prompt.trim()) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: quiz question unit '${unit.id}' is missing a prompt.`,
            });
          }

          if (!unit.options || unit.options.length < 2 || unit.options.some((o) => !o.trim())) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: quiz question unit '${unit.id}' must provide at least 2 non-empty options.`,
            });
          }

          if (!unit.correctAnswer || !unit.correctAnswer.trim()) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: quiz question unit '${unit.id}' is missing a correct answer.`,
            });
          }

          if (!unit.options.includes(unit.correctAnswer.trim())) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: quiz question unit '${unit.id}' correct answer must be one of the provided options.`,
            });
          }

          // FR-12 & BR-05: câu tự chấm có đáp án/giải thích; thiếu giải thích thì không xuất bản
          if (!unit.explanation || !unit.explanation.trim()) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: quiz question unit '${unit.id}' is missing an explanation.`,
            });
          }

          // FR-12 & BR-05: câu nghe phải có audio; thiếu audio bắt buộc thì không xuất bản
          if (unit.requiresAudio && (!unit.audioAssetId || !unit.audioAssetId.trim())) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: listening unit '${unit.id}' is marked as requiring audio but no audioAssetId is provided.`,
            });
          }
        }
      } else if (activity.type === "matching") {
        if (activity.units.length < 2) {
          throw new BadRequestException({
            code: "VALIDATION_ERROR",
            message: `Cannot publish lesson: matching activity '${activity.title}' must have at least 2 pairs.`,
          });
        }

        for (const unit of activity.units) {
          if (!unit.prompt || !unit.prompt.trim()) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: matching unit '${unit.id}' is missing a prompt character.`,
            });
          }
          if (!unit.correctAnswer || !unit.correctAnswer.trim()) {
            throw new BadRequestException({
              code: "VALIDATION_ERROR",
              message: `Cannot publish lesson: matching unit '${unit.id}' is missing a matching target.`,
            });
          }
        }
      } else {
        validateNewActivityUnits(activity.type, activity.units);
        if (activity.type === "dictation") dictationAudioIds.push(...activity.units.map(unit => unit.audioAssetId!));
      }
    }
    if (dictationAudioIds.length) {
      await this.mediaService.verifyDictationAudio(dictationAudioIds, teacherId, lesson.scope, lesson.classId ?? undefined);
    }

    // Validation passed: update draft to published
    const publishedAt = new Date();
    await this.lessonVersionsRepository.update(draftVersion._id.toString(), {
      status: "published",
      publishedAt,
    });

    // Archive previous published versions (BR-05: version cũ giữ nguyên không bị sửa)
    await this.lessonVersionsRepository.archivePreviousPublished(
      lessonId,
      draftVersion.version
    );

    // Update lesson
    const updatedLesson = await this.lessonsRepository.update(lessonId, {
      status: "published",
      publishedVersion: draftVersion.version,
    });
    if (updatedLesson?.scope === "class" && updatedLesson.classId && !lesson.publishedVersion) {
      const classId = String(updatedLesson.classId);
      await this.notifications?.emit({
        eventKey: `learning.lesson:${lessonId}`, type: "LEARNING", classId, actionUrl: `/classes?classId=${classId}`,
        eventRef: { kind: "LESSON", id: lessonId },
        title: "Bài học mới trong lớp", message: "Giáo viên vừa xuất bản một bài học. Vào lớp để xem bài.",
        titleEn: "New class lesson", messageEn: "Your teacher published a lesson. Visit your class to view it.",
      });
    }

    return {
      id: updatedLesson!._id.toString(),
      title: updatedLesson!.title,
      slug: updatedLesson!.slug,
      status: updatedLesson!.status,
      scope: updatedLesson!.scope,
      classId: updatedLesson!.classId,
      publishedVersion: draftVersion.version,
      publishedAt,
      activitiesCount: activities.length,
    };
  }

  async archiveLesson(teacherId: string, lessonId: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You do not have permission to archive this lesson.",
      });
    }

    await this.lessonsRepository.update(lessonId, { status: "archived" });
    const published = await this.lessonVersionsRepository.findPublished(lessonId);
    if (published) {
      await this.lessonVersionsRepository.update(published._id.toString(), {
        status: "archived",
      });
    }

    return {
      id: lesson._id.toString(),
      status: "archived",
    };
  }

  async getLesson(userId: string | null, role: string | null, lessonId: string) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Lesson with id '${lessonId}' not found.`,
      });
    }

    const isTeacherOwner = Boolean(userId && lesson.teacherId === userId);

    if (!isTeacherOwner) {
      // Students/Guests can only view published or archived lessons (BR-05)
      // Draft lessons are never visible to students/guests (AC-03)
      if (lesson.status !== "published" && lesson.status !== "archived") {
        throw new NotFoundException({
          code: "NOT_FOUND",
          message: "Lesson not found or not published.",
        });
      }

      if (lesson.opensAt && +lesson.opensAt > Date.now()) {
        throw new NotFoundException({ code: "NOT_FOUND", message: "This lesson has not opened yet." });
      }

      // Check class scope authorization (BR-04)
      if (lesson.scope === "class") {
        if (!userId) {
          throw new ForbiddenException({
            code: "FORBIDDEN",
            message: "Sign in required to access class lesson.",
          });
        }
        const hasAccess = await this.classesService.canAccessClassContent(userId, lesson.classId!);
        if (!hasAccess) {
          throw new ForbiddenException({
            code: "FORBIDDEN",
            message: "You do not have permission to access this class lesson.",
          });
        }
      }
    }

    // For teacher owner: return active draft or published version
    // For student/guest: return published version or last published/archived version
    const activeVersion = isTeacherOwner
      ? (await this.lessonVersionsRepository.findDraft(lessonId)) ||
        (await this.lessonVersionsRepository.findPublished(lessonId))
      : (await this.lessonVersionsRepository.findPublished(lessonId)) ||
        (lesson.publishedVersion
          ? await this.lessonVersionsRepository.findByLessonAndVersion(lessonId, lesson.publishedVersion)
          : null);

    const activities = activeVersion
      ? await this.activitiesRepository.findByLessonVersionId(activeVersion._id.toString())
      : [];

    return {
      id: lesson._id.toString(),
      teacherId: lesson.teacherId,
      title: lesson.title,
      slug: lesson.slug,
      description: lesson.description,
      scope: lesson.scope,
      classId: lesson.classId,
      opensAt: lesson.opensAt,
      closesAt: lesson.closesAt,
      passScore: lesson.passScore,
      status: lesson.status,
      currentVersion: lesson.currentVersion,
      publishedVersion: lesson.publishedVersion,
      version: activeVersion ? {
        id: activeVersion._id.toString(),
        version: activeVersion.version,
        status: activeVersion.status,
        content: activeVersion.content,
        publishedAt: activeVersion.publishedAt,
      } : null,
      activities: activities.map((act) => ({
        id: act._id.toString(),
        type: act.type,
        ...(act.type === "dictation" ? { playbackRates: DICTATION_PLAYBACK_RATES } : {}),
        ...(act.readingText ? { readingText: act.readingText } : {}),
        title: act.title,
        instructions: act.instructions,
        order: act.order,
        units: act.units.map(unit => ({
          ...learnerActivityUnit(act.type, unit),
          ...(isTeacherOwner ? { options: unit.options, pinyin: unit.pinyin, translation: unit.translation } : {}),
          ...(isTeacherOwner || (lesson.scope !== "class" && (act.type === "quiz" || act.type === "matching"))
            ? { correctAnswer: unit.correctAnswer, explanation: unit.explanation } : {}),
        })),
      })),
      createdAt: (lesson as any).createdAt,
      updatedAt: (lesson as any).updatedAt,
    };
  }

  async listLessons(userId: string | null, role: string | null, classId?: string, includeReview = false) {
    const teacherId = role === "teacher" ? userId : null;
    let enrolledClassIds: string[] = [];
    if (userId && !teacherId) {
      const memberships = await this.classesService.getUserMemberships(userId);
      enrolledClassIds = memberships
        .filter((m) => m.status === "approved")
        .map((m) => m.classId);
    }

    // If specific classId requested, verify access
    if (classId && !teacherId) {
      if (!enrolledClassIds.includes(classId)) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "You are not an approved member of this class.",
        });
      }
      enrolledClassIds = [classId];
    }

    const lessons = teacherId
      ? await this.lessonsRepository.findByTeacherId(teacherId)
      : await this.lessonsRepository.findPublishedAvailable(enrolledClassIds, classId);
    const practiceKinds = new Map<string, Set<PracticeKind>>();
    const reviewSkills = !teacherId && classId && includeReview ? new Map<string, Set<"listening" | "reading">>() : null;
    const publishedVersions = new Map(lessons
      .filter(lesson => lesson.publishedVersion != null)
      .map(lesson => [lesson._id.toString(), lesson.publishedVersion]));
    if (publishedVersions.size) {
      const versions = (await this.lessonVersionsRepository.findPublishedForLessons([...publishedVersions.keys()]))
        .filter(version => publishedVersions.get(String(version.lessonId)) === version.version);
      const versionsById = new Map(versions.map(version => [version._id.toString(), version]));
      const activities = versions.length ? await this.activitiesRepository.findSummaryActivities([...versionsById.keys()]) : [];
      for (const activity of activities) {
        const version = versionsById.get(String(activity.lessonVersionId));
        if (!version || !activity.units?.length) continue;
        const lessonId = String(version.lessonId);
        const kinds = practiceKinds.get(lessonId) ?? new Set<PracticeKind>();
        practiceKinds.set(lessonId, kinds);
        const quiz = activity.type === "quiz";
        if (!quiz) kinds.add(activity.type);
        if (activity.type === "matching" || activity.type === "flashcard") continue;
        const listening = activity.type === "dictation" || (quiz && activity.units.some(unit => unit.audioAssetId));
        const reading = activity.type === "sentence_order" || (quiz &&
          Boolean(activity.readingText?.trim() || version.content?.text?.trim()) &&
          activity.units.some(unit => !unit.requiresAudio && !unit.audioAssetId));
        if (listening) kinds.add("listening");
        if (reading) kinds.add("reading");
        if (quiz && !listening && !reading) kinds.add("quiz");
        if (reviewSkills) {
          const skills = reviewSkills.get(lessonId) ?? new Set<"listening" | "reading">();
          if (listening || (quiz && version.content?.audioAssetId)) skills.add("listening");
          if (reading) skills.add("reading");
          reviewSkills.set(lessonId, skills);
        }
      }
    }
    return lessons.map((l) => {
      const kinds = [...(practiceKinds.get(l._id.toString()) ?? [])];
      return {
        id: l._id.toString(),
        teacherId: l.teacherId,
        title: l.title,
        slug: l.slug,
        description: l.description,
        scope: l.scope,
        classId: l.classId,
        status: l.status,
        ...(teacherId ? { currentVersion: l.currentVersion } : {}),
        publishedVersion: l.publishedVersion,
        practiceKinds: kinds,
        ...(reviewSkills ? { reviewSkills: [...(reviewSkills.get(l._id.toString()) ?? [])] } : {}),
        createdAt: (l as any).createdAt,
        updatedAt: (l as any).updatedAt,
      };
    });
  }
}
