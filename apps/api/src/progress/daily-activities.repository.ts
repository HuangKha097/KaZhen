import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import {
  DailyActivity,
  type DailyActivityDocument,
} from "./schemas/daily-activity.schema.js";

@Injectable()
export class DailyActivitiesRepository {
  constructor(
    @InjectModel(DailyActivity.name)
    private readonly model: Model<DailyActivityDocument>
  ) {}

  /**
   * Records a daily activity for a user on a given localDate.
   * If an activity for that date already exists, it is idempotent and returns isNew: false.
   */
  async recordActivity(
    userId: string,
    localDate: string,
    completedAt: Date = new Date(),
    session?: ClientSession
  ): Promise<{ activity: DailyActivityDocument; isNew: boolean }> {
    const existing = await this.model
      .findOne({ userId, localDate })
      .session(session ?? null)
      .exec();

    if (existing) {
      return { activity: existing, isNew: false };
    }

    try {
      const created = await this.model.create(
        [{ userId, localDate, firstCompletedAt: completedAt }],
        { session }
      );
      return { activity: created[0]!, isNew: true };
    } catch (err: any) {
      // Handle race condition on duplicate key (11000)
      if (err?.code === 11000) {
        const found = await this.model
          .findOne({ userId, localDate })
          .session(session ?? null)
          .exec();
        return { activity: found!, isNew: false };
      }
      throw err;
    }
  }

  /**
   * Finds an activity record for a specific user and localDate.
   */
  async findByUserAndDate(
    userId: string,
    localDate: string,
    session?: ClientSession
  ): Promise<DailyActivityDocument | null> {
    return this.model
      .findOne({ userId, localDate })
      .session(session ?? null)
      .exec();
  }

  /**
   * Lists all activities for a user, sorted chronologically by localDate ascending.
   */
  async findByUser(
    userId: string,
    filter?: { fromDate?: string; toDate?: string },
    session?: ClientSession
  ): Promise<DailyActivityDocument[]> {
    const query: Record<string, any> = { userId };
    if (filter?.fromDate || filter?.toDate) {
      query.localDate = {};
      if (filter.fromDate) query.localDate.$gte = filter.fromDate;
      if (filter.toDate) query.localDate.$lte = filter.toDate;
    }

    return this.model
      .find(query)
      .sort({ localDate: 1 })
      .session(session ?? null)
      .exec();
  }

  /**
   * Counts total active days for a user.
   */
  async countByUser(
    userId: string,
    session?: ClientSession
  ): Promise<number> {
    return this.model
      .countDocuments({ userId })
      .session(session ?? null)
      .exec();
  }

  /**
   * Delete activities for a user (primarily for test cleanup).
   */
  async deleteByUser(userId: string, session?: ClientSession): Promise<number> {
    const res = await this.model
      .deleteMany({ userId })
      .session(session ?? null)
      .exec();
    return res.deletedCount;
  }
}
