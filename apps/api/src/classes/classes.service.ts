import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import type { ClientSession } from "mongoose";
import { BillingService } from "../billing/billing.service.js";
import { TEACHER_FREE_CLASSROOM_LIMITS, type ClassroomEntitlementLimits } from "../billing/plan-catalog.js";
import { TransactionService } from "../database/transaction.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import { ClassesRepository } from "./classes.repository.js";
import { MembershipsRepository } from "./memberships.repository.js";
import { UsersRepository } from "../users/users.repository.js";
import type { CreateClassDto } from "./classes.dto.js";

const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
type MemberContact = { name: string; email: string | null };

@Injectable()
export class ClassesService {
  constructor(
    private readonly classesRepository: ClassesRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly usersRepository: UsersRepository,
    @Optional() private readonly transactions?: TransactionService,
    @Optional() private readonly billing?: BillingService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  private runTx<T>(work: (session?: ClientSession) => Promise<T>): Promise<T> {
    if (this.transactions) {
      return this.transactions.run(session => work(session));
    }
    return work(undefined);
  }

  private async resolveTeacherEntitlement(
    teacherId: string,
    session?: ClientSession,
  ): Promise<{ planId: string; paid: boolean; limits: ClassroomEntitlementLimits }> {
    if (this.billing) {
      return this.billing.getClassroomLimitsForTeacher(teacherId, session);
    }
    return { planId: "free", paid: false, limits: TEACHER_FREE_CLASSROOM_LIMITS };
  }

  private async countTeacherClasses(teacherId: string, session?: ClientSession): Promise<number> {
    if (typeof this.classesRepository.countByTeacher === "function") {
      return this.classesRepository.countByTeacher(teacherId, session);
    }
    const existing = await this.classesRepository.findByTeacherId(teacherId, session);
    return existing.filter(cls => cls.status !== "deleted").length;
  }

  private async countApprovedStudents(
    classId: string,
    teacherId: string,
    session?: ClientSession,
  ): Promise<number> {
    if (typeof this.membershipsRepository.countApprovedStudents === "function") {
      return this.membershipsRepository.countApprovedStudents(classId, teacherId, session);
    }
    const members = await this.membershipsRepository.findByClassId(classId, session);
    return members.filter(m => m.status === "approved" && m.userId !== teacherId).length;
  }

  private async generateUniqueCode(session?: ClientSession): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const bytes = randomBytes(6);
      let code = "";
      for (let j = 0; j < 6; j++) {
        code += CODE_CHARS[bytes[j] % CODE_CHARS.length];
      }
      const existing = await this.classesRepository.findByCode(code, session);
      if (!existing) return code;
    }
    // Fallback timestamp-based code if random attempts collide
    return `KZ${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  async getTeacherQuota(teacherId: string) {
    const [{ planId, paid, limits }, usedClasses] = await Promise.all([
      this.resolveTeacherEntitlement(teacherId),
      this.countTeacherClasses(teacherId),
    ]);
    return {
      planId,
      paid,
      usedClasses,
      maxClasses: limits.maxClasses,
      canCreateClass: limits.maxClasses === null || usedClasses < limits.maxClasses,
      maxStudentsPerClass: limits.maxStudentsPerClass,
    };
  }

  async createClass(teacherId: string, dto: CreateClassDto) {
    const created = await this.runTx(async session => {
      if (session && typeof this.usersRepository.lockForClassCreation === "function") {
        await this.usersRepository.lockForClassCreation(teacherId, session);
      }

      const { limits } = await this.resolveTeacherEntitlement(teacherId, session);
      if (limits.maxClasses !== null) {
        const currentCount = await this.countTeacherClasses(teacherId, session);
        if (currentCount >= limits.maxClasses) {
          throw new ForbiddenException({
            code: "CLASS_LIMIT_REACHED",
            message: "Bạn đã đạt giới hạn số lớp học của gói Free.",
          });
        }
      }

      let code: string;
      if (dto.code && dto.code.trim().length > 0) {
        code = dto.code.trim().toUpperCase();
        const existing = await this.classesRepository.findByCode(code, session);
        if (existing) {
          throw new ConflictException({
            code: "CLASS_CODE_EXISTS",
            message: `Class code '${code}' is already in use.`,
          });
        }
      } else {
        code = await this.generateUniqueCode(session);
      }

      return this.classesRepository.create(
        {
          teacherId,
          name: dto.name.trim(),
          code,
          status: "active",
        },
        session,
      );
    });

    return {
      id: created._id.toString(),
      teacherId: created.teacherId,
      name: created.name,
      code: created.code,
      status: created.status,
      createdAt: (created as any).createdAt,
      updatedAt: (created as any).updatedAt,
    };
  }

  async listTeacherClasses(teacherId: string) {
    const [classes, entitlement] = await Promise.all([
      this.classesRepository.findByTeacherId(teacherId),
      this.resolveTeacherEntitlement(teacherId),
    ]);
    const maxStudents = entitlement.limits.maxStudentsPerClass;
    return Promise.all(
      classes.map(async (cls) => {
        const classId = cls._id.toString();
        const memberships = await this.membershipsRepository.findByClassId(classId);
        const approvedCount = memberships.filter((m) => m.status === "approved" && m.userId !== cls.teacherId).length;
        const pendingCount = memberships.filter((m) => m.status === "pending").length;

        return {
          id: classId,
          teacherId: cls.teacherId,
          name: cls.name,
          code: cls.code,
          status: cls.status,
          approvedCount,
          pendingCount,
          maxStudents,
          isFull: maxStudents !== null && approvedCount >= maxStudents,
          createdAt: (cls as any).createdAt,
          updatedAt: (cls as any).updatedAt,
        };
      })
    );
  }

  async listForUser(userId: string) {
    const user = await this.usersRepository.findByClerkId(userId);
    if (user?.role === "teacher") {
      return this.listTeacherClasses(userId);
    }
    return this.getUserMemberships(userId);
  }

  async getClass(classId: string, userId: string) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    const membership = await this.membershipsRepository.find(userId, classId);
    const isTeacher = cls.teacherId === userId;

    return {
      id: cls._id.toString(),
      teacherId: cls.teacherId,
      name: cls.name,
      code: cls.code,
      status: cls.status,
      isTeacher,
      membershipStatus: isTeacher ? "owner" : membership?.status || "none",
      createdAt: (cls as any).createdAt,
      updatedAt: (cls as any).updatedAt,
    };
  }

  async joinClass(userId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    return this.runTx(async session => {
      const cls = await this.classesRepository.findByCode(code, session);
      if (!cls) {
        throw new NotFoundException({
          code: "CLASS_NOT_FOUND",
          message: `Class with code '${code}' not found.`,
        });
      }

      if (cls.status !== "active") {
        throw new BadRequestException({
          code: "CLASS_NOT_ACTIVE",
          message: "Cannot join an archived or inactive class.",
        });
      }

      if (cls.teacherId === userId) {
        throw new BadRequestException({
          code: "CANNOT_JOIN_OWN_CLASS",
          message: "Teachers cannot join their own class as a student.",
        });
      }

      const classId = cls._id.toString();
      if (session && typeof this.classesRepository.lockForMembershipChange === "function") {
        await this.classesRepository.lockForMembershipChange(classId, undefined, session);
      }

      const existing = await this.membershipsRepository.find(userId, classId, session);
      if (existing) {
        if (existing.status === "approved") {
          throw new ConflictException({
            code: "ALREADY_MEMBER",
            message: "You are already an approved member of this class.",
          });
        }
        if (existing.status === "pending") {
          throw new ConflictException({
            code: "JOIN_REQUEST_PENDING",
            message: "You already have a pending join request for this class.",
          });
        }
      }

      // Check class capacity against the owning teacher's current subscription entitlement
      const { limits } = await this.resolveTeacherEntitlement(cls.teacherId, session);
      if (limits.maxStudentsPerClass !== null) {
        const approvedCount = await this.countApprovedStudents(classId, cls.teacherId, session);
        if (approvedCount >= limits.maxStudentsPerClass) {
          throw new ForbiddenException({
            code: "CLASS_CAPACITY_REACHED",
            message: "Lớp học đã đạt số lượng học viên tối đa.",
          });
        }
      }

      if (existing) {
        // Re-apply if previously rejected, revoked, or left
        const updated = await this.membershipsRepository.updateStatus(
          classId,
          userId,
          "pending",
          userId,
          session
        );

        return {
          classId,
          className: cls.name,
          code: cls.code,
          status: updated?.status || "pending",
          reapplication: true,
        };
      }

      // New membership request
      const created = await this.membershipsRepository.create(
        {
          userId,
          classId,
          status: "pending",
          statusHistory: [
            {
              status: "pending",
              changedAt: new Date(),
              changedBy: userId,
            },
          ],
        },
        session
      );

      return {
        classId,
        className: cls.name,
        code: cls.code,
        status: created.status,
        reapplication: false,
      };
    });
  }

  protected async fetchMemberContacts(userIds: string[]): Promise<Map<string, MemberContact>> {
    const secretKey = process.env.CLERK_SECRET_KEY;
    const contacts = new Map<string, MemberContact>();
    if (!secretKey || !userIds.length) return contacts;

    const clerk = createClerkClient({ secretKey });
    for (let offset = 0; offset < userIds.length; offset += 100) {
      const ids = userIds.slice(offset, offset + 100);
      try {
        const { data } = await clerk.users.getUserList({ userId: ids, limit: ids.length });
        for (const user of data) {
          if (!ids.includes(user.id)) continue;
          contacts.set(user.id, {
            name: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.username || "",
            email: user.emailAddresses.find(address => address.id === user.primaryEmailAddressId)?.emailAddress ?? null,
          });
        }
      } catch {
        // The roster remains available when Clerk cannot return contact information.
      }
    }
    return contacts;
  }

  async listClassMembers(teacherId: string, classId: string, includeContact = false) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId !== teacherId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Only the teacher of this class can view members.",
      });
    }

    const memberships = await this.membershipsRepository.findByClassId(classId);
    const members = await Promise.all(memberships.map(async (membership) => ({
      membership, user: await this.usersRepository.findByClerkId(membership.userId),
    })));
    const contacts = includeContact ? await this.fetchMemberContacts([...new Set(members
      .filter(({ membership, user }) => ["pending", "approved"].includes(membership.status) && user?.status !== "deleted")
      .map(({ membership }) => membership.userId))]) : new Map<string, MemberContact>();
    return members.map(({ membership: m, user }) => {
      const contact = contacts.get(m.userId);
      return {
        id: m._id.toString(),
        userId: m.userId,
        classId: m.classId,
        status: m.status,
        statusHistory: m.statusHistory,
        displayName: user?.displayName?.trim() || contact?.name || "",
        ...(includeContact ? { email: contact?.email ?? null } : {}),
        locale: user?.locale || "vi",
        createdAt: (m as any).createdAt,
        updatedAt: (m as any).updatedAt,
      };
    });
  }

  async decideMembership(
    teacherId: string,
    classId: string,
    memberId: string,
    decisionStatus: "approved" | "rejected" | "revoked"
  ) {
    const result = await this.runTx(async session => {
      const cls = await this.classesRepository.findById(classId, session);
      if (!cls) {
        throw new NotFoundException({
          code: "CLASS_NOT_FOUND",
          message: `Class with id '${classId}' not found.`,
        });
      }

      if (cls.teacherId !== teacherId) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "Only the teacher of this class can manage memberships.",
        });
      }

      if (session && typeof this.classesRepository.lockForMembershipChange === "function") {
        await this.classesRepository.lockForMembershipChange(classId, teacherId, session);
      }

      const membership = await this.membershipsRepository.findByClassAndMember(
        classId,
        memberId,
        session
      );
      if (!membership) {
        throw new NotFoundException({
          code: "MEMBERSHIP_NOT_FOUND",
          message: `Membership record for member '${memberId}' not found in this class.`,
        });
      }

      // Idempotent return if status already matches
      if (membership.status === decisionStatus) {
        return {
          id: membership._id.toString(),
          userId: membership.userId,
          classId: membership.classId,
          status: membership.status,
          statusHistory: membership.statusHistory,
        };
      }

      if (decisionStatus === "approved") {
        if (cls.status !== "active") {
          throw new BadRequestException({
            code: "CLASS_NOT_ACTIVE",
            message: "Cannot approve members into an inactive or archived class.",
          });
        }
        if (membership.userId === cls.teacherId) {
          throw new BadRequestException({
            code: "CANNOT_JOIN_OWN_CLASS",
            message: "Teachers cannot be approved as students in their own class.",
          });
        }
        const { limits } = await this.resolveTeacherEntitlement(cls.teacherId, session);
        if (limits.maxStudentsPerClass !== null) {
          const approvedCount = await this.countApprovedStudents(classId, cls.teacherId, session);
          if (approvedCount >= limits.maxStudentsPerClass) {
            throw new ForbiddenException({
              code: "CLASS_CAPACITY_REACHED",
              message: "Lớp học đã đạt số lượng học viên tối đa.",
            });
          }
        }
      }

      const updated = await this.membershipsRepository.updateStatus(
        classId,
        membership.userId,
        decisionStatus,
        teacherId,
        session
      );

      return {
        id: updated!._id.toString(),
        userId: updated!.userId,
        classId: updated!.classId,
        status: updated!.status,
        statusHistory: updated!.statusHistory,
        updatedAt: (updated as any).updatedAt,
      };
    });
    const approval = result.statusHistory?.at(-1);
    if (result.status === "approved" && approval?.changedAt) await this.notifications?.emit({
      eventKey: `learning.membership:${result.id}:${+new Date(approval.changedAt)}`,
      type: "LEARNING", targetUserKey: result.userId, classId, actionUrl: `/classes?classId=${classId}`,
      title: "Đã duyệt vào lớp", message: "Giáo viên đã chấp thuận yêu cầu vào lớp của bạn.",
      titleEn: "Class membership approved", messageEn: "Your teacher approved your request to join the class.",
    });
    return result;
  }

  async leaveClass(userId: string, classId: string) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    const membership = await this.membershipsRepository.find(userId, classId);
    if (!membership) {
      throw new NotFoundException({
        code: "MEMBERSHIP_NOT_FOUND",
        message: "You do not have a membership record in this class.",
      });
    }

    if (membership.status === "left") {
      return {
        id: membership._id.toString(),
        userId: membership.userId,
        classId: membership.classId,
        status: "left",
      };
    }

    if (membership.status !== "approved" && membership.status !== "pending") {
      throw new BadRequestException({
        code: "CANNOT_LEAVE",
        message: `Cannot leave class when status is '${membership.status}'.`,
      });
    }

    const updated = await this.membershipsRepository.updateStatus(
      classId,
      userId,
      "left",
      userId
    );

    return {
      id: updated!._id.toString(),
      userId: updated!.userId,
      classId: updated!.classId,
      status: updated!.status,
      statusHistory: updated!.statusHistory,
      updatedAt: (updated as any).updatedAt,
    };
  }

  async getUserMemberships(userId: string) {
    const memberships = await this.membershipsRepository.findByUserId(userId);
    const items = await Promise.all(
      memberships.map(async (m) => {
        const cls = await this.classesRepository.findById(m.classId);
        if (!cls || cls.status !== "active") return null;
        return {
          id: m._id.toString(),
          classId: m.classId,
          className: cls.name || "Lớp học",
          classCode: cls.code || "",
          teacherId: cls.teacherId || "",
          status: m.status,
          statusHistory: m.statusHistory,
          createdAt: (m as any).createdAt,
          updatedAt: (m as any).updatedAt,
        };
      })
    );
    return items.filter((item): item is NonNullable<typeof item> => item !== null);
  }

  async canAccessClassContent(userId: string, classId: string, allowOwner = true): Promise<boolean> {
    const cls = await this.classesRepository.findById(classId);
    if (!cls || cls.status !== "active") return false;
    if (allowOwner && cls.teacherId === userId) return true;

    const membership = await this.membershipsRepository.find(userId, classId);
    return membership?.status === "approved";
  }

  async checkAccess(userId: string, classId: string) {
    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "CLASS_NOT_FOUND",
        message: `Class with id '${classId}' not found.`,
      });
    }

    if (cls.teacherId === userId) {
      return {
        classId,
        hasAccess: true,
        role: "teacher",
        status: "owner",
      };
    }

    const membership = await this.membershipsRepository.find(userId, classId);
    const hasAccess = cls.status === "active" && membership?.status === "approved";

    return {
      classId,
      hasAccess,
      role: "student",
      status: membership?.status || "none",
    };
  }
}
