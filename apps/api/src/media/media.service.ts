import {
  BadRequestException,
  BadGatewayException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { v2 as cloudinary } from "cloudinary";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { assertFixtureDatabase } from "../database/database-config.js";
import { Readable } from "node:stream";
import {
  ClassMembership,
  ClassMembershipDocument,
} from "../classes/schemas/membership.schema.js";
import {
  MediaAsset,
  MediaAssetDocument,
} from "./schemas/media-asset.schema.js";
import {
  MediaGrant,
  MediaGrantDocument,
} from "./schemas/media-grant.schema.js";

const MIME_MAP: Record<string, "mp3" | "wav" | "m4a"> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/vnd.wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
};

@Injectable()
export class MediaService {
  constructor(
    @InjectModel(MediaAsset.name)
    private readonly assetModel: Model<MediaAssetDocument>,
    @InjectModel(MediaGrant.name)
    private readonly grantModel: Model<MediaGrantDocument>,
    @InjectModel(ClassMembership.name)
    private readonly membershipModel: Model<ClassMembershipDocument>
  ) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  validateFormatAndSize(mimetype: string, size: number): "mp3" | "wav" | "m4a" {
    const format = MIME_MAP[mimetype.toLowerCase()];
    if (!format) {
      throw new BadRequestException(
        `Invalid audio MIME type '${mimetype}'. Supported formats: MP3 (audio/mpeg), WAV (audio/wav), M4A (audio/mp4, audio/x-m4a)`
      );
    }
    if (size > 20_000_000) {
      throw new BadRequestException(
        `File size ${size} bytes exceeds maximum allowed limit of 20 MB (20,000,000 bytes)`
      );
    }
    return format;
  }

  async uploadAudio(
    fileBuffer: Buffer,
    mimetype: string,
    options: {
      ownerId: string;
      classId?: string;
      scope?: "public" | "class";
    }
  ): Promise<MediaAssetDocument> {
    const format = this.validateFormatAndSize(mimetype, fileBuffer.length);
    const scope = options.scope ?? "class";

    const dataUri = `data:${mimetype};base64,${fileBuffer.toString("base64")}`;

    // Upload to Cloudinary as authenticated video resource with eager MP3 transformation
    const uploadRes = await cloudinary.uploader.upload(dataUri, {
      resource_type: "video",
      type: "authenticated",
      folder: "kazhen_audio",
      eager: [{ format: "mp3" }],
    });

    // Validate duration: max 300 seconds (5 minutes)
    if (uploadRes.duration && uploadRes.duration > 300) {
      await cloudinary.uploader.destroy(uploadRes.public_id, {
        resource_type: "video",
        type: "authenticated",
      });
      throw new BadRequestException(
        `Audio duration ${uploadRes.duration}s exceeds maximum allowed limit of 300 seconds (5 minutes)`
      );
    }

    const asset = await this.assetModel.create({
      assetId: uploadRes.public_id,
      publicId: uploadRes.public_id,
      classId: options.classId,
      ownerId: options.ownerId,
      format,
      duration: uploadRes.duration ?? 0,
      bytes: uploadRes.bytes ?? fileBuffer.length,
      scope,
      status: "ready",
      authenticatedMp3PublicId: uploadRes.public_id,
    });

    return asset;
  }

  async checkUserAccess(
    asset: MediaAsset,
    userId: string
  ): Promise<{ allowed: boolean; reason?: string }> {
    if (asset.scope === "public") {
      return { allowed: true };
    }
    if (asset.ownerId === userId) {
      return { allowed: true };
    }
    if (!asset.classId) {
      return { allowed: false, reason: "Class ID missing for private asset" };
    }

    const membership = await this.membershipModel.findOne({
      classId: asset.classId,
      userId,
    });

    if (!membership) {
      return {
        allowed: false,
        reason: "User is not a member of this class",
      };
    }
    if (membership.status === "pending") {
      return {
        allowed: false,
        reason: "Class membership pending approval",
      };
    }
    if (membership.status === "revoked") {
      return {
        allowed: false,
        reason: "Class membership revoked. Access denied.",
      };
    }
    if (membership.status === "approved") {
      return { allowed: true };
    }

    return { allowed: false, reason: "Unauthorized membership status" };
  }

  async grantAccess(
    assetId: string,
    userId: string
  ): Promise<{ grantTicket: string; expiresAt: Date; streamUrl: string }> {
    const asset = await this.assetModel.findOne({ assetId });
    if (!asset) {
      throw new NotFoundException(`Media asset '${assetId}' not found`);
    }

    const access = await this.checkUserAccess(asset, userId);
    if (!access.allowed) {
      throw new ForbiddenException(access.reason);
    }

    const grantTicket = `grant_${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 300 * 1000); // 300 seconds TTL

    await this.grantModel.create({
      grantTicket,
      assetId,
      userId,
      expiresAt,
    });

    return {
      grantTicket,
      expiresAt,
      streamUrl: `/api/v1/media/${encodeURIComponent(assetId)}/stream?grantTicket=${grantTicket}`,
    };
  }

  async renewGrant(
    grantTicket: string,
    userId: string
  ): Promise<{ grantTicket: string; expiresAt: Date }> {
    const grant = await this.grantModel.findOne({ grantTicket });
    if (!grant) {
      throw new NotFoundException("Grant ticket not found");
    }

    const asset = await this.assetModel.findOne({ assetId: grant.assetId });
    if (!asset) {
      throw new NotFoundException("Associated media asset not found");
    }

    // Re-check live membership permissions
    const access = await this.checkUserAccess(asset, userId);
    if (!access.allowed) {
      throw new ForbiddenException(access.reason);
    }

    grant.expiresAt = new Date(Date.now() + 300 * 1000);
    await grant.save();

    return {
      grantTicket: grant.grantTicket,
      expiresAt: grant.expiresAt,
    };
  }

  async streamAudio(
    assetId: string,
    grantTicket: string | undefined,
    user: { clerkUserId: string } | undefined,
    rangeHeader: string | undefined
  ): Promise<{
    status: number;
    headers: Record<string, string>;
    stream: Readable;
  }> {
    let resolvedUserId: string | undefined = user?.clerkUserId;

    if (grantTicket) {
      const grant = await this.grantModel.findOne({ grantTicket });
      if (!grant) {
        throw new UnauthorizedException("Invalid grant ticket");
      }
      if (new Date() > grant.expiresAt) {
        throw new UnauthorizedException(
          { code: "GRANT_EXPIRED", message: "Access grant has expired." }
        );
      }
      resolvedUserId = grant.userId;
    }

    if (!resolvedUserId) {
      throw new UnauthorizedException("Authentication or grant ticket required");
    }

    const asset = await this.assetModel.findOne({ assetId });
    if (!asset) {
      throw new NotFoundException(`Media asset '${assetId}' not found`);
    }

    // Live permission check on every single Range/Stream request (BR-04, 14A)
    const access = await this.checkUserAccess(asset, resolvedUserId);
    if (!access.allowed) {
      throw new ForbiddenException(access.reason);
    }

    // Generate internal authenticated URL to Cloudinary (never exposed to client)
    const signedCloudinaryUrl = cloudinary.utils.private_download_url(
      asset.publicId,
      "mp3",
      {
        resource_type: "video",
        type: "authenticated",
        expires_at: Math.floor(Date.now() / 1000) + 60,
      }
    );

    const upstreamHeaders: Record<string, string> = {};
    if (rangeHeader) {
      upstreamHeaders["Range"] = rangeHeader;
    }

    const upstreamRes = await fetch(signedCloudinaryUrl, {
      headers: upstreamHeaders,
    }).catch(() => { throw new BadGatewayException(); });

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      throw new BadGatewayException();
    }

    const responseHeaders: Record<string, string> = {
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
    };

    const cr = upstreamRes.headers.get("content-range");
    if (cr) responseHeaders["Content-Range"] = cr;

    const cl = upstreamRes.headers.get("content-length");
    if (cl) responseHeaders["Content-Length"] = cl;

    const stream = Readable.fromWeb(upstreamRes.body as any);

    return {
      status: upstreamRes.status,
      headers: responseHeaders,
      stream,
    };
  }

  // Fixture helper for tests
  async setMembershipStatus(
    classId: string,
    userId: string,
    status: "pending" | "approved" | "revoked"
  ) {
    assertFixtureDatabase(this.membershipModel.db.name);
    return this.membershipModel.findOneAndUpdate(
      { classId, userId },
      { $set: { status } },
      { returnDocument: "after", upsert: true, runValidators: true }
    );
  }

  async deleteAsset(assetId: string) {
    await cloudinary.uploader.destroy(assetId, {
      resource_type: "video",
      type: "authenticated",
    });
    await this.assetModel.deleteOne({ assetId });
    await this.grantModel.deleteMany({ assetId });
  }
}
