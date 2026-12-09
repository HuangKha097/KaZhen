import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { normalizePhoneToE164 } from "../billing/verification.utils.js";
import type { UpdateProfileDto } from "./profile.dto.js";
import type { ClientSession } from "mongoose";
import { UsersRepository } from "./users.repository.js";

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}
  findByClerkId(id: string, session?: ClientSession) { return this.users.findByClerkId(id, session); }
  findOrCreateFromClerk(id: string, session?: ClientSession) { return this.users.findOrCreateFromClerk(id, session); }
  async updateProfile(id: string, data: UpdateProfileDto) {
    if (data.phoneNumber != null) {
      const phoneNumber = normalizePhoneToE164(data.phoneNumber);
      if (!phoneNumber) throw new BadRequestException({ code: "INVALID_PHONE_NUMBER" });
      data = { ...data, phoneNumber };
    }
    await this.users.findOrCreateFromClerk(id);
    const profile = await this.users.updateProfile(id, data);
    if (!profile) throw new ForbiddenException();
    return profile;
  }
  updateFromWebhook(id: string, data: { displayName?: string; locale?: string }, session?: ClientSession, eventTimestamp?: number) {
    return this.users.updateFromWebhook(id, data, session, eventTimestamp);
  }
  deleteFromWebhook(id: string, session?: ClientSession, eventTimestamp?: number) {
    return this.users.deleteFromWebhook(id, session, eventTimestamp);
  }
  async assignRole(id: string, role: "student" | "teacher", session?: ClientSession) {
    const updated = await this.users.setRole(id, role, session);
    if (!updated) {
      throw new NotFoundException(`User with clerkUserId "${id}" not found`);
    }
    return updated;
  }
}
