import type { Connection } from "mongoose";
import { OPEN_WORK_MODELS, canonicalSnapshot } from "./schemas.js";

type Db = NonNullable<Connection["db"]>;
export const OPEN_MIGRATION_VERSION = "v3-p1-01-additive-v1";

export function openCollectionSpecs() {
  return OPEN_WORK_MODELS.map(({ name, schema }) => ({
    model: name,
    collection: schema.options.collection!,
    validator: { $jsonSchema: { ...schema.toJSONSchema({ useBsonType: true }), bsonType: "object", additionalProperties: false } },
    indexes: schema.indexes().map(([key, options]) => ({ key, name: String(options.name), unique: Boolean(options.unique) })),
  }));
}

/** Read-only preflight all collections before mutation; rejects incompatible definitions. */
export async function planOpenMigration(db: Db) {
  const plan = [];
  for (const spec of openCollectionSpecs()) plan.push(await planCollection(db, spec));
  return { version: OPEN_MIGRATION_VERSION, database: db.databaseName, dryRun: true, collections: plan };
}

async function planCollection(db: Db, spec: ReturnType<typeof openCollectionSpecs>[number]) {
  const info = (await db.listCollections({ name: spec.collection }, { nameOnly: false }).toArray())[0];
  if (info && (
    info.type !== "collection" || info.options?.capped || info.options?.timeseries ||
    (info.options?.collation && info.options.collation.locale !== "simple") ||
    info.options?.validationLevel !== "strict" || info.options?.validationAction !== "error" ||
    canonicalSnapshot(info.options?.validator) !== canonicalSnapshot(spec.validator)
  )) throw new Error(`OPEN_COLLECTION_OPTIONS_CONFLICT:${spec.collection}`);
  const actual = info ? await db.collection(spec.collection).listIndexes().toArray() : [];
  if (actual.some(i => i.expireAfterSeconds !== undefined)) throw new Error(`OPEN_UNAPPROVED_TTL:${spec.collection}`);
  const missingIndexes = [];
  for (const wanted of spec.indexes) {
    const sameName = actual.find(i => i.name === wanted.name);
    // Compound field order matters; canonical sorted JSON would hide a conflict.
    const sameKey = actual.find(i => JSON.stringify(i.key) === JSON.stringify(wanted.key));
    for (const existing of [sameName, sameKey].filter(Boolean)) {
      if (JSON.stringify(existing!.key) !== JSON.stringify(wanted.key) ||
        Boolean(existing!.unique) !== wanted.unique || existing!.sparse ||
        existing!.partialFilterExpression || existing!.hidden ||
        (existing!.collation && existing!.collation.locale !== "simple")
      ) throw new Error(`OPEN_INDEX_OPTIONS_CONFLICT:${spec.collection}:${wanted.name}`);
    }
    if (!sameName && !sameKey) missingIndexes.push(wanted);
  }
  return { collection: spec.collection, createCollection: !info, missingIndexes, existingIndexes: actual.map(i => ({ name: i.name, key: i.key, unique: Boolean(i.unique) || i.name === "_id_" })) };
}

export async function applyOpenMigration(db: Db) {
  const before = await planOpenMigration(db);
  const specs = openCollectionSpecs();
  for (const item of before.collections) {
    const spec = specs.find(s => s.collection === item.collection)!;
    if (item.createCollection) {
      try { await db.createCollection(item.collection, { validator: spec.validator, validationLevel: "strict", validationAction: "error" }); }
      catch (e) { if ((e as { code?: number }).code !== 48) throw e; }
    }
    // Recheck after a concurrent creator. Never rebuild/drop/alter a conflicting object.
    const current = await planCollection(db, spec);
    for (const index of current.missingIndexes) await db.collection(item.collection).createIndex(index.key as Record<string, 1 | -1>, { name: index.name, unique: index.unique });
  }
  const after = await planOpenMigration(db);
  if (after.collections.some(c => c.createCollection || c.missingIndexes.length)) throw new Error("OPEN_MIGRATION_INCOMPLETE");
  return { ...after, dryRun: false, applied: true };
}
