import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { InjectModel } from "@nestjs/mongoose";
import type { Model } from "mongoose";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { UsersRepository } from "../users/users.repository.js";
import { AdminAuditService, extractAdminRequestContext } from "./admin-audit.service.js";
import {
  evaluateClerkFva,
  hmacAuditValue,
  normalizeClientIp,
  parseIpAllowlist,
  type CompiledIpAllowlist,
  type EvaluatedFva,
} from "./admin-crypto.js";
import {
  ADMIN_AUDIT_METADATA_KEY,
  PERMISSIONS_METADATA_KEY,
  Permission,
  STEP_UP_METADATA_KEY,
  permissionsForRoles,
  type StepUpLevel,
} from "./admin-permissions.js";

export interface AdminHttpRequest extends HttpRequest {
  ip?: string;
  method?: string;
  url?: string;
  originalUrl?: string;
  requestId?: string;
  params?: Record<string, string>;
  adminPrincipal?: {
    _id: string;
    roles: string[];
    status: string;
    revision: number;
  };
  adminPermissions?: Set<Permission>;
  adminFva?: EvaluatedFva;
  adminSession?: {
    sid: string;
    adminId: string;
    createdAt: Date;
    lastSeenAt: Date;
    expiresAt: Date;
  };
  adminStepUpLevel?: StepUpLevel;
}

export interface IpDeniedSignalSink {
  recordIpDenied(ipHmac: string, routeTemplate: string): void;
}

export const IP_DENIED_SIGNAL_SINK = "ADMIN_IP_DENIED_SIGNAL_SINK";

function boundedEnvInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) return fallback;
  return n;
}

@Injectable()
export class AdminIpAllowlistGuard implements CanActivate {
  private cachedRaw: string | undefined;
  private compiled: CompiledIpAllowlist;

  constructor(
    @Optional() @Inject(IP_DENIED_SIGNAL_SINK) private readonly signalSink?: IpDeniedSignalSink,
  ) {
    this.cachedRaw = process.env.ADMIN_IP_ALLOWLIST;
    // Parse eagerly on startup so invalid CIDR/IP syntax aborts bootstrap immediately.
    this.compiled = parseIpAllowlist(this.cachedRaw);
  }

  private currentAllowlist(): CompiledIpAllowlist {
    const raw = process.env.ADMIN_IP_ALLOWLIST;
    if (raw !== this.cachedRaw) {
      this.cachedRaw = raw;
      this.compiled = parseIpAllowlist(raw);
    }
    return this.compiled;
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AdminHttpRequest>();
    const allowlist = this.currentAllowlist();
    const clientIp = normalizeClientIp(req.ip);
    if (!allowlist.isAllowed(clientIp, process.env.NODE_ENV)) {
      const ipHmac = hmacAuditValue(clientIp);
      try {
        this.signalSink?.recordIpDenied(ipHmac, "/api/v1/admin/*");
      } catch {
        // Signal recording must never mask the 404 response.
      }
      throw new NotFoundException();
    }
    return true;
  }
}

@Injectable()
export class AdminPrincipalGuard implements CanActivate {
  constructor(
    @InjectModel("AdminPrincipal") private readonly principalModel: Model<any>,
    private readonly usersRepository: UsersRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminHttpRequest>();
    const clerkUserId = req.user?.clerkUserId;
    if (!clerkUserId) throw new NotFoundException();

    const [principal, dbUser] = await Promise.all([
      this.principalModel.findById(clerkUserId).lean<{
        _id: string;
        roles: string[];
        status: string;
        revision: number;
      }>(),
      req.dbUser ? Promise.resolve(req.dbUser) : this.usersRepository.findByClerkId(clerkUserId),
    ]);

    if (!principal || principal.status !== "active" || !Array.isArray(principal.roles) || principal.roles.length === 0) {
      throw new NotFoundException();
    }

    if (dbUser && dbUser.status !== "active") {
      throw new NotFoundException();
    }

    // L1: admin MUST have MFA enabled (fva[1] !== -1) and verified within 720 minutes (12h).
    const fva = evaluateClerkFva(req.user?.claims?.fva);
    if (!fva.l1) {
      throw new NotFoundException();
    }

    req.adminPrincipal = principal;
    req.adminPermissions = permissionsForRoles(principal.roles);
    req.adminFva = fva;
    req.adminStepUpLevel = "L1";
    return true;
  }
}

@Injectable()
export class AdminConsoleSessionGuard implements CanActivate {
  constructor(
    @InjectModel("AdminConsoleSession") private readonly sessionModel: Model<any>,
  ) {}

  static idleTimeoutMs(): number {
    return boundedEnvInt("ADMIN_SESSION_IDLE_MINUTES", 15, 1, 60) * 60_000;
  }

  static maxSessionMs(): number {
    return boundedEnvInt("ADMIN_SESSION_MAX_MINUTES", 480, 15, 1440) * 60_000;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminHttpRequest>();
    const adminId = req.user?.clerkUserId;
    const sid = req.user?.claims?.sid;
    if (!adminId || typeof sid !== "string" || !sid.trim()) {
      throw new UnauthorizedException({
        code: "ADMIN_SESSION_EXPIRED",
        message: "Admin console session is missing or expired.",
      });
    }

    const now = new Date();
    const idleMs = AdminConsoleSessionGuard.idleTimeoutMs();
    const maxMs = AdminConsoleSessionGuard.maxSessionMs();

    let session = await this.sessionModel.findOne({ sid }).lean<{
      sid: string;
      adminId: string;
      createdAt: Date;
      lastSeenAt: Date;
      expiresAt: Date;
      revokedAt?: Date | null;
    }>();

    if (session) {
      const expired =
        session.adminId !== adminId ||
        Boolean(session.revokedAt) ||
        new Date(session.expiresAt).getTime() <= now.getTime() ||
        now.getTime() - new Date(session.lastSeenAt).getTime() > idleMs;
      if (expired) {
        throw new UnauthorizedException({
          code: "ADMIN_SESSION_EXPIRED",
          message: "Admin console session expired.",
        });
      }

      if (now.getTime() - new Date(session.lastSeenAt).getTime() >= 30_000) {
        await this.sessionModel.updateOne({ sid, revokedAt: null }, { $set: { lastSeenAt: now } });
        session = { ...session, lastSeenAt: now };
      }
    } else {
      const rawUa = req.headers?.["user-agent"];
      const createdDoc = {
        sid,
        adminId,
        createdAt: now,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + maxMs),
        revokedAt: null,
        ipHmac: hmacAuditValue(normalizeClientIp(req.ip)),
        uaHmac: hmacAuditValue(Array.isArray(rawUa) ? rawUa[0] : rawUa),
      };
      try {
        await this.sessionModel.create(createdDoc);
        session = createdDoc;
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
        session = await this.sessionModel.findOne({ sid }).lean();
        if (!session || session.adminId !== adminId || session.revokedAt) {
          throw new UnauthorizedException({
            code: "ADMIN_SESSION_EXPIRED",
            message: "Admin console session expired.",
          });
        }
      }
    }

    req.adminSession = {
      sid: session.sid,
      adminId: session.adminId,
      createdAt: new Date(session.createdAt),
      lastSeenAt: new Date(session.lastSeenAt),
      expiresAt: new Date(session.expiresAt),
    };
    return true;
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AdminAuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(
      PERMISSIONS_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<AdminHttpRequest>();
    const granted = req.adminPermissions;
    const missing = required.filter(perm => !granted?.has(perm));
    if (missing.length > 0) {
      const auditAction =
        this.reflector.getAllAndOverride<string | undefined>(ADMIN_AUDIT_METADATA_KEY, [
          context.getHandler(),
          context.getClass(),
        ]) ?? `admin.permission_denied:${missing[0]}`;
      const ctx = extractAdminRequestContext(req, req.adminStepUpLevel ?? "L1");
      await this.auditService
        .recordDenied(
          ctx,
          auditAction,
          { type: "route", id: String(req.url ?? "/admin") },
          `Missing permissions: ${missing.join(", ")}`,
        )
        .catch(() => undefined);

      throw new ForbiddenException({
        code: "ADMIN_FORBIDDEN",
        message: "Insufficient admin permissions.",
      });
    }
    return true;
  }
}

@Injectable()
export class StepUpGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level =
      this.reflector.getAllAndOverride<StepUpLevel | undefined>(STEP_UP_METADATA_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? "L1";

    const req = context.switchToHttp().getRequest<AdminHttpRequest>();
    const fva = evaluateClerkFva(req.user?.claims?.fva);
    if (!fva.l1) throw new NotFoundException();

    if (level === "L2" && !fva.l2) {
      throw new ForbiddenException({
        code: "STEP_UP_REQUIRED",
        message: "Step-up verification required.",
        reverification: { level: "second_factor", afterMinutes: 10 },
      });
    }

    if (level === "L3" && !fva.l3) {
      throw new ForbiddenException({
        code: "STEP_UP_REQUIRED",
        message: "High-assurance step-up verification required.",
        reverification: { level: "multi_factor", afterMinutes: 5 },
      });
    }

    req.adminStepUpLevel = level;
    return true;
  }
}

@Injectable()
export class AdminRateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, number[]>();

  resetForTesting() {
    this.windows.clear();
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<AdminHttpRequest>();
    const res = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const adminId = req.user?.clerkUserId ?? "anonymous";
    const method = (req.method ?? "GET").toUpperCase();
    const isRead = method === "GET" || method === "HEAD" || method === "OPTIONS";
    const limit = isRead
      ? boundedEnvInt("ADMIN_READ_RATE_LIMIT_PER_MIN", 60, 1, 1000)
      : boundedEnvInt("ADMIN_MUTATION_RATE_LIMIT_PER_MIN", 10, 1, 200);

    const key = `${adminId}:${isRead ? "R" : "W"}`;
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (this.windows.get(key) ?? []).filter(ts => ts > cutoff);
    if (recent.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + 60_000 - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      throw new HttpException(
        { code: "RATE_LIMITED", message: "Admin rate limit exceeded. Retry later." },
        429,
      );
    }
    recent.push(now);
    this.windows.set(key, recent);
    return true;
  }
}

export const ADMIN_CONTROLLER_GUARDS = [
  AdminIpAllowlistGuard,
  AuthGuard,
  AdminPrincipalGuard,
  AdminConsoleSessionGuard,
  PermissionGuard,
  StepUpGuard,
  AdminRateLimitGuard,
] as const;
