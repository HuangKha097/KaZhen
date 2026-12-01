import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { LessonVersion, LessonVersionDocument } from "./schemas/lesson-version.schema.js";

@Injectable()
export class LessonVersionsRepository {
  constructor(
    @InjectModel(LessonVersion.name)
    private readonly model: Model<LessonVersionDocument>
  ) {}

  async create(
    data: Partial<LessonVersion>,
    session?: ClientSession
  ): Promise<LessonVersionDocument> {
    const res = await this.model.create([data], { session });
    return res[0]!;
  }

  findById(id: string, session?: ClientSession) {
    if (isValidObjectId(id)) {
      return this.model.findById(id).session(session ?? null).exec();
    }
    return this.model.findOne({ _id: id }).session(session ?? null).exec();
  }

  findByLessonAndVersion(lessonId: string, version: number, session?: ClientSession) {
    return this.model
      .findOne({ lessonId, version })
      .session(session ?? null)
      .exec();
  }

  findByLessonId(lessonId: string, session?: ClientSession) {
    return this.model
      .find({ lessonId })
      .sort({ version: -1 })
      .session(session ?? null)
      .exec();
  }

  findDraft(lessonId: string, session?: ClientSession) {
    return this.model
      .findOne({ lessonId, status: "draft" })
      .sort({ version: -1 })
      .session(session ?? null)
      .exec();
  }

  findPublished(lessonId: string, session?: ClientSession) {
    return this.model
      .findOne({ lessonId, status: "published" })
      .sort({ version: -1 })
      .session(session ?? null)
      .exec();
  }

  findPublishedForLessons(lessonIds: string[]) {
    return this.model.find({ lessonId: { $in: lessonIds }, status: "published" })
      .select("lessonId version content.text content.audioAssetId")
      .lean().exec();
  }

  update(id: string, updateData: Partial<LessonVersion>, session?: ClientSession) {
    const filter = isValidObjectId(id) ? { _id: id } : { _id: id };
    return this.model
      .findOneAndUpdate(filter, { $set: updateData }, { returnDocument: "after", session: session ?? null })
      .exec();
  }

  archivePreviousPublished(lessonId: string, keepVersionNumber: number, session?: ClientSession) {
    return this.model
      .updateMany(
        { lessonId, status: "published", version: { $ne: keepVersionNumber } },
        { $set: { status: "archived" } }
      )
      .session(session ?? null)
      .exec();
  }

  async getAllReferencedAudioIds(): Promise<string[]> {
    const ids = await this.model
      .distinct("content.audioAssetId", {
        "content.audioAssetId": { $ne: null, $exists: true },
      })
      .exec();
    return (ids as string[]).filter(Boolean);
  }
}
