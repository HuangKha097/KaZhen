import { Global, Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { MailModule } from "../mail/mail.module.js";
import { OpenWorkModule } from "../open-work/open-work.module.js";
import { ProgressModule } from "../progress/progress.module.js";
import { TeacherApplicationsModule } from "../teacher-applications/teacher-applications.module.js";
import { ADMIN_ACCESS_READER, USER_RESTRICTIONS_READER } from "../users/users.controller.js";
import { UsersModule } from "../users/users.module.js";
import { AdminAuditRepository, AdminAuditService } from "./admin-audit.service.js";
import { AdminController } from "./admin.controller.js";
import { AdminNotificationsController } from "./admin-notifications.controller.js";
import { AdminHybridController } from "./admin-hybrid.controller.js";
import { PdfReviewModule } from "../pdf-review/pdf-review.module.js";
import {
  AdminConsoleSessionGuard,
  AdminIpAllowlistGuard,
  AdminPrincipalGuard,
  AdminRateLimitGuard,
  IP_DENIED_SIGNAL_SINK,
  PermissionGuard,
  StepUpGuard,
} from "./admin.guards.js";
import { AdminIntentsService } from "./admin-intents.service.js";
import { AdminOpsService } from "./admin-ops.service.js";
import { AdminOutboxService } from "./admin-outbox.service.js";
import { ADMIN_MODELS, AdminIndexesService } from "./admin.schemas.js";
import {
  RateLimitGuard,
  SecurityEnforcementInterceptor,
  SecuritySignalService,
} from "./admin-security.service.js";

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([...ADMIN_MODELS]),
    FoundationsModule,
    AuthModule,
    UsersModule,
    MailModule,
    ProgressModule,
    TeacherApplicationsModule,
    OpenWorkModule,
    PdfReviewModule,
  ],
  controllers: [AdminController, AdminNotificationsController, AdminHybridController],
  providers: [
    AdminIndexesService,
    AdminAuditRepository,
    AdminAuditService,
    AdminIntentsService,
    AdminOutboxService,
    AdminOpsService,
    SecuritySignalService,
    AdminIpAllowlistGuard,
    AdminPrincipalGuard,
    AdminConsoleSessionGuard,
    PermissionGuard,
    StepUpGuard,
    AdminRateLimitGuard,
    RateLimitGuard,
    SecurityEnforcementInterceptor,
    { provide: IP_DENIED_SIGNAL_SINK, useExisting: SecuritySignalService },
    { provide: USER_RESTRICTIONS_READER, useExisting: SecuritySignalService },
    { provide: ADMIN_ACCESS_READER, useExisting: AdminOpsService },
    { provide: APP_GUARD, useExisting: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useExisting: SecurityEnforcementInterceptor },
  ],
  exports: [
    MongooseModule,
    AdminIndexesService,
    AdminAuditRepository,
    AdminAuditService,
    AdminIntentsService,
    AdminOutboxService,
    AdminOpsService,
    SecuritySignalService,
    RateLimitGuard,
    USER_RESTRICTIONS_READER,
    ADMIN_ACCESS_READER,
  ],
})
export class AdminModule {}
