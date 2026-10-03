import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { type ClientSession, Model, Types } from "mongoose";
import {
  AttemptAnswer,
  ChallengeAttempt,
  ChallengeAttemptDocument,
} from "./schemas/challenge-attempt.schema.js";

@Injectable()
export class ChallengeAttemptsRepository {
  constructor(
    @InjectModel(ChallengeAttempt.name)
    private readonly attemptModel: Model<ChallengeAttemptDocument>
  ) {}

  async create(
    data: Partial<ChallengeAttempt>,
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument> {
    const doc = new this.attemptModel(data);
    return doc.save({ session });
  }

  async findById(
    id: string,
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.attemptModel.findById(id).session(session ?? null).exec();
  }

  async findByChallengeAndUser(
    challengeId: string,
    userId: string,
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument | null> {
    if (!Types.ObjectId.isValid(challengeId)) return null;
    return this.attemptModel
      .findOne({ challengeId, userId })
      .session(session ?? null)
      .exec();
  }

  async saveAnswersWithRevision(
    attemptId: string,
    revision: number,
    answers: AttemptAnswer[],
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument | null> {
    if (!Types.ObjectId.isValid(attemptId)) return null;
    return this.attemptModel
      .findOneAndUpdate(
        { _id: attemptId, status: "in_progress", revision },
        {
          $set: {
            answers,
            revision: revision + 1,
          },
        },
        { returnDocument: "after", session: session ?? null }
      )
      .exec();
  }

  async findByClassAndUser(
    classId: string,
    userId: string,
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument[]> {
    if (!Types.ObjectId.isValid(classId)) return [];
    return this.attemptModel
      .find({ classId, userId })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  async countByChallenge(
    challengeId: string,
    session?: ClientSession
  ): Promise<number> {
    if (!Types.ObjectId.isValid(challengeId)) return 0;
    return this.attemptModel
      .countDocuments({ challengeId })
      .session(session ?? null)
      .exec();
  }

  async submitAttempt(
    attemptId: string,
    update: {
      status: "submitted";
      submittedAt: Date;
      durationSeconds: number;
      score: number;
      correctCount: number;
      totalQuestions: number;
      answers: AttemptAnswer[];
      operationKey: string;
      clientFingerprint?: string | null;
    },
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument | null> {
    if (!Types.ObjectId.isValid(attemptId)) return null;
    return this.attemptModel
      .findOneAndUpdate(
        { _id: attemptId, status: "in_progress" },
        { $set: update },
        { returnDocument: "after", session: session ?? null }
      )
      .exec();
  }

  async findSubmittedByChallenge(
    challengeId: string,
    session?: ClientSession
  ): Promise<ChallengeAttemptDocument[]> {
    if (!Types.ObjectId.isValid(challengeId)) return [];
    return this.attemptModel
      .find({ challengeId, status: "submitted" })
      .sort({ score: -1, durationSeconds: 1 })
      .session(session ?? null)
      .exec();
  }
}

