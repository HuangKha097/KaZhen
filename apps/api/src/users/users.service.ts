import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import { User, UserDocument } from "./schemas/user.schema.js";

@Injectable()
export class UsersService {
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
            status: "active",
          },
        ],
        { session }
      );
      return docs[0];
    } catch (err: any) {
      // If concurrent request created the user first (race condition blocked by unique index)
      if (err.code === 11000) {
        const raceUser = await this.findByClerkId(clerkUserId, session);
        if (raceUser) {
          return raceUser;
        }
      }
      throw err;
    }
  }

  async updateFromWebhook(
    clerkUserId: string,
    data: { displayName?: string; locale?: string },
    session?: ClientSession
  ): Promise<UserDocument | null> {
    const update: Record<string, unknown> = {};
    if (data.displayName !== undefined) update.displayName = data.displayName;
    if (data.locale !== undefined) update.locale = data.locale;

    const query = this.userModel.findOneAndUpdate(
      { clerkUserId },
      { $set: update },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );
    if (session) {
      query.session(session);
    }
    return query.exec();
  }

  async deleteFromWebhook(
    clerkUserId: string,
    session?: ClientSession
  ): Promise<UserDocument | null> {
    const query = this.userModel.findOneAndUpdate(
      { clerkUserId },
      { $set: { status: "deleted" } },
      { returnDocument: "after" }
    );
    if (session) {
      query.session(session);
    }
    return query.exec();
  }
}
