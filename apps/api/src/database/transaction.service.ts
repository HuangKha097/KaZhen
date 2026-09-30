import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import type { ClientSession, Connection } from "mongoose";

@Injectable()
export class TransactionService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Sequential DB operations only; callback may retry. No HTTP/email side effects inside. */
  run<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.connection.transaction(work, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  }
}
