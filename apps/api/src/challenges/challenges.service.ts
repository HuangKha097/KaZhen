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
import { randomUUID } from "node:crypto";
import { WeeklyChallengesRepository } from "./weekly-challenges.repository.js";
import { ChallengeAttemptsRepository } from "./challenge-attempts.repository.js";
import { ClassesRepository } from "../classes/classes.repository.js";
import { MembershipsRepository } from "../classes/memberships.repository.js";
import { ActivitiesRepository } from "../lessons/activities.repository.js";
import { XpEventsRepository } from "../progress/xp-events.repository.js";
import { StreakService } from "../progress/streak.service.js";
import { operationFingerprint } from "../contract/operations.js";
import {
  getVietnamIsoWeekAndYear,
  getVietnamWeekDateRange,
} from "../progress/vietnam-time.js";
import { UsersRepository } from "../users/users.repository.js";
import { MediaService } from "../media/media.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import type {
  ChallengeQuestionDto,
  CreateChallengeDto,
  LeaderboardItemDto,
  LeaderboardPaginationDto,
  LeaderboardQueryDto,
  LeaderboardQuestionDto,
  LeaderboardResponseDto,
  MyLeaderboardAnswerDto,
  MyLeaderboardResultDto,
  SaveAnswersDto,
  StudentAttemptDto,
  StudentChallengeDto,
  StudentQuestionDto,
  SubmitChallengeDto,
  SubmitChallengeResponseDto,
  UpdateChallengeDto,
} from "./challenges.dto.js";
import type {
  ChallengeQuestion,
  WeeklyChallengeDocument,
} from "./schemas/weekly-challenge.schema.js";
import type { ChallengeAttemptDocument } from "./schemas/challenge-attempt.schema.js";

@Injectable()
export class ChallengesService {
  constructor(
    private readonly weeklyChallengesRepository: WeeklyChallengesRepository,
    private readonly challengeAttemptsRepository: ChallengeAttemptsRepository,
    private readonly classesRepository: ClassesRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly activitiesRepository: ActivitiesRepository,
    private readonly xpEventsRepository: XpEventsRepository,
    private readonly streakService: StreakService,
    @InjectConnection() private readonly connection: Connection,
    @Optional() private readonly usersRepository?: UsersRepository,
    @Optional() private readonly mediaService?: MediaService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  private async isCurrentTeacher(userId: string, teacherId: string): Promise<boolean> {
    if (userId !== teacherId) return false;
    const user = await this.usersRepository?.findByClerkId(userId);
    return user?.role === "teacher" && user.status === "active";
  }

  private validateSchedule(
    year: number,
    weekNumber: number,
    startAtStr: string,
    deadlineStr: string
  ): { startAt: Date; deadline: Date } {
    const { startAtWindow, deadlineWindow } = getVietnamWeekDateRange(
      year,
      weekNumber
    );
    const actualWeek = getVietnamIsoWeekAndYear(startAtWindow);
    if (actualWeek.year !== year || actualWeek.weekNumber !== weekNumber) {
      throw new BadRequestException({ code: "CHALLENGE_INVALID_WEEK", message: "Tuần ISO không tồn tại trong năm đã chọn." });
    }
    const startAt = new Date(startAtStr);
    const deadline = new Date(deadlineStr);

    if (Number.isNaN(startAt.getTime()) || Number.isNaN(deadline.getTime())) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Thời điểm mở đề hoặc hạn nộp không phải định dạng ngày hợp lệ.",
      });
    }

    if (startAt.getTime() >= deadline.getTime()) {
      throw new BadRequestException({
        code: "CHALLENGE_INVALID_SCHEDULE",
        message: "Thời điểm mở đề phải trước hạn nộp.",
      });
    }

    if (startAt.getTime() < startAtWindow.getTime()) {
      throw new BadRequestException({
        code: "CHALLENGE_START_BEFORE_WEEK_START",
        message:
          "Thời điểm bắt đầu phải từ Thứ Hai 00:00:00 UTC+7 của tuần đó.",
      });
    }

    if (deadline.getTime() > deadlineWindow.getTime()) {
      throw new BadRequestException({
        code: "CHALLENGE_DEADLINE_AFTER_WEEK_END",
        message:
          "Hạn nộp phải trước hoặc vào Chủ nhật 23:59:59 UTC+7 của tuần đó.",
      });
    }

    return { startAt, deadline };
  }

  private validateQuestions(
    dtos?: ChallengeQuestionDto[]
  ): ChallengeQuestion[] {
    if (!dtos || dtos.length === 0) return [];

    if (dtos.length > 50) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Đề thi không được vượt quá 50 câu hỏi.",
      });
    }

    const seenIds = new Set<string>();
    const formatted: ChallengeQuestion[] = [];

    for (const q of dtos) {
      const questionId = q.questionId && q.questionId.trim() ? q.questionId.trim() : randomUUID();
      if (seenIds.has(questionId)) {
        throw new BadRequestException({
          code: "DUPLICATE_QUESTION_ID",
          message: `ID câu hỏi '${questionId}' bị trùng lặp trong đề thi.`,
        });
      }
      seenIds.add(questionId);

      const prompt = q.prompt ? q.prompt.trim() : "";
      if (!prompt) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_PROMPT",
          message: "Nội dung câu hỏi không được để trống.",
        });
      }

      if (!q.options || q.options.length < 2 || q.options.length > 6) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_OPTIONS",
          message: "Mỗi câu hỏi phải có từ 2 đến 6 lựa chọn đáp án.",
        });
      }

      if (q.options.some((opt) => !opt || !opt.trim())) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_OPTIONS",
          message: "Lựa chọn đáp án không được để trống.",
        });
      }

      if (
        typeof q.correctIndex !== "number" ||
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex >= q.options.length
      ) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_CORRECT_INDEX",
          message: `Chỉ số đáp án đúng phải từ 0 đến ${q.options.length - 1}.`,
        });
      }

      const explanation = q.explanation ? q.explanation.trim() : "";
      if (!explanation) {
        throw new BadRequestException({
          code: "CHALLENGE_MISSING_EXPLANATION",
          message: "Mỗi câu hỏi thử thách phải có giải thích chi tiết.",
        });
      }

      formatted.push({
        questionId,
        prompt,
        audioAssetId: q.audioAssetId ? q.audioAssetId.trim() : null,
        options: q.options.map((opt) => opt.trim()),
        correctIndex: q.correctIndex,
        explanation,
      });
    }

    return formatted;
  }

  private async checkQuestionsNotPublishedPractice(
    questions: ChallengeQuestion[]
  ): Promise<void> {
    if (!questions || questions.length === 0) return;

    const practicePrompts = await this.activitiesRepository.getPracticePrompts();
    const practiceSet = new Set(practicePrompts);

    for (const q of questions) {
      if (practiceSet.has(q.prompt.trim().toLowerCase())) {
        throw new BadRequestException({
          code: "CHALLENGE_QUESTION_ALREADY_PUBLIC",
          message: `Câu hỏi '${q.prompt}' trùng với câu luyện tập đã công khai lời giải. Thử thách tuần phải soạn câu hỏi riêng.`,
        });
      }
    }
  }

  private formatTeacherChallenge(doc: WeeklyChallengeDocument) {
    return {
      id: doc._id.toString(),
      classId: doc.classId.toString(),
      weekNumber: doc.weekNumber,
      year: doc.year,
      title: doc.title,
      status: doc.status,
      startAt: doc.startAt,
      deadline: doc.deadline,
      questions: doc.questions.map((q) => ({
        questionId: q.questionId,
        prompt: q.prompt,
        audioAssetId: q.audioAssetId || null,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      })),
      totalQuestions: doc.questions.length,
      version: doc.version,
      isLocked: doc.isLocked,
      firstAttemptAt: doc.firstAttemptAt || null,
      createdBy: doc.createdBy,
      createdAt: (doc as any).createdAt,
      updatedAt: (doc as any).updatedAt,
    };
  }

  async createChallenge(
    teacherClerkUserId: string,
    classId: string,
    dto: CreateChallengeDto
  ) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherClerkUserId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Chỉ giáo viên sở hữu lớp mới có quyền tạo thử thách tuần.",
      });
    }

    if (cls.status !== "active") {
      throw new BadRequestException({
        code: "CLASS_NOT_ACTIVE",
        message: "Không thể tạo thử thách cho lớp học không hoạt động.",
      });
    }

    const { startAt, deadline } = this.validateSchedule(
      dto.year,
      dto.weekNumber,
      dto.startAt,
      dto.deadline
    );

    const existing = await this.weeklyChallengesRepository.findByClassAndWeek(
      classId,
      dto.weekNumber,
      dto.year
    );
    if (existing) {
      throw new ConflictException({
        code: "CHALLENGE_ALREADY_EXISTS_FOR_WEEK",
        message: `Thử thách cho tuần ${dto.weekNumber} năm ${dto.year} trong lớp này đã tồn tại. Mỗi lớp chỉ có duy nhất 1 thử thách/tuần.`,
      });
    }

    const questions = this.validateQuestions(dto.questions);
    await this.checkQuestionsNotPublishedPractice(questions);

    try {
      const created = await this.weeklyChallengesRepository.create({
        classId: cls._id.toString(),
        weekNumber: dto.weekNumber,
        year: dto.year,
        title: dto.title.trim(),
        status: "draft",
        startAt,
        deadline,
        questions,
        version: 1,
        isLocked: false,
        firstAttemptAt: null,
        createdBy: teacherClerkUserId,
      });

      return this.formatTeacherChallenge(created);
    } catch (err: any) {
      if (err.code === 11000) {
        throw new ConflictException({
          code: "CHALLENGE_ALREADY_EXISTS_FOR_WEEK",
          message: `Thử thách cho tuần ${dto.weekNumber} năm ${dto.year} trong lớp này đã tồn tại. Mỗi lớp chỉ có duy nhất 1 thử thách/tuần.`,
        });
      }
      throw err;
    }
  }

  async assertTeacherClass(teacherClerkUserId: string, classId: string) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherClerkUserId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Chỉ giáo viên sở hữu lớp mới có quyền xem danh sách thử thách.",
      });
    }

  }

  async listTeacherChallenges(teacherClerkUserId: string, classId: string) {
    await this.assertTeacherClass(teacherClerkUserId, classId);
    const challenges = await this.weeklyChallengesRepository.findByClassId(classId);
    return challenges.map((c) => this.formatTeacherChallenge(c));
  }

  async getTeacherChallenge(
    teacherClerkUserId: string,
    classId: string,
    challengeId: string
  ) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherClerkUserId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Chỉ giáo viên sở hữu lớp mới có quyền xem chi tiết thử thách.",
      });
    }

    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge || challenge.classId.toString() !== classId) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại trong lớp này.`,
      });
    }

    return this.formatTeacherChallenge(challenge);
  }

  async updateChallenge(
    teacherClerkUserId: string,
    classId: string,
    challengeId: string,
    dto: UpdateChallengeDto
  ) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherClerkUserId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Chỉ giáo viên sở hữu lớp mới có quyền chỉnh sửa thử thách.",
      });
    }

    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge || challenge.classId.toString() !== classId) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại trong lớp này.`,
      });
    }

    if (challenge.isLocked) {
      throw new ConflictException({
        code: "CHALLENGE_LOCKED_ATTEMPTS_EXIST",
        message: "Không thể chỉnh sửa đề thi vì đã có học sinh bắt đầu làm bài.",
      });
    }

    if (challenge.status === "closed") {
      throw new BadRequestException({
        code: "CHALLENGE_CLOSED",
        message: "Không thể chỉnh sửa thử thách đã đóng.",
      });
    }

    const weekNumber = dto.weekNumber ?? challenge.weekNumber;
    const year = dto.year ?? challenge.year;

    if (dto.weekNumber !== undefined || dto.year !== undefined) {
      const existing = await this.weeklyChallengesRepository.findByClassAndWeek(
        classId,
        weekNumber,
        year
      );
      if (existing && existing._id.toString() !== challengeId) {
        throw new ConflictException({
          code: "CHALLENGE_ALREADY_EXISTS_FOR_WEEK",
          message: `Thử thách cho tuần ${weekNumber} năm ${year} trong lớp này đã tồn tại.`,
        });
      }
    }

    const startAtStr = dto.startAt ?? challenge.startAt.toISOString();
    const deadlineStr = dto.deadline ?? challenge.deadline.toISOString();

    const { startAt, deadline } = this.validateSchedule(
      year,
      weekNumber,
      startAtStr,
      deadlineStr
    );

    let questions = challenge.questions;
    if (dto.questions !== undefined) {
      questions = this.validateQuestions(dto.questions);
      await this.checkQuestionsNotPublishedPractice(questions);
    }

    const updateData: Partial<WeeklyChallengeDocument> = {
      title: dto.title !== undefined ? dto.title.trim() : challenge.title,
      weekNumber,
      year,
      startAt,
      deadline,
      questions,
      version: challenge.version + 1,
    };

    const updated = await this.weeklyChallengesRepository.updateIfUnlocked(
      challengeId,
      updateData as any,
      challenge.version
    );
    if (!updated) await this.throwMutationConflict(challengeId);
    if (updated?.status === "published" && (dto.startAt !== undefined || dto.deadline !== undefined)) {
      await this.notifications?.advanceQueued([`learning.challenge:${challengeId}`, `learning.challenge.result:${challengeId}`]);
    }
    return this.formatTeacherChallenge(updated!);
  }

  async publishChallenge(
    teacherClerkUserId: string,
    classId: string,
    challengeId: string
  ) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherClerkUserId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Chỉ giáo viên sở hữu lớp mới có quyền xuất bản thử thách.",
      });
    }

    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge || challenge.classId.toString() !== classId) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại trong lớp này.`,
      });
    }

    if (challenge.isLocked) {
      throw new ConflictException({
        code: "CHALLENGE_LOCKED_ATTEMPTS_EXIST",
        message: "Không thể chỉnh sửa đề thi vì đã có học sinh bắt đầu làm bài.",
      });
    }

    if (challenge.status === "closed") {
      throw new BadRequestException({
        code: "CHALLENGE_CLOSED",
        message: "Không thể xuất bản thử thách đã đóng.",
      });
    }

    // BR-05 & BR-07: Validation checks before publishing
    if (!challenge.questions || challenge.questions.length === 0) {
      throw new BadRequestException({
        code: "CHALLENGE_NO_QUESTIONS",
        message: "Không thể xuất bản đề thi rỗng; cần ít nhất 1 câu hỏi.",
      });
    }

    for (let i = 0; i < challenge.questions.length; i++) {
      const q = challenge.questions[i]!;
      if (!q.prompt || !q.prompt.trim()) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_PROMPT",
          message: `Câu hỏi thứ ${i + 1} thiếu nội dung câu hỏi.`,
        });
      }

      if (!q.options || q.options.length < 2 || q.options.length > 6) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_OPTIONS",
          message: `Câu hỏi '${q.prompt}' phải có từ 2 đến 6 lựa chọn đáp án.`,
        });
      }

      if (q.options.some((opt) => !opt || !opt.trim())) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_OPTIONS",
          message: `Câu hỏi '${q.prompt}' có lựa chọn đáp án để trống.`,
        });
      }

      if (
        typeof q.correctIndex !== "number" ||
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex >= q.options.length
      ) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_CORRECT_INDEX",
          message: `Câu hỏi '${q.prompt}' có chỉ số đáp án đúng không hợp lệ.`,
        });
      }

      if (!q.explanation || !q.explanation.trim()) {
        throw new BadRequestException({
          code: "CHALLENGE_MISSING_EXPLANATION",
          message: `Câu hỏi '${q.prompt}' thiếu giải thích chi tiết.`,
        });
      }
    }

    // Check against published practice questions
    await this.checkQuestionsNotPublishedPractice(challenge.questions);

    for (const question of challenge.questions) {
      if (question.audioAssetId) {
        if (!this.mediaService) throw new BadRequestException({ code: "CHALLENGE_AUDIO_UNAVAILABLE", message: "Challenge audio cannot be verified." });
        await this.mediaService.verifyChallengeAudio(question.audioAssetId, classId, teacherClerkUserId);
      }
    }

    // Validate schedule bounds
    this.validateSchedule(
      challenge.year,
      challenge.weekNumber,
      challenge.startAt.toISOString(),
      challenge.deadline.toISOString()
    );

    const updated = await this.weeklyChallengesRepository.updateIfUnlocked(challengeId, {
      status: "published",
      version: challenge.version + 1,
    }, challenge.version);
    if (!updated) await this.throwMutationConflict(challengeId);

    const actionUrl = `/classes?classId=${classId}&tab=challenge`;
    await this.notifications?.emit({
      eventKey: `learning.challenge:${challengeId}`, type: "LEARNING", classId, actionUrl,
      title: "Bài thi mới trong lớp", message: "Một bài thi đã mở. Vào lớp để xem thời hạn và làm bài.",
      titleEn: "New class exam", messageEn: "An exam is open. Visit your class to see the deadline and take it.",
      eventRef: { kind: "CHALLENGE", id: challengeId }, nextAttemptAt: updated!.startAt,
    });
    await this.notifications?.emit({
      eventKey: `learning.challenge.result:${challengeId}`, type: "LEARNING", classId, actionUrl,
      title: "Đã có kết quả bài thi", message: "Vào lớp để xem kết quả của bạn.",
      titleEn: "Exam results are available", messageEn: "Visit your class to view your result.",
      eventRef: { kind: "CHALLENGE_RESULT", id: challengeId }, nextAttemptAt: updated!.deadline,
    });
    return this.formatTeacherChallenge(updated!);
  }

  private async throwMutationConflict(challengeId: string): Promise<never> {
    const latest = await this.weeklyChallengesRepository.findById(challengeId);
    throw new ConflictException({
      code: latest?.isLocked ? "CHALLENGE_LOCKED_ATTEMPTS_EXIST" : "CHALLENGE_VERSION_CONFLICT",
      message: "Đề đã khóa hoặc được cập nhật từ phiên khác; vui lòng tải lại.",
    });
  }

  async getCurrentChallenge(
    userClerkUserId: string,
    classId: string
  ): Promise<StudentChallengeDto | ReturnType<ChallengesService["formatTeacherChallenge"]> | null> {
    const cls = await this.classesRepository.findById(classId);
    if (!cls || cls.status !== "active") {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found or inactive.`,
      });
    }

    const isTeacher = await this.isCurrentTeacher(userClerkUserId, cls.teacherId);

    if (!isTeacher) {
      const membership = await this.membershipsRepository.find(
        userClerkUserId,
        classId
      );
      if (!membership || membership.status !== "approved") {
        throw new ForbiddenException({
          code: "FORBIDDEN_CLASS_ACCESS",
          message: "Chỉ thành viên đã được duyệt mới có quyền truy cập thử thách của lớp.",
        });
      }
    }

    const { year, weekNumber } = getVietnamIsoWeekAndYear(new Date());

    if (isTeacher) {
      const challenge = await this.weeklyChallengesRepository.findByClassAndWeek(
        classId,
        weekNumber,
        year
      );
      if (!challenge) return null;
      return this.formatTeacherChallenge(challenge);
    }

    // Student view: only published challenge, NO correctIndex and NO explanation
    const challenge = await this.weeklyChallengesRepository.findCurrentPublishedForClass(
      classId,
      weekNumber,
      year
    );

    if (!challenge) return null;

    const studentQuestions: StudentQuestionDto[] = challenge.questions.map((q) => ({
      questionId: q.questionId,
      prompt: q.prompt,
      audioAssetId: q.audioAssetId || null,
      options: q.options,
    }));

    return {
      id: challenge._id.toString(),
      classId: challenge.classId.toString(),
      weekNumber: challenge.weekNumber,
      year: challenge.year,
      title: challenge.title,
      status: challenge.status,
      startAt: challenge.startAt,
      deadline: challenge.deadline,
      totalQuestions: challenge.questions.length,
      questions: studentQuestions,
    };
  }

  private formatStudentAttempt(
    doc: ChallengeAttemptDocument,
    isPastDeadline = false
  ): StudentAttemptDto {
    const dto: StudentAttemptDto = {
      id: doc._id.toString(),
      challengeId: doc.challengeId.toString(),
      classId: doc.classId.toString(),
      userId: doc.userId,
      status: doc.status,
      startedAt: doc.startedAt,
      submittedAt: doc.submittedAt || null,
      durationSeconds: doc.durationSeconds || null,
      revision: doc.revision,
      answers: doc.answers
        ? doc.answers.map((a) => ({
            questionId: a.questionId,
            selectedIndex: a.selectedIndex,
            updatedAt: a.updatedAt,
          }))
        : [],
      totalQuestions: doc.totalQuestions || 0,
    };
    if (isPastDeadline && doc.status === "submitted") {
      dto.score = doc.score ?? null;
      dto.correctCount = doc.correctCount ?? null;
    }
    return dto;
  }

  async startChallenge(
    userClerkUserId: string,
    challengeId: string
  ): Promise<{ attempt: StudentAttemptDto; isNew: boolean }> {
    const session = await this.connection.startSession();
    let result: { attempt: StudentAttemptDto; isNew: boolean } | undefined;
    try {
      await session.withTransaction(async () => {
        result = undefined;
        const challenge = await this.weeklyChallengesRepository.findById(challengeId, session);
        if (!challenge) {
          throw new NotFoundException({ code: "CHALLENGE_NOT_FOUND", message: "Không tìm thấy thử thách." });
        }
        if (challenge.status !== "published") {
          throw new BadRequestException({ code: "CHALLENGE_NOT_PUBLISHED", message: "Thử thách chưa xuất bản hoặc đã kết thúc." });
        }
        const classId = challenge.classId.toString();
        const cls = await this.classesRepository.findById(classId, session);
        if (!cls || cls.status !== "active") {
          throw new NotFoundException({ code: "CLASS_NOT_FOUND", message: "Lớp không tồn tại hoặc đã ngừng hoạt động." });
        }
        if (cls.teacherId === userClerkUserId) {
          throw new ForbiddenException({ code: "TEACHER_CANNOT_ATTEMPT", message: "Giáo viên không thể làm thử thách của lớp." });
        }
        const membership = await this.membershipsRepository.find(userClerkUserId, classId, session);
        if (!membership || membership.status !== "approved") {
          throw new ForbiddenException({ code: "FORBIDDEN_CLASS_ACCESS", message: "Chỉ thành viên hiện được duyệt mới có quyền làm bài." });
        }
        const now = new Date();
        if (now < challenge.startAt) {
          throw new BadRequestException({ code: "CHALLENGE_NOT_STARTED", message: "Thử thách chưa mở." });
        }
        if (now >= challenge.deadline) {
          throw new BadRequestException({ code: "CHALLENGE_DEADLINE_PASSED", message: "Thử thách đã đến hạn đóng cổng." });
        }
        const existing = await this.challengeAttemptsRepository.findByChallengeAndUser(challengeId, userClerkUserId, session);
        if (existing) {
          result = { attempt: this.formatStudentAttempt(existing), isNew: false };
          return;
        }
        // Fence membership changes and commit the first lock together with its attempt.
        const approved = await this.membershipsRepository.lockApprovedForSubmit(userClerkUserId, classId, session);
        if (!approved) {
          throw new ForbiddenException({ code: "FORBIDDEN_CLASS_ACCESS", message: "Quyền thành viên đã thay đổi trước khi bắt đầu." });
        }
        await this.weeklyChallengesRepository.lockChallenge(challengeId, now, session);
        const created = await this.challengeAttemptsRepository.create({
          challengeId, classId, userId: userClerkUserId, status: "in_progress",
          startedAt: now, submittedAt: null, durationSeconds: null, answers: [],
          revision: 1, score: null, correctCount: null, totalQuestions: challenge.questions.length,
        }, session);
        result = { attempt: this.formatStudentAttempt(created), isNew: true };
      });
      if (!result) throw new Error("Start transaction completed without a result");
      return result;
    } catch (error: any) {
      if (error.code === 11000) {
        const winner = await this.challengeAttemptsRepository.findByChallengeAndUser(challengeId, userClerkUserId);
        if (winner) return { attempt: this.formatStudentAttempt(winner), isNew: false };
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async getAttempt(
    userClerkUserId: string,
    challengeId: string,
    asOfDate?: Date
  ): Promise<StudentAttemptDto> {
    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại.`,
      });
    }

    const cls = await this.classesRepository.findById(challenge.classId.toString());
    if (!cls || cls.status !== "active") {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: "Lớp học không tồn tại hoặc đã ngừng hoạt động.",
      });
    }

    const membership = await this.membershipsRepository.find(
      userClerkUserId,
      challenge.classId.toString()
    );
    if (!membership || membership.status !== "approved") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Chỉ thành viên đã được duyệt vào lớp mới có quyền truy cập bài làm.",
      });
    }

    const attempt = await this.challengeAttemptsRepository.findByChallengeAndUser(
      challengeId,
      userClerkUserId
    );
    if (!attempt) {
      throw new NotFoundException({
        code: "CHALLENGE_ATTEMPT_NOT_FOUND",
        message: "Chưa có lượt làm bài nào cho thử thách này.",
      });
    }

    const now = asOfDate ?? new Date();
    const isPastDeadline = now >= new Date(challenge.deadline);
    return this.formatStudentAttempt(attempt, isPastDeadline);
  }

  async getLeaderboard(
    userClerkUserId: string,
    challengeId: string,
    query?: LeaderboardQueryDto,
    asOfDate?: Date
  ): Promise<LeaderboardResponseDto> {
    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại.`,
      });
    }

    const cls = await this.classesRepository.findById(challenge.classId.toString());
    if (!cls || cls.status !== "active") {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: "Lớp học không tồn tại hoặc đã ngừng hoạt động.",
      });
    }

    const isTeacher = await this.isCurrentTeacher(userClerkUserId, cls.teacherId);
    if (!isTeacher) {
      const membership = await this.membershipsRepository.find(
        userClerkUserId,
        challenge.classId.toString()
      );
      if (!membership || membership.status !== "approved") {
        throw new ForbiddenException({
          code: "FORBIDDEN_CLASS_ACCESS",
          message: "Chỉ thành viên đã được duyệt vào lớp mới có quyền xem bảng xếp hạng.",
        });
      }
    }

    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));

    const now = asOfDate ?? new Date();
    const isPastDeadline = now >= new Date(challenge.deadline);

    if (!isPastDeadline) {
      return {
        status: "pending_deadline",
        challengeId: challenge._id.toString(),
        classId: challenge.classId.toString(),
        title: challenge.title,
        deadline: challenge.deadline,
        publishAt: challenge.deadline,
        isPublished: false,
        totalSubmissions: 0,
        items: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
        myResult: null,
      };
    }

    // Dynamic membership filtering: ONLY approved members of the class
    const approvedMemberships = await this.membershipsRepository.findApprovedByClassId(
      challenge.classId.toString()
    );
    const approvedUserIds = new Set(approvedMemberships.map((m) => m.userId));

    // Fetch all submitted attempts for this challenge
    const submittedAttempts = await this.challengeAttemptsRepository.findSubmittedByChallenge(
      challengeId
    );

    // Keep only submitted attempts belonging to currently approved members
    const validAttempts = submittedAttempts.filter((a) =>
      approvedUserIds.has(a.userId)
    );

    // Sort valid attempts:
    // 1. Raw score descending (highest score first)
    // 2. Duration seconds ascending (fastest completion first)
    // 3. Stable tie-breaker by userId ascending
    validAttempts.sort((a, b) => {
      const scoreA = a.score ?? 0;
      const scoreB = b.score ?? 0;
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      const durA = a.durationSeconds ?? 0;
      const durB = b.durationSeconds ?? 0;
      if (durA !== durB) {
        return durA - durB;
      }
      return a.userId.localeCompare(b.userId);
    });

    // Compute Standard Competition Ranking ("1224", e.g. 1, 1, 3) over entire valid dataset
    interface RankedAttempt {
      rank: number;
      attempt: (typeof validAttempts)[number];
    }
    const ranked: RankedAttempt[] = [];
    let currentRank = 1;
    for (let i = 0; i < validAttempts.length; i++) {
      const current = validAttempts[i]!;
      if (i > 0) {
        const prev = validAttempts[i - 1]!;
        const currentScore = current.score ?? 0;
        const prevScore = prev.score ?? 0;
        const currentDur = current.durationSeconds ?? 0;
        const prevDur = prev.durationSeconds ?? 0;
        if (currentScore === prevScore && currentDur === prevDur) {
          ranked.push({ rank: currentRank, attempt: current });
          continue;
        }
      }
      currentRank = i + 1;
      ranked.push({ rank: currentRank, attempt: current });
    }

    // Lookup user display names
    const clerkUserIds = validAttempts.map((a) => a.userId);
    const userMap = new Map<string, { displayName?: string; fullName?: string }>();
    if (this.usersRepository && clerkUserIds.length > 0) {
      const userDocs = await this.usersRepository.findByClerkIds(clerkUserIds);
      for (const u of userDocs) {
        userMap.set(u.clerkUserId, u);
      }
    }

    // Pagination over ranked attempts
    const total = ranked.length;
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;
    const startIndex = (page - 1) * limit;
    const pagedRanked = ranked.slice(startIndex, startIndex + limit);

    const items: LeaderboardItemDto[] = pagedRanked.map(({ rank, attempt }) => {
      const u = userMap.get(attempt.userId);
      const displayName = u?.displayName?.trim() || u?.fullName?.trim() || "Học sinh";
      return {
        rank,
        displayName,
        score: attempt.score ?? 0,
        durationSeconds: attempt.durationSeconds ?? 0,
        submittedAt: attempt.submittedAt ?? attempt.startedAt,
        isMe: attempt.userId === userClerkUserId,
      };
    });

    // Determine caller's personal result (only if caller has submitted and is approved)
    const myRanked = ranked.find((r) => r.attempt.userId === userClerkUserId);
    let myResult: MyLeaderboardResultDto | null = null;

    if (myRanked) {
      const myAttempt = myRanked.attempt;
      const myUser = userMap.get(userClerkUserId);
      const myDisplayName = myUser?.displayName?.trim() || myUser?.fullName?.trim() || "Học sinh";
      const questionMap = new Map(challenge.questions.map((q) => [q.questionId, q]));
      const myAnswers: MyLeaderboardAnswerDto[] = (myAttempt.answers || []).map((ans) => {
        const q = questionMap.get(ans.questionId);
        const isCorrect = q ? ans.selectedIndex === q.correctIndex : false;
        return {
          questionId: ans.questionId,
          selectedIndex: ans.selectedIndex,
          isCorrect,
        };
      });

      myResult = {
        rank: myRanked.rank,
        displayName: myDisplayName,
        score: myAttempt.score ?? 0,
        durationSeconds: myAttempt.durationSeconds ?? 0,
        submittedAt: myAttempt.submittedAt ?? myAttempt.startedAt,
        correctCount: myAttempt.correctCount ?? null,
        totalQuestions: myAttempt.totalQuestions ?? challenge.questions.length,
        answers: myAnswers,
      };
    }

    // Questions and explanations are revealed after deadline
    const questions: LeaderboardQuestionDto[] = challenge.questions.map((q) => ({
      questionId: q.questionId,
      prompt: q.prompt,
      audioAssetId: q.audioAssetId || null,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }));

    return {
      status: "published",
      challengeId: challenge._id.toString(),
      classId: challenge.classId.toString(),
      title: challenge.title,
      deadline: challenge.deadline,
      publishAt: challenge.deadline,
      isPublished: true,
      totalSubmissions: total,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
      myResult,
      questions,
    };
  }

  async saveAnswers(
    userClerkUserId: string,
    challengeId: string,
    dto: SaveAnswersDto
  ): Promise<StudentAttemptDto> {
    const challenge = await this.weeklyChallengesRepository.findById(challengeId);
    if (!challenge) {
      throw new NotFoundException({
        code: "CHALLENGE_NOT_FOUND",
        message: `Thử thách với id '${challengeId}' không tồn tại.`,
      });
    }

    const now = new Date();
    const deadline = new Date(challenge.deadline);
    if (now >= deadline) {
      throw new BadRequestException({
        code: "CHALLENGE_DEADLINE_PASSED",
        message: "Đã quá hạn chót nộp bài, không thể lưu thêm câu trả lời.",
      });
    }

    const membership = await this.membershipsRepository.find(
      userClerkUserId,
      challenge.classId.toString()
    );
    if (!membership || membership.status !== "approved") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Chỉ thành viên đã được duyệt vào lớp mới có quyền lưu bài làm.",
      });
    }

    const attempt = await this.challengeAttemptsRepository.findByChallengeAndUser(
      challengeId,
      userClerkUserId
    );
    if (!attempt) {
      throw new NotFoundException({
        code: "CHALLENGE_ATTEMPT_NOT_FOUND",
        message: "Chưa bắt đầu lượt làm bài thử thách này.",
      });
    }

    if (attempt.status === "submitted") {
      throw new ConflictException({
        code: "CHALLENGE_ATTEMPT_ALREADY_SUBMITTED",
        message: "Bài làm đã được nộp, không thể chỉnh sửa thêm đáp án.",
      });
    }

    if (attempt.status === "expired") {
      throw new BadRequestException({
        code: "CHALLENGE_ATTEMPT_EXPIRED",
        message: "Lượt làm bài đã hết hạn.",
      });
    }

    const questionMap = new Map(challenge.questions.map((q) => [q.questionId, q]));
    const formattedAnswersMap = new Map<
      string,
      { questionId: string; selectedIndex: number; updatedAt: Date }
    >();

    for (const ans of dto.answers) {
      const q = questionMap.get(ans.questionId);
      if (!q) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_QUESTION_ID",
          message: `Câu hỏi với ID '${ans.questionId}' không thuộc thử thách này.`,
        });
      }

      if (
        typeof ans.selectedIndex !== "number" ||
        !Number.isInteger(ans.selectedIndex) ||
        ans.selectedIndex < 0 ||
        ans.selectedIndex >= q.options.length
      ) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID_SELECTED_INDEX",
          message: `Lựa chọn '${ans.selectedIndex}' cho câu hỏi '${q.prompt}' không hợp lệ.`,
        });
      }

      formattedAnswersMap.set(ans.questionId, {
        questionId: ans.questionId,
        selectedIndex: ans.selectedIndex,
        updatedAt: now,
      });
    }

    const formattedAnswers = Array.from(formattedAnswersMap.values());

    const updated = await this.challengeAttemptsRepository.saveAnswersWithRevision(
      attempt._id.toString(),
      dto.revision,
      formattedAnswers
    );

    if (!updated) {
      const latest = await this.challengeAttemptsRepository.findById(
        attempt._id.toString()
      );
      if (latest && latest.status !== "in_progress") {
        throw new ConflictException({
          code: "CHALLENGE_ATTEMPT_ALREADY_SUBMITTED",
          message: "Bài làm đã nộp từ phiên khác, không thể lưu thêm.",
        });
      }

      throw new ConflictException({
        code: "CHALLENGE_ATTEMPT_REVISION_CONFLICT",
        message: "Xung đột phiên lưu tạm. Dữ liệu đã được cập nhật từ phiên khác.",
        currentRevision: latest?.revision ?? attempt.revision,
      });
    }

    return this.formatStudentAttempt(updated);
  }

  async submitChallenge(
    userClerkUserId: string,
    challengeId: string,
    dto: SubmitChallengeDto,
    fingerprint?: string,
    asOfDate?: Date
  ): Promise<SubmitChallengeResponseDto> {
    const session = await this.connection.startSession();
    let result: SubmitChallengeResponseDto | undefined;
    try {
      await session.withTransaction(async () => {
        result = undefined;
        const challenge = await this.weeklyChallengesRepository.findById(challengeId, session);
        if (!challenge) {
          throw new NotFoundException({
            code: "CHALLENGE_NOT_FOUND",
            message: "Không tìm thấy thử thách.",
          });
        }
        const classId = challenge.classId.toString();
        const cls = await this.classesRepository.findById(classId, session);
        if (!cls || cls.status !== "active") {
          throw new NotFoundException({
            code: "CLASS_NOT_FOUND",
            message: "Lớp học không tồn tại hoặc đã ngừng hoạt động.",
          });
        }
        if (cls.teacherId === userClerkUserId) {
          throw new ForbiddenException({
            code: "TEACHER_CANNOT_ATTEMPT",
            message: "Giáo viên không thể nộp thử thách của lớp.",
          });
        }
        const membership = await this.membershipsRepository.find(
          userClerkUserId, classId, session
        );
        if (!membership || membership.status !== "approved") {
          throw new ForbiddenException({
            code: "FORBIDDEN_CLASS_ACCESS",
            message: "Chỉ thành viên hiện được duyệt mới có quyền nộp bài.",
          });
        }
        const attempt = await this.challengeAttemptsRepository.findByChallengeAndUser(
          challengeId, userClerkUserId, session
        );
        if (!attempt) {
          throw new NotFoundException({
            code: "CHALLENGE_ATTEMPT_NOT_FOUND",
            message: "Chưa bắt đầu lượt làm bài thử thách này.",
          });
        }
        const response = (xpAwarded: number, isNewReward: boolean): SubmitChallengeResponseDto => ({
          status: "submitted",
          attemptId: attempt._id.toString(),
          challengeId: challenge._id.toString(),
          submittedAt: attempt.submittedAt!,
          publishAt: challenge.deadline,
          reward: { xpAwarded, isNewReward, streakActive: true },
        });
        if (attempt.status === "submitted") {
          if (attempt.operationKey !== dto.operationKey) {
            throw new ConflictException({
              code: "CHALLENGE_ALREADY_SUBMITTED",
              message: "Bài làm đã được nộp từ trước.",
            });
          }
          result = response(0, false);
          return;
        }
        if (attempt.status !== "in_progress") {
          throw new BadRequestException({
            code: "CHALLENGE_ATTEMPT_EXPIRED",
            message: "Lượt làm bài đã hết hạn.",
          });
        }
        if (challenge.status !== "published" || !challenge.isLocked) {
          throw new BadRequestException({
            code: "CHALLENGE_NOT_PUBLISHED",
            message: "Thử thách chưa xuất bản hoặc chưa khóa đề.",
          });
        }

        // A write to the membership serializes approval revocation with commit.
        const approved = await this.membershipsRepository.lockApprovedForSubmit(
          userClerkUserId, classId, session
        );
        if (!approved) {
          throw new ForbiddenException({
            code: "FORBIDDEN_CLASS_ACCESS",
            message: "Quyền thành viên đã thay đổi trước khi nộp bài.",
          });
        }

        const now = asOfDate ?? new Date();
        if (now < challenge.startAt) {
          throw new BadRequestException({
            code: "CHALLENGE_NOT_STARTED",
            message: "Thử thách chưa mở.",
          });
        }
        if (now >= challenge.deadline) {
          throw new BadRequestException({
            code: "CHALLENGE_DEADLINE_PASSED",
            message: "Đã đến hạn đóng cổng nộp bài.",
          });
        }
        const questions = challenge.questions;
        const questionMap = new Map(questions.map((q) => [q.questionId, q]));
        const answerMap = new Map<string, { questionId: string; selectedIndex: number; updatedAt: Date }>();
        for (const answer of attempt.answers ?? []) {
          answerMap.set(answer.questionId, {
            questionId: answer.questionId,
            selectedIndex: answer.selectedIndex,
            updatedAt: answer.updatedAt,
          });
        }
        for (const answer of dto.answers ?? []) {
          const question = questionMap.get(answer.questionId);
          if (!question) {
            throw new BadRequestException({
              code: "CHALLENGE_INVALID_QUESTION_ID",
              message: "Câu hỏi không thuộc thử thách.",
            });
          }
          if (!Number.isInteger(answer.selectedIndex) ||
              answer.selectedIndex < 0 ||
              answer.selectedIndex >= question.options.length) {
            throw new BadRequestException({
              code: "CHALLENGE_INVALID_SELECTED_INDEX",
              message: "Lựa chọn đáp án không hợp lệ.",
            });
          }
          answerMap.set(answer.questionId, {
            questionId: answer.questionId,
            selectedIndex: answer.selectedIndex,
            updatedAt: now,
          });
        }
        if (questions.length === 0 || answerMap.size !== questions.length ||
            questions.some((q) => !answerMap.has(q.questionId))) {
          throw new BadRequestException({
            code: "CHALLENGE_INCOMPLETE_SUBMISSION",
            message: "Bắt buộc trả lời đủ mọi câu trước khi nộp.",
          });
        }
        for (const [id, answer] of answerMap) {
          const question = questionMap.get(id);
          if (!question || !Number.isInteger(answer.selectedIndex) ||
              answer.selectedIndex < 0 ||
              answer.selectedIndex >= question.options.length) {
            throw new BadRequestException({
              code: "CHALLENGE_INVALID_SELECTED_INDEX",
              message: "Lựa chọn đáp án không hợp lệ.",
            });
          }
        }
        const finalAnswers = Array.from(answerMap.values());
        const correctCount = questions.reduce(
          (count, q) => count + (answerMap.get(q.questionId)!.selectedIndex === q.correctIndex ? 1 : 0),
          0
        );
        const durationSeconds = Math.max(
          0, Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)
        );
        const submitted = await this.challengeAttemptsRepository.submitAttempt(
          attempt._id.toString(),
          {
            status: "submitted",
            submittedAt: now,
            durationSeconds,
            score: 100 * correctCount / questions.length,
            correctCount,
            totalQuestions: questions.length,
            answers: finalAnswers,
            operationKey: dto.operationKey,
            clientFingerprint: fingerprint ?? operationFingerprint(
              userClerkUserId, "submit_challenge", attempt._id.toString(),
              { operationKey: dto.operationKey }
            ),
          },
          session
        );
        if (!submitted) {
          throw new ConflictException({
            code: "CHALLENGE_ALREADY_SUBMITTED",
            message: "Bài làm đã được nộp từ phiên khác.",
          });
        }
        const xp = await this.xpEventsRepository.recordEvent(
          userClerkUserId, attempt._id.toString(), "challenge_completion", 10, session
        );
        if (!xp.isNew) {
          throw new ConflictException({
            code: "CHALLENGE_REWARD_CONFLICT",
            message: "Thưởng của lượt này đã tồn tại.",
          });
        }
        await this.streakService.recordDailyActivity(userClerkUserId, now, session);
        result = {
          ...response(10, true),
          submittedAt: submitted.submittedAt!,
        };
      });
      if (!result) throw new Error("Submit transaction completed without a result");
      return result;
    } finally {
      await session.endSession();
    }
  }
}
