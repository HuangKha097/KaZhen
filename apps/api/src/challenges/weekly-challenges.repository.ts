import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { type ClientSession, Model, Types } from "mongoose";
import {
  WeeklyChallenge,
  WeeklyChallengeDocument,
} from "./schemas/weekly-challenge.schema.js";

@Injectable()
export class WeeklyChallengesRepository {
  constructor(
    @InjectModel(WeeklyChallenge.name)
    private readonly challengeModel: Model<WeeklyChallengeDocument>
  ) {}

  async create(data: Partial<WeeklyChallenge>): Promise<WeeklyChallengeDocument> {
    const doc = new this.challengeModel(data);
    return doc.save();
  }

  async findById(id: string, session?: ClientSession): Promise<WeeklyChallengeDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.challengeModel.findById(id).session(session ?? null).exec();
  }

  async findByClassAndWeek(
    classId: string,
    weekNumber: number,
    year: number
  ): Promise<WeeklyChallengeDocument | null> {
    if (!Types.ObjectId.isValid(classId)) return null;
    return this.challengeModel
      .findOne({
        classId,
        weekNumber,
        year,
      })
      .exec();
  }

  async findByClassId(classId: string): Promise<WeeklyChallengeDocument[]> {
    if (!Types.ObjectId.isValid(classId)) return [];
    return this.challengeModel
      .find({ classId })
      .sort({ year: -1, weekNumber: -1, createdAt: -1 })
      .exec();
  }

  async findCurrentPublishedForClass(
    classId: string,
    weekNumber: number,
    year: number
  ): Promise<WeeklyChallengeDocument | null> {
    if (!Types.ObjectId.isValid(classId)) return null;
    return this.challengeModel
      .findOne({
        classId,
        weekNumber,
        year,
        status: { $in: ["published", "closed"] },
      })
      .exec();
  }

  async update(
    id: string,
    updateData: Partial<WeeklyChallenge>
  ): Promise<WeeklyChallengeDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.challengeModel
      .findByIdAndUpdate(id, { $set: updateData }, { returnDocument: "after" })
      .exec();
  }

  async updateIfUnlocked(
    id: string,
    updateData: Partial<WeeklyChallenge>,
    expectedVersion: number
  ): Promise<WeeklyChallengeDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.challengeModel.findOneAndUpdate(
      { _id: id, isLocked: false, version: expectedVersion, status: { $ne: "closed" } },
      { $set: updateData },
      { returnDocument: "after" }
    ).exec();
  }

  /**
   * Atomically locks the challenge when the first student starts an attempt (BR-07, Plan 10.3).
   * Ensures idempotency: if already locked, this is a no-op.
   */
  async lockChallenge(
    id: string,
    attemptTime: Date = new Date(),
    session?: ClientSession
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const result = await this.challengeModel.updateOne(
      { _id: id, isLocked: false },
      { $set: { isLocked: true, firstAttemptAt: attemptTime } },
      { session }
    );
    return result.modifiedCount > 0;
  }

  async delete(id: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const res = await this.challengeModel.findByIdAndDelete(id).exec();
    return res !== null;
  }
}
