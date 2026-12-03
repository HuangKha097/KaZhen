import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { Activity, ActivityDocument } from "./schemas/activity.schema.js";

@Injectable()
export class ActivitiesRepository {
  constructor(
    @InjectModel(Activity.name)
    private readonly model: Model<ActivityDocument>
  ) {}

  async create(
    data: Partial<Activity>,
    session?: ClientSession
  ): Promise<ActivityDocument> {
    const res = await this.model.create([data], { session });
    return res[0]!;
  }

  findById(id: string, session?: ClientSession) {
    if (isValidObjectId(id)) {
      return this.model.findById(id).session(session ?? null).exec();
    }
    return this.model.findOne({ _id: id }).session(session ?? null).exec();
  }

  findByLessonVersionId(lessonVersionId: string, session?: ClientSession) {
    return this.model
      .find({ lessonVersionId })
      .sort({ order: 1, createdAt: 1 })
      .session(session ?? null)
      .exec();
  }

  findReviewQuizzes(versionIds: string[]) {
    return this.model.find({ lessonVersionId: { $in: versionIds }, type: "quiz" })
      .select("lessonVersionId readingText title units.audioAssetId units.requiresAudio")
      .lean().exec();
  }

  findSummaryActivities(versionIds: string[]) {
    return this.model.find({ lessonVersionId: { $in: versionIds } })
      .select("lessonVersionId type readingText units.audioAssetId units.requiresAudio")
      .lean().exec();
  }

  update(id: string, updateData: Partial<Activity>, session?: ClientSession) {
    return this.model
      .findOneAndUpdate({ _id: id }, { $set: updateData }, { returnDocument: "after", session: session ?? null })
      .exec();
  }

  delete(id: string, session?: ClientSession) {
    return this.model.findOneAndDelete({ _id: id }).session(session ?? null).exec();
  }

  deleteByLessonVersionId(lessonVersionId: string, session?: ClientSession) {
    return this.model
      .deleteMany({ lessonVersionId })
      .session(session ?? null)
      .exec();
  }

  async getAllReferencedAudioIds(): Promise<string[]> {
    const ids = await this.model
      .distinct("units.audioAssetId", {
        "units.audioAssetId": { $ne: null, $exists: true },
      })
      .exec();
    return (ids as string[]).filter(Boolean);
  }

  async getPracticePrompts(): Promise<string[]> {
    const prompts = await this.model
      .distinct("units.prompt", {
        "units.prompt": { $ne: null, $exists: true },
      })
      .exec();
    return (prompts as string[]).map((p) => String(p).trim().toLowerCase()).filter(Boolean);
  }
}
