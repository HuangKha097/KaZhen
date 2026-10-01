import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import mongoose from "../apps/api/node_modules/mongoose/index.js";

const { BSON } = mongoose.mongo;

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

const args = process.argv.slice(2);
let targetBackupFile = args[0];
const targetDbName = args[1] || process.env.TARGET_DB_NAME || "kazhen_restore_drill";

if (!targetBackupFile) {
  // Pick latest file from backups/
  const backupDir = path.resolve(process.env.BACKUP_DIR || "backups");
  if (fs.existsSync(backupDir)) {
    const files = fs.readdirSync(backupDir)
      .filter(f => f.startsWith("backup-kazhen-") && f.endsWith(".json"))
      .map(f => ({ name: f, path: path.join(backupDir, f), mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    if (files.length > 0) {
      targetBackupFile = files[0].path;
      console.log(`Auto-selected latest backup artifact: ${targetBackupFile}`);
    }
  }
}

if (!targetBackupFile || !fs.existsSync(targetBackupFile)) {
  console.error(`ERROR: Target backup file not found: ${targetBackupFile}`);
  console.log("Usage: node .tools/restore.mjs <backup-file.json> [targetDbName]");
  process.exit(1);
}

function decryptPayload(ciphertextHex, ivHex, authTagHex, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final()
  ]);
}

function calculateSha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function runRestore() {
  const startTime = Date.now();
  console.log("=== Kazhen MongoDB Encrypted Restore Runner ===");
  console.log(`Timestamp: ${new Date().toISOString()}`);
  console.log(`Target database: ${targetDbName}`);
  console.log(`Reading artifact: ${targetBackupFile}`);

  const rawContent = fs.readFileSync(targetBackupFile, "utf-8");
  const checksum = calculateSha256(Buffer.from(rawContent, "utf-8"));
  console.log(`Artifact SHA-256 checksum: ${checksum}`);

  const envelope = JSON.parse(rawContent);
  if (!envelope.ciphertext || !envelope.iv || !envelope.authTag) {
    throw new Error("Invalid artifact format: missing ciphertext, iv, or authTag.");
  }

  console.log("Decrypting artifact with AES-256-GCM...");
  const decryptedGzip = decryptPayload(
    envelope.ciphertext,
    envelope.iv,
    envelope.authTag,
    BACKUP_ENCRYPTION_KEY
  );

  console.log("Decompressing gzip payload...");
  const decompressedBuffer = zlib.gunzipSync(decryptedGzip);

  console.log("Parsing BSON EJSON package...");
  const restoredPackage = BSON.EJSON.parse(decompressedBuffer.toString("utf-8"));

  console.log(`✓ Artifact decrypted and parsed. Created at: ${restoredPackage.manifest.createdAt}`);
  console.log(`  Source database was: ${restoredPackage.manifest.sourceDatabase}`);

  // Connect to target database
  console.log(`Connecting to restore database: ${targetDbName}...`);
  const conn = await mongoose.createConnection(MONGODB_URI, {
    dbName: targetDbName,
    tls: true,
  }).asPromise();

  let restoredDocsCount = 0;
  let restoredIndexesCount = 0;

  for (const collName of Object.keys(restoredPackage.data)) {
    const collData = restoredPackage.data[collName];
    if (!collData) continue;

    const coll = conn.collection(collName);

    // Drop old collection if exists in target database
    try {
      await coll.drop();
    } catch {
      // ignore
    }

    try {
      await conn.createCollection(collName);
    } catch {
      // ignore
    }

    // Insert documents
    if (collData.docs && collData.docs.length > 0) {
      await coll.insertMany(collData.docs);
      restoredDocsCount += collData.docs.length;
    }

    // Recreate indexes
    if (collData.indexes && collData.indexes.length > 0) {
      for (const idx of collData.indexes) {
        if (idx.name === "_id_") continue;
        const options = {};
        if (idx.unique) options.unique = true;
        if (idx.name) options.name = idx.name;
        if (idx.sparse) options.sparse = true;
        await coll.createIndex(idx.key, options);
      }
    }
    const finalIndexes = await coll.indexes();
    restoredIndexesCount += finalIndexes.length;
  }

  await conn.close();

  const durationMs = Date.now() - startTime;
  console.log(`✓ Restore operation completed in ${durationMs} ms (RTO measurement).`);
  console.log(`  Target database: ${targetDbName}`);
  console.log(`  Total documents restored: ${restoredDocsCount}`);
  console.log(`  Total indexes restored: ${restoredIndexesCount}`);
}

runRestore().catch(err => {
  console.error("Restore failed:", err.message);
  process.exit(1);
});
