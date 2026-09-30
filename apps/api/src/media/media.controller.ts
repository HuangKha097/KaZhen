import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { MediaService } from "./media.service.js";
import { ApiProduces, ApiResponse } from "@nestjs/swagger";
import { ApiData } from "../contract/openapi.js";
import {
  AssetParamsDto,
  GrantDto,
  MembershipStatusDto,
  RenewGrantDto,
  StreamQueryDto,
  UploadAudioDto,
} from "./media.dto.js";
import type { HttpRequest } from "../auth/auth.guard.js";

export interface StreamResponse {
  status(code: number): StreamResponse;
  setHeader(name: string, value: string): StreamResponse;
  on(event: string, handler: (...args: any[]) => void): StreamResponse;
  emit(event: string, ...args: any[]): boolean;
  pipe: any;
  end(): void;
}

@Controller("media")
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post("upload")
  @ApiData(201)
  async upload(
    @Req() req: HttpRequest,
    @Body()
    body: UploadAudioDto
  ) {
    const effectiveOwnerId = await this.mediaService.resolveTeacherId(req, body.ownerId);

    if (body.scope === "class" && body.classId) {
      await this.mediaService.verifyClassOwnership(effectiveOwnerId, body.classId);
    }

    const buffer = Buffer.from(body.fileBase64, "base64");
    const asset = await this.mediaService.uploadAudio(buffer, body.mimetype, {
      ownerId: effectiveOwnerId,
      classId: body.classId,
      scope: body.scope,
    });
    return {
      status: "ok",
      asset: {
        assetId: asset.assetId,
        publicId: asset.publicId,
        format: asset.format,
        duration: asset.duration,
        bytes: asset.bytes,
        scope: asset.scope,
        classId: asset.classId,
      },
    };
  }

  @Post(":assetId/grant")
  @ApiData(201)
  async grantAccess(
    @Param() { assetId }: AssetParamsDto,
    @Body() body: GrantDto
  ) {
    return this.mediaService.grantAccess(assetId, body.userId);
  }

  @Post(":assetId/renew")
  @ApiData(201)
  async renewGrant(
    @Param() { assetId }: AssetParamsDto,
    @Body() body: RenewGrantDto
  ) {
    return this.mediaService.renewGrant(body.grantTicket, body.userId);
  }

  @Get(":assetId/stream")
  @ApiProduces("audio/mpeg")
  @ApiResponse({ status: 200, schema: { type: "string", format: "binary" } })
  @ApiResponse({
    status: 206,
    schema: { type: "string", format: "binary" },
    headers: {
      "Content-Range": { schema: { type: "string" } },
      "Accept-Ranges": { schema: { type: "string", enum: ["bytes"] } },
    },
  })
  async stream(
    @Param() { assetId }: AssetParamsDto,
    @Query() { grantTicket }: StreamQueryDto,
    @Headers("range") rangeHeader: string | undefined,
    @Res() res: StreamResponse
  ) {
    const result = await this.mediaService.streamAudio(
      assetId,
      grantTicket,
      undefined,
      rangeHeader
    );

    res.status(result.status);
    for (const [key, val] of Object.entries(result.headers)) {
      res.setHeader(key, val);
    }
    result.stream.pipe(res as any);
  }

  @Post("membership/set-status")
  @ApiData(201)
  async setMembershipStatus(
    @Body()
    body: MembershipStatusDto
  ) {
    const updated = await this.mediaService.setMembershipStatus(
      body.classId,
      body.userId,
      body.status
    );
    return { status: "ok", membership: updated };
  }

  @Delete(":assetId")
  @ApiData()
  async deleteAsset(
    @Req() req: HttpRequest,
    @Param() { assetId }: AssetParamsDto
  ) {
    if (assetId === "unlinked") {
      const queryHours = (req as any).query?.olderThanHours;
      const hours = queryHours ? parseInt(queryHours, 10) : 24;
      const result = await this.mediaService.cleanupUnlinkedAssets(hours);
      return { status: "ok", ...result };
    }
    await this.mediaService.deleteAsset(assetId);
    return { status: "ok", deleted: true };
  }
}
