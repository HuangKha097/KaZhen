import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import mongoose from "../apps/api/node_modules/mongoose/index.js";

const { BSON } = mongoose.mongo;

// Helper to load env from apps/api/.env if present
function loadEnv() {
  if (fs.existsSync("apps/api/.env")) {
    const content = fs.readFileSync("apps/api/.env", "utf-8");
    for (const line of content.split("\n")) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^["']|["']$/g, "");
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    }
  }
}

loadEnv();

import dns from "node:dns";
if (process.env.DNS_SERVERS) {
  try {
    dns.setServers(process.env.DNS_SERVERS.split(",").map(s => s.trim()).filter(Boolean));
  } catch {}
} else if (process.env.NODE_ENV !== "production") {
  try {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  } catch {}
}

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("ERROR: MONGODB_URI environment variable is required.");
  process.exit(1);
}

const BACKUP_ENCRYPTION_KEY = process.env.BACKUP_ENCRYPTION_KEY;
if (!BACKUP_ENCRYPTION_KEY) {
  console.error("ERROR: BACKUP_ENCRYPTION_KEY environment variable is required.");
  process.exit(1);
}

if (Buffer.from(BACKUP_ENCRYPTION_KEY, "hex").length !== 32) {
  console.error("ERROR: BACKUP_ENCRYPTION_KEY must be a 64-character hex string (256-bit).");
  process.exit(1);
}

const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || "backups");
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const MANAGED_COLLECTIONS = [
  "users",
  "classes",
  "memberships",
  "mediaassets",
  "lessonversions",
  "activities",
  "practiceattempts",
  "practiceanswers",
  "xpevents",
  "dailyactivities",
  "streakprotections",
  "webhookreceipts"
];

const MAX_RETENTION = 7;

function encryptPayload(dataBuffer, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(dataBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    ciphertext: encrypted.toString("hex"),
  };
}

function calculateSha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function runBackup() {
  const startTime = Date.now();
  console.log("=== Kazhen MongoDB Encrypted Backup Runner ===");
  console.log(`Timestamp: ${new Date().toISOString()}`);

  const sourceDbName = process.env.SOURCE_DB_NAME || "kazhen_dev";
  console.log(`Connecting to MongoDB database: ${sourceDbName}...`);

  const conn = await mongoose.createConnection(MONGODB_URI, {
    dbName: sourceDbName,
    tls: true,
  }).asPromise();

  console.log("Connected successfully. Snapshotting collections...");

  const existingColls = await conn.db.listCollections().toArray();
  const existingNames = existingColls.map(c => c.name).filter(n => !n.startsWith("system."));
  const targetCollections = Array.from(new Set([...MANAGED_COLLECTIONS, ...existingNames, "lessons"]));

  const backupCollectionsData = {};
  const stats = {};
  let totalDocs = 0;
  let totalIndexes = 0;

  for (const collName of targetCollections) {
    try {
      const docs = await conn.collection(collName).find({}).toArray();
      const indexes = await conn.collection(collName).indexes();
      backupCollectionsData[collName] = { docs, indexes };
      stats[collName] = { count: docs.length, indexCount: indexes.length };
      totalDocs += docs.length;
      totalIndexes += indexes.length;
    } catch {
      // Collection might not exist yet, treat as empty
      backupCollectionsData[collName] = { docs: [], indexes: [] };
      stats[collName] = { count: 0, indexCount: 0 };
    }
  }

  await conn.close();

  const snapshotTimestamp = new Date().toISOString();
  const manifest = {
    version: "1.0",
    createdAt: snapshotTimestamp,
    sourceDatabase: sourceDbName,
    managedCollections: MANAGED_COLLECTIONS,
    totalDocuments: totalDocs,
    totalIndexes: totalIndexes,
    stats,
  };

  const packageData = { manifest, data: backupCollectionsData };

  // Serialize to BSON EJSON & Compress
  const ejsonString = BSON.EJSON.stringify(packageData);
  const uncompressedBuffer = Buffer.from(ejsonString, "utf-8");
  const compressedBuffer = zlib.gzipSync(uncompressedBuffer);

  // Encrypt with AES-256-GCM
  const encrypted = encryptPayload(compressedBuffer, BACKUP_ENCRYPTION_KEY);

  const artifactEnvelope = {
    version: "1.0",
    algorithm: "aes-256-gcm+gzip",
    createdAt: snapshotTimestamp,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    ciphertext: encrypted.ciphertext,
  };

  const envelopeBuffer = Buffer.from(JSON.stringify(artifactEnvelope), "utf-8");
  const checksum = calculateSha256(envelopeBuffer);

  const filename = `backup-kazhen-${snapshotTimestamp.replace(/[:.]/g, "-")}.json`;
  const filePath = path.join(BACKUP_DIR, filename);
  fs.writeFileSync(filePath, envelopeBuffer);

  // Retention: keep only latest 7 backups
  const existingBackups = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith("backup-kazhen-") && f.endsWith(".json"))
    .map(f => ({
      name: f,
      path: path.join(BACKUP_DIR, f),
      mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs,
    }))
    .sort((a, b) => a.mtime - b.mtime);

  if (existingBackups.length > MAX_RETENTION) {
    const toPrune = existingBackups.slice(0, existingBackups.length - MAX_RETENTION);
    for (const b of toPrune) {
      fs.unlinkSync(b.path);
      console.log(`[Retention] Pruned old backup: ${b.name}`);
    }
  }

  const durationMs = Date.now() - startTime;
  console.log(`✓ Backup completed in ${durationMs} ms.`);
  console.log(`  Artifact: ${filename}`);
  console.log(`  Raw BSON: ${uncompressedBuffer.length} bytes`);
  console.log(`  Compressed: ${compressedBuffer.length} bytes`);
  console.log(`  Encrypted Artifact: ${envelopeBuffer.length} bytes`);
  console.log(`  SHA-256 Checksum: ${checksum}`);
  console.log(`  Documents: ${totalDocs}, Indexes: ${totalIndexes}`);
  console.log(`  Backups currently in retention: ${Math.min(existingBackups.length, MAX_RETENTION)}/${MAX_RETENTION}`);

  return { filename, filePath, checksum, durationMs };
}

runBackup().catch(err => {
  console.error("Backup failed:", err.message);
  process.exit(1);
});
