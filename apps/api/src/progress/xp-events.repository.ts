import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import {
  XpEvent,
  type XpEventDocument,
  type XpEventType,
} from "./schemas/xp-event.schema.js";

@Injectable()
export class XpEventsRepository {
  constructor(
    @InjectModel(XpEvent.name)
    private readonly model: Model<XpEventDocument>
  ) {}

  /**
   * Records an XP award event for a user's practice attempt.
   * Idempotent: returns isNew: false if an event already exists for (userId, attemptId, eventType).
   */
  async recordEvent(
    userId: string,
    attemptId: string,
    eventType: XpEventType = "practice_completion",
    amount: number = 10,
    session?: ClientSession
  ): Promise<{ event: XpEventDocument; isNew: boolean }> {
    const existing = await this.model
      .findOne({ userId, attemptId, eventType })
      .session(session ?? null)
      .exec();

    if (existing) {
      return { event: existing, isNew: false };
    }

    try {
      const created = await this.model.create(
        [{ userId, attemptId, eventType, amount, createdAt: new Date() }],
        { session }
      );
      return { event: created[0]!, isNew: true };
    } catch (err: any) {
      if (err?.code === 11000) {
        const found = await this.model
          .findOne({ userId, attemptId, eventType })
          .session(session ?? null)
          .exec();
        return { event: found!, isNew: false };
      }
      throw err;
    }
  }

  /**
   * Find an XP event for a specific user and attempt.
   */
  async findByUserAndAttempt(
    userId: string,
    attemptId: string,
    eventType: XpEventType = "practice_completion",
    session?: ClientSession
  ): Promise<XpEventDocument | null> {
    return this.model
      .findOne({ userId, attemptId, eventType })
      .session(session ?? null)
      .exec();
  }

  /**
   * Computes current total XP accumulated by a user from the immutable XP ledger.
   */
  async getUserTotalXp(
    userId: string,
    session?: ClientSession
  ): Promise<number> {
    const pipeline: any[] = [
      { $match: { userId } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ];

    const result = await this.model
      .aggregate(pipeline)
      .session(session ?? null)
      .exec();

    const legacyTotal = result[0]?.total ?? 0;
    // Read both immutable ledgers in the same snapshot. $unionWith is unsupported
    // inside MongoDB transactions; separate aggregates also preserve V1/V2 writes.
    if (!this.model.db) return legacyTotal;
    const openRewards = await this.model.db.collection("openRewardEvents").aggregate([
      { $match: { userId, source: "open_submission_completion" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ], { session }).toArray();
    return legacyTotal + (openRewards[0]?.total ?? 0);
  }

  /**
   * Lists XP events for a user, newest first.
   */
  async findByUser(
    userId: string,
    options?: { limit?: number; page?: number },
    session?: ClientSession
  ): Promise<XpEventDocument[]> {
    const limit = options?.limit ?? 20;
    const page = options?.page ?? 1;
    const skip = (page - 1) * limit;

    return this.model
      .find({ userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .session(session ?? null)
      .exec();
  }

  /**
   * Deletes all XP events for a user (primarily for fixture cleanup).
   */
  async deleteByUser(userId: string, session?: ClientSession): Promise<number> {
    const res = await this.model
      .deleteMany({ userId })
      .session(session ?? null)
      .exec();
    return res.deletedCount;
  }
}
