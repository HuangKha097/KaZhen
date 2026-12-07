import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { PracticeAttempt, PracticeAttemptDocument } from "./schemas/practice-attempt.schema.js";

@Injectable()
export class PracticeAttemptsRepository {
  constructor(
    @InjectModel(PracticeAttempt.name)
    private readonly model: Model<PracticeAttemptDocument>
  ) {}

  async create(
    data: Partial<PracticeAttempt>,
    session?: ClientSession
  ): Promise<PracticeAttemptDocument> {
    const res = await this.model.create([data], { session });
    return res[0]!;
  }

  findById(id: string, session?: ClientSession) {
    if (isValidObjectId(id)) {
      return this.model.findById(id).session(session ?? null).exec();
    }
    return this.model.findOne({ _id: id }).session(session ?? null).exec();
  }

  findByCreationKey(userId: string, creationKey: string, session?: ClientSession) {
    return this.model.findOne({ userId, creationKey }).session(session ?? null).exec();
  }

  findByCompletionOperationKey(userId: string, completionOperationKey: string, session?: ClientSession) {
    return this.model.findOne({ userId, completionOperationKey }).session(session ?? null).exec();
  }

  findLatestCompleted(userId: string) {
    return this.model.findOne({ userId, status: "completed", completedAt: { $type: "date" } })
      .sort({ completedAt: -1, _id: -1 }).select("_id").lean().exec();
  }

  findByUserId(
    userId: string,
    filter?: { activityId?: string; lessonId?: string; status?: string },
    options?: { limit?: number; page?: number },
    session?: ClientSession
  ) {
    const limit = options?.limit ?? 20;
    const page = options?.page ?? 1;
    const skip = (page - 1) * limit;
    const query: any = { userId };
    if (filter?.activityId) query.activityId = filter.activityId;
    if (filter?.lessonId) query.lessonId = filter.lessonId;
    if (filter?.status) query.status = filter.status;

    return this.model
      .find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .session(session ?? null)
      .exec();
  }

  countByUserId(
    userId: string,
    filter?: { activityId?: string; lessonId?: string; status?: string },
    session?: ClientSession
  ) {
    const query: any = { userId };
    if (filter?.activityId) query.activityId = filter.activityId;
    if (filter?.lessonId) query.lessonId = filter.lessonId;
    if (filter?.status) query.status = filter.status;

    return this.model.countDocuments(query).session(session ?? null).exec();
  }

  async listCompletedReviews(lessonId: string, versionIds: string[], activityIds: string[], userIds: string[], skip: number, limit: number) {
    const filter = { lessonId, lessonVersionId: { $in: versionIds }, activityId: { $in: activityIds }, userId: { $in: userIds }, status: "completed" as const };
    const [rows, total] = await Promise.all([
      this.model.find(filter).select("userId activityId version score completedAt").sort({ completedAt: -1, _id: -1 }).skip(skip).limit(limit).lean().exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return { rows, total };
  }

  update(id: string, data: Partial<PracticeAttempt>, session?: ClientSession) {
    const query = isValidObjectId(id) ? { _id: id } : { _id: id };
    return this.model
      .findOneAndUpdate(query, { $set: data }, { returnDocument: "after", session, runValidators: true })
      .exec();
  }
}
