import { Schema, Types } from "mongoose";

export const notificationTypes = ["GENERAL", "PROMOTION", "BILLING", "LEARNING", "SYSTEM", "ACCOUNT"] as const;
export const notificationPriorities = ["NORMAL", "IMPORTANT", "URGENT"] as const;
export const notificationAudiences = ["ALL", "STUDENTS", "TEACHERS", "STUDENT_FREE", "STUDENT_PLUS", "TEACHER_FREE", "TEACHER_PRO", "SPECIFIC_USERS"] as const;
export const notificationStatuses = ["DRAFT", "PUBLISHED", "REVOKED", "QUEUED"] as const;
export type NotificationType = typeof notificationTypes[number];
export type NotificationPriority = typeof notificationPriorities[number];
export type NotificationAudience = typeof notificationAudiences[number];
export type NotificationStatus = typeof notificationStatuses[number];
const systemEventReferences = ["CHALLENGE", "CHALLENGE_RESULT", "ACTIVITY", "LESSON", "SUBSCRIPTION_EXPIRY"] as const;

export interface NotificationDraft {
  title: string;
  message: string;
  type: NotificationType;
  priority: NotificationPriority;
  audience: NotificationAudience;
  userIds?: string[];
  actionUrl?: string | null;
}

export interface NotificationRecord extends NotificationDraft {
  _id: Types.ObjectId;
  source: "ADMIN" | "SYSTEM";
  status: NotificationStatus;
  revision: number;
  recipientCount: number;
  createdBy?: string;
  eventKey?: string;
  titleEn?: string;
  messageEn?: string;
  targetUserKey?: string;
  classId?: string;
  eventRef?: { kind: typeof systemEventReferences[number]; id: string };
  nextAttemptAt?: Date;
  attempts?: number;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
  expiresAt?: Date;
  revokedAt?: Date;
  revokedBy?: string;
  revokeReason?: string;
}

export interface NotificationRecipient {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  notificationId: Types.ObjectId;
  deliveredAt: Date;
  expiresAt: Date;
  readAt: Date | null;
}

export const NotificationSchema = new Schema<NotificationRecord>({
  title: { type: String, required: true, maxlength: 120 },
  message: { type: String, required: true, maxlength: 1000 },
  titleEn: String,
  messageEn: String,
  type: { type: String, enum: notificationTypes, required: true },
  priority: { type: String, enum: notificationPriorities, required: true },
  audience: { type: String, enum: notificationAudiences, required: true },
  userIds: { type: [String], default: undefined },
  actionUrl: String,
  source: { type: String, enum: ["ADMIN", "SYSTEM"], required: true },
  status: { type: String, enum: notificationStatuses, required: true },
  revision: { type: Number, min: 1, default: 1 },
  recipientCount: { type: Number, min: 0, default: 0 },
  createdBy: String,
  eventKey: String,
  targetUserKey: String,
  classId: String,
  eventRef: { type: new Schema({ kind: { type: String, enum: systemEventReferences }, id: String }, { _id: false, strict: "throw" }) },
  nextAttemptAt: Date,
  attempts: Number,
  lastError: String,
  publishedAt: Date,
  expiresAt: Date,
  revokedAt: Date,
  revokedBy: String,
  revokeReason: String,
}, { collection: "notifications", timestamps: true, strict: "throw", autoIndex: false });
NotificationSchema.index({ eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: "string" } } });
NotificationSchema.index({ status: 1, nextAttemptAt: 1 });
NotificationSchema.index({ createdAt: -1, _id: -1 });
NotificationSchema.index({ status: 1, createdAt: -1, _id: -1 });

export const NotificationRecipientSchema = new Schema<NotificationRecipient>({
  userId: { type: Schema.Types.ObjectId, required: true },
  notificationId: { type: Schema.Types.ObjectId, required: true },
  deliveredAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  readAt: { type: Date, default: null },
}, { collection: "notification_recipients", strict: "throw", autoIndex: false });
NotificationRecipientSchema.index({ notificationId: 1, userId: 1 }, { unique: true });
NotificationRecipientSchema.index({ userId: 1, deliveredAt: -1, _id: -1 });
NotificationRecipientSchema.index({ userId: 1, readAt: 1, expiresAt: 1 });
