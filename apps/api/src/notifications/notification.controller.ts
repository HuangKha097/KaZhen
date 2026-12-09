import { Body, Controller, Get, Header, Param, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { EmptyDto, ObjectIdDto } from "../contract/dto.js";
import { ApiData } from "../contract/openapi.js";
import { InboxQueryDto } from "./notification.dto.js";
import { NotificationService } from "./notification.service.js";

@ApiTags("Notifications")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("notifications")
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiData()
  list(@Req() req: HttpRequest, @Query() query: InboxQueryDto) {
    return this.notifications.inbox(req.dbUser?._id, query);
  }

  @Get("unread-count")
  @Header("Cache-Control", "no-store")
  @ApiData()
  count(@Req() req: HttpRequest) {
    return this.notifications.unreadCount(req.dbUser?._id);
  }

  @Patch("read-all")
  @ApiData()
  readAll(@Req() req: HttpRequest, @Body() _body: EmptyDto) {
    return this.notifications.markAllRead(req.dbUser?._id);
  }

  @Patch(":id/read")
  @ApiData()
  read(@Req() req: HttpRequest, @Param() params: ObjectIdDto, @Body() _body: EmptyDto) {
    return this.notifications.markRead(req.dbUser?._id, params.id);
  }
}
