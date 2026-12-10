import { Body, Controller, Delete, Get, Header, HttpCode, Module, Param, Post, Put, Query, Req, Res, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import type { ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { PdfReviewModule } from "../pdf-review/pdf-review.module.js";
import { whileConnected } from "../pdf-review/pdf-review-stream.js";
import { PracticeModule } from "../practice/practice.module.js";
import { ProgressModule } from "../progress/progress.module.js";
import { TeacherApplicationsModule } from "../teacher-applications/teacher-applications.module.js";
import { UsersModule } from "../users/users.module.js";
import { ChatService } from "./chat.service.js";
import { ChatStore, chatPlanCatalog, terminalChat, type ChatState } from "./chat-store.js";

@Controller("plans")
class PlansController {
  @Get()
  catalog() { return chatPlanCatalog(); }
}

@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("chat")
class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  status(@Req() req: HttpRequest, @Query("initialize") initialize?: string) {
    return this.chat.status(req.user!.clerkUserId, initialize === "1");
  }

  @Get("entitlement")
  @Header("Cache-Control", "no-store")
  entitlement(@Req() req: HttpRequest) { return this.chat.accountEntitlement(req.user!.clerkUserId, req.dbUser?.role === "teacher"); }

  @Post("requests")
  @Header("Cache-Control", "no-store")
  @HttpCode(202)
  submit(@Req() req: HttpRequest, @Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    return this.chat.send(req.user!.clerkUserId, body, seconds => response.setHeader("Retry-After", seconds));
  }

  @Get("requests/:id")
  @Header("Cache-Control", "no-store")
  request(@Req() req: HttpRequest, @Param("id") id: string) { return this.chat.get(req.user!.clerkUserId, id); }

  @Put("requests/:id/feedback")
  @HttpCode(204)
  async feedback(@Req() req: HttpRequest, @Param("id") id: string, @Body() body: unknown) {
    await this.chat.report(req.user!.clerkUserId, id, body);
  }

  @Get("requests/:id/events")
  async events(@Req() req: HttpRequest, @Param("id") id: string, @Res() response: ServerResponse) {
    const { clerkUserId: userId, claims } = req.user!;
    const expiry = typeof claims.exp === "number" ? claims.exp * 1_000 : Infinity;
    let data = await this.chat.get(userId, id);
    if (Date.now() >= expiry) throw new UnauthorizedException("Session expired");
    await whileConnected(response, async signal => {
      response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no" });
      let last: ChatState | undefined;
      let heartbeat = 0;
      // Stream verified status changes and the committed final answer. This stream can reconnect without starting a model job.
      try {
        for (let count = 0; count < 20 && !signal.aborted && Date.now() < expiry; count++) {
          if (last !== data.request.state) {
            response.write(JSON.stringify(data) + "\n");
            last = data.request.state;
          } else if (++heartbeat >= 5) {
            response.write("{}\n");
            heartbeat = 0;
          }
          if (terminalChat.some(state => state === last)) break;
          await delay(Math.min(1_500, Math.max(0, expiry - Date.now())), undefined, { signal });
          if (Date.now() >= expiry) break;
          data = await this.chat.get(userId, id);
        }
      } finally { if (!signal.aborted) response.end(); }
    });
  }

  @Delete("requests/:id")
  @HttpCode(204)
  async cancel(@Req() req: HttpRequest, @Param("id") id: string) { await this.chat.cancel(req.user!.clerkUserId, id); }

  @Delete()
  @HttpCode(204)
  async clear(@Req() req: HttpRequest) { await this.chat.clear(req.user!.clerkUserId); }
}

@Module({
  imports: [AuthModule, FoundationsModule, UsersModule, ClassesModule, PracticeModule, ProgressModule, TeacherApplicationsModule, PdfReviewModule],
  controllers: [ChatController, PlansController], providers: [ChatService, ChatStore],
})
export class ChatModule {}
