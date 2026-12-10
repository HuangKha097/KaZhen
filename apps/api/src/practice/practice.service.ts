import { acceptsNewPractice } from "../lessons/schemas/lesson.schema.js";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import type { Connection } from "mongoose";
import { PracticeAttemptsRepository } from "./practice-attempts.repository.js";
import { PracticeAnswersRepository } from "./practice-answers.repository.js";
import { ActivitiesRepository } from "../lessons/activities.repository.js";
import { LessonVersionsRepository } from "../lessons/lesson-versions.repository.js";
import { LessonsRepository } from "../lessons/lessons.repository.js";
import { DICTATION_PLAYBACK_RATES, learnerActivityUnit, normalizeDictation } from "../lessons/activity-content.js";
import type { ActivityDocument, ActivityUnit } from "../lessons/schemas/activity.schema.js";
import { readPdfQuestionImage } from "../pdf-review/pdf-review-images.js";
import { readPdfSource } from "../pdf-review/pdf-review-sources.js";
import { ClassesService } from "../classes/classes.service.js";
import { XpEventsRepository } from "../progress/xp-events.repository.js";
import { StreakService } from "../progress/streak.service.js";
import { operationFingerprint, replayOperation } from "../contract/operations.js";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import type { PaginationDto } from "../contract/dto.js";
import { calculateScore, evaluateUnitAnswer } from "./scoring.js";
import type {
  CompleteAttemptDto,
  ListAttemptsQueryDto,
  StartAttemptDto,
  SubmitAnswerDto,
} from "./practice.dto.js";
import type { PracticeAttemptDocument } from "./schemas/practice-attempt.schema.js";
import type { PracticeAnswerDocument } from "./schemas/practice-answer.schema.js";

@Injectable()
export class PracticeService {
  constructor(
    private readonly practiceAttemptsRepository: PracticeAttemptsRepository,
    private readonly practiceAnswersRepository: PracticeAnswersRepository,
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly lessonVersionsRepository: LessonVersionsRepository,
    private readonly lessonsRepository: LessonsRepository,
    private readonly classesService: ClassesService,
    @Optional() private readonly xpEventsRepository?: XpEventsRepository,
    @Optional() private readonly streakService?: StreakService,
    @Optional() @InjectConnection() private readonly connection?: Connection
  ) {}

  async listClassReviewResults(teacherId: string, lessonId: string, query: PaginationDto) {
    const lesson = await this.lessonsRepository.findById(lessonId);
    if (!lesson || lesson.teacherId !== teacherId || lesson.scope !== "class" || !lesson.classId) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Class lesson not found." });
    }
    const access = await this.classesService.checkAccess(teacherId, lesson.classId);
    if (access.role !== "teacher" || !access.hasAccess) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Only the current teacher of the class can view results." });
    }
    const versions = (await this.lessonVersionsRepository.findByLessonId(lessonId)).filter(version =>
      version.status !== "draft" && version.visibility === "class" && version.allowedClassIds.includes(lesson.classId!)
    );
    const versionIds = versions.map(version => version._id.toString());
    if (!versionIds.length) return pageResult([], 0, query);

    const activities = await this.activitiesRepository.findScoredReviewActivities(versionIds);
    const titles = new Map(activities.map(activity => [activity._id.toString(), activity.title]));
    if (!titles.size) return pageResult([], 0, query);
    const members = await this.classesService.listClassMembers(teacherId, lesson.classId);
    const names = new Map(members.map(member => [member.userId, member.displayName]));
    if (!names.size) return pageResult([], 0, query);
    const { skip, limit } = paginationWindow(query);
    const { rows, total } = await this.practiceAttemptsRepository.listCompletedReviews(lessonId, versionIds, [...titles.keys()], [...names.keys()], skip, limit);
    return pageResult(rows.map(row => ({
      id: row._id.toString(),
      displayName: names.get(row.userId) || "",
      activityTitle: titles.get(String(row.activityId)) || "",
      version: row.version,
      score: row.score ?? null,
      completedAt: row.completedAt ?? null,
    })), total, query);
  }

  /**
   * Start a new practice attempt with operation key idempotency and version snapshot.
   * BR-01: Starting an attempt snapshots the published version of the activity.
   * BR-05: Archived lessons cannot start new attempts. Draft lessons are hidden from non-teachers.
   * BR-04: Class lessons require approved membership.
   */
  async startAttempt(userId: string, dto: StartAttemptDto) {
    const fingerprint = operationFingerprint(userId, "start_attempt", dto.activityId, {
      activityId: dto.activityId,
      version: dto.version ?? null,
    });

    const existing = await this.practiceAttemptsRepository.findByCreationKey(
      userId,
      dto.operationKey
    );
    if (existing) {
      replayOperation({ fingerprint: existing.requestFingerprint, result: existing }, fingerprint);
      return this.formatAttempt(existing);
    }

    const activity = await this.activitiesRepository.findById(dto.activityId);
    if (!activity) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Activity with id '${dto.activityId}' not found.`,
      });
    }

    const lessonVersion = await this.lessonVersionsRepository.findById(
      activity.lessonVersionId.toString()
    );
    if (!lessonVersion) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Lesson version associated with activity not found.",
      });
    }

    const lesson = await this.lessonsRepository.findById(lessonVersion.lessonId.toString());
    if (!lesson) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Lesson associated with activity not found.",
      });
    }

    // BR-05: Archived lessons cannot start new attempts
    if (lesson.status === "archived" || lessonVersion.status === "archived") {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Cannot start an attempt on an archived lesson.",
      });
    }

    // BR-05: Draft lessons are invisible to non-teacher owners
    if ((lesson.status === "draft" || lessonVersion.status === "draft") && lesson.teacherId !== userId) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Lesson not found or not published.",
      });
    }

    // BR-04: Check class scope membership
    if (lesson.status === "published" && lesson.scope === "class") {
      const hasAccess = await this.classesService.canAccessClassContent(userId, lesson.classId!);
      if (!hasAccess) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "You do not have permission to access this class lesson.",
        });
      }
    }

    if (lesson.status === "published" && !acceptsNewPractice(lesson)) {
      throw new BadRequestException({ code: "LESSON_REVIEW_CLOSED", message: "This lesson is outside its practice window." });
    }

    // If version is specified, ensure it matches the snapshot
    if (dto.version && dto.version !== lessonVersion.version) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: `Requested version ${dto.version} does not match active version ${lessonVersion.version}.`,
      });
    }

    try {
      const created = await this.practiceAttemptsRepository.create({
        userId,
        activityId: activity._id.toString(),
        lessonId: lesson._id.toString(),
        lessonVersionId: lessonVersion._id.toString(),
        version: lessonVersion.version,
        creationKey: dto.operationKey,
        requestFingerprint: fingerprint,
        status: "in_progress",
        score: null,
        completedAt: null,
      });

      return this.formatAttempt(created);
    } catch (err: any) {
      if (err?.code === 11000) {
        const raceExisting = await this.practiceAttemptsRepository.findByCreationKey(
          userId,
          dto.operationKey
        );
        if (raceExisting) {
          replayOperation(
            { fingerprint: raceExisting.requestFingerprint, result: raceExisting },
            fingerprint
          );
          return this.formatAttempt(raceExisting);
        }
      }
      throw err;
    }
  }

  /**
   * Submit an answer to a unit within an in-progress attempt.
   * BR-01: "Dùng câu trả lời đầu tiên của từng đơn vị để tính điểm luyện. Sửa sau feedback giúp học nhưng không đổi điểm đó."
   * BR-06: Reload or retrying preserves firstAnswer and does not overwrite or duplicate.
   */
  async submitAnswer(userId: string, attemptId: string, dto: SubmitAnswerDto) {
    const attempt = await this.practiceAttemptsRepository.findById(attemptId);
    if (!attempt) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Practice attempt with id '${attemptId}' not found.`,
      });
    }

    // Ownership check
    if (attempt.userId !== userId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Access denied: You do not own this practice attempt.",
      });
    }

    if (attempt.status !== "in_progress") {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Cannot submit answers to a completed or abandoned attempt.",
      });
    }

    // BR-04: Check class content access if lesson is class-scoped
    const lesson = await this.lessonsRepository.findById(attempt.lessonId.toString());
    if (lesson?.scope === "class") {
      const hasAccess = await this.classesService.canAccessClassContent(userId, lesson.classId!);
      if (!hasAccess) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "You no longer have access to this class lesson.",
        });
      }
    }


    const activity = await this.activitiesRepository.findById(attempt.activityId.toString());
    if (!activity) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Activity associated with attempt not found.",
      });
    }

    const unit = activity.units.find((u) => u.id === dto.unitId);
    if (!unit) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: `Unit '${dto.unitId}' not found in this activity.`,
      });
    }

    const submittedAnswer = dto.answer.trim();
    const flashcard = activity.type === "flashcard";
    if (flashcard && submittedAnswer !== "review" && submittedAnswer !== "remembered") {
      throw new BadRequestException({ code: "ACTIVITY_INVALID_FLASHCARD_RATING", message: "Choose review or remembered." });
    }
    const isCorrect = flashcard ? null : activity.type === "dictation"
      ? evaluateUnitAnswer(normalizeDictation(submittedAnswer), normalizeDictation(unit.correctAnswer))
      : evaluateUnitAnswer(submittedAnswer, unit.correctAnswer);

    const afterFirstAnswer = (first: PracticeAnswerDocument) => {
      if (flashcard && first.firstAnswer !== submittedAnswer) {
        throw new ConflictException({ code: "ACTIVITY_FLASHCARD_ALREADY_RATED", message: "This card has already been rated in this attempt." });
      }
      return this.formatAnswer(activity, first, unit, false, isCorrect, submittedAnswer);
    };

    const fingerprint = operationFingerprint(
      userId,
      "submit_answer",
      `${attemptId}:${dto.unitId}`,
      {
        unitId: dto.unitId,
        answer: submittedAnswer,
      }
    );

    // 1. Check operationKey replay
    const existingByOpKey = await this.practiceAnswersRepository.findByOperationKey(
      attemptId,
      dto.operationKey
    );
    if (existingByOpKey) {
      replayOperation(
        { fingerprint: existingByOpKey.requestFingerprint, result: existingByOpKey },
        fingerprint
      );
      return this.formatAnswer(activity, existingByOpKey, unit, true);
    }

    // 2. Check if unit is already answered (BR-01 first-answer locking)
    const existingUnitAnswer = await this.practiceAnswersRepository.findByUnit(
      attemptId,
      dto.unitId
    );
    if (existingUnitAnswer) {
      // First answer is permanently locked. Resubmission helps learning but does NOT overwrite firstAnswer (BR-01).
      return afterFirstAnswer(existingUnitAnswer);
    }

    try {
      const created = await this.practiceAnswersRepository.create({
        attemptId,
        unitId: dto.unitId,
        firstAnswer: submittedAnswer,
        isCorrect,
        acceptedAt: new Date(),
        operationKey: dto.operationKey,
        requestFingerprint: fingerprint,
      });

      return this.formatAnswer(activity, created, unit, true);
    } catch (err: any) {
      if (err?.code === 11000) {
        // Race condition: another concurrent answer for this unit or operationKey won
        const raceOpKey = await this.practiceAnswersRepository.findByOperationKey(
          attemptId,
          dto.operationKey
        );
        if (raceOpKey) {
          replayOperation(
            { fingerprint: raceOpKey.requestFingerprint, result: raceOpKey },
            fingerprint
          );
          return this.formatAnswer(activity, raceOpKey, unit, true);
        }
        const raceUnit = await this.practiceAnswersRepository.findByUnit(attemptId, dto.unitId);
        if (raceUnit) return afterFirstAnswer(raceUnit);
      }
      throw err;
    }
  }

  /**
   * List current user's practice attempts history.
   * BR-04 & BR-06: Strict ownership, pagination, and content access protection.
   */
  async listUserAttempts(userId: string, query: ListAttemptsQueryDto) {
    const filter = {
      ...(query.activityId ? { activityId: query.activityId } : {}),
      ...(query.lessonId ? { lessonId: query.lessonId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [attempts, total] = await Promise.all([
      this.practiceAttemptsRepository.findByUserId(userId, filter, {
        limit: query.limit,
        page: query.page,
      }),
      this.practiceAttemptsRepository.countByUserId(userId, filter),
    ]);

    const items = await Promise.all(
      attempts.map(async (attempt) => {
        const lesson = await this.lessonsRepository.findById(attempt.lessonId.toString());
        const activity = await this.activitiesRepository.findById(attempt.activityId.toString());

        // BR-04: Check if student still has content access
        const isClassScope = lesson?.scope === "class";
        const hasContentAccess = isClassScope
          ? await this.classesService.canAccessClassContent(userId, lesson!.classId!)
          : true;

        const rawScore = typeof attempt.score === "number" ? attempt.score : null;
        const scoreFormatted = rawScore !== null ? rawScore.toFixed(2) : null;

        return {
          id: attempt._id.toString(),
          userId: attempt.userId,
          activityId: attempt.activityId.toString(),
          lessonId: attempt.lessonId.toString(),
          lessonTitle: lesson?.title || "Bài học",
          activityTitle: activity?.title || "Hoạt động luyện tập",
          activityType: activity?.type || "quiz",
          scope: lesson?.scope || "public",
          version: attempt.version,
          status: attempt.status,
          score: rawScore,
          scoreFormatted,
          rawScore,
          completedAt: attempt.completedAt ?? null,
          createdAt: (attempt as any).createdAt,
          updatedAt: (attempt as any).updatedAt,
          hasContentAccess,
          contentRestricted: !hasContentAccess,
        };
      })
    );

    return pageResult(items, total, query);
  }

  /**
   * Read attempt details for reload and resume.
   * Returns snapshot units, progress, score, and all recorded answers.
   * BR-04 & BR-05 & BR-06:
   * - Strict ownership: Only the owner can view their attempt.
   * - Retains student results even after leaving class.
   * - BUT protects private materials: if user lost class access, redact units to avoid leaking private content.
   */
  private async readAttemptContext(userId: string, attemptId: string) {
    const attempt = await this.practiceAttemptsRepository.findById(attemptId);
    if (!attempt) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: `Practice attempt with id '${attemptId}' not found.`,
      });
    }

    // Ownership check: strict ownership per BR-04/BR-06 and plan §2.3
    if (attempt.userId !== userId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Access denied: You do not own this practice attempt.",
      });
    }

    const activity = await this.activitiesRepository.findById(attempt.activityId.toString());
    if (!activity) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Activity associated with attempt not found.",
      });
    }

    const lesson = await this.lessonsRepository.findById(attempt.lessonId.toString());

    // BR-04 & BR-05: Check class membership access
    const isClassScope = lesson?.scope === "class";
    const hasContentAccess = isClassScope
      ? await this.classesService.canAccessClassContent(userId, lesson!.classId!)
      : true;
    return { attempt, activity, lesson, hasContentAccess };
  }

  async getQuestionImage(userId: string, attemptId: string, unitId: string) {
    const { activity, lesson, hasContentAccess } = await this.readAttemptContext(userId, attemptId);
    if (!hasContentAccess) throw new ForbiddenException({ code: "FORBIDDEN", message: "Class content is no longer available." });
    const publicId = lesson && activity.units.find(unit => unit.id === unitId)?.pdfImageId;
    if (!publicId) throw new NotFoundException({ code: "NOT_FOUND", message: "Question image not found." });
    return readPdfQuestionImage(publicId);
  }

  async getReviewSource(userId: string, attemptId: string, index: number) {
    const { activity, lesson, hasContentAccess } = await this.readAttemptContext(userId, attemptId);
    if (!hasContentAccess) throw new ForbiddenException({ code: "FORBIDDEN", message: "Class content is no longer available." });
    const source = lesson && activity.pdfSources?.[index];
    if (!source) throw new NotFoundException({ code: "NOT_FOUND", message: "The original PDF was not found." });
    return readPdfSource(source, this.connection);
  }

  async getAttempt(userId: string, attemptId: string) {
    const { attempt, activity, lesson, hasContentAccess } = await this.readAttemptContext(userId, attemptId);

    const answers = await this.practiceAnswersRepository.findByAttemptId(attemptId);
    const answersMap = new Map(answers.map((a) => [a.unitId, a]));

    const totalUnits = activity.units.length;
    const answeredUnits = answers.length;
    const correctUnits = answers.filter((a) => a.isCorrect === true).length;
    const flashcard = activity.type === "flashcard";
    const incorrectUnits = flashcard ? 0 : answeredUnits - correctUnits;
    const isComplete = totalUnits > 0 && answeredUnits >= totalUnits;
    const scoreResult = calculateScore(correctUnits, totalUnits);

    if (!flashcard && answeredUnits > 0 && attempt.score !== scoreResult.score) {
      await this.practiceAttemptsRepository.update(attemptId, { score: scoreResult.score });
      attempt.score = scoreResult.score;
    }

    // Sanitize units:
    // If hasContentAccess === false (student left class / lost access):
    // "Giữ kết quả của mình khi rời lớp nhưng không lộ học liệu riêng đã mất quyền. BR-04/05/06"
    // Return empty units [] and mark contentRestricted: true so private materials are not leaked!
    const units = hasContentAccess
      ? activity.units.map((u) => {
          const answered = answersMap.has(u.id);
          return {
            ...learnerActivityUnit(activity.type, u, answered),
            answered,
            ...(answered && !flashcard
              ? {
                  correctAnswer: u.correctAnswer,
                  explanation: u.explanation ?? "",
                }
              : {}),
          };
        })
      : [];

    return {
      attempt: this.formatAttempt(attempt),
      hasContentAccess,
      contentRestricted: !hasContentAccess,
      ...(hasContentAccess
        ? {}
        : {
            restrictionNotice:
              "Học liệu riêng của lớp học đã rời. Kết quả luyện tập trước đây của bạn được bảo lưu, nhưng nội dung câu hỏi riêng không còn hiển thị.",
          }),
      activity: {
        id: activity._id.toString(),
        type: activity.type,
        ...(activity.type === "dictation" ? { playbackRates: DICTATION_PLAYBACK_RATES } : {}),
        ...(hasContentAccess && activity.type === "matching" ? { matchingChoices: activity.units.map(unit => unit.correctAnswer).sort() } : {}),
        ...(hasContentAccess && lesson && activity.pdfSources?.length ? { pdfSourceNames: activity.pdfSources.map(file => file.name) } : {}),
        title: activity.title,
        instructions: hasContentAccess ? activity.instructions : "",
        order: activity.order,
        units,
      },
      answers: answers.map((a) => ({
        id: a._id.toString(),
        unitId: a.unitId,
        firstAnswer: a.firstAnswer,
        isCorrect: a.isCorrect,
        scoreUnits: flashcard ? null : a.isCorrect ? 1 : 0,
        ...(flashcard ? { rating: a.firstAnswer } : {}),
        acceptedAt: a.acceptedAt,
      })),
      progress: {
        totalUnits,
        answeredUnits,
        correctUnits,
        incorrectUnits,
        isComplete,
        score: flashcard ? null : answeredUnits > 0 ? scoreResult.score : (attempt.score ?? null),
        scoreFormatted:
          flashcard ? null : answeredUnits > 0
            ? scoreResult.scoreFormatted
            : typeof attempt.score === "number"
            ? attempt.score.toFixed(2)
            : null,
        rawScore: flashcard ? null : answeredUnits > 0 ? scoreResult.rawScore : (attempt.score ?? null),
      },
    };
  }

  async getTutorResult(userId: string, attemptId: string) {
    const { attempt, activity, lesson, hasContentAccess } = await this.readAttemptContext(userId, attemptId);
    if (!hasContentAccess || !lesson || attempt.status !== "completed" || !attempt.completedAt) {
      throw new ForbiddenException("Practice results are not available for tutoring.");
    }
    const answers = await this.practiceAnswersRepository.findByAttemptId(attemptId);
    const byUnit = new Map(answers.map(answer => [answer.unitId, answer]));
    const flashcard = activity.type === "flashcard";
    const errors = activity.units.flatMap((unit, index) => {
      const answer = byUnit.get(unit.id);
      return !flashcard && answer?.isCorrect === false
        ? [{ number: index + 1, question: unit.prompt, explanation: unit.explanation }] : [];
    });
    const completedUnits = activity.units.filter(unit => byUnit.has(unit.id)).length;
    return { attemptId, lessonId: String(lesson._id), lessonTitle: lesson.title, title: activity.title, flashcard,
      totalUnits: activity.units.length, completedUnits, errors,
      correctUnits: flashcard ? null : activity.units.filter(unit => byUnit.get(unit.id)?.isCorrect === true).length,
      score: flashcard || typeof attempt.score !== "number" ? null : attempt.score };
  }

  async getLatestTutorResult(userId: string) {
    const attempt = await this.practiceAttemptsRepository.findLatestCompleted(userId);
    return attempt ? this.getTutorResult(userId, String(attempt._id)) : null;
  }

  async getTutorQuestion(userId: string, attemptId: string, unitId: string, requestedNumber?: number) {
    const { attempt, activity, lesson, hasContentAccess } = await this.readAttemptContext(userId, attemptId);
    const currentIndex = activity.units.findIndex(unit => unit.id === unitId);
    const index = requestedNumber === undefined ? currentIndex : requestedNumber - 1;
    const unit = activity.units[index];
    if (!hasContentAccess || !lesson || attempt.status === "abandoned" || currentIndex < 0) {
      throw new ForbiddenException("This practice question is not available for tutoring.");
    }
    if (!unit) throw new NotFoundException("This question number is not present in the practice activity.");
    const answered = await this.practiceAnswersRepository.findByUnit(attemptId, unit.id);
    // Source knowledge can reveal an answer; only retrieve it after the server records a check.
    const knowledge = answered && unit.knowledgeId && this.connection
      ? await this.connection.getClient().db(this.connection.name).collection("ai_learning_chunks").findOne({ _id: unit.knowledgeId as never },
        { projection: { _id: 0, "points.point": 1, "points.quote": 1 }, maxTimeMS: 2_000 }).catch(() => null) : null;
    const learning = Array.isArray(knowledge?.points) ? knowledge.points.slice(0, 2).map((item: { point: string; quote: string }) =>
      `${item.point.slice(0, 350)}\n${item.quote.slice(0, 300)}`).join("\n\n") : undefined;
    const { prompt, options, requiresAudio, audioAssetId } = learnerActivityUnit(activity.type, unit);
    return {
      lessonId: String(lesson._id), lessonTitle: lesson.title, activityTitle: activity.title,
      number: index + 1, unitId: unit.id, type: activity.type,
      visible: { prompt, options, requiresAudio, audioAssetId },
      review: answered && activity.type !== "flashcard" ? { correct: unit.correctAnswer, explanation: unit.explanation } : undefined,
      ...(learning ? { learning } : {}),
    };
  }


  private formatAttempt(attempt: PracticeAttemptDocument | any) {
    const rawScore = typeof attempt.score === "number" ? attempt.score : null;
    const scoreFormatted = rawScore !== null ? rawScore.toFixed(2) : null;
    return {
      id: attempt._id.toString(),
      userId: attempt.userId,
      activityId: attempt.activityId.toString(),
      lessonId: attempt.lessonId.toString(),
      lessonVersionId: attempt.lessonVersionId.toString(),
      version: attempt.version,
      status: attempt.status,
      score: rawScore,
      scoreFormatted,
      rawScore,
      completedAt: attempt.completedAt ?? null,
      createdAt: (attempt as any).createdAt,
      updatedAt: (attempt as any).updatedAt,
    };
  }

  private async formatAnswer(
    activity: ActivityDocument,
    answer: PracticeAnswerDocument,
    unit: ActivityUnit,
    isFirstAnswer: boolean,
    currentEvaluation?: boolean | null,
    currentSubmittedAnswer?: string
  ) {
    const allAnswers = await this.practiceAnswersRepository.findByAttemptId(
      answer.attemptId.toString()
    );
    const totalUnits = activity.units.length;
    const answeredUnits = allAnswers.length;
    const correctUnits = allAnswers.filter((a) => a.isCorrect === true).length;
    const flashcard = activity.type === "flashcard";
    const incorrectUnits = flashcard ? 0 : answeredUnits - correctUnits;
    const scoreResult = flashcard ? null : calculateScore(correctUnits, totalUnits);

    // Persist score on attempt document
    if (scoreResult) {
      await this.practiceAttemptsRepository.update(answer.attemptId.toString(), { score: scoreResult.score });
    }

    const scores = { score: scoreResult?.score ?? null, scoreFormatted: scoreResult?.scoreFormatted ?? null, rawScore: scoreResult?.rawScore ?? null };

    return {
      id: answer._id.toString(),
      attemptId: answer.attemptId.toString(),
      unitId: answer.unitId,
      firstAnswer: answer.firstAnswer,
      isCorrect: answer.isCorrect,
      scoreUnits: flashcard ? null : answer.isCorrect ? 1 : 0,
      acceptedAt: answer.acceptedAt,
      isFirstAnswer,
      ...(flashcard ? { rating: answer.firstAnswer } : {
        correctAnswer: unit.correctAnswer,
        explanation: unit.explanation ?? "",
        feedback: {
          isCorrect: currentEvaluation ?? Boolean(answer.isCorrect),
          correctAnswer: unit.correctAnswer,
          explanation: unit.explanation ?? "",
          submittedAnswer: currentSubmittedAnswer ?? answer.firstAnswer,
        },
      }),
      ...scores,
      progress: {
        totalUnits,
        answeredUnits,
        correctUnits,
        incorrectUnits,
        isComplete: totalUnits > 0 && answeredUnits >= totalUnits,
        ...scores,
      },
    };
  }

  /**
   * Complete a practice attempt with atomic multi-document transaction:
   * 1. Check ownership and require all units answered (BR-01).
   * 2. Calculate final score from firstAnswer of each unit (BR-01).
   * 3. Update status = "completed" with score, completedAt, and operation key.
   * 4. Record exactly 10 XP in immutable ledger (unique per attempt) (BR-02, AC-05).
   * 5. Record daily activity in Asia/Ho_Chi_Minh timezone (BR-03, AC-06).
   * 6. Idempotent replay: repeated complete with same key returns cached result;
   *    re-opening completed attempt does not grant XP twice (BR-02, BR-06).
   */
  async completeAttempt(userId: string, attemptId: string, dto: CompleteAttemptDto) {
    const attempt = await this.practiceAttemptsRepository.findById(attemptId);
    if (!attempt) {
      throw new NotFoundException({
        code: "PRACTICE_ATTEMPT_NOT_FOUND",
        message: "Practice attempt not found.",
      });
    }

    if (attempt.userId !== userId) {
      throw new ForbiddenException({
        code: "FORBIDDEN_ATTEMPT_ACCESS",
        message: "You cannot complete another user's practice attempt.",
      });
    }

    const fingerprint = operationFingerprint(
      userId,
      "complete_attempt",
      attemptId,
      { operationKey: dto.operationKey }
    );

    // 1. Check idempotent replay by completionOperationKey
    const existingByOpKey = await this.practiceAttemptsRepository.findByCompletionOperationKey(
      userId,
      dto.operationKey
    );
    if (existingByOpKey) {
      if (existingByOpKey._id.toString() !== attemptId) {
        throw new ConflictException({
          code: "OPERATION_KEY_CONFLICT",
          message: "Operation key was previously used for a different attempt completion.",
        });
      }
      replayOperation(
        {
          fingerprint: existingByOpKey.completionFingerprint ?? fingerprint,
          result: existingByOpKey,
        },
        fingerprint
      );
      return this.formatCompletedResponse(existingByOpKey, 0, false, true);
    }

    // 2. If attempt is already completed under a different key:
    // BR-02 & AC-05: "Gọi lại/mở lại cùng lượt đã hoàn thành không nhận XP lần hai."
    if (attempt.status === "completed") {
      return this.formatCompletedResponse(attempt, 0, false, false);
    }

    // 3. Verify all required units are answered (BR-01)
    const activity = await this.activitiesRepository.findById(attempt.activityId.toString());
    const totalUnits = activity?.units?.length ?? 0;
    const allAnswers = await this.practiceAnswersRepository.findByAttemptId(attemptId);
    const answeredUnits = allAnswers.length;

    if (totalUnits === 0 || answeredUnits < totalUnits) {
      throw new BadRequestException({
        code: "INCOMPLETE_ATTEMPT",
        message: `Attempt has only answered ${answeredUnits}/${totalUnits} units and cannot be completed yet.`,
      });
    }

    // 4. Calculate final score from firstAnswer of each unit (BR-01)
    const correctUnits = allAnswers.filter((a) => a.isCorrect === true).length;
    const score = activity?.type === "flashcard" ? null : calculateScore(correctUnits, totalUnits).score;
    const now = new Date();

    let isNewXp = false;
    let awardedXp = 0;

    // 5. Execute Multi-Document Transaction
    const canUseTransactions =
      Boolean(this.connection && typeof this.connection.startSession === "function");

    if (canUseTransactions) {
      const session = await this.connection!.startSession();
      try {
        await session.withTransaction(async () => {
          // Double-check attempt status inside transaction
          const cur = await this.practiceAttemptsRepository.findById(attemptId, session);
          if (cur && cur.status === "completed") {
            return;
          }

          // 5.1. Update Attempt to completed
          await this.practiceAttemptsRepository.update(
            attemptId,
            {
              status: "completed",
              score,
              completedAt: now,
              completionOperationKey: dto.operationKey,
              completionFingerprint: fingerprint,
            },
            session
          );

          // 5.2. Record XP Event (10 XP)
          if (this.xpEventsRepository) {
            const xpRes = await this.xpEventsRepository.recordEvent(
              userId,
              attemptId,
              "practice_completion",
              10,
              session
            );
            if (xpRes.isNew) {
              isNewXp = true;
              awardedXp = 10;
            }
          }

          // 5.3. Record Daily Activity
          if (this.streakService) {
            await this.streakService.recordDailyActivity(userId, now, session);
          }
        });
      } finally {
        await session.endSession();
      }
    } else {
      // Fallback for standalone / unit tests
      await this.practiceAttemptsRepository.update(attemptId, {
        status: "completed",
        score,
        completedAt: now,
        completionOperationKey: dto.operationKey,
        completionFingerprint: fingerprint,
      });

      if (this.xpEventsRepository) {
        const xpRes = await this.xpEventsRepository.recordEvent(
          userId,
          attemptId,
          "practice_completion",
          10
        );
        if (xpRes.isNew) {
          isNewXp = true;
          awardedXp = 10;
        }
      }

      if (this.streakService) {
        await this.streakService.recordDailyActivity(userId, now);
      }
    }

    const updated = await this.practiceAttemptsRepository.findById(attemptId);
    return this.formatCompletedResponse(
      updated || attempt,
      awardedXp,
      isNewXp,
      false,
      totalUnits,
      correctUnits
    );
  }

  private async formatCompletedResponse(
    attempt: PracticeAttemptDocument | any,
    xpAwarded: number,
    isNewCompletion: boolean,
    isReplay: boolean = false,
    totalUnitsCount?: number,
    correctUnitsCount?: number
  ) {
    const rawScore = typeof attempt.score === "number" ? attempt.score : null;
    const scoreFormatted = rawScore !== null ? rawScore.toFixed(2) : null;
    const totalXp = this.xpEventsRepository
      ? await this.xpEventsRepository.getUserTotalXp(attempt.userId)
      : 0;

    let totalUnits = totalUnitsCount;
    let correctUnits = correctUnitsCount;

    if (totalUnits === undefined || correctUnits === undefined) {
      const allAnswers = await this.practiceAnswersRepository.findByAttemptId(
        attempt._id.toString()
      );
      totalUnits = allAnswers.length;
      correctUnits = allAnswers.filter((a) => a.isCorrect === true).length;
    }

    return {
      attempt: {
        id: attempt._id.toString(),
        userId: attempt.userId,
        activityId: attempt.activityId.toString(),
        lessonId: attempt.lessonId.toString(),
        lessonVersionId: attempt.lessonVersionId.toString(),
        version: attempt.version,
        status: attempt.status,
        score: rawScore,
        scoreFormatted,
        rawScore,
        completedAt: attempt.completedAt ? new Date(attempt.completedAt).toISOString() : null,
      },
      score: rawScore,
      scoreFormatted,
      rawScore,
      xpAwarded,
      totalXp,
      isNewCompletion,
      isReplay,
      progress: {
        totalUnits,
        answeredUnits: totalUnits,
        correctUnits,
        incorrectUnits: rawScore === null ? 0 : totalUnits - correctUnits,
        isComplete: true,
        score: rawScore,
        scoreFormatted,
        rawScore,
      },
    };
  }
}
