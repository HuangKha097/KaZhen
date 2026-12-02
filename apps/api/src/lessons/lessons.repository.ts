import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { Lesson, LessonDocument, type LessonStatus } from "./schemas/lesson.schema.js";

@Injectable()
export class LessonsRepository {
  constructor(
    @InjectModel(Lesson.name)
    private readonly model: Model<LessonDocument>
  ) {}

  async create(
    data: Partial<Lesson>,
    session?: ClientSession
  ): Promise<LessonDocument> {
    const res = await this.model.create([data], { session });
    return res[0]!;
  }

  findById(id: string, session?: ClientSession) {
    if (isValidObjectId(id)) {
      return this.model.findById(id).session(session ?? null).exec();
    }
    return this.model.findOne({ _id: id }).session(session ?? null).exec();
  }

  findBySlug(slug: string, session?: ClientSession) {
    return this.model.findOne({ slug }).session(session ?? null).exec();
  }

  findByTeacherId(teacherId: string, status?: LessonStatus, session?: ClientSession) {
    const query: Record<string, any> = { teacherId };
    if (status) query.status = status;
    return this.model
      .find(query)
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  findPublishedAvailable(enrolledClassIds: string[] = [], filterClassId?: string, session?: ClientSession) {
    const now = new Date();
    const schedule = [
      { $or: [{ opensAt: null }, { opensAt: { $lte: now } }] },
      { $or: [{ closesAt: null }, { closesAt: { $gt: now } }] },
    ];
    if (filterClassId) {
      return this.model
        .find({
          status: "published",
          scope: "class",
          classId: filterClassId,
          $and: schedule,
        })
        .sort({ createdAt: -1 })
        .session(session ?? null)
        .exec();
    }
    const scopeConditions: any[] = [{ scope: "public" }];
    if (enrolledClassIds.length > 0) {
      scopeConditions.push({ scope: "class", classId: { $in: enrolledClassIds } });
    }
    return this.model
      .find({
        status: "published",
        $or: scopeConditions,
        $and: schedule,
      })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  update(id: string, updateData: Partial<Lesson>, session?: ClientSession) {
    const filter = isValidObjectId(id) ? { _id: id } : { _id: id };
    return this.model
      .findOneAndUpdate(filter, { $set: updateData }, { returnDocument: "after", session: session ?? null })
      .exec();
  }

  countByTeacherId(teacherId: string, session?: ClientSession) {
    return this.model.countDocuments({ teacherId }).session(session ?? null).exec();
  }
}
