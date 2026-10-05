import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Header,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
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
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { OptionalAuthGuard } from "../auth/optional-auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";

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
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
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
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  async grantAccess(
    @Req() req: HttpRequest,
    @Param() { assetId }: AssetParamsDto,
    @Body() body: GrantDto
  ) {
    return this.mediaService.grantAccess(assetId, req.user?.clerkUserId ?? "guest");
  }

  @Post(":assetId/renew")
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  async renewGrant(
    @Req() req: HttpRequest,
    @Param() { assetId }: AssetParamsDto,
    @Body() body: RenewGrantDto
  ) {
    return this.mediaService.renewGrant(body.grantTicket, req.user?.clerkUserId ?? "guest", assetId);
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
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @ApiData()
  async deleteAsset(
    @Req() req: HttpRequest,
    @Param() { assetId }: AssetParamsDto
  ) {
    if (assetId === "unlinked") {
      const queryHours = (req as any).query?.olderThanHours;
      const hours = queryHours ? parseInt(queryHours, 10) : 24;
      const result = await this.mediaService.cleanupUnlinkedAssets(hours, req.user!.clerkUserId);
      return { status: "ok", ...result };
    }
    await this.mediaService.deleteAsset(assetId, req.user!.clerkUserId);
    return { status: "ok", deleted: true };
  }
}
