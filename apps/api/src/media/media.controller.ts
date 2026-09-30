import { Body, Controller, Get, Header, Headers, Param, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiProduces, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { OptionalAuthGuard } from "../auth/optional-auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ApiData } from "../contract/openapi.js";
import { MediaService } from "./media.service.js";
import { AssetParamsDto, ConfirmUploadDto, RenewGrantDto, StreamQueryDto, UploadSignatureDto } from "./media.dto.js";

interface StreamResponse {
  status(code: number): StreamResponse;
  setHeader(name: string, value: string): StreamResponse;
  on(event: string, handler: (...args: any[]) => void): StreamResponse;
  end(): void;
}

@ApiTags("Media")
@Controller("media")
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post("upload-signature")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  uploadSignature(@Req() req: HttpRequest, @Body() dto: UploadSignatureDto) {
    return this.media.uploadSignature(req.user!.clerkUserId, dto.scope, dto.classId, dto.mimeType, dto.sizeBytes);
  }

  @Post("confirm")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  confirm(@Req() req: HttpRequest, @Body() dto: ConfirmUploadDto) {
    return this.media.confirm(req.user!.clerkUserId, dto.assetId);
  }

  @Post(":assetId/grant")
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  grant(@Req() req: HttpRequest, @Param() { assetId }: AssetParamsDto) {
    return this.media.grantAccess(assetId, req.user?.clerkUserId);
  }

  @Post(":assetId/renew")
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData(201)
  renew(@Req() req: HttpRequest, @Param() { assetId }: AssetParamsDto, @Body() dto: RenewGrantDto) {
    return this.media.renewGrant(assetId, dto.grantTicket, req.user?.clerkUserId);
  }

  @Get(":assetId/stream")
  @ApiProduces("audio/mpeg")
  @ApiResponse({ status: 200, schema: { type: "string", format: "binary" } })
  @ApiResponse({ status: 206, schema: { type: "string", format: "binary" } })
  async stream(@Param() { assetId }: AssetParamsDto, @Query() { grantTicket }: StreamQueryDto,
    @Headers("range") range: string | undefined, @Res() res: StreamResponse) {
    const result = await this.media.streamAudio(assetId, grantTicket, range);
    res.status(result.status);
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
    result.stream.on("error", () => res.end());
    result.stream.pipe(res as any);
  }
}
