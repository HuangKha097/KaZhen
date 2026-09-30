import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException, HttpException, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { v2 as cloudinary } from "cloudinary";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { ClassesRepository } from "../classes/classes.repository.js";
import { ClassesService } from "../classes/classes.service.js";
import { UsersRepository } from "../users/users.repository.js";
import { Lesson, type LessonDocument } from "../lessons/schemas/lesson.schema.js";
import { LessonVersion, type LessonVersionDocument } from "../lessons/schemas/lesson-version.schema.js";
import { Activity, type ActivityDocument } from "../lessons/schemas/activity.schema.js";
import { MediaAsset, type MediaAssetDocument } from "./schemas/media-asset.schema.js";
import { MediaGrant, type MediaGrantDocument } from "./schemas/media-grant.schema.js";

const MAX_BYTES = 20_000_000;
const MAX_SECONDS = 300;
const GRANT_MS = 300_000;
const UPLOAD_MS = 600_000;
const FORMATS = new Set(["mp3", "m4a", "wav"]);
const MIMES = new Set(["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"]);

@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaService.name);
  private cleanupTimer?: ReturnType<typeof setInterval>;
  constructor(
    @InjectModel(MediaAsset.name) private readonly assets: Model<MediaAssetDocument>,
    @InjectModel(MediaGrant.name) private readonly grants: Model<MediaGrantDocument>,
    @InjectModel(Lesson.name) private readonly lessons: Model<LessonDocument>,
    @InjectModel(LessonVersion.name) private readonly versions: Model<LessonVersionDocument>,
    @InjectModel(Activity.name) private readonly activities: Model<ActivityDocument>,
    private readonly classes: ClassesService,
    private readonly classesRepository: ClassesRepository,
    private readonly users: UsersRepository,
  ) {
    cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
  }

  async onModuleInit() {
    await this.assets.createIndexes();
    await this.grants.createIndexes();
    void this.cleanupUnlinked().catch(() => this.logger.warn("Media cleanup failed; it will retry later."));
    this.cleanupTimer = setInterval(() => {
      void this.cleanupUnlinked().catch(() => this.logger.warn("Media cleanup failed; it will retry later."));
    }, 3_600_000);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  private ensureConfigured() {
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
      throw new BadGatewayException({ code: "MEDIA_UNAVAILABLE", message: "Audio service is not configured." });
    }
  }

  private providerError(error: unknown): never {
    const status = Number((error as any)?.http_code ?? (error as any)?.status);
    if (status === 404) throw new ConflictException({ code: "UPLOAD_NOT_FOUND", message: "Audio upload has not completed." });
    if (status === 429) throw new HttpException({ code: "MEDIA_QUOTA", message: "Audio service limit reached. Try again later." }, 429);
    throw new BadGatewayException({ code: "MEDIA_UNAVAILABLE", message: "Audio service is temporarily unavailable." });
  }

  async uploadSignature(ownerId: string, scope: "public" | "class", classId?: string, mimeType?: string, sizeBytes?: number) {
    this.ensureConfigured();
    if (!mimeType || !MIMES.has(mimeType.toLowerCase()) || !Number.isInteger(sizeBytes) || sizeBytes! < 1 || sizeBytes! > MAX_BYTES) {
      throw new BadRequestException({ code: "INVALID_AUDIO", message: "Choose an MP3, M4A or WAV audio file of at most 20 MB." });
    }
    if (scope === "class") {
      if (!classId) throw new BadRequestException("classId is required for class audio");
      const cls = await this.classesRepository.findById(classId);
      if (!cls || cls.teacherId !== ownerId || cls.status !== "active") throw new ForbiddenException("You do not own an active class");
    } else if (classId) {
      throw new BadRequestException("Public audio cannot have a classId");
    }
    const assetId = randomUUID();
    const publicId = `kazhen_audio/${assetId}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: publicId, timestamp, type: "authenticated", eager: "f_mp3", eager_async: "false", overwrite: "false" };
    const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET!);
    await this.assets.create({ assetId, publicId, ownerId, scope, classId: scope === "class" ? classId : null, status: "pending", issuedAt: new Date(), uploadExpiresAt: new Date(Date.now() + UPLOAD_MS) });
    return {
      assetId,
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(process.env.CLOUDINARY_CLOUD_NAME!)}/video/upload`,
      fields: { ...params, api_key: process.env.CLOUDINARY_API_KEY, signature },
      maxBytes: MAX_BYTES,
      maxSeconds: MAX_SECONDS,
      acceptedFormats: ["mp3", "m4a", "wav"],
      expiresAt: new Date(Date.now() + UPLOAD_MS),
    };
  }

  private async destroyPublicId(publicId: string) {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "video", type: "authenticated", invalidate: true });
    } catch (error) { this.providerError(error); }
  }

  async confirm(ownerId: string, assetId: string) {
    this.ensureConfigured();
    const asset = await this.assets.findOne({ assetId }).exec();
    if (!asset) throw new NotFoundException("Audio upload not found");
    if (asset.ownerId !== ownerId) throw new ForbiddenException("Audio belongs to another teacher");
    if (asset.status === "ready") return this.publicMetadata(asset);
    if (asset.status !== "pending" || asset.uploadExpiresAt.getTime() <= Date.now()) throw new ConflictException("Audio upload has expired or is unavailable");
    let remote: any;
    try {
      remote = await cloudinary.api.resource(asset.publicId, { resource_type: "video", type: "authenticated", media_metadata: true });
    } catch (error) { this.providerError(error); }
    const format = String(remote.format ?? "").toLowerCase();
    const bytes = Number(remote.bytes);
    const duration = Number(remote.duration);
    const valid = remote.public_id === asset.publicId && remote.resource_type === "video" && remote.type === "authenticated" &&
      FORMATS.has(format) && Number.isFinite(bytes) && bytes > 0 && bytes <= MAX_BYTES &&
      Number.isFinite(duration) && duration > 0 && duration <= MAX_SECONDS &&
      remote.is_audio === true && remote.has_audio === true && remote.has_video === false &&
      typeof remote.audio_codec === "string" && remote.audio_codec.length > 0;
    if (!valid) {
      await this.destroyPublicId(asset.publicId);
      await this.assets.updateOne({ assetId, status: "pending" }, { $set: { status: "failed" } });
      throw new BadRequestException({ code: "INVALID_AUDIO", message: "Audio must be MP3, M4A or WAV, at most 20 MB and 300 seconds, without video." });
    }
    const mp3Url = cloudinary.utils.private_download_url(asset.publicId, "mp3", { resource_type: "video", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60 });
    let mp3: Response;
    try { mp3 = await fetch(mp3Url, { method: "HEAD" }); } catch (error) { this.providerError(error); }
    if (!mp3.ok || !mp3.headers.get("content-type")?.toLowerCase().includes("audio")) {
      throw new ConflictException({ code: "MP3_NOT_READY", message: "MP3 conversion is not ready. Confirm again shortly." });
    }
    const updated = await this.assets.findOneAndUpdate({ assetId, ownerId, status: "pending", uploadExpiresAt: { $gt: new Date() } }, { $set: { status: "ready", format, bytes, duration } }, { returnDocument: "after" }).exec();
    if (!updated) throw new ConflictException("Audio upload expired during confirmation");
    return this.publicMetadata(updated);
  }

  private publicMetadata(asset: MediaAsset) {
    return { assetId: asset.assetId, status: asset.status, scope: asset.scope, classId: asset.classId, format: asset.format, bytes: asset.bytes, duration: asset.duration };
  }

  async assertReadyForLesson(assetId: string, ownerId: string, scope: "public" | "class", classId?: string | null) {
    const asset = await this.assets.findOne({ assetId, status: "ready" }).exec();
    if (!asset || asset.ownerId !== ownerId || asset.scope !== scope || (scope === "class" && asset.classId !== classId)) {
      throw new BadRequestException({ code: "AUDIO_NOT_READY", message: `Audio '${assetId}' is not ready for this lesson.` });
    }
  }

  private async referenced(assetId: string) {
    if (await this.versions.exists({ "content.audioAssetId": assetId })) return true;
    return Boolean(await this.activities.exists({ "units.audioAssetId": assetId }));
  }

  private async publishedAccess(asset: MediaAsset, userId?: string) {
    const [contentVersions, matchingActivities] = await Promise.all([
      this.versions.find({ status: "published", "content.audioAssetId": asset.assetId })
        .select("_id lessonId version visibility allowedClassIds").lean().exec(),
      this.activities.find({ "units.audioAssetId": asset.assetId }).select("lessonVersionId").lean().exec(),
    ]);
    const activityVersions = matchingActivities.length
      ? await this.versions.find({ _id: { $in: matchingActivities.map(activity => activity.lessonVersionId) }, status: "published" })
          .select("_id lessonId version visibility allowedClassIds").lean().exec()
      : [];
    const versions = [...contentVersions, ...activityVersions];
    for (const version of versions) {
      const lesson = await this.lessons.findById(version.lessonId).lean().exec();
      if (!lesson || lesson.status !== "published" || lesson.publishedVersion !== version.version ||
        lesson.teacherId !== asset.ownerId || version.visibility !== asset.scope ||
        (asset.scope === "class" && !version.allowedClassIds?.includes(asset.classId!))) continue;
      if (asset.scope === "public") return true;
      if (userId && await this.classes.canAccessClassContent(userId, asset.classId!)) return true;
    }
    return false;
  }

  private async assertAccess(asset: MediaAsset, userId?: string) {
    if (asset.status !== "ready") throw new NotFoundException("Audio is not ready");
    if (userId) {
      const user = await this.users.findByClerkId(userId);
      if (!user || user.status === "deleted") throw new ForbiddenException("Account is inactive");
      if (asset.ownerId === userId) {
        if (user.role !== "teacher") throw new ForbiddenException("Teacher permission was removed");
        return;
      }
    }
    if (!await this.publishedAccess(asset, userId)) throw new ForbiddenException("No access to this audio");
  }

  async grantAccess(assetId: string, userId?: string) {
    const asset = await this.assets.findOne({ assetId }).exec();
    if (!asset) throw new NotFoundException("Audio not found");
    await this.assertAccess(asset, userId);
    const grantTicket = randomUUID();
    const expiresAt = new Date(Date.now() + GRANT_MS);
    await this.grants.create({ grantTicket, assetId, userId: userId ?? "guest", expiresAt });
    return { grantTicket, expiresAt, streamUrl: `/api/v1/media/${encodeURIComponent(assetId)}/stream?grantTicket=${grantTicket}` };
  }

  async renewGrant(assetId: string, ticket: string, userId?: string) {
    const old = await this.grants.findOne({ grantTicket: ticket, assetId }).exec();
    if (old && old.userId !== (userId ?? "guest")) throw new UnauthorizedException("Audio grant belongs to another user");
    return this.grantAccess(assetId, userId);
  }

  async streamAudio(assetId: string, ticket: string, rangeHeader?: string) {
    const grant = await this.grants.findOne({ grantTicket: ticket, assetId }).exec();
    if (!grant || grant.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException({ code: "GRANT_EXPIRED", message: "Audio grant expired." });
    const asset = await this.assets.findOne({ assetId }).exec();
    if (!asset) throw new NotFoundException("Audio not found");
    await this.assertAccess(asset, grant.userId === "guest" ? undefined : grant.userId);
    if (rangeHeader && !/^bytes=\d*-(?:\d*)$/.test(rangeHeader)) throw new BadRequestException("Invalid Range header");
    const url = cloudinary.utils.private_download_url(asset.publicId, "mp3", { resource_type: "video", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60 });
    let upstream: Response;
    try { upstream = await fetch(url, { headers: rangeHeader ? { Range: rangeHeader } : {} }); } catch (error) { this.providerError(error); }
    if (upstream.status === 429) throw new HttpException({ code: "MEDIA_QUOTA", message: "Audio service limit reached. Try again later." }, 429);
    if (![200, 206, 416].includes(upstream.status)) throw new BadGatewayException({ code: "MEDIA_UNAVAILABLE", message: "Audio playback is temporarily unavailable." });
    const headers: Record<string, string> = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
    for (const key of ["content-range", "content-length"]) {
      const value = upstream.headers.get(key);
      if (value) headers[key] = value;
    }
    return { status: upstream.status, headers, stream: upstream.body ? Readable.fromWeb(upstream.body as any) : Readable.from([]) };
  }

  async cleanupUnlinked(cutoff = new Date(Date.now() - 86_400_000)) {
    const candidates = await this.assets.find({ status: { $in: ["pending", "ready", "failed"] }, createdAt: { $lt: cutoff } }).limit(100).exec();
    let deleted = 0;
    for (const asset of candidates) {
      if (await this.referenced(asset.assetId)) continue;
      const claimed = await this.assets.findOneAndUpdate({ _id: asset._id, status: asset.status }, { $set: { status: "deleting" } }, { returnDocument: "after" }).exec();
      if (!claimed) continue;
      if (await this.referenced(asset.assetId)) { await this.assets.updateOne({ _id: asset._id, status: "deleting" }, { $set: { status: asset.status } }); continue; }
      try {
        await this.destroyPublicId(asset.publicId);
        await this.grants.deleteMany({ assetId: asset.assetId });
        await this.assets.deleteOne({ _id: asset._id, status: "deleting" });
        deleted++;
      } catch { await this.assets.updateOne({ _id: asset._id, status: "deleting" }, { $set: { status: asset.status } }); }
    }
    return { inspected: candidates.length, deleted };
  }
}
