import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { LessonsRepository } from "./lessons.repository.js";
import { LessonVersionsRepository } from "./lesson-versions.repository.js";
import { ActivitiesRepository } from "./activities.repository.js";
import { ClassesRepository } from "../classes/classes.repository.js";
import { ClassesService } from "../classes/classes.service.js";
import { MediaService } from "../media/media.service.js";
import type {
  CreateActivityDto,
  CreateLessonDto,
  UpdateActivityDto,
  UpdateLessonDto,
} from "./lessons.dto.js";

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

@Injectable()
export class LessonsService {
  constructor(
    private readonly lessonsRepository: LessonsRepository,
    private readonly lessonVersionsRepository: LessonVersionsRepository,
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly classesRepository: ClassesRepository,
    private readonly classesService: ClassesService,
    private readonly mediaService: MediaService
  ) {}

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
        audioAssetId: dto.content.audioAssetId ?? draftVersion.content?.audioAssetId ?? null,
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
          title: act.title,
          instructions: act.instructions,
          order: act.order,
          units: act.units.map((u) => ({ ...u })),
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

  async addActivity(teacherId: string, lessonId: string, dto: CreateActivityDto) {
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
    if (!draftVersion) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Must create a new draft version before adding activities.",
      });
    }

    const created = await this.activitiesRepository.create({
      lessonVersionId: draftVersion._id.toString(),
      type: dto.type,
      title: dto.title.trim(),
      instructions: dto.instructions?.trim() ?? "",
      order: dto.order ?? 0,
      units: dto.units.map((u) => ({
        id: u.id,
        prompt: u.prompt.trim(),
        pinyin: u.pinyin?.trim() ?? "",
        translation: u.translation?.trim() ?? "",
        audioAssetId: u.audioAssetId?.trim() ?? null,
        options: u.options?.map((o) => o.trim()) ?? [],
        correctAnswer: u.correctAnswer.trim(),
        explanation: u.explanation?.trim() ?? "",
        requiresAudio: Boolean(u.requiresAudio),
      })),
    });

    return {
      id: created._id.toString(),
      lessonVersionId: created.lessonVersionId,
      type: created.type,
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
        message: "Cannot modify activities of a published or archived version. Create a draft version first.",
      });
    }

    const updateData: Partial<typeof activity> = {};
    if (dto.title !== undefined) updateData.title = dto.title.trim();
    if (dto.instructions !== undefined) updateData.instructions = dto.instructions.trim();
    if (dto.order !== undefined) updateData.order = dto.order;
    if (dto.units !== undefined) {
      updateData.units = dto.units.map((u) => ({
        id: u.id,
        prompt: u.prompt.trim(),
        pinyin: u.pinyin?.trim() ?? "",
        translation: u.translation?.trim() ?? "",
        audioAssetId: u.audioAssetId?.trim() ?? null,
        options: u.options?.map((o) => o.trim()) ?? [],
        correctAnswer: u.correctAnswer.trim(),
        explanation: u.explanation?.trim() ?? "",
        requiresAudio: Boolean(u.requiresAudio),
      })) as any;
    }

    const updated = await this.activitiesRepository.update(activityId, updateData);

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
        message: "Cannot delete activities of a published or archived version.",
      });
    }

    await this.activitiesRepository.delete(activityId);
    return { success: true, deletedActivityId: activityId };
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
      }
    }

    // Every referenced audio must belong to this teacher and be confirmed for this scope.
    const audioIds = new Set<string>();
    if (draftVersion.content?.audioAssetId) audioIds.add(draftVersion.content.audioAssetId);
    for (const activity of activities) {
      for (const unit of activity.units ?? []) {
        if (unit.audioAssetId) audioIds.add(unit.audioAssetId);
      }
    }
    for (const audioId of audioIds) {
      await this.mediaService.assertReadyForLesson(audioId, teacherId, lesson.scope, lesson.classId);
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
      // Students/Guests can only view published lessons (BR-05)
      if (lesson.status !== "published") {
        throw new NotFoundException({
          code: "NOT_FOUND",
          message: "Lesson not found or not published.",
        });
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
    // For student/guest: return published version
    const activeVersion = isTeacherOwner
      ? (await this.lessonVersionsRepository.findDraft(lessonId)) ||
        (await this.lessonVersionsRepository.findPublished(lessonId))
      : await this.lessonVersionsRepository.findPublished(lessonId);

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
        title: act.title,
        instructions: act.instructions,
        order: act.order,
        units: act.units,
      })),
      createdAt: (lesson as any).createdAt,
      updatedAt: (lesson as any).updatedAt,
    };
  }

  async listLessons(userId: string | null, role: string | null, classId?: string) {
    if (role === "teacher" && userId) {
      const lessons = await this.lessonsRepository.findByTeacherId(userId);
      return lessons.map((l) => ({
        id: l._id.toString(),
        teacherId: l.teacherId,
        title: l.title,
        slug: l.slug,
        description: l.description,
        scope: l.scope,
        classId: l.classId,
        status: l.status,
        currentVersion: l.currentVersion,
        publishedVersion: l.publishedVersion,
        createdAt: (l as any).createdAt,
        updatedAt: (l as any).updatedAt,
      }));
    }

    // Student / Guest
    let enrolledClassIds: string[] = [];
    if (userId) {
      const memberships = await this.classesService.getUserMemberships(userId);
      enrolledClassIds = memberships
        .filter((m) => m.status === "approved")
        .map((m) => m.classId);
    }

    // If specific classId requested, verify access
    if (classId) {
      if (!enrolledClassIds.includes(classId)) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "You are not an approved member of this class.",
        });
      }
      enrolledClassIds = [classId];
    }

    const lessons = await this.lessonsRepository.findPublishedAvailable(enrolledClassIds);
    return lessons.map((l) => ({
      id: l._id.toString(),
      teacherId: l.teacherId,
      title: l.title,
      slug: l.slug,
      description: l.description,
      scope: l.scope,
      classId: l.classId,
      status: l.status,
      publishedVersion: l.publishedVersion,
      createdAt: (l as any).createdAt,
      updatedAt: (l as any).updatedAt,
    }));
  }
}
