import { Transform } from "class-transformer";
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsMongoId, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from "class-validator";
import { PaginationDto } from "../contract/dto.js";
import { notificationAudiences, notificationPriorities, notificationStatuses, notificationTypes } from "./notification.schemas.js";
import type { NotificationAudience, NotificationPriority, NotificationStatus, NotificationType } from "./notification.schemas.js";

export class InboxQueryDto extends PaginationDto {
  @IsOptional() @IsIn(["unread", "all"])
  filter?: "unread" | "all";
}

export class NotificationAudienceDto {
  @IsIn(notificationAudiences)
  audience!: NotificationAudience;

  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsMongoId({ each: true })
  userIds?: string[];
}

const trimmed = () => Transform(({ value }) => typeof value === "string" ? value.trim() : value);

export class NotificationDraftDto extends NotificationAudienceDto {
  @trimmed() @IsString() @MinLength(1) @MaxLength(120)
  title!: string;

  @trimmed() @IsString() @MinLength(1) @MaxLength(1000)
  message!: string;

  @IsIn(notificationTypes)
  type!: NotificationType;

  @IsIn(notificationPriorities)
  priority!: NotificationPriority;

  @IsOptional() @trimmed() @IsString() @MaxLength(300)
  actionUrl?: string | null;
}

export class CreateNotificationDto extends NotificationDraftDto {
  @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  operationKey!: string;
}

export class UpdateNotificationDto extends NotificationDraftDto {
  @IsInt() @Min(1)
  expectedRevision!: number;
}

export class AdminNotificationQueryDto extends PaginationDto {
  @IsOptional() @IsIn(notificationStatuses)
  status?: NotificationStatus;

  @IsOptional() @IsIn(notificationTypes)
  type?: NotificationType;

  @IsOptional() @IsIn(["ADMIN", "SYSTEM"])
  source?: "ADMIN" | "SYSTEM";

  @IsOptional() @trimmed() @IsString() @MaxLength(120)
  query?: string;
}
