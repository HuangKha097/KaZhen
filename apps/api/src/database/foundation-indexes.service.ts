import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import type { Connection } from "mongoose";
import { FOUNDATION_MODELS } from "./foundation-models.js";

@Injectable()
export class FoundationIndexesService implements OnApplicationBootstrap {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() { await this.ensure(); }

  async ensure() {
    for (const { name } of FOUNDATION_MODELS) {
      const model = this.connection.model(name);
      await model.createCollection();
      // Add declared indexes only; never drop/rebuild existing indexes via syncIndexes.
      await model.createIndexes();
    }
    return this.verify();
  }

  async verify() {
    const report = [];
    for (const { name } of FOUNDATION_MODELS) {
      const model = this.connection.model(name);
      const actual = await model.listIndexes();
      for (const [key, options] of model.schema.indexes()) {
        const index = actual.find(item => JSON.stringify(item.key) === JSON.stringify(key));
        if (!index || Boolean(index.unique) !== Boolean(options.unique) || index.sparse || index.partialFilterExpression || index.expireAfterSeconds !== undefined || (index.collation && index.collation.locale !== "simple")) {
          throw new Error(`Foundation index missing or incompatible: ${model.collection.name} ${JSON.stringify(key)}`);
        }
      }
      if (actual.some(index => index.expireAfterSeconds !== undefined)) throw new Error(`Unapproved TTL on ${model.collection.name}`);
      report.push({ collection: model.collection.name, indexes: actual.map(({ name, key, unique }) => ({ name, key, unique: name === "_id_" || Boolean(unique) })) });
    }
    return report;
  }
}
