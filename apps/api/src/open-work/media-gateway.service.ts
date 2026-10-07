import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { v2 as cloudinary } from "cloudinary";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { inspectStoredAudio } from "./audio-metadata.js";

export interface MediaResourceMetadata {
  kind: "audio" | "image";
  format: string;
  codec: string | null;
  mime: string;
  bytes: number;
  checksum: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface GrantRecord {
  ticket: string;
  assetId: string;
  actorId: string;
  role: string;
  classId: string;
  referenceKind: "draft" | "submission";
  referenceId: string;
  expiresAt: number;
  revoked: boolean;
}

@Injectable()
export class OpenWorkMediaGatewayService {
  private readonly grants = new Map<string, GrantRecord>();
  private readonly fixtureMetadata = new Map<string, MediaResourceMetadata>();
  private readonly fixtureBuffers = new Map<string, Buffer>();

  constructor() {
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 1. Fixture Support for Test Probes & Isolated Suites
  // -------------------------------------------------------------------------

  registerFixture(publicId: string, metadata: MediaResourceMetadata, buffer: Buffer) {
    this.fixtureMetadata.set(publicId, metadata);
    this.fixtureBuffers.set(publicId, buffer);
  }

  clearFixtures() {
    this.fixtureMetadata.clear();
    this.fixtureBuffers.clear();
  }

  // -------------------------------------------------------------------------
  // 2. Upload Signature & Cloudinary Parameters
  // -------------------------------------------------------------------------

  signUploadParameters(publicId: string, timestamp: number, deliveryType: "authenticated" = "authenticated"): string {
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (apiSecret) {
      return cloudinary.utils.api_sign_request(
        { public_id: publicId, timestamp, type: deliveryType },
        apiSecret
      );
    }
    if (process.env.NODE_ENV !== "test") this.requireProviderConfiguration();
    // Explicit isolated tests only; never issue fake credentials to the app.
    return createHash("sha1")
      .update(`public_id=${publicId}&timestamp=${timestamp}&type=${deliveryType}mock_secret`)
      .digest("hex");
  }

  requireProviderConfiguration() {
    if (![process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET].every(v => v && !v.includes("mock"))) {
      throw new ServiceUnavailableException({ code: "SERVICE_UNAVAILABLE", message: "Private media storage is not configured." });
    }
  }

  // -------------------------------------------------------------------------
  // 3. Trusted Server Metadata Query
  // -------------------------------------------------------------------------

  async fetchTrustedMetadata(publicId: string, resourceType: "video" | "image"): Promise<MediaResourceMetadata> {
    // 1. Check if registered in fixture store
    if (this.fixtureMetadata.has(publicId)) {
      return this.fixtureMetadata.get(publicId)!;
    }

    // 2. Real Cloudinary query if configured
    if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      try {
        const res = await cloudinary.api.resource(publicId, {
          resource_type: resourceType,
          type: "authenticated",
          media_metadata: true,
        });

        const isAudio = resourceType === "video";
        const rawFormat = (res.format || (isAudio ? "mp3" : "jpg")).toLowerCase();
        // Provider classification MKA/Opus maps to WebM per D06 policy (V3-P1-01 decision table row 10)
        const format = rawFormat; // Retain the exact provider original format for download.
        const codec = res.audio?.codec || (format === "mp3" ? "mp3" : (format === "webm" ? "opus" : (res.video?.codec || null)));

        let mime = "application/octet-stream";
        if (isAudio) {
          if (format === "mp3") mime = "audio/mpeg";
          else if (format === "wav") mime = "audio/wav";
          else if (format === "m4a" || format === "mp4") mime = "audio/mp4";
          else if (format === "webm" || format === "mka") mime = "audio/webm";
          else mime = `audio/${format}`;
        } else {
          if (format === "jpg" || format === "jpeg") mime = "image/jpeg";
          else if (format === "png") mime = "image/png";
          else if (format === "webp") mime = "image/webp";
          else mime = `image/${format}`;
        }

        const binary = await this.fetchBinary(publicId, resourceType, rawFormat);
        const checksum = createHash("sha256").update(binary).digest("hex");
        const decoded = isAudio ? inspectStoredAudio(binary, rawFormat, codec, res.duration || null) : null;

        const hasRealVideoTrack = isAudio && Boolean(res.video?.codec || (res.has_video && !res.is_audio));

        return {
          kind: isAudio ? "audio" : "image",
          format,
          codec: decoded?.codec || codec,
          mime,
          bytes: binary.length,
          checksum,
          durationSeconds: decoded?.durationSeconds || null,
          width: isAudio ? (hasRealVideoTrack ? (res.width || null) : null) : (res.width || null),
          height: isAudio ? (hasRealVideoTrack ? (res.height || null) : null) : (res.height || null),
        };
      } catch (err: any) {
        if (err instanceof HttpException) throw err;
        if (err?.error?.http_code === 404 || err?.http_code === 404) {
          throw new NotFoundException({
            code: "OPEN_RESOURCE_NOT_FOUND",
            message: "Media asset not found on storage provider.",
          });
        }
        throw new BadRequestException({
          code: "OPEN_CONTENT_INVALID",
          message: "Storage provider could not validate this file.",
        });
      }
    }

    throw new NotFoundException({
      code: "OPEN_RESOURCE_NOT_FOUND",
      message: "Media resource not found on provider.",
    });
  }

  // -------------------------------------------------------------------------
  // 4. Asset Binary Fetching (Proxying Authenticated Provider)
  // -------------------------------------------------------------------------

  async fetchBinary(publicId: string, resourceType: "video" | "image", format?: string): Promise<Buffer> {
    // 1. Check fixture store
    if (this.fixtureBuffers.has(publicId)) {
      return this.fixtureBuffers.get(publicId)!;
    }

    // 2. Real Cloudinary signed URL
    if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      // Fetch the exact original, including its provider format. Keep this URL server-only.
      const originalFormat = format || (await cloudinary.api.resource(publicId, { resource_type: resourceType, type: "authenticated" })).format;
      const signedUrl = cloudinary.utils.private_download_url(publicId, originalFormat, {
        resource_type: resourceType, type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60,
      });

      const response = await fetch(signedUrl, { redirect: "error", signal: AbortSignal.timeout(20000) });
      if (!response.ok) {
        throw new NotFoundException({
          code: "OPEN_RESOURCE_NOT_FOUND",
          message: `Failed to fetch authenticated media binary: upstream HTTP ${response.status}`,
        });
      }
      return Buffer.from(await response.arrayBuffer());
    }

    throw new NotFoundException({
      code: "OPEN_RESOURCE_NOT_FOUND",
      message: "Media binary not found.",
    });
  }

  // -------------------------------------------------------------------------
  // 5. Playback Grants Ticket Store
  // -------------------------------------------------------------------------

  issueGrant(params: {
    assetId: string;
    actorId: string;
    role: string;
    classId: string;
    referenceKind: "draft" | "submission";
    referenceId: string;
    durationSeconds?: number;
  }): { opaqueTicket: string; expiresAt: Date } {
    const duration = params.durationSeconds || 60;
    const ticket = `grant_${randomBytes(24).toString("base64url")}`;
    const expiresAt = new Date(Date.now() + duration * 1000);

    const record: GrantRecord = {
      ticket,
      assetId: params.assetId,
      actorId: params.actorId,
      role: params.role,
      classId: params.classId,
      referenceKind: params.referenceKind,
      referenceId: params.referenceId,
      expiresAt: expiresAt.getTime(),
      revoked: false,
    };

    this.grants.set(ticket, record);
    return { opaqueTicket: ticket, expiresAt };
  }

  renewGrant(
    oldTicket: string,
    params: {
      assetId: string;
      actorId: string;
      role: string;
      classId: string;
      referenceKind: "draft" | "submission";
      referenceId: string;
      durationSeconds?: number;
    }
  ): { opaqueTicket: string; expiresAt: Date } {
    const existing = this.grants.get(oldTicket);
    if (!existing || existing.revoked || existing.assetId !== params.assetId) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        message: "Invalid or revoked grant ticket to renew.",
      });
    }

    // Invalidate old ticket
    existing.revoked = true;

    // Issue new ticket
    return this.issueGrant(params);
  }

  getGrant(ticket: string): GrantRecord | undefined {
    return this.grants.get(ticket);
  }

  revokeGrant(ticket: string) {
    const grant = this.grants.get(ticket);
    if (grant) {
      grant.revoked = true;
    }
  }

  async destroyAsset(publicId: string, resourceType: "video" | "image"): Promise<boolean> {
    // 1. In-memory fixture store
    let deletedFromFixture = false;
    if (this.fixtureBuffers.has(publicId)) {
      this.fixtureBuffers.delete(publicId);
      deletedFromFixture = true;
    }
    if (this.fixtureMetadata.has(publicId)) {
      this.fixtureMetadata.delete(publicId);
      deletedFromFixture = true;
    }
    if (deletedFromFixture) {
      return true;
    }

    // 2. Real Cloudinary
    if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      try {
        const res = await cloudinary.uploader.destroy(publicId, {
          resource_type: resourceType,
          type: "authenticated",
          invalidate: true,
        });
        if (res.result === "ok" || res.result === "not found") {
          return true;
        }
        throw new Error(`Cloudinary destroy returned result: ${res.result}`);
      } catch (err: any) {
        throw new Error(`Cloudinary destroy failed for ${publicId}: ${err.message || err}`);
      }
    }

    return true;
  }

  clearGrants() {
    this.grants.clear();
  }
}
