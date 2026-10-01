import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { PracticeAnswer, PracticeAnswerDocument } from "./schemas/practice-answer.schema.js";

@Injectable()
export class PracticeAnswersRepository {
  constructor(
    @InjectModel(PracticeAnswer.name)
    private readonly model: Model<PracticeAnswerDocument>
  ) {}

  async create(
    data: Partial<PracticeAnswer>,
    session?: ClientSession
  ): Promise<PracticeAnswerDocument> {
    const res = await this.model.create([data], { session });
    return res[0]!;
  }

  findByAttemptId(attemptId: string, session?: ClientSession) {
    const query = isValidObjectId(attemptId) ? { attemptId } : { attemptId };
    return this.model
      .find(query)
      .sort({ acceptedAt: 1 })
      .session(session ?? null)
      .exec();
  }

  findByUnit(attemptId: string, unitId: string, session?: ClientSession) {
    return this.model
      .findOne({ attemptId, unitId })
      .session(session ?? null)
      .exec();
  }

  findByOperationKey(attemptId: string, operationKey: string, session?: ClientSession) {
    return this.model
      .findOne({ attemptId, operationKey })
      .session(session ?? null)
      .exec();
  }
}
