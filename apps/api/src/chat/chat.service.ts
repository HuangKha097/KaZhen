import { HttpException, Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { createHash, randomUUID } from "node:crypto";
import type { Connection } from "mongoose";
import { clerkAccount } from "../auth/clerk-account.js";
import { canReviewTeachers } from "../auth/teacher-review-permission.js";
import { ClassesService } from "../classes/classes.service.js";
import { LessonsRepository } from "../lessons/lessons.repository.js";
import { LessonVersionsRepository } from "../lessons/lesson-versions.repository.js";
import { PracticeService } from "../practice/practice.service.js";
import { HybridStore } from "../pdf-review/hybrid-store.js";
import { hybridAvailableForUser } from "../pdf-review/hybrid-policy.js";
import { StreakService } from "../progress/streak.service.js";
import { TeacherApplications, statusLabel } from "../teacher-applications/teacher-applications.service.js";
import { UsersService } from "../users/users.service.js";
import { dictionaryEvidence } from "./chat-dictionary.js";
import { canReadHelp, hasChatRole, helpArticle, namedPlanTiers, type PlanTier } from "./chat-help.js";
import { knowledgeCollection, retrievePdfKnowledge } from "./chat-knowledge.js";
import { cancelQueuedTutor, routeChat, routeHelp, runTutor, translatePracticeOptions, type ChatDecision } from "./chat-model.js";
import { isPlanFollowup, planAnswer } from "./chat-plans.js";
import { asksAboutApp, asksPersonalCredit, asksToTranslateOptions, chatError, chatModelText, chatRequestParts, classifyChat, feedbackReasons, isChatFollowup, isCurrentQuestionReference, normalizeChat, parseChatInput, requestedLessonNumber, requestedQuestionNumber, requestIdPattern, retentionDays, retrieveKnowledge, scopedChatMessage,
  type ChatIdentity, type ChatIntent, type FeedbackReason, type Reference } from "./chat-policy.js";
import { ChatStore, chatEntitlement, terminalChat, type ChatJob, type Provenance, type Reply } from "./chat-store.js";
import { ActivitiesRepository } from "../lessons/activities.repository.js";
import { knownPracticeTranslations, practiceTutorHint } from "./practice-tutor.js";

const outOfScope = "Mình chuyên hỗ trợ bạn học tiếng Trung và sử dụng KaZhen thôi nha. Bạn muốn mình giúp gì về bài học hôm nay?";
const inAssessment = "Mình có thể giúp bạn sử dụng KaZhen trong lúc làm bài. Hãy quay lại sau khi bài kiểm tra kết thúc hoặc kết quả đã được công bố để cùng xem lại.";
const temporaryFailure = { code: "SERVICE_UNAVAILABLE", text: "Có chút trục trặc rồi. Bạn thử lại giúp KaZhen nhé!" };
const learningIntents = new Set<ChatIntent>(["tutor", "practiceHint", "recentPractice", "recommend"]);
let chatPromptObserver: ((userId: string, promptHash: string, promptLength: number) => void) | null = null;
export function setChatPromptObserver(
  observer: ((userId: string, promptHash: string, promptLength: number) => void) | null,
) {
  chatPromptObserver = observer;
}

@Injectable()
export class ChatService {
  private readonly db;
  private readonly logger = new Logger(ChatService.name);

  constructor(@InjectConnection() connection: Connection, private readonly store: ChatStore, private readonly users: UsersService,
    private readonly classes: ClassesService, private readonly lessons: LessonsRepository,
    private readonly versions: LessonVersionsRepository, private readonly activities: ActivitiesRepository, private readonly practice: PracticeService,
    private readonly progress: StreakService, private readonly applications: TeacherApplications, private readonly pdfCredits: HybridStore) {
    this.db = connection.getClient().db(connection.name);
  }

  private async identity(userId: string): Promise<ChatIdentity> {
    const user = await this.users.findOrCreateFromClerk(userId);
    if (user.status !== "active") throw chatError(403, "ROLE_FORBIDDEN", "Tài khoản không còn hoạt động.");
    const teaches = user.role === "teacher";
    return { role: canReviewTeachers(userId) ? "admin" : teaches ? "teacher" : "student", teaches };
  }

  async entitlement(userId: string, checkTrial = false) {
    const account = await this.store.account(userId);
    const result = chatEntitlement(account);
    if (checkTrial && !result.trialGranted && !result.paid) {
      const profile = await clerkAccount(userId).catch(() => undefined);
      if (profile?.active && profile.emailVerified) {
        await this.store.grant(userId);
        return chatEntitlement(await this.store.account(userId));
      }
    }
    return result;
  }

  async accountEntitlement(userId: string, teaches: boolean) {
    const [tutor, pdf] = await Promise.all([this.entitlement(userId), teaches ? this.pdfCredits.entitlement(userId) : null]);
    return { ...tutor, pdf };
  }

  private async lesson(userId: string, lessonId: string, actor: ChatIdentity) {
    const lesson = await this.lessons.findById(lessonId);
    if (!lesson || lesson.opensAt && lesson.opensAt > new Date() || !lesson.publishedVersion ||
      !["published", "archived"].includes(lesson.status) || (lesson.scope === "class" &&
      !(lesson.classId && await this.classes.canAccessClassContent(userId, lesson.classId, actor.teaches)))) {
      throw chatError(403, "RESOURCE_FORBIDDEN", "Học liệu này không có sẵn trong ngữ cảnh hiện tại.");
    }
    return lesson;
  }

  private async allowed(userId: string, actor: ChatIdentity, access?: Provenance): Promise<boolean> {
    if (access?.role && !hasChatRole(actor, access.role)) return false;
    if (access?.lessonId) {
      try { await this.lesson(userId, access.lessonId, actor); } catch { return false; }
    }
    if (access?.documents?.length) {
      const docs = this.db.collection<{ _id: string; hash: string; audience: string }>(knowledgeCollection);
      const audiences = actor.teaches ? ["public", "teacher"] : actor.role === "student" ? ["public", "student"] : ["public"];
      if (await docs.countDocuments({ audience: { $in: audiences },
        $or: access.documents.map(doc => ({ _id: doc.id, hash: doc.hash })) }) !== access.documents.length) return false;
    }
    return (await Promise.all((access?.related ?? []).map(entry => this.allowed(userId, actor, entry)))).every(Boolean);
  }

  private async view(job: ChatJob | null, actor: ChatIdentity, priorChecks = new Map<string, Promise<boolean>>()) {
    if (!job || job.hidden || !job.input || job.expiresAt <= new Date()) return null;
    if (job.access?.role && !hasChatRole(actor, job.access.role)) return null;
    if (job.access?.lessonId) {
      const key = job.access.lessonId;
      if (!priorChecks.has(key)) priorChecks.set(key, this.allowed(job.userId, actor, { lessonId: key }));
      if (!await priorChecks.get(key)) return null;
    }
    if (job.access?.documents?.length) {
      const cacheKey = JSON.stringify(job.access.documents);
      if (!priorChecks.has(cacheKey)) priorChecks.set(cacheKey, this.allowed(job.userId, actor, { documents: job.access.documents }));
      if (!await priorChecks.get(cacheKey)) return null;
    }
    if (job.access?.related?.length && !await this.allowed(job.userId, actor, { related: job.access.related })) return null;
    return {
      id: job.requestId, input: job.input, state: job.state, reply: job.reply,
      createdAt: job.startedAt, retryAfter: job.retryAfter, feedback: job.feedback?.reason, creditCharged: job.creditCharged,
    };
  }

  async status(userId: string, checkTrial = false) {
    const actor = await this.identity(userId);
    const [entitlement, raw] = await Promise.all([this.entitlement(userId, checkTrial), this.store.history(userId)]);
    const checks = new Map<string, Promise<boolean>>();
    return { role: actor.role, entitlement, retentionDays,
      history: (await Promise.all(raw.map(job => this.view(job, actor, checks)))).filter(item => item !== null).reverse() };
  }

  async get(userId: string, requestId: string) {
    if (!requestIdPattern.test(requestId)) throw chatError(404, "NOT_FOUND", "Không tìm thấy yêu cầu.");
    const actor = await this.identity(userId);
    const job = await this.store.get(userId, requestId.toLowerCase());
    const request = await this.view(job, actor);
    if (!request) throw chatError(404, "NOT_FOUND", "Không tìm thấy yêu cầu.");
    return { request, ...(terminalChat.some(state => state === request.state) ? { entitlement: await this.entitlement(userId) } : {}) };
  }

  async send(userId: string, raw: unknown, setRetry: (seconds: number) => void) {
    const after = await this.store.rate(userId);
    if (after) {
      setRetry(after);
      throw chatError(429, "RATE_LIMITED", "Bạn gửi hơi nhanh. Hãy chờ rồi thử lại nhé.");
    }
    const input = parseChatInput(raw);
    if (chatPromptObserver) {
      try {
        const normalized = normalizeChat(input.message);
        const promptHash = createHash("sha256").update(normalized).digest("hex");
        chatPromptObserver(userId, promptHash, Array.from(input.message).length);
      } catch {
        // Security telemetry must never block valid chat requests
      }
    }
    const actor = await this.identity(userId);
    if (input.previousId) await this.get(userId, input.previousId);
    const { job, created } = await this.store.prepare(userId, input);
    if (created) void this.execute(job).catch(() => this.logger.warn("Chat request could not be finalized."));
    const request = await this.view(job, actor);
    if (!request) throw chatError(404, "NOT_FOUND", "Không tìm thấy yêu cầu.");
    return { request };
  }

  cancel(userId: string, requestId: string) {
    if (!requestIdPattern.test(requestId)) throw chatError(404, "NOT_FOUND", "Không tìm thấy yêu cầu.");
    return this.store.cancel(userId, requestId.toLowerCase());
  }

  clear(userId: string) { return this.store.clear(userId); }

  async report(userId: string, requestId: string, body: unknown) {
    const value = body as { reason?: FeedbackReason } | null;
    if (!value || typeof value !== "object" || Object.keys(value).length !== 1 ||
      !value.reason || !feedbackReasons.includes(value.reason)) {
      throw chatError(400, "INVALID_FEEDBACK", "Lý do phản hồi không hợp lệ.");
    }
    await this.get(userId, requestId);
    if (!await this.store.report(userId, requestId.toLowerCase(), value.reason)) {
      throw chatError(404, "NOT_FOUND", "Không tìm thấy câu trả lời.");
    }
  }

  private async examInProgress(userId: string) {
    const now = new Date();
    const active = await this.db.collection("challengeattempts").aggregate([
      { $match: { userId, status: { $in: ["in_progress", "submitted"] } } },
      { $lookup: { from: "weeklychallenges", localField: "challengeId", foreignField: "_id", as: "challenge" } },
      { $match: { "challenge.deadline": { $gt: now } } }, { $limit: 1 },
      { $project: { _id: 1 } },
    ]).next();
    if (active) return true;
    const drafts = await this.db.collection("openSubmissionHeads").aggregate<{ classId: unknown }>([
      { $match: { userId, $or: [{ currentSubmissionId: null }, { reopenPermit: { $ne: null } }] } },
      { $lookup: { from: "openActivities", localField: "activityId", foreignField: "_id", as: "activity" } },
      { $match: { "activity.status": "published" } },
      { $lookup: { from: "openActivityVersions", localField: "pinnedVersionId", foreignField: "_id", as: "version" } },
      { $unwind: "$version" },
      { $match: { $and: [
        { $or: [{ "version.snapshot.opensAt": null }, { "version.snapshot.opensAt": { $lte: now } }] },
        { $or: [{ "version.snapshot.deadline": null }, { "version.snapshot.deadline": { $gt: now } }] },
      ] } },
      { $group: { _id: "$classId" } }, { $project: { _id: 0, classId: "$_id" } },
    ]).toArray();
    for (const draft of drafts) {
      if (await this.classes.canAccessClassContent(userId, String(draft.classId))) return true;
    }
    return false;
  }

  private async execute(job: ChatJob) {
    const input = job.input!;
    const { context } = input;
    const userId = job.userId;
    let access: Provenance | undefined;
    const parts: Reply[] = [];
    const restrictions: Provenance[] = [];
    let partial = false;
    const finish = async (reply?: Reply, failed = false, retryable = false, restriction?: Provenance) => {
      if (restriction) restrictions.unshift(restriction);
      const [first, ...related] = restrictions;
      const evidence = first && (related.length ? { ...first, related } : first);
      const replies = reply ? [...parts, reply] : parts;
      const result = replies.length === 1 ? replies[0]! : {
        text: replies.map(item => item.text).join("\n\n"),
        action: replies.find(item => item.action)?.action,
        sources: replies.flatMap(item => item.sources ?? []),
        generated: reply?.generated,
        code: reply?.code,
        topic: (replies.find(item => item.topic === "plans") ?? replies.find(item => item.topic))?.topic,
        planTier: replies.find(item => item.planTier)?.planTier,
        unitId: reply?.unitId,
      };
      return this.store.finish(job, partial ? { ...result, text: result.text + "\n\nPhần còn lại nằm ngoài phạm vi hỗ trợ của mình." } : result, failed, retryable, evidence);
    };
    try {
      let actor = await this.identity(userId);
      const recent = (await this.store.history(userId)).filter(row => row.input?.context.tabId === context.tabId);
      const previous = recent.find(row => row.state === "COMPLETED" && row.reply && row.input);
      const samePlace = previous?.input?.context.page === context.page && previous.input.context.attemptId === context.attemptId &&
        (!context.lessonId || previous.access?.lessonId === context.lessonId);
      const previousAllowed = !!previous && await this.allowed(userId, actor, previous.access);
      const sameQuestion = Boolean(context.page === "practice" && context.attemptId && context.unitId &&
        previousAllowed && previous?.access?.role === actor.role &&
        previous.access.attemptId === context.attemptId && (previous.reply?.unitId ?? previous.input?.context.unitId) === context.unitId);
      const continuingHint = sameQuestion && previous?.reply?.code === "PRACTICE_HINT";
      const continuingTranslation = sameQuestion && previous?.reply?.code === "PRACTICE_TRANSLATION_LOCKED";
      const following = isChatFollowup(input.message);
      const continuingTutor = following && samePlace && Boolean(previous?.reply?.generated || previous?.access?.lessonId) &&
        previousAllowed;
      const scoped = scopedChatMessage(input.message, context, actor, continuingTutor);
      const previousPlan = previousAllowed && (previous?.reply?.topic === "plans" || !!previous?.reply?.planTier);
      const previousTiers = previousPlan ? namedPlanTiers(normalizeChat(previous.input?.message ?? "")) : [];
      const previousTier = previousPlan ? previous.reply?.planTier ?? (previousTiers.length === 1 ? previousTiers[0] : undefined) : undefined;
      // New explicit topics win. Short replies can refer back to an authorized help article or the same practice question.
      let legacyIntent = scoped.intent;
      if (legacyIntent === "unknown" && previousAllowed && previous?.reply?.topic) {
        if (previousPlan && isPlanFollowup(scoped.text)) legacyIntent = "plans";
        else if (following) legacyIntent = previous.reply.topic;
      }
      if ((continuingHint || continuingTranslation) && following && legacyIntent === "unknown") legacyIntent = "practiceHint";
      let decisions: ChatDecision[] | null = null;
      const useSemantic = process.env.CHAT_SEMANTIC_ROUTING !== "0";
      const cancelled = { code: "CANCELLED", text: "Đã dừng yêu cầu." };
      const clauses = chatRequestParts(input.message);
      const grounded = clauses.map(quote => ({ name: classifyChat(quote, context, continuingTutor), quote }));
      const known = new Map(grounded.filter(item => item.name !== "unknown").map(item => [item.name, item]));
      if (known.size > 1 && grounded.every(item => item.name !== "unknown")) decisions = [...known.values()];
      if (useSemantic && !decisions && (legacyIntent === "unknown" || clauses.length > 1 && !scoped.partial && grounded.some(item => item.name === "unknown"))) {
        const turns = recent.filter(row => row.state === "COMPLETED" && row.reply && row.input).slice(0, 4);
        const memory = (await Promise.all(turns.map(async row => {
          if (!(row === previous ? previousAllowed : await this.allowed(userId, actor, row.access))) return null;
          return { topic: row.reply?.topic, plan: row === previous ? previousTier : row.reply?.planTier, page: row.input!.context.page,
            hint: row.reply?.code === "PRACTICE_HINT", sameQuestion: row === previous && sameQuestion,
            ...(row === previous ? { question: chatModelText(row.input!.message).slice(0, 260) } : {}) };
        }))).filter(turn => turn !== null);
        const started = Date.now();
        if (!await this.store.queueHelp(job)) return await finish(cancelled);
        decisions = await this.withModel(job, (id, onThinking, meter) => routeChat(chatModelText(input.message), context, memory, id, onThinking, meter)).catch(() => null);
        if (!await this.store.routed(job)) return await finish(cancelled);
        actor = await this.identity(userId);
        this.logger.debug({ requestId: job.requestId, page: context.page, intents: decisions?.map(decision => decision.name),
          fallback: !decisions, routingMs: Date.now() - started });
      } else if (!useSemantic && legacyIntent === "unknown" && asksAboutApp(scoped.text, context)) {
        if (!await this.store.queueHelp(job)) return await finish(cancelled);
        const topic = await this.withModel(job, (id, onThinking, meter) => routeHelp(chatModelText(scoped.text), context.page, actor, id, onThinking, meter)).catch(() => null);
        if (topic) {
          actor = await this.identity(userId);
          legacyIntent = topic;
        }
      }

      const choices: ChatDecision[] = decisions ?? [{ name: legacyIntent }];
      partial = decisions
        ? choices.some(choice => choice.name === "out") && choices.some(choice => choice.name !== "out" && choice.name !== "unknown")
        : scoped.partial;
      const learning = choices.find(choice => learningIntents.has(choice.name));
      for (const choice of choices) {
        if ((partial && choice.name === "out") || (choice.name === "unknown" && choices.length > 1) || learningIntents.has(choice.name)) continue;
        const result = await this.fastReply(userId, actor, choice.name, context.page, choice.quote ?? input.message, previousTier, decisions ? choice : undefined);
        parts.push(result.reply);
        if (result.access) restrictions.push(result.access);
      }
      if (!learning) return await finish(parts.length ? undefined : { text: "Bạn nói rõ thêm mục bạn muốn mình hỗ trợ nhé." });

      const { role } = actor;
      const intent = learning.name;
      const message = decisions ? learning.quote ?? input.message : scoped.text;
      if (choices.filter(choice => learningIntents.has(choice.name)).length > 1) {
        parts.push({ text: "Mình sẽ trả lời phần học tập đầu tiên trước. Bạn gửi tiếp phần học tập còn lại để mình giữ đúng bài và câu nhé." });
      }
      if (context.page === "assessment" || await this.examInProgress(userId)) {
        return await finish({ code: "ASSESSMENT_RESTRICTED", text: inAssessment });
      }
      if (intent === "recentPractice") {
        const readResult = context.page === "result" && context.attemptId
          ? this.practice.getTutorResult(userId, context.attemptId) : this.practice.getLatestTutorResult(userId);
        const result = await readResult.catch((error: unknown) => {
          if (error instanceof HttpException && [403, 404].includes(error.getStatus())) {
            throw chatError(403, "RESOURCE_FORBIDDEN", "Kết quả luyện tập này chưa thể mở.");
          }
          throw error;
        });
        if (!result) return await finish({ text: "Mình chưa thấy hoạt động luyện tập đã hoàn thành trong lịch sử của bạn." });
        await this.lesson(userId, result.lessonId, actor);
        const progress = result.flashcard ? `Bạn đã ôn ${result.completedUnits}/${result.totalUnits} thẻ.`
          : `Kết quả lượt đầu: đúng ${result.correctUnits}/${result.totalUnits} câu${result.score === null ? "" : `, điểm ${result.score.toFixed(2)}`}.`;
        const mistakes = result.errors.length ? `Các câu cần xem lại: ${result.errors.map(item => item.number).join(", ")}.` : "";
        const review = result.errors.filter(item => item.explanation).slice(0, 3)
          .map(item => `Câu ${item.number}: ${item.explanation!.slice(0, 300)}`).join("\n");
        return await finish({ text: [`${result.lessonTitle} · ${result.title}`, progress, mistakes, review].filter(Boolean).join("\n\n"),
          action: { title: "Mở lịch sử luyện tập", href: "/?tab=history" } }, false, false,
          { lessonId: result.lessonId, attemptId: result.attemptId });
      }
      const sources: Reference[] = [];
      const facts: object[] = [];
      let optionReview: { heading: string; unitId: string; options: string[]; prompt: string } | undefined;
      access = { role };
      if (context.page === "practice" && context.attemptId && context.unitId) {
        const requestedQuestion = requestedQuestionNumber(message) ?? learning.number;
        const question = await this.practice.getTutorQuestion(userId, context.attemptId, context.unitId, requestedQuestion).catch((error: unknown) => {
          if (error instanceof HttpException && [403, 404].includes(error.getStatus())) {
            throw chatError(403, "RESOURCE_FORBIDDEN", "Không mở được câu luyện tập này. Hãy quay lại câu đang làm rồi thử lại.");
          }
          throw error;
        });
        if (context.lessonId && context.lessonId !== question.lessonId) throw chatError(403, "RESOURCE_FORBIDDEN", "Câu hỏi không thuộc bài học đang mở.");
        await this.lesson(userId, question.lessonId, actor);
        access = { role, attemptId: context.attemptId, lessonId: question.lessonId };
        const more = recent.some(row => row.reply?.code === "PRACTICE_HINT" && row.access?.attemptId === context.attemptId &&
          (row.reply.unitId ?? row.input?.context.unitId) === question.unitId);
        const hint = practiceTutorHint(question, more);
        const translate = asksToTranslateOptions(message) || continuingTranslation && (following || isCurrentQuestionReference(message)) && !requestedQuestion;
        if (!translate || !question.visible.options.length) return await finish({ ...hint, unitId: question.unitId }, false, false, access);
        if (!question.review) return await finish({
          code: "PRACTICE_TRANSLATION_LOCKED", unitId: question.unitId,
          text: `Bản dịch các phương án sẽ hiện sau khi bạn bấm Kiểm tra câu trả lời, vì nghĩa của phương án có thể làm lộ đáp án.\n\n${hint.text}`,
        }, false, false, access);
        const heading = `${question.lessonTitle} · ${question.activityTitle} · Câu ${question.number}`;
        const knownTranslations = knownPracticeTranslations(question.visible.options);
        if (knownTranslations) return await finish({
          code: "PRACTICE_TRANSLATION", unitId: question.unitId, text: `${heading}\n\n${knownTranslations}`,
        }, false, false, access);
        optionReview = { heading,
          unitId: question.unitId, options: question.visible.options, prompt: question.visible.prompt };
      }
      if (!optionReview && (intent === "practiceHint" || context.page === "practice" && !context.attemptId)) {
        return await finish({ code: "PRACTICE_CONTEXT_REQUIRED", text: "Mở câu bạn đang làm rồi nhắn “gợi ý câu này”. Với bài ghép cặp, hãy chạm vào thẻ chữ Hán trước." });
      }
      if (context.attemptId && !optionReview) {
        const result = await this.practice.getTutorResult(userId, context.attemptId).catch((error: unknown) => {
          if (error instanceof HttpException && [403, 404].includes(error.getStatus())) {
            if (context.page === "practice") throw chatError(403, "PRACTICE_CONTEXT_REQUIRED", "Mở đúng câu cần gợi ý. Với ghép cặp, hãy chạm thẻ chữ Hán trước khi hỏi.");
            throw chatError(403, "RESOURCE_FORBIDDEN", "Chỉ có thể xem lại kết quả luyện tập đã hoàn thành và còn quyền truy cập.");
          }
          throw error;
        });
        if (context.lessonId && result.lessonId !== context.lessonId) throw chatError(403, "RESOURCE_FORBIDDEN", "Bài luyện tập không thuộc bài học đang mở.");
        access.attemptId = context.attemptId;
        access.lessonId = result.lessonId;
        facts.push({ result: JSON.stringify(result.errors).slice(0, 1_700) });
      }
      let lessonId = access.lessonId ?? context.lessonId ?? (continuingTutor ? previous?.access?.lessonId : undefined);
      const number = !context.attemptId ? requestedLessonNumber(message) : undefined;
      if (number) {
        const current = lessonId ? await this.lesson(userId, lessonId, actor) : undefined;
        const lessonPattern = new RegExp(`^(?:bai(?: hoc)?(?: so)?|lesson)\\s+0*${Number(number)}(?!\\d)`);
        const numbered = (title: string) => lessonPattern.test(normalizeChat(title.trim()));
        if (!current || !numbered(current.title)) {
          const classes = (await this.classes.getUserMemberships(userId)).filter(member => member.status === "approved").map(member => member.classId);
          const [published, owned] = await Promise.all([
            this.lessons.findPublishedAvailable(classes),
            actor.teaches ? this.lessons.findByTeacherId(userId, "published") : [],
          ]);
          const matches = [...new Map([...published, ...owned].filter(item => numbered(item.title))
            .map(item => [String(item._id), item])).keys()];
          if (matches.length !== 1) return await finish({
            text: matches.length ? `Có nhiều bài mang số ${number}. Bạn mở đúng bài rồi nhắn “tóm tắt bài này” nhé.`
              : `Mình chưa tìm thấy Bài ${number} trong các bài bạn có thể mở. Bạn thử mở bài đó từ danh sách bài học rồi hỏi lại nhé.`,
            action: { title: "Mở danh sách bài học", href: "/" },
          });
          lessonId = matches[0];
        }
      }
      if (lessonId && !optionReview) {
        const lesson = await this.lesson(userId, lessonId, actor);
        access.lessonId = lessonId;
        const version = await this.versions.findByLessonAndVersion(lessonId, lesson.publishedVersion!);
        sources.push({ title: lesson.title, href: `/lessons/${lessonId}` });
        if (context.page !== "practice") {
          const activities = version ? await this.activities.findByLessonVersionId(String(version._id)) : [];
          // This branch has already authorized the published lesson and excludes active practice.
          const knowledgeIds = activities.flatMap(activity => activity.units.flatMap(unit => unit.knowledgeId ? [unit.knowledgeId] : [])).slice(0, 100);
          const learning = knowledgeIds.length ? await this.db.collection("ai_learning_chunks").find({ _id: { $in: knowledgeIds as never[] } },
            { projection: { _id: 0, page: 1, "points.point": 1, "points.quote": 1 }, maxTimeMS: 2_000 }).limit(3).toArray().catch(() => []) : [];
          for (const chunk of learning) facts.push({ learning: JSON.stringify(chunk).slice(0, 1_200) });
          const reading = [version?.content?.text, ...activities.map(item => item.readingText)].filter(Boolean).join("\n").slice(0, 1_800);
          const outline = activities.slice(0, 5).map(item => `${item.title} (${item.units.length} mục)`);
          if (!reading && (number || /tom tat|noi dung|summari[sz]e|giai thich.*bai nay/.test(normalizeChat(message)))) {
            const details = [lesson.description?.trim(), outline.length ? `Hoạt động trong bài gồm ${outline.join(", ")}.` : ""].filter(Boolean);
            return await finish({ text: [lesson.title, ...details, "Bài này chưa có văn bản để tóm tắt. Bạn có thể mở một hoạt động rồi hỏi về câu đang làm."].join("\n\n"),
              sources }, false, false, access);
          }
          facts.push({ lesson: lesson.title, description: lesson.description?.slice(0, 450), reading, activities: outline });
        }
      }
      if (intent === "recommend") {
        const progress = await this.progress.getStreakSummary(userId);
        facts.push({ currentStreak: progress.currentStreak, activeDays: progress.activeDaysCount, xp: progress.totalXp });
      }
      const entitlement = await this.entitlement(userId, true);
      if (role === "admin" && !entitlement.paid) return await finish({
        code: "ROLE_FORBIDDEN", text: "Tài khoản xét duyệt cần quyền AI Tutor được cấu hình riêng.",
      });
      if (!entitlement.paid && !entitlement.trialGranted && !entitlement.credits.bonus) {
        return await finish({ code: "EMAIL_VERIFICATION_REQUIRED",
          text: "Hãy kiểm tra trạng thái xác minh email chính trong hồ sơ để mở lượt trải nghiệm AI Tutor.",
          action: { title: "Mở hồ sơ", href: "/profile?tab=security" } });
      }
      if (!await this.store.reserve(job, access)) {
        return await finish(cancelled);
      }
      const approved = optionReview ? [] : retrieveKnowledge(message, actor.teaches ? "teacher" : "student");
      for (const doc of approved) {
        const { title, text } = doc;
        if (doc.role === "teacher") access.role = "teacher";
        sources.push({ title, ...("href" in doc ? { href: doc.href } : {}) });
        facts.push({ title, text });
      }
      const docs = optionReview ? [] : await retrievePdfKnowledge(this.db, message, actor.teaches ? "teacher" : role);
      access.documents = [...new Map(docs.map(({ id, hash }) => [id, { id, hash }])).values()];
      for (const chunk of docs) {
        const title = `${chunk.title} · trang ${chunk.page}`;
        if (!sources.some(source => source.title === title)) sources.push({ title });
        facts.push({ title, text: chunk.text });
      }
      const dictionary = !lessonId && !facts.length ? await dictionaryEvidence(message) : undefined;
      if (dictionary) { sources.push(dictionary.source); facts.push({ dictionary: dictionary.text }); }
      const history = recent.filter(row => row.state === "COMPLETED" && row.reply?.generated && row.input?.context.page === context.page &&
        row.access?.lessonId === lessonId && row.access?.attemptId === context.attemptId && !row.access?.documents?.length &&
        (!row.access?.role || hasChatRole(actor, row.access.role))).slice(0, 3).reverse();
      const modelInput = { question: chatModelText(message), page: context.page,
        history: history.map(item => ({ q: chatModelText(scopedChatMessage(item.input!.message, item.input!.context, actor, true).text).slice(0, 300),
          a: chatModelText(item.reply!.text).slice(0, 450) })), facts,
      };
      while (Buffer.byteLength(JSON.stringify(modelInput)) > 8_500 && modelInput.history.length) modelInput.history.shift();
      if (Buffer.byteLength(JSON.stringify(modelInput)) > 8_500) {
        return await finish({ code: "CONTEXT_TOO_LARGE", text: "Bạn rút gọn câu hỏi hoặc chỉ hỏi một phần của bài học nhé." });
      }
      const fallback = intent === "tutor" && !lessonId && !context.attemptId && !docs.length &&
        approved.length === 1 && approved[0]?.role === "student" && !("href" in approved[0]) ? approved[0] : undefined;
      const reply = await this.withModel<Reply>(job, (id, onThinking, meter) => optionReview
        ? translatePracticeOptions(optionReview.options, optionReview.prompt, id, onThinking, meter)
        : runTutor(modelInput, sources, id, onThinking, meter)).catch((error: unknown) => {
        if (!fallback || !(error instanceof HttpException) || ![503, 504].includes(error.getStatus())) throw error;
        return { code: "TUTOR_REFERENCE", text: fallback.text, sources: [{ title: fallback.title }] };
      });
      if (!reply) return await finish(cancelled);
      if (!await this.allowed(userId, await this.identity(userId), access) || await this.examInProgress(userId)) {
        return await finish({ code: "RESOURCE_FORBIDDEN", text: "Ngữ cảnh đã thay đổi. Bạn có thể gửi câu hỏi mới." });
      }
      await finish(optionReview ? { ...reply, unitId: optionReview.unitId, text: `${optionReview.heading}\n\n${reply.text}` } : reply, false, false, access);
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const detail = error instanceof HttpException ? error.getResponse() as { code?: string; message?: string } : undefined;
      const reply: Reply = detail?.code?.startsWith("CHAT_")
        ? { code: detail.code.slice(5), text: detail.message ?? temporaryFailure.text } : temporaryFailure;
      if (reply.code === "PLAN_REQUIRED" || reply.code === "AI_QUOTA_EXHAUSTED") {
        reply.action = { title: "Xem gói nâng cấp", href: "/upgrade-plans" };
      }
      await finish(reply, status >= 500, status >= 500, access);
    }
  }

  private async withModel<T>(job: ChatJob, run: (id: string, onThinking: () => Promise<unknown>, meter: (tokens?: { input: number; output: number }) => void) => Promise<T>) {
    if ((await this.store.get(job.userId, job.requestId))?.state !== "QUEUED") return null;
    const id = randomUUID();
    let thinking = false;
    let checking = false;
    let acknowledged = false;
    const timer = setInterval(async () => {
      if (thinking || checking || acknowledged) return;
      checking = true;
      try {
        if ((await this.store.get(job.userId, job.requestId))?.state === "CANCELLING" && !thinking) {
          acknowledged = await cancelQueuedTutor(id);
        }
      } catch { /* The model deadline bounds the wait during a database outage. */ }
      finally { checking = false; }
    }, 1_000);
    try {
      return await run(id, () => {
        thinking = true;
        return this.store.thinking(job);
      }, tokens => {
        const usage = job.localUsage ??= { attempts: 0, measured: 0, inputTokens: 0, outputTokens: 0 };
        if (tokens) {
          usage.measured++;
          usage.inputTokens += tokens.input;
          usage.outputTokens += tokens.output;
        } else usage.attempts++;
      });
    } finally { clearInterval(timer); }
  }

  private async fastReply(userId: string, actor: ChatIdentity, intent: ChatIntent, page: string, message: string, previousTier?: PlanTier, decision?: ChatDecision):
    Promise<{ reply: Reply; access?: Provenance }> {
    const { role } = actor;
    switch (intent) {
      case "greeting": return { reply: { text: "Chào bạn! Mình là KaZhen. Bạn muốn tìm bài học, xem tiến độ hay hỏi về tiếng Trung hôm nay?" } };
      case "out": return { reply: { code: "OUT_OF_SCOPE", text: outOfScope } };
      case "tutor": case "practiceHint": case "recentPractice": case "recommend": case "unknown": {
        const text = page === "practice" ? "Bạn muốn gợi ý câu đang làm hay muốn biết cách dùng một chức năng? Nhắn mình tên chức năng hoặc mở đúng câu cần gợi ý nhé."
          : page === "plans" ? "Bạn đang cần xem gói hiện tại, số lượt AI Tutor hay cách kích hoạt gói?"
            : "Bạn đang vướng ở bước nào? Gửi tên trang hoặc nút nếu hỏi về KaZhen, hoặc gửi câu hay từ bạn muốn mình giải thích.";
        return { reply: { text } };
      }
    }
    const article = helpArticle(intent);
    if (!canReadHelp(intent, actor)) {
      return { reply: article.role === "admin"
        ? { code: "ROLE_FORBIDDEN", text: "Chỉ người có quyền xét duyệt mới có thể mở hồ sơ giảng viên." }
        : { code: "ROLE_FORBIDDEN", text: "Tính năng này dành cho giảng viên đã được xét duyệt.",
          ...(role === "student" ? { action: { title: "Trở thành giảng viên", href: "/profile?tab=teacher-application" } } : {}) } };
    }
    if (intent === "plans") {
      const words = normalizeChat(message);
      if (asksPersonalCredit(words) && /\b(pdf|soan bai|tao bai|lesson generation)\b/.test(words)) {
        if (!actor.teaches || !hybridAvailableForUser(userId)) return { reply: { topic: intent,
          text: "Credit soạn bài PDF đang dành cho tài khoản giảng viên tham gia thử nghiệm nội bộ." } };
        const credit = await this.pdfCredits.balance(userId);
        const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
        const reset = credit.resetsAt && new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(credit.resetsAt);
        const text = credit.configured ? `Bạn còn ${number.format(credit.available / 1000)} Credit soạn bài PDF và đã dùng ${number.format(credit.used / 1000)} Credit trong kỳ.${reset ? ` Chu kỳ mới bắt đầu ngày ${reset} lúc 07:00 (giờ Việt Nam).` : " Hạn mức Pro kết thúc khi gói hết hạn."}${credit.frozen ? " Credit trả phí đang tạm khóa để xét hoàn tiền." : ""}`
          : "Hạn mức Credit soạn bài PDF của bạn chưa được cấu hình.";
        return { reply: { topic: intent, text, action: { title: "Mở Không gian giảng viên", href: "/teacher" } } };
      }
      const answer = await planAnswer(message, previousTier, () => this.entitlement(userId), decision);
      return { reply: { topic: intent, ...answer, action: { title: article.title, href: article.href } } };
    }
    let text = article.text;
    if (intent === "password" || intent === "resetPassword") {
      const profile = await clerkAccount(userId).catch(() => undefined);
      if (profile?.passwordEnabled === false) {
        return { reply: { topic: intent, text: profile.googleLinked
          ? "Tài khoản KaZhen này đăng nhập bằng Google và chưa dùng mật khẩu riêng. Bạn có thể quản lý mật khẩu từ cài đặt Tài khoản Google."
          : "Tài khoản KaZhen này chưa dùng mật khẩu. Hãy dùng phương thức đã liên kết khi đăng nhập.",
        action: { title: "Mở Hồ sơ · Bảo mật", href: "/profile?tab=security" } } };
      }
      if (intent === "password") text = profile?.passwordEnabled
        ? "Mở Hồ sơ → Bảo mật, chọn Mật khẩu rồi làm theo bước xác minh của Clerk."
        : "Mở Hồ sơ → Bảo mật để kiểm tra phương thức đăng nhập. Nếu tài khoản có mật khẩu, chọn Mật khẩu rồi làm theo bước xác minh của Clerk.";
    } else if (intent === "progress") {
      const progress = await this.progress.getStreakSummary(userId);
      text = `Bạn có ${progress.totalXp ?? 0} XP và chuỗi học ${progress.currentStreak} ngày. ${progress.hasCompletedToday ? "Hôm nay bạn đã học." : "Hôm nay chưa ghi nhận hoạt động."}\n\n${article.text}`;
    } else if (intent === "teacherCapabilities") {
      const tutor = await planAnswer(message, undefined, () => this.entitlement(userId), { name: "plans", plan: "teacher_pro", view: "benefits" });
      const current = actor.teaches
        ? (await planAnswer("", undefined, () => this.entitlement(userId), { name: "plans", view: "personal" })).text
        : "";
      return { reply: { topic: intent, planTier: "teacher_pro", text: [article.text, `Hạn mức theo danh mục gói\n${tutor.text}`, current].filter(Boolean).join("\n\n"),
        action: actor.teaches ? { title: "Mở Không gian giảng viên", href: "/teacher" } : { title: "Xem gói và hạn mức", href: "/upgrade-plans" } } };
    } else if (intent === "applicationStatus") {
      text = `Hồ sơ giảng viên của bạn: ${statusLabel[await this.applications.status(userId)]}. ${article.text}`;
    } else if (intent === "application" && role !== "student") {
      return actor.teaches ? {
        reply: { topic: intent, text: `Tài khoản của bạn đã có quyền giảng viên. Bạn có thể mở Không gian giảng viên để bắt đầu soạn bài hoặc quản lý lớp.\n\nQuy trình dành cho học viên: ${article.text}`,
          action: { title: "Mở Không gian giảng viên", href: "/teacher" } }, access: { role: "teacher" },
      } : { reply: { topic: intent, text: `Tài khoản xét duyệt không thể tự gửi hồ sơ. Với tài khoản học viên, quy trình như sau: ${article.text}` } };
    }
    return { reply: { topic: intent, text, ...(article.href ? { action: { title: article.title, href: article.href } } : {}) },
      ...(article.role ? { access: { role: article.role } } : {}) };
  }
}
