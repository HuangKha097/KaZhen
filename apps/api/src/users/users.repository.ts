import { ForbiddenException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import { User, UserDocument } from "./schemas/user.schema.js";

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>
  ) {}

  async findByClerkId(
    clerkUserId: string,
    session?: ClientSession
  ): Promise<UserDocument | null> {
    const query = this.userModel.findOne({ clerkUserId });
    if (session) {
      query.session(session);
    }
    return query.exec();
  }

  async findByClerkIds(
    clerkUserIds: string[],
    session?: ClientSession
  ): Promise<UserDocument[]> {
    if (clerkUserIds.length === 0) return [];
    const query = this.userModel.find({ clerkUserId: { $in: clerkUserIds } });
    if (session) {
      query.session(session);
    }
    return query.exec();
  }

  async findOrCreateFromClerk(
    clerkUserId: string,
    session?: ClientSession
  ): Promise<UserDocument> {
    const existing = await this.findByClerkId(clerkUserId, session);
    if (existing) {
      return existing;
    }

    try {
      const docs = await this.userModel.create(
        [
          {
            clerkUserId,
            role: "student",
            locale: "vi",
            displayName: "",
            status: "active",
            lastEventTimestamp: 0,
          },
        ],
        { session }
      );
      return docs[0];
    } catch (err: any) {
      // If concurrent request created the user first (race condition blocked by unique index)
      // A duplicate-key aborts a transaction; handle it outside the transaction.
      if (err.code === 11000 && !session?.inTransaction()) {
        const raceUser = await this.findByClerkId(clerkUserId, session);
        if (raceUser) {
          return raceUser;
        }
      }
      throw err;
    }
  }

  async updateProfile(clerkUserId: string, data: { displayName?: string; locale?: string; phoneNumber?: string | null }) {
    const update: Record<string, string | null> = {};
    if (data.displayName !== undefined) update.displayName = data.displayName;
    if (data.locale !== undefined) update.locale = data.locale;
    if (data.phoneNumber !== undefined) update.phoneNumber = data.phoneNumber;
    return this.userModel.findOneAndUpdate(
      { clerkUserId, status: "active" }, { $set: update },
      { returnDocument: "after", runValidators: true }
    ).exec();
  }

  async updateFromWebhook(
    clerkUserId: string,
    data: { displayName?: string; locale?: string },
    session?: ClientSession,
    eventTimestamp: number = 0
  ): Promise<UserDocument | null> {
    const existing = await this.findByClerkId(clerkUserId, session);

    if (existing) {
      // 1. Tombstone check: deleted profile must never be reactivated by webhooks, nor have permissions restored
      if (existing.status === "deleted") {
        return existing;
      }

      // 2. Out-of-order check: do not overwrite newer profile state with an older event
      if (eventTimestamp > 0 && existing.lastEventTimestamp && eventTimestamp < existing.lastEventTimestamp) {
        return existing;
      }

      const update: Record<string, unknown> = {};
      if (data.displayName !== undefined) update.displayName = data.displayName;
      if (data.locale !== undefined) update.locale = data.locale;
      if (eventTimestamp > (existing.lastEventTimestamp || 0)) {
        update.lastEventTimestamp = eventTimestamp;
      }

      if (Object.keys(update).length === 0) {
        return existing;
      }

      const query = this.userModel.findOneAndUpdate(
        { clerkUserId, status: { $ne: "deleted" } },
        { $set: update },
        { returnDocument: "after", runValidators: true }
      );
      if (session) {
        query.session(session);
      }
      return query.exec();
    }

    // User does not exist yet: create baseline profile with safe student role
    try {
      const docs = await this.userModel.create(
        [
          {
            clerkUserId,
            role: "student",
            locale: data.locale && ["vi", "en"].includes(data.locale) ? data.locale : "vi",
            displayName: data.displayName || "",
            status: "active",
            lastEventTimestamp: eventTimestamp || 0,
          },
        ],
        { session }
      );
      return docs[0];
    } catch (err: any) {
      if (err.code === 11000) {
        const raceUser = await this.findByClerkId(clerkUserId, session);
        if (raceUser) return raceUser;
      }
      throw err;
    }
  }

  async deleteFromWebhook(
    clerkUserId: string,
    session?: ClientSession,
    eventTimestamp: number = 0
  ): Promise<UserDocument | null> {
    const existing = await this.findByClerkId(clerkUserId, session);

    if (existing) {
      const newTimestamp = Math.max(existing.lastEventTimestamp || 0, eventTimestamp || 0);
      const query = this.userModel.findOneAndUpdate(
        { clerkUserId },
        { $set: { status: "deleted", lastEventTimestamp: newTimestamp }, $unset: { phoneNumber: "" } },
        { returnDocument: "after", runValidators: true }
      );
      if (session) {
        query.session(session);
      }
      return query.exec();
    }

    // Tombstone creation: if user was never created before deletion event arrived,
    // record tombstone so future out-of-order creation/updates cannot create active profile or grant permissions
    try {
      const docs = await this.userModel.create(
        [
          {
            clerkUserId,
            role: "student",
            locale: "vi",
            displayName: "",
            status: "deleted",
            lastEventTimestamp: eventTimestamp || 0,
          },
        ],
        { session }
      );
      return docs[0];
    } catch (err: any) {
      if (err.code === 11000) {
        const query = this.userModel.findOneAndUpdate(
          { clerkUserId },
          { $set: { status: "deleted", lastEventTimestamp: eventTimestamp || 0 }, $unset: { phoneNumber: "" } },
          { returnDocument: "after", runValidators: true }
        );
        if (session) {
          query.session(session);
        }
        return query.exec();
      }
      throw err;
    }
  }

  async setRole(
    clerkUserId: string,
    role: "student" | "teacher",
    session?: ClientSession
  ): Promise<UserDocument | null> {
    if (!["student", "teacher"].includes(role)) {
      throw new Error(`Invalid role "${role}". Allowed roles are: student, teacher`);
    }

    const existing = await this.findByClerkId(clerkUserId, session);
    if (!existing) {
      return null;
    }

    if (existing.status === "deleted") {
      throw new ForbiddenException("Cannot assign role to a deleted account");
    }

    const query = this.userModel.findOneAndUpdate(
      { clerkUserId, status: { $ne: "deleted" } },
      { $set: { role } },
      { returnDocument: "after", runValidators: true }
    );
    if (session) {
      query.session(session);
    }
    return query.exec();
  }

  lockForClassCreation(clerkUserId: string, session?: ClientSession) {
    return this.userModel
      .findOneAndUpdate(
        { clerkUserId, status: "active" },
        { $inc: { classQuotaFence: 1 } },
        { returnDocument: "after", session: session ?? null }
      )
      .exec();
  }
}
