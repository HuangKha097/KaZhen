import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import {
  StreakProtection,
  type StreakProtectionDocument,
} from "./schemas/streak-protection.schema.js";

@Injectable()
export class StreakProtectionsRepository {
  constructor(
    @InjectModel(StreakProtection.name)
    private readonly model: Model<StreakProtectionDocument>
  ) {}

  /**
   * Records a streak protection for a user in a specific calendar week.
   * If a protection already exists for this (userId, weekStartLocalDate),
   * returns the existing record with isNew: false (enforcing max 1 protection per week).
   */
  async recordProtection(
    userId: string,
    weekStartLocalDate: string,
    protectedDate: string,
    createdAt: Date = new Date(),
    session?: ClientSession
  ): Promise<{ protection: StreakProtectionDocument; isNew: boolean }> {
    const existing = await this.model
      .findOne({ userId, weekStartLocalDate })
      .session(session ?? null)
      .exec();

    if (existing) {
      return { protection: existing, isNew: false };
    }

    try {
      const created = await this.model.create(
        [{ userId, weekStartLocalDate, protectedDate, createdAt }],
        { session }
      );
      return { protection: created[0]!, isNew: true };
    } catch (err: any) {
      if (err?.code === 11000) {
        const found = await this.model
          .findOne({ userId, weekStartLocalDate })
          .session(session ?? null)
          .exec();
        return { protection: found!, isNew: false };
      }
      throw err;
    }
  }

  /**
   * Finds protection record for a user in a specific week.
   */
  async findByUserAndWeek(
    userId: string,
    weekStartLocalDate: string,
    session?: ClientSession
  ): Promise<StreakProtectionDocument | null> {
    return this.model
      .findOne({ userId, weekStartLocalDate })
      .session(session ?? null)
      .exec();
  }

  /**
   * Lists all protections for a user, sorted chronologically by week.
   */
  async findByUser(
    userId: string,
    session?: ClientSession
  ): Promise<StreakProtectionDocument[]> {
    return this.model
      .find({ userId })
      .sort({ weekStartLocalDate: 1 })
      .session(session ?? null)
      .exec();
  }

  /**
   * Counts total protected days for a user.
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
   * Delete protections for a user (primarily for test cleanup).
   */
  async deleteByUser(userId: string, session?: ClientSession): Promise<number> {
    const res = await this.model
      .deleteMany({ userId })
      .session(session ?? null)
      .exec();
    return res.deletedCount;
  }
}
