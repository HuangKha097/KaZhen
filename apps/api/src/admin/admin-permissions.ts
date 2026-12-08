import { SetMetadata } from "@nestjs/common";

export const ADMIN_ROLES = [
  "super_admin",
  "ops_admin",
  "teacher_reviewer",
  "content_moderator",
  "support",
  "auditor",
] as const;
export type AdminRole = typeof ADMIN_ROLES[number];

export enum Permission {
  OVERVIEW_READ = "admin.overview.read",
  USERS_READ = "admin.users.read",
  USERS_PII_REVEAL = "admin.users.pii.reveal",
  USERS_SUSPEND = "admin.users.suspend",
  USERS_ROLE = "admin.users.role",
  TEACHER_REVIEWS_READ = "admin.teacher_reviews.read",
  TEACHER_REVIEWS_DECIDE = "admin.teacher_reviews.decide",
  CLASSES_READ = "admin.classes.read",
  CLASSES_MODERATE = "admin.classes.moderate",
  CONTENT_READ = "admin.content.read",
  CONTENT_MODERATE = "admin.content.moderate",
  MEDIA_READ = "admin.media.read",
  MEDIA_MANAGE = "admin.media.manage",
  AI_READ = "admin.ai.read",
  AI_MANAGE = "admin.ai.manage",
  OPS_READ = "admin.ops.read",
  OPS_MANAGE = "admin.ops.manage",
  SECURITY_READ = "admin.security.read",
  SECURITY_MANAGE = "admin.security.manage",
  AUDIT_READ = "admin.audit.read",
  AUDIT_EXPORT = "admin.audit.export",
  ADMINS_READ = "admin.admins.read",
  ADMINS_MANAGE = "admin.admins.manage",
  SYSTEM_CONFIG = "admin.system.config",
}

export const ALL_PERMISSIONS: readonly Permission[] = Object.freeze(Object.values(Permission));

export const ROLE_PERMISSIONS: Readonly<Record<AdminRole, readonly Permission[]>> = Object.freeze({
  super_admin: ALL_PERMISSIONS,
  ops_admin: Object.freeze([
    Permission.OVERVIEW_READ,
    Permission.USERS_READ,
    Permission.USERS_PII_REVEAL,
    Permission.USERS_SUSPEND,
    Permission.USERS_ROLE,
    Permission.CLASSES_READ,
    Permission.CLASSES_MODERATE,
    Permission.MEDIA_READ,
    Permission.MEDIA_MANAGE,
    Permission.AI_READ,
    Permission.AI_MANAGE,
    Permission.OPS_READ,
    Permission.OPS_MANAGE,
    Permission.SECURITY_READ,
    Permission.SECURITY_MANAGE,
  ]),
  teacher_reviewer: Object.freeze([
    Permission.TEACHER_REVIEWS_READ,
    Permission.TEACHER_REVIEWS_DECIDE,
  ]),
  content_moderator: Object.freeze([
    Permission.CONTENT_READ,
    Permission.CONTENT_MODERATE,
    Permission.CLASSES_READ,
    Permission.CLASSES_MODERATE,
  ]),
  support: Object.freeze([
    Permission.OVERVIEW_READ,
    Permission.USERS_READ,
    Permission.CLASSES_READ,
    Permission.CONTENT_READ,
    Permission.AI_READ,
    Permission.OPS_READ,
    Permission.SECURITY_READ,
  ]),
  auditor: Object.freeze([
    Permission.AUDIT_READ,
    Permission.AUDIT_EXPORT,
  ]),
});

export function permissionsForRoles(roles: readonly string[]): Set<Permission> {
  const perms = new Set<Permission>();
  for (const role of roles) {
    const list = (ROLE_PERMISSIONS as Record<string, readonly Permission[] | undefined>)[role];
    if (list) for (const perm of list) perms.add(perm);
  }
  return perms;
}

export type StepUpLevel = "L1" | "L2" | "L3";

export const PERMISSIONS_METADATA_KEY = "admin:permissions";
export const STEP_UP_METADATA_KEY = "admin:step_up";
export const ADMIN_AUDIT_METADATA_KEY = "admin:audit_action";
export const RATE_LIMIT_POLICY_KEY = "security:rate_limit_policy";

export type RateLimitPolicyName =
  | "default"
  | "join_class"
  | "media_grant"
  | "upload"
  | "teacher_apply"
  | "skip";

export const RequirePermission = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_METADATA_KEY, permissions);

export const RequireStepUp = (level: StepUpLevel) =>
  SetMetadata(STEP_UP_METADATA_KEY, level);

export const AdminAudit = (action: string) =>
  SetMetadata(ADMIN_AUDIT_METADATA_KEY, action);

export const RateLimitPolicy = (policy: RateLimitPolicyName) =>
  SetMetadata(RATE_LIMIT_POLICY_KEY, policy);
