import { Body, Controller, Delete, Get, Header, Optional, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ObjectIdDto } from "../contract/dto.js";
import { ApiData } from "../contract/openapi.js";
import { AdminNotificationQueryDto, CreateNotificationDto, NotificationAudienceDto, UpdateNotificationDto } from "../notifications/notification.dto.js";
import { NotificationService } from "../notifications/notification.service.js";
import { AdminAuditService, extractAdminRequestContext } from "./admin-audit.service.js";
import { AdminOpsService } from "./admin-ops.service.js";
import { AdminOccMutationDto } from "./admin.dto.js";
import { ADMIN_CONTROLLER_GUARDS, type AdminHttpRequest } from "./admin.guards.js";
import { AdminAudit, Permission, RateLimitPolicy, RequirePermission, RequireStepUp } from "./admin-permissions.js";

@ApiTags("Admin Notifications")
@ApiBearerAuth()
@Controller("admin/notifications")
@RateLimitPolicy("skip")
@UseGuards(...ADMIN_CONTROLLER_GUARDS)
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationService, private readonly audit: AdminAuditService,
    @Optional() private readonly ops?: AdminOpsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @RequirePermission(Permission.OPS_READ)
  @ApiData()
  list(@Query() query: AdminNotificationQueryDto) {
    return this.notifications.adminList(query);
  }

  @Get("stats")
  @Header("Cache-Control", "no-store")
  @RequirePermission(Permission.OPS_READ)
  @ApiData()
  stats() {
    return this.notifications.adminStats();
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  @RequirePermission(Permission.OPS_READ)
  @ApiData()
  async detail(@Param() params: ObjectIdDto) {
    const detail = await this.notifications.adminDetail(params.id);
    if (!this.ops || !detail.userIds?.length) return detail;
    return { ...detail, selectedUsers: await this.ops.notificationRecipientIdentities(detail.userIds) };
  }

  @Post("preview-recipients")
  @RequirePermission(Permission.OPS_MANAGE)
  @ApiData(201)
  preview(@Body() body: NotificationAudienceDto) {
    return this.notifications.preview(body);
  }

  @Post()
  @RequirePermission(Permission.OPS_MANAGE)
  @ApiData(201)
  create(@Req() req: AdminHttpRequest, @Body() dto: CreateNotificationDto) {
    const ctx = extractAdminRequestContext(req);
    return this.audit.mutate({
      ctx, operation: "admin.notifications.create", resourceId: "draft", targetType: "notification",
      operationKey: dto.operationKey, reason: "Save notification draft", fingerprintPayload: dto,
      work: async session => {
        const result = await this.notifications.createDraft(dto, ctx.actorId, session);
        return { result, targetId: result.id, changes: { type: dto.type, audience: dto.audience } };
      },
    });
  }

  @Patch(":id")
  @RequirePermission(Permission.OPS_MANAGE)
  @ApiData()
  update(@Param() params: ObjectIdDto, @Body() dto: UpdateNotificationDto, @Req() req: AdminHttpRequest) {
    const ctx = extractAdminRequestContext(req);
    return this.audit.mutate({
      ctx, operation: "admin.notifications.update", resourceId: params.id, targetType: "notification",
      operationKey: `draft_revision_${dto.expectedRevision}`, reason: "Update notification draft", fingerprintPayload: dto,
      work: async session => {
        const result = await this.notifications.updateDraft(params.id, dto.expectedRevision, dto, session);
        return { result, changes: { revision: result.revision, type: dto.type, audience: dto.audience } };
      },
    });
  }

  @Delete(":id")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.notifications.delete")
  @ApiData()
  delete(@Req() req: AdminHttpRequest, @Param() params: ObjectIdDto, @Body() dto: AdminOccMutationDto) {
    return this.mutate(req, params.id, dto, "delete");
  }

  @Post(":id/publish")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.notifications.publish")
  @ApiData(201)
  publish(@Req() req: AdminHttpRequest, @Param() params: ObjectIdDto, @Body() dto: AdminOccMutationDto) {
    return this.mutate(req, params.id, dto, "publish");
  }

  @Post(":id/revoke")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.notifications.revoke")
  @ApiData(201)
  revoke(@Req() req: AdminHttpRequest, @Param() params: ObjectIdDto, @Body() dto: AdminOccMutationDto) {
    return this.mutate(req, params.id, dto, "revoke");
  }

  private mutate(req: AdminHttpRequest, id: string, dto: AdminOccMutationDto, action: "delete" | "publish" | "revoke") {
    const ctx = extractAdminRequestContext(req, "L2");
    return this.audit.mutate<Record<string, unknown>>({
      ctx, operation: `admin.notifications.${action}`, resourceId: id, targetType: "notification",
      operationKey: dto.operationKey, reason: dto.reason, fingerprintPayload: { revision: dto.expectedRevision, reason: dto.reason },
      work: async session => {
        const result = action === "publish" ? await this.notifications.publishDraft(id, dto.expectedRevision, session)
          : action === "revoke" ? await this.notifications.revoke(id, dto.expectedRevision, ctx.actorId, dto.reason, session)
            : await this.notifications.deleteDraft(id, dto.expectedRevision, session);
        return { result, changes: result };
      },
    });
  }
}
