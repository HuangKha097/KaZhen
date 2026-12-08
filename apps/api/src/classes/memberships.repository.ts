import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, type ClientSession, type Model } from "mongoose";
import { ClassMembership, ClassMembershipDocument } from "./schemas/membership.schema.js";

@Injectable()
export class MembershipsRepository {
  constructor(
    @InjectModel(ClassMembership.name)
    private readonly model: Model<ClassMembershipDocument>
  ) {}

  async create(
    data: Pick<ClassMembership, "userId" | "classId"> &
      Partial<Pick<ClassMembership, "status" | "statusHistory">>,
    session?: ClientSession
  ) {
    return (await this.model.create([data], { session }))[0];
  }

  find(userId: string, classId: string, session?: ClientSession) {
    return this.model
      .findOne({ userId, classId })
      .session(session ?? null)
      .exec();
  }

  lockApprovedForSubmit(userId: string, classId: string, session: ClientSession) {
    return this.model.findOneAndUpdate(
      { userId, classId, status: "approved" },
      { $inc: { submitFence: 1 } },
      { returnDocument: "after", session }
    ).exec();
  }

  findByClassId(classId: string, session?: ClientSession) {
    return this.model
      .find({ classId })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  findApprovedByClassId(classId: string, session?: ClientSession) {
    return this.model
      .find({ classId, status: "approved" })
      .session(session ?? null)
      .exec();
  }

  countApprovedStudents(classId: string, teacherId: string, session?: ClientSession) {
    return this.model
      .countDocuments({ classId, status: "approved", userId: { $ne: teacherId } })
      .session(session ?? null)
      .exec();
  }

  findByUserId(userId: string, session?: ClientSession) {
    return this.model
      .find({ userId })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .exec();
  }

  findByClassAndMember(classId: string, memberId: string, session?: ClientSession) {
    const query: Record<string, unknown> = { classId };
    if (isValidObjectId(memberId)) {
      query.$or = [{ _id: memberId }, { userId: memberId }];
    } else {
      query.userId = memberId;
    }
    return this.model.findOne(query).session(session ?? null).exec();
  }

  updateStatus(
    classId: string,
    userId: string,
    status: string,
    changedBy: string,
    session?: ClientSession
  ) {
    return this.model
      .findOneAndUpdate(
        { classId, userId },
        {
          $set: { status },
          $push: { statusHistory: { status, changedAt: new Date(), changedBy } },
        },
        { returnDocument: 'after', session: session ?? null }
      )
      .exec();
  }
}
