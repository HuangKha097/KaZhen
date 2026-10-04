import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import dns from 'node:dns';
import mongoose from '../apps/api/node_modules/mongoose/index.js';

export const { BSON, MongoClient } = mongoose.mongo;
export const REQUIRED_COLLECTIONS = ['users', 'classes', 'classmemberships', 'lessons',
  'lessonversions', 'activities', 'mediaassets', 'practiceattempts', 'practiceanswers',
  'xpEvents', 'dailyActivities', 'streakProtections', 'webhookreceipts',
  'weeklychallenges', 'challengeattempts'];
export const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
export const canonical = (value) => BSON.EJSON.stringify(value, { relaxed: false });
export const plain = (value) => JSON.parse(BSON.EJSON.stringify(value, { relaxed: true }));

export function loadEnvironment() {
  try { process.loadEnvFile(new URL('../apps/api/.env', import.meta.url)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(',').map(s => s.trim()));
}

export function encryptionKey(hex) {
  if (!/^[a-f\d]{64}$/i.test(hex || '')) throw new Error('BACKUP_ENCRYPTION_KEY must be exactly 64 hex characters');
  return Buffer.from(hex, 'hex');
}

export function documentHash(docs) {
  return sha256(Buffer.from(docs.map(canonical).sort().join('\n')));
}

export function normalizedIndexes(indexes) {
  return indexes.map(index => {
    const { v, ns, ...definition } = plain(index);
    return definition;
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function seal(snapshot, keyHex) {
  const payload = zlib.gzipSync(Buffer.from(canonical(snapshot)));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.from(JSON.stringify({ version: '2.0', algorithm: 'aes-256-gcm+gzip',
    iv: iv.toString('hex'), authTag: cipher.getAuthTag().toString('hex'), ciphertext: ciphertext.toString('hex') }));
}

export function unseal(bytes, keyHex) {
  const key = encryptionKey(keyHex);
  const envelope = JSON.parse(bytes.toString('utf8'));
  if (!['1.0', '2.0'].includes(envelope.version) || envelope.algorithm !== 'aes-256-gcm+gzip' ||
      !/^[a-f\d]{24}$/i.test(envelope.iv || '') || !/^[a-f\d]{32}$/i.test(envelope.authTag || '') ||
      !/^(?:[a-f\d]{2})+$/i.test(envelope.ciphertext || '')) throw new Error('Invalid backup envelope');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'hex'));
  const compressed = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'hex')), decipher.final()]);
  const snapshot = BSON.EJSON.parse(zlib.gunzipSync(compressed).toString('utf8'), { relaxed: false });
  if (snapshot.manifest?.version !== envelope.version || !snapshot.data) throw new Error('Invalid backup manifest');
  if (envelope.version === '1.0') {
    // Historical relaxed EJSON cannot recover already-lost numeric subtypes.
    // Keep old encrypted artifacts usable without claiming canonical fidelity.
    for (const collection of Object.values(snapshot.data)) {
      collection.options ||= {};
      collection.hash = documentHash(collection.docs);
    }
  }
  for (const [name, collection] of Object.entries(snapshot.data)) {
    if (name.startsWith('system.') || name.includes('\0') || !Array.isArray(collection.docs) ||
        !Array.isArray(collection.indexes) || collection.hash !== documentHash(collection.docs)) {
      throw new Error('Backup collection verification failed');
    }
  }
  return snapshot;
}

async function catalog(db) {
  const entries = (await db.listCollections({}, { nameOnly: false }).toArray())
    .filter(c => !c.name.startsWith('system.')).sort((a, b) => a.name.localeCompare(b.name));
  const result = {};
  for (const entry of entries) {
    if (entry.type !== 'collection') throw new Error('Views are unsupported; backup aborted');
    result[entry.name] = { options: entry.options, indexes: await db.collection(entry.name).indexes() };
  }
  return result;
}

export async function capture(client, sourceDatabase, { afterCollection } = {}) {
  if (!/^[a-zA-Z\d_-]+$/.test(sourceDatabase || '') || ['admin', 'local', 'config'].includes(sourceDatabase)) {
    throw new Error('Explicit valid SOURCE_DB_NAME required');
  }
  const db = client.db(sourceDatabase);
  const before = await catalog(db);
  if (!Object.keys(before).length) throw new Error('Refusing empty source database');
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const snapshotStartedAt = new Date().toISOString();
      const data = {};
      for (const [name, metadata] of Object.entries(before)) {
        const docs = await db.collection(name).find({}, { session, promoteValues: false }).toArray();
        data[name] = { ...metadata, docs, hash: documentHash(docs) };
        if (afterCollection) await afterCollection(name);
      }
      const after = await catalog(db);
      if (canonical(before) !== canonical(after)) throw new Error('Collection/index catalog changed during snapshot');
      return { manifest: { version: '2.0', sourceDatabase, snapshotStartedAt,
        completedAt: new Date().toISOString(), consistency: 'transaction/readConcern=snapshot',
        requiredCollections: REQUIRED_COLLECTIONS,
        absentCollections: REQUIRED_COLLECTIONS.filter(name => !data[name]),
        commit: process.env.GITHUB_SHA || null, runId: process.env.GITHUB_RUN_ID || null }, data };
    }, { readConcern: { level: 'snapshot' }, readPreference: 'primary', maxCommitTimeMS: 15000 });
  } finally { await session.endSession(); }
}

export async function writeBackup({ uri, sourceDatabase, keyHex, directory, afterCollection }) {
  encryptionKey(keyHex);
  if (!uri) throw new Error('MONGODB_URI required');
  const started = Date.now();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  let snapshot;
  try { await client.connect(); snapshot = await capture(client, sourceDatabase, { afterCollection }); }
  finally { await client.close(); }
  const bytes = seal(snapshot, keyHex);
  unseal(bytes, keyHex);
  const checksum = sha256(bytes);
  await fs.mkdir(directory, { recursive: true });
  const filename = `backup-kazhen-${snapshot.manifest.snapshotStartedAt.replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}.json`;
  const file = path.resolve(directory, filename);
  await fs.writeFile(`${file}.tmp`, bytes, { mode: 0o600, flag: 'wx' });
  await fs.rename(`${file}.tmp`, file);
  await fs.writeFile(`${file}.sha256`, `${checksum}  ${filename}\n`, { mode: 0o600, flag: 'wx' });
  return { file, checksum, bytes: bytes.length, durationMs: Date.now() - started,
    sourceDatabase, snapshotStartedAt: snapshot.manifest.snapshotStartedAt,
    collections: Object.fromEntries(Object.entries(snapshot.data).map(([name, c]) =>
      [name, { documents: c.docs.length, indexes: c.indexes.length, hash: c.hash }])) };
}

export function assertIsolatedTarget(target, source, active = process.env.MONGODB_DB_NAME) {
  if (!/^kazhen_test_[a-z\d_]+$/.test(target || '') || Buffer.byteLength(target) > 38 ||
      target === source || target === active || process.env.NODE_ENV === 'production' ||
      process.env.ENABLE_DB_FIXTURES !== 'true') {
    throw new Error('Restore requires isolated kazhen_test_* namespace (<=38 bytes) and ENABLE_DB_FIXTURES=true');
  }
}

export async function restoreBackup({ uri, file, targetDatabase, keyHex, expectedChecksum }) {
  const started = Date.now();
  const bytes = await fs.readFile(file);
  const checksum = sha256(bytes);
  const sidecar = expectedChecksum || (await fs.readFile(`${file}.sha256`, 'utf8')).trim().split(/\s+/)[0];
  if (!/^[a-f\d]{64}$/i.test(sidecar) || checksum !== sidecar) throw new Error('Artifact checksum mismatch');
  const snapshot = unseal(bytes, keyHex);
  assertIsolatedTarget(targetDatabase, snapshot.manifest.sourceDatabase);
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  const restored = {};
  try {
    await client.connect();
    const db = client.db(targetDatabase);
    if ((await db.listCollections().toArray()).length) throw new Error('Restore target is not empty; no data changed');
    for (const [name, collection] of Object.entries(snapshot.data)) {
      await db.createCollection(name, plain(collection.options));
      if (collection.docs.length) await db.collection(name).insertMany(collection.docs);
    }
    for (const [name, collection] of Object.entries(snapshot.data)) {
      for (const { key, ...options } of normalizedIndexes(collection.indexes)) {
        if (options.name !== '_id_') await db.collection(name).createIndex(key, options);
      }
      const docs = await db.collection(name).find({}, { promoteValues: false }).toArray();
      const indexes = await db.collection(name).indexes();
      if (documentHash(docs) !== collection.hash ||
          JSON.stringify(normalizedIndexes(indexes)) !== JSON.stringify(normalizedIndexes(collection.indexes))) {
        throw new Error('Restored records/types/indexes mismatch');
      }
      restored[name] = { documents: docs.length, indexes: indexes.length, hash: collection.hash };
    }
    const snapshotStartedAt = snapshot.manifest.snapshotStartedAt || snapshot.manifest.createdAt;
    return { targetDatabase, sourceDatabase: snapshot.manifest.sourceDatabase,
      sourceFormat: snapshot.manifest.version, canonicalTypeFidelity: snapshot.manifest.version === '2.0',
      snapshotStartedAt, checksum,
      durationMs: Date.now() - started, rpoAgeMs: Date.now() - Date.parse(snapshotStartedAt),
      collections: restored };
  } finally { await client.close(); }
}
