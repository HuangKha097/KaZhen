import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { type Model, Types } from "mongoose";
import { OpenWorkMediaGatewayService } from "./media-gateway.service.js";

export interface ExpiredIntentsResult {
  scanned: number;
  expiredCount: number;
  releasedBytes: number;
}

export interface OrphanReconciliationResult {
  scanned: number;
  deletedCount: number;
  failedCount: number;
  bytesReclaimed: number;
}

export interface CycleResult {
  expiredIntents: ExpiredIntentsResult;
  orphanCleanup: OrphanReconciliationResult;
  currentQuotaUsageBytes: number;
  policyCeilingBytes: number;
}

@Injectable()
export class OpenWorkReconciliationService {
  private readonly logger = new Logger(OpenWorkReconciliationService.name);

  constructor(
    @InjectModel("OpenMediaIntent") private readonly intentModel: Model<any>,
    @InjectModel("OpenSubmissionAsset") private readonly assetModel: Model<any>,
    @InjectModel("OpenSubmissionDraft") private readonly draftModel: Model<any>,
    @InjectModel("OpenSubmission") private readonly submissionModel: Model<any>,
    private readonly gateway: OpenWorkMediaGatewayService,
  ) {}

  /**
   * Safe redacted logging: never logs PII (no user ID, no email, no secrets, no URLs).
   */
  private logRedacted(event: string, details: Record<string, unknown>) {
    this.logger.log(JSON.stringify({ event, ...details }));
  }

  /**
   * 1. Release Expired Intents:
   * Bounded scan for intents in status 'reserved' whose expiresAt <= now.
   * Transitions status to 'expired', releasing reserved quota.
   */
  async releaseExpiredIntents(options?: {
    now?: Date;
    batchSize?: number;
  }): Promise<ExpiredIntentsResult> {
    const now = options?.now || new Date();
    const batchSize = options?.batchSize || 50;

    // Bounded scan using index { status: 1, expiresAt: 1, _id: 1 }
    const expiredCandidates = await this.intentModel
      .find({
        status: "reserved",
        expiresAt: { $lte: now },
      })
      .sort({ expiresAt: 1, _id: 1 })
      .limit(batchSize)
      .select("_id reservedBytes revision")
      .lean();

    let expiredCount = 0;
    let releasedBytes = 0;

    for (const intent of expiredCandidates) {
      const updated = await this.saveEligible(this.intentModel, intent._id, doc =>
        doc.status === "reserved" && doc.expiresAt <= now, doc => {
          doc.status = "expired";
          doc.revision += 1;
        });

      if (updated) {
        expiredCount++;
        releasedBytes += intent.reservedBytes || 0;
        this.logRedacted("intent_expired_reconciled", {
          intentId: intent._id.toString(),
          releasedBytes: intent.reservedBytes || 0,
        });
      }
    }

    return {
      scanned: expiredCandidates.length,
      expiredCount,
      releasedBytes,
    };
  }

  /**
   * 2. Reconcile Orphan Assets:
   * Policy D07 enforces an orphan grace period of 24h (86,400,000 ms).
   * Assets with 0 refs and 0 backupHolds older than 24h are deleted from provider and DB.
   * Uses atomic CAS deletionFence to prevent race conditions with concurrent draft attach / submit.
   * Never uses prefix deletion.
   */
  async reconcileOrphans(options?: {
    now?: Date;
    gracePeriodMs?: number;
    batchSize?: number;
    dryRun?: boolean;
  }): Promise<OrphanReconciliationResult> {
    const now = options?.now || new Date();
    // Default grace period: 24h
    const gracePeriodMs = options?.gracePeriodMs !== undefined ? options.gracePeriodMs : 24 * 60 * 60 * 1000;
    const cutoffDate = new Date(now.getTime() - gracePeriodMs);
    const batchSize = options?.batchSize || 50;
    const dryRun = options?.dryRun || false;

    // Bounded scan using index { status: 1, updatedAt: 1, _id: 1 }
    // Query conditions:
    // - status in ['ready', 'pending', 'failed']
    // - refs is empty
    // - backupHolds is empty
    // - orphanedAt <= cutoffDate
    // - deletionFence is null
    const candidates = await this.assetModel
      .find({
        status: { $in: ["ready", "pending", "failed"] },
        refs: { $size: 0 },
        backupHolds: { $size: 0 },
        orphanedAt: { $lte: cutoffDate },
        deletionFence: null,
      })
      .sort({ updatedAt: 1, _id: 1 })
      .limit(batchSize);

    let deletedCount = 0;
    let failedCount = 0;
    let bytesReclaimed = 0;

    for (const candidate of candidates) {
      if (dryRun) {
        deletedCount++;
        bytesReclaimed += candidate.metadata?.bytes || 0;
        continue;
      }

      // Step 1: Acquire Deletion Fence atomically via CAS
      const fenceId = new Types.ObjectId();
      const lockedAsset = await this.saveEligible(this.assetModel, candidate._id, doc =>
        ["ready", "pending", "failed"].includes(doc.status) && !doc.refs.length &&
        !doc.backupHolds.length && doc.orphanedAt && doc.orphanedAt <= cutoffDate && !doc.deletionFence,
        doc => { doc.status = "deleting"; doc.deletionFence = fenceId; });

      if (!lockedAsset) {
        // Concurrently modified (attached to draft, backup hold added, or already fenced)
        continue;
      }

      // Step 2: Destroy on provider by exact publicId and resourceType (no blanket prefix delete)
      try {
        await this.gateway.destroyAsset(
          lockedAsset.providerIdentity.publicId,
          lockedAsset.providerIdentity.resourceType
        );

        // Step 3: Transition to deleted
        lockedAsset.status = "deleted";
        lockedAsset.deletionFence = null;
        await lockedAsset.save();

        deletedCount++;
        bytesReclaimed += lockedAsset.metadata?.bytes || 0;
        this.logRedacted("orphan_asset_deleted", {
          assetId: lockedAsset._id.toString(),
          bytesReclaimed: lockedAsset.metadata?.bytes || 0,
        });
      } catch (err: any) {
        // Provider destruction failed: set to 'failed' and release fence so it can be retried
        lockedAsset.status = "failed";
        lockedAsset.deletionFence = null;
        await lockedAsset.save();

        failedCount++;
        this.logRedacted("orphan_asset_delete_failed", {
          assetId: lockedAsset._id.toString(),
          error: err?.message || String(err),
        });
      }
    }

    return {
      scanned: candidates.length,
      deletedCount,
      failedCount,
      bytesReclaimed,
    };
  }

  /**
   * 3. Backup Holds Management:
   * Adds or releases backup hold strings on an asset.
   */
  async addBackupHold(assetId: string, holdTag: string) {
    const asset = await this.assetModel.findById(assetId);
    if (!asset) return null;
    if (!(asset.backupHolds || []).includes(holdTag)) {
      asset.backupHolds = [...(asset.backupHolds || []), holdTag];
      await asset.save();
    }
    return asset;
  }

  async releaseBackupHold(assetId: string, holdTag: string) {
    const asset = await this.assetModel.findById(assetId);
    if (!asset) return null;
    asset.backupHolds = (asset.backupHolds || []).filter((h: string) => h !== holdTag);
    if (asset.refs.length === 0 && asset.backupHolds.length === 0 && !asset.orphanedAt) {
      asset.orphanedAt = new Date();
    }
    await asset.save();
    return asset;
  }

  /**
   * 4. Verify Asset Integrity:
   * Verifies that submitted assets or assets under backup holds preserve their checksum and ready status.
   */
  async verifyAssetIntegrity(options?: { batchSize?: number }): Promise<{
    verifiedCount: number;
    intact: boolean;
    issues: string[];
  }> {
    const batchSize = options?.batchSize || 100;
    const protectedAssets = await this.assetModel
      .find({
        $or: [
          { "refs.kind": "submission" },
          { backupHolds: { $ne: [] } },
        ],
      })
      .limit(batchSize)
      .lean();

    const issues: string[] = [];
    for (const asset of protectedAssets) {
      if (asset.status !== "ready") {
        issues.push(`Asset ${asset._id} has invalid status: ${asset.status}`);
      }
      if (asset.deletionFence !== null && asset.deletionFence !== undefined) {
        issues.push(`Asset ${asset._id} has non-null deletionFence`);
      }
      if (!asset.metadata?.checksum) {
        issues.push(`Asset ${asset._id} missing metadata checksum`);
      }
    }

    return {
      verifiedCount: protectedAssets.length,
      intact: issues.length === 0,
      issues,
    };
  }

  /**
   * 5. Run full reconciliation cycle
   */
  async runReconciliationCycle(options?: {
    now?: Date;
    gracePeriodMs?: number;
    batchSize?: number;
  }): Promise<CycleResult> {
    const expiredIntents = await this.releaseExpiredIntents(options);
    const orphanCleanup = await this.reconcileOrphans(options);

    // Calculate current quota usage
    const reserved = await this.intentModel
      .find({ status: "reserved" })
      .select("reservedBytes")
      .lean();
    const reservedBytes = reserved.reduce((sum: number, doc: any) => sum + (doc.reservedBytes || 0), 0);

    const readyAssets = await this.assetModel
      .find({ status: "ready" })
      .select("metadata.bytes")
      .lean();
    const assetBytes = readyAssets.reduce((sum: number, doc: any) => sum + (doc.metadata?.bytes || 0), 0);

    const currentQuotaUsageBytes = reservedBytes + assetBytes;
    const policyCeilingBytes = 52428800; // 50MiB ceiling from policy D07

    return {
      expiredIntents,
      orphanCleanup,
      currentQuotaUsageBytes,
      policyCeilingBytes,
    };
  }
  private async saveEligible(model: Model<any>, id: any, eligible: (doc: any) => boolean, mutate: (doc: any) => void) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const doc = await model.findById(id);
      if (!doc || !eligible(doc)) return null;
      mutate(doc);
      try { await doc.save(); return doc; }
      catch (err: any) { if (err.name !== "VersionError") throw err; }
    }
    return null;
  }
}
