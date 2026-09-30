import { Injectable } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { Connection, Model } from "mongoose";
import { assertFixtureDatabase } from "../database/database-config.js";
import { User, UserDocument } from "../users/schemas/user.schema.js";
import {
  WebhookReceipt,
  WebhookReceiptDocument,
} from "../webhooks/schemas/webhook-receipt.schema.js";

@Injectable()
export class SpikeService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(WebhookReceipt.name)
    private readonly receiptModel: Model<WebhookReceiptDocument>
  ) {}

  async testRollback(): Promise<{
    success: boolean;
    rollbackVerified: boolean;
    userFound: boolean;
    receiptFound: boolean;
    testClerkUserId: string;
    testEventId: string;
  }> {
    assertFixtureDatabase(this.connection.name);
    const testClerkUserId = `spike_rb_${Date.now()}`;
    const testEventId = `spike_rb_evt_${Date.now()}`;

    const session = await this.connection.startSession();
    session.startTransaction();

    try {
      // 1. Insert user within transaction
      await this.userModel.create(
        [
          {
            clerkUserId: testClerkUserId,
            role: "student",
            locale: "vi",
            displayName: "Rollback Test User",
          },
        ],
        { session }
      );

      // 2. Insert receipt within transaction
      await this.receiptModel.create(
        [
          {
            provider: "clerk",
            eventId: testEventId,
            payloadHash: "dummyhash_rollback",
            status: "processed",
          },
        ],
        { session }
      );

      // 3. Deliberately abort transaction (simulate error midway)
      await session.abortTransaction();
    } finally {
      await session.endSession();
    }

    // 4. Verify in DB outside transaction that NO partial data was committed
    const userDoc = await this.userModel.findOne({ clerkUserId: testClerkUserId });
    const receiptDoc = await this.receiptModel.findOne({
      provider: "clerk",
      eventId: testEventId,
    });

    const userFound = !!userDoc;
    const receiptFound = !!receiptDoc;
    const rollbackVerified = !userFound && !receiptFound;

    return {
      success: rollbackVerified,
      rollbackVerified,
      userFound,
      receiptFound,
      testClerkUserId,
      testEventId,
    };
  }

  async testCommit(): Promise<{
    success: boolean;
    commitVerified: boolean;
    userFound: boolean;
    receiptFound: boolean;
    testClerkUserId: string;
    testEventId: string;
  }> {
    assertFixtureDatabase(this.connection.name);
    const testClerkUserId = `spike_cm_${Date.now()}`;
    const testEventId = `spike_cm_evt_${Date.now()}`;

    const session = await this.connection.startSession();
    session.startTransaction();

    try {
      await this.userModel.create(
        [
          {
            clerkUserId: testClerkUserId,
            role: "student",
            locale: "vi",
            displayName: "Commit Test User",
          },
        ],
        { session }
      );

      await this.receiptModel.create(
        [
          {
            provider: "clerk",
            eventId: testEventId,
            payloadHash: "dummyhash_commit",
            status: "processed",
          },
        ],
        { session }
      );

      await session.commitTransaction();
    } finally {
      await session.endSession();
    }

    // Verify both documents exist
    const userDoc = await this.userModel.findOne({ clerkUserId: testClerkUserId });
    const receiptDoc = await this.receiptModel.findOne({
      provider: "clerk",
      eventId: testEventId,
    });

    const userFound = !!userDoc;
    const receiptFound = !!receiptDoc;
    const commitVerified = userFound && receiptFound;

    // Clean up
    if (userDoc) await this.userModel.deleteOne({ _id: userDoc._id });
    if (receiptDoc) await this.receiptModel.deleteOne({ _id: receiptDoc._id });

    return {
      success: commitVerified,
      commitVerified,
      userFound,
      receiptFound,
      testClerkUserId,
      testEventId,
    };
  }

  async testConcurrency(): Promise<{
    success: boolean;
    totalAttempts: number;
    fulfilledCount: number;
    rejectedCount: number;
    rejectionErrors: string[];
    uniqueIndexBlockedRace: boolean;
  }> {
    assertFixtureDatabase(this.connection.name);
    const testClerkUserId = `spike_race_${Date.now()}`;
    const concurrencyCount = 5;

    // Ensure unique index is created and ready in Mongo
    await this.userModel.init();

    // Fire 5 simultaneous creation attempts with identical clerkUserId
    const promises = Array.from({ length: concurrencyCount }).map(() =>
      this.userModel.create({
        clerkUserId: testClerkUserId,
        role: "student",
        locale: "vi",
        displayName: "Race Test User",
      })
    );

    const results = await Promise.allSettled(promises);

    let fulfilledCount = 0;
    let rejectedCount = 0;
    const rejectionErrors: string[] = [];

    for (const r of results) {
      if (r.status === "fulfilled") {
        fulfilledCount++;
      } else {
        rejectedCount++;
        rejectionErrors.push(
          (r.reason as any).code === 11000
            ? "E11000 duplicate key error"
            : (r.reason as Error).message
        );
      }
    }

    // Clean up test document
    await this.userModel.deleteOne({ clerkUserId: testClerkUserId });

    const uniqueIndexBlockedRace =
      fulfilledCount === 1 && rejectedCount === concurrencyCount - 1;

    return {
      success: uniqueIndexBlockedRace,
      totalAttempts: concurrencyCount,
      fulfilledCount,
      rejectedCount,
      rejectionErrors,
      uniqueIndexBlockedRace,
    };
  }
}
