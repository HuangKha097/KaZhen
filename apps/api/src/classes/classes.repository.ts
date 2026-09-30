import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { LearningClass, LearningClassDocument } from "./schemas/class.schema.js";

@Injectable()
export class ClassesRepository {
  constructor(
    @InjectModel(LearningClass.name)
    private readonly model: Model<LearningClassDocument>
  ) {}

  async create(
    data: Pick<LearningClass, "teacherId" | "code" | "name" | "status">,
    session?: ClientSession
  ) {
    return (await this.model.create([data], { session }))[0];
  }

  findByCode(code: string, session?: ClientSession) {
    return this.model.findOne({ code }).session(session ?? null).exec();
  }

  findById(id: string, session?: ClientSession) {
    if (isValidObjectId(id)) {
      return this.model.findById(id).session(session ?? null).exec();
    }
    return this.model.findOne({ _id: id }).session(session ?? null).exec();
  }

  findByTeacherId(teacherId: string, session?: ClientSession) {
    return this.model
      .find({ teacherId })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  updateStatus(id: string, status: string, session?: ClientSession) {
    const query = isValidObjectId(id) ? { _id: id } : { _id: id };
    return this.model
      .findOneAndUpdate(query, { $set: { status } }, { returnDocument: 'after', session: session ?? null })
      .exec();
  }
}
