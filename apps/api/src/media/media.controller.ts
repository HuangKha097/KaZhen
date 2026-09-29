import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { MediaService } from "./media.service.js";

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
  async upload(
    @Body()
    body: {
      fileBase64: string;
      mimetype: string;
      scope?: "public" | "class";
      classId?: string;
      ownerId: string;
    }
  ) {
    const buffer = Buffer.from(body.fileBase64, "base64");
    const asset = await this.mediaService.uploadAudio(buffer, body.mimetype, {
      ownerId: body.ownerId,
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
  async grantAccess(
    @Param("assetId") assetId: string,
    @Body() body: { userId: string }
  ) {
    return this.mediaService.grantAccess(assetId, body.userId);
  }

  @Post(":assetId/renew")
  async renewGrant(
    @Param("assetId") assetId: string,
    @Body() body: { grantTicket: string; userId: string }
  ) {
    return this.mediaService.renewGrant(body.grantTicket, body.userId);
  }

  @Get(":assetId/stream")
  async stream(
    @Param("assetId") assetId: string,
    @Query("grantTicket") grantTicket: string | undefined,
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
  async setMembershipStatus(
    @Body()
    body: {
      classId: string;
      userId: string;
      status: "pending" | "approved" | "revoked";
    }
  ) {
    const updated = await this.mediaService.setMembershipStatus(
      body.classId,
      body.userId,
      body.status
    );
    return { status: "ok", membership: updated };
  }

  @Delete(":assetId")
  async deleteAsset(@Param("assetId") assetId: string) {
    await this.mediaService.deleteAsset(assetId);
    return { status: "ok", deleted: true };
  }
}
