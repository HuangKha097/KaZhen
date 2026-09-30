import { LearningClass, LearningClassSchema } from "../classes/schemas/class.schema.js";
import { ClassMembership, ClassMembershipSchema } from "../classes/schemas/membership.schema.js";
import { User, UserSchema } from "../users/schemas/user.schema.js";
import { WebhookReceipt, WebhookReceiptSchema } from "../webhooks/schemas/webhook-receipt.schema.js";
import { Lesson, LessonSchema } from "../lessons/schemas/lesson.schema.js";
import { LessonVersion, LessonVersionSchema } from "../lessons/schemas/lesson-version.schema.js";
import { Activity, ActivitySchema } from "../lessons/schemas/activity.schema.js";

export const FOUNDATION_MODELS = [
  { name: User.name, schema: UserSchema },
  { name: LearningClass.name, schema: LearningClassSchema },
  { name: ClassMembership.name, schema: ClassMembershipSchema },
  { name: WebhookReceipt.name, schema: WebhookReceiptSchema },
  { name: Lesson.name, schema: LessonSchema },
  { name: LessonVersion.name, schema: LessonVersionSchema },
  { name: Activity.name, schema: ActivitySchema },
];
