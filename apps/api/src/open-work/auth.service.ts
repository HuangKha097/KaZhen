import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ClassesRepository } from "../classes/classes.repository.js";
import { MembershipsRepository } from "../classes/memberships.repository.js";
import { UsersRepository } from "../users/users.repository.js";

export interface ActorContext {
  clerkUserId: string;
  role: string;
}

@Injectable()
export class OpenWorkAuthService {
  constructor(
    private readonly classesRepository: ClassesRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  /**
   * Verify teacher ownership of the given class.
   * Fails with 403 or 404 if actor is not the teacher who owns the active class.
   */
  async verifyTeacherOfClass(actorId: string, classId: string) {
    const user = await this.usersRepository.findOrCreateFromClerk(actorId);
    if (user?.status === "suspended") {
      throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "Account is temporarily suspended." });
    }
    if (!user || user.status !== "active" || user.role !== "teacher") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Teacher role required.",
      });
    }

    const cls = await this.classesRepository.findById(classId);
    if (!cls) {
      throw new NotFoundException({
        code: "OPEN_RESOURCE_NOT_FOUND",
        message: "Class not found.",
      });
    }

    if (cls.teacherId !== actorId) {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Only the teacher managing this class has access.",
      });
    }

    if (cls.status !== "active") {
      throw new BadRequestException({
        code: "OPEN_STATE_CONFLICT",
        message: "Class is not active.",
      });
    }

    return { user, class: cls };
  }

  /**
   * Verify student membership in the given class.
   * Fails with 403 if student is pending, rejected, left, or revoked.
   */
  async verifyApprovedStudentOfClass(actorId: string, classId: string) {
    const user = await this.usersRepository.findOrCreateFromClerk(actorId);
    if (user?.status === "suspended") {
      throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "Account is temporarily suspended." });
    }
    if (!user || user.status !== "active") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Approved student role required.",
      });
    }

    const cls = await this.classesRepository.findById(classId);
    if (!cls || cls.status !== "active") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Class not active or not available.",
      });
    }

    const membership = await this.membershipsRepository.find(actorId, classId);
    if (!membership || membership.status !== "approved") {
      throw new ForbiddenException({
        code: "FORBIDDEN_CLASS_ACCESS",
        message: "Approved membership required.",
      });
    }

    return { user, membership, class: cls };
  }

  /**
   * Enforce identity: rejects requests attempting to supply a different userId/ownerUserId.
   */
  preventImpersonation(actorId: string, bodyOrQuery?: Record<string, unknown>) {
    if (!bodyOrQuery || typeof bodyOrQuery !== "object") return;
    const probeKeys = ["userId", "ownerUserId", "studentId", "clerkUserId", "teacherId"];
    for (const key of probeKeys) {
      const val = bodyOrQuery[key];
      if (typeof val === "string" && val.length > 0 && val !== actorId) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "Cannot perform action on behalf of another user.",
        });
      }
    }
  }

  /**
   * Verify draft access: strictly Owner-only AND student must be currently approved in the class.
   * Teachers (even the class teacher), classmates, or revoked students CANNOT read student drafts.
   */
  async verifyDraftAccess(actor: ActorContext, draft: { userId: string; classId: { toString(): string } }) {
    if (draft.userId !== actor.clerkUserId) {
      // Hide existence from teachers, classmates, other teachers
      throw new NotFoundException({
        code: "OPEN_RESOURCE_NOT_FOUND",
        message: "Draft not found.",
      });
    }

    // Student must be an approved member currently
    const membership = await this.membershipsRepository.find(actor.clerkUserId, draft.classId.toString());
    if (!membership || membership.status !== "approved") {
      throw new NotFoundException({
        code: "OPEN_RESOURCE_NOT_FOUND",
        message: "Draft not found or access revoked.",
      });
    }
  }

  /**
   * Verify submission access:
   * 1. Owner can access (even after leave/revoke, per Group C: own submitted history).
   * 2. Teacher managing the class can access.
   * 3. Classmates and other teachers are strictly rejected with 404 (hide resource).
   */
  async verifySubmissionAccess(actor: ActorContext, submission: { userId: string; classId: { toString(): string } }) {
    // 1. Owner check
    if (submission.userId === actor.clerkUserId) {
      return { isOwner: true, isTeacher: false };
    }

    // 2. Class teacher check
    if (actor.role === "teacher") {
      const cls = await this.classesRepository.findById(submission.classId.toString());
      if (cls && cls.teacherId === actor.clerkUserId) {
        return { isOwner: false, isTeacher: true };
      }
    }

    // 3. Classmates / other teachers
    throw new NotFoundException({
      code: "OPEN_RESOURCE_NOT_FOUND",
      message: "Submission not found.",
    });
  }

  /**
   * Verify that an asset belongs to the same owner and class.
   * Prevents cross-class and cross-owner asset hijacking.
   */
  verifyAssetAssociation(
    actorId: string,
    classId: string,
    asset: { ownerUserId: string; classId: { toString(): string } },
  ) {
    if (asset.ownerUserId !== actorId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot associate asset owned by another user.",
      });
    }
    if (asset.classId.toString() !== classId) {
      throw new BadRequestException({
        code: "OPEN_CONTENT_INVALID",
        message: "Cannot associate asset from a different class.",
      });
    }
  }
}
