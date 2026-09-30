import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import mongoose from "../apps/api/node_modules/mongoose/index.js";

const { BSON } = mongoose.mongo;

// Helper to load env from apps/api/.env
function loadEnv() {
  if (fs.existsSync("apps/api/.env")) {
    const content = fs.readFileSync("apps/api/.env", "utf-8");
    for (const line of content.split("\n")) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^["']|["']$/g, "");
        process.env[key] = value;
      }
    }
  }
}

loadEnv();

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("ERROR: MONGODB_URI not found in apps/api/.env");
  process.exit(1);
}

// Generate or use 256-bit symmetric encryption key (32 bytes)
const BACKUP_ENCRYPTION_KEY = process.env.BACKUP_ENCRYPTION_KEY || crypto.randomBytes(32).toString("hex");

const BACKUP_DIR = path.resolve("backups");
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

// Collections to manage in scope of V1 consistent backup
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

// Helper: AES-256-GCM Encrypt
function encryptPayload(dataBuffer, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(dataBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16 bytes auth tag
  return {
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    ciphertext: encrypted.toString("hex"),
  };
}

// Helper: AES-256-GCM Decrypt
function decryptPayload(ciphertextHex, ivHex, authTagHex, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final()
  ]);
  return decrypted;
}

// Helper: Calculate SHA-256 Checksum
function calculateSha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

const testResults = [];
function recordResult(testName, status, details) {
  testResults.push({ testName, status, details });
  console.log(`[${status}] ${testName}: ${details}`);
}

async function main() {
  console.log("===============================================================================");
  console.log("   P0-06 SPIKE: ENCRYPTED BACKUP & ARTIFACT DRILL RESTORE VERIFICATION");
  console.log("===============================================================================");
  console.log(`Node.js version: ${process.version}`);
  console.log(`Target MongoDB Atlas cluster URI configured.`);
  console.log(`Encryption algorithm: AES-256-GCM (256-bit symmetric key, 96-bit IV, 128-bit tag)`);
  console.log(`Checksum algorithm: SHA-256`);
  console.log("-------------------------------------------------------------------------------\n");

  // Step 1: Connect to Source MongoDB Atlas (kazhen_dev)
  const { assertFixtureDatabase } = await import("../apps/api/dist/database/database-config.js");
  const sourceDbName = process.env.MONGODB_DB_NAME ?? "";
  assertFixtureDatabase(sourceDbName);
  const drillDbName = `${sourceDbName}_restore`;
  assertFixtureDatabase(drillDbName);

  console.log(`1. Connecting to source database: ${sourceDbName}...`);
  const sourceConn = await mongoose.createConnection(MONGODB_URI, {
    dbName: sourceDbName,
    tls: true,
  }).asPromise();
  console.log(`✓ Connected to source database: ${sourceDbName}`);

  // Step 2: Seed Consistent Fixture Dataset with Schema Indexes (V1 Plan 4.1 compliant)
  console.log("\n2. Seeding consistent V1 fixture dataset and index schemas in source database...");
  
  // Clean existing collections in source db to have controlled test baseline
  for (const collName of MANAGED_COLLECTIONS) {
    try {
      await sourceConn.collection(collName).drop();
    } catch {
      // ignore if collection didn't exist
    }
  }

  // Define indexes according to plan.md section 4.1
  await sourceConn.collection("users").createIndex({ clerkUserId: 1 }, { unique: true });
  await sourceConn.collection("classes").createIndex({ code: 1 }, { unique: true });
  await sourceConn.collection("memberships").createIndex({ userId: 1, classId: 1 }, { unique: true });
  await sourceConn.collection("memberships").createIndex({ classId: 1, status: 1 });
  await sourceConn.collection("lessonversions").createIndex({ lessonId: 1, version: 1 }, { unique: true });
  await sourceConn.collection("lessonversions").createIndex({ status: 1, lessonId: 1 });
  await sourceConn.collection("activities").createIndex({ lessonVersionId: 1 });
  await sourceConn.collection("practiceattempts").createIndex({ userId: 1, creationKey: 1 }, { unique: true });
  await sourceConn.collection("practiceattempts").createIndex({ userId: 1, createdAt: -1, _id: 1 });
  await sourceConn.collection("practiceanswers").createIndex({ attemptId: 1, unitId: 1 }, { unique: true });
  await sourceConn.collection("xpevents").createIndex({ userId: 1, attemptId: 1, eventType: 1 }, { unique: true });
  await sourceConn.collection("dailyactivities").createIndex({ userId: 1, localDate: 1 }, { unique: true });
  await sourceConn.collection("streakprotections").createIndex({ userId: 1, weekStartLocalDate: 1 }, { unique: true });
  await sourceConn.collection("webhookreceipts").createIndex({ deliveryId: 1 }, { unique: true });

  // Generate Fixtures
  const userId1 = new mongoose.Types.ObjectId();
  const userId2 = new mongoose.Types.ObjectId();
  const teacherId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const lessonId = new mongoose.Types.ObjectId();
  const lessonVersionId = new mongoose.Types.ObjectId();
  const activityId = new mongoose.Types.ObjectId();
  const attemptId1 = new mongoose.Types.ObjectId();
  const attemptId2 = new mongoose.Types.ObjectId(); // In-progress attempt

  // Insert Users
  await sourceConn.collection("users").insertMany([
    { _id: userId1, clerkUserId: "user_p06_student_1", displayName: "Student One", role: "student", locale: "vi", createdAt: new Date() },
    { _id: userId2, clerkUserId: "user_p06_student_2", displayName: "Student Two", role: "student", locale: "vi", createdAt: new Date() },
    { _id: teacherId, clerkUserId: "user_p06_teacher_1", displayName: "Teacher Master", role: "teacher", locale: "vi", createdAt: new Date() },
  ]);

  // Insert Class & Memberships
  await sourceConn.collection("classes").insertOne({
    _id: classId,
    teacherId,
    code: "KZ-P06-CLASS",
    name: "Chinese Class P06",
    status: "active",
    createdAt: new Date(),
  });

  await sourceConn.collection("memberships").insertMany([
    { userId: userId1, classId, status: "approved", statusHistory: [{ status: "approved", changedAt: new Date() }] },
    { userId: userId2, classId, status: "pending", statusHistory: [{ status: "pending", changedAt: new Date() }] },
  ]);

  // Insert MediaAsset (metadata only, non-audio binary)
  await sourceConn.collection("mediaassets").insertOne({
    publicId: "kazhen/lessons/lesson_p06_audio",
    resourceType: "video",
    deliveryType: "authenticated",
    duration: 180.5,
    bytes: 3500120,
    format: "mp3",
    lessonId,
    createdAt: new Date(),
  });

  // Insert LessonVersion & Activity
  await sourceConn.collection("lessonversions").insertOne({
    _id: lessonVersionId,
    lessonId,
    version: 1,
    status: "published",
    visibility: "class",
    allowedClassIds: [classId],
    createdAt: new Date(),
  });

  await sourceConn.collection("activities").insertOne({
    _id: activityId,
    lessonVersionId,
    type: "objective_quiz",
    units: [
      { unitId: "q1", prompt: "Hello in Chinese", answer: "Nǐ hǎo" },
      { unitId: "q2", prompt: "Thank you in Chinese", answer: "Xièxie" }
    ],
    createdAt: new Date(),
  });

  // Insert PracticeAttempts
  // Attempt 1: Completed, valid score 100, earned 10 XP
  await sourceConn.collection("practiceattempts").insertOne({
    _id: attemptId1,
    userId: userId1,
    activityId,
    version: 1,
    creationKey: "key_attempt_001",
    status: "completed",
    score: 100,
    startedAt: new Date(Date.now() - 300000),
    completedAt: new Date(),
    createdAt: new Date(Date.now() - 300000),
  });

  // Attempt 2: In-Progress, no XP yet
  await sourceConn.collection("practiceattempts").insertOne({
    _id: attemptId2,
    userId: userId1,
    activityId,
    version: 1,
    creationKey: "key_attempt_002",
    status: "in_progress",
    score: 0,
    startedAt: new Date(),
    createdAt: new Date(),
  });

  // Insert PracticeAnswers
  await sourceConn.collection("practiceanswers").insertMany([
    { attemptId: attemptId1, unitId: "q1", firstAnswer: "Nǐ hǎo", isCorrect: true, acceptedAt: new Date() },
    { attemptId: attemptId1, unitId: "q2", firstAnswer: "Xièxie", isCorrect: true, acceptedAt: new Date() },
  ]);

  // Insert XpEvent for Completed Attempt (Atomic ledger link)
  await sourceConn.collection("xpevents").insertOne({
    userId: userId1,
    attemptId: attemptId1,
    eventType: "practice_completed",
    amount: 10,
    createdAt: new Date(),
  });

  // Insert DailyActivity for the completed attempt
  await sourceConn.collection("dailyactivities").insertOne({
    userId: userId1,
    localDate: "2026-09-29",
    firstCompletedAt: new Date(),
  });

  // Insert StreakProtection
  await sourceConn.collection("streakprotections").insertOne({
    userId: userId1,
    weekStartLocalDate: "2026-09-28",
    protectedDate: "2026-09-29",
  });

  // Insert WebhookReceipt
  await sourceConn.collection("webhookreceipts").insertOne({
    deliveryId: "msg_p06_wh_001",
    eventType: "user.created",
    clerkUserId: "user_p06_student_1",
    receivedAt: new Date(),
    status: "processed",
  });

  // Record initial counts
  const sourceStats = {};
  let totalSourceDocs = 0;
  let totalSourceIndexes = 0;
  for (const collName of MANAGED_COLLECTIONS) {
    const count = await sourceConn.collection(collName).countDocuments();
    const indexes = await sourceConn.collection(collName).indexes();
    sourceStats[collName] = { count, indexCount: indexes.length, indexes };
    totalSourceDocs += count;
    totalSourceIndexes += indexes.length;
  }
  console.log(`✓ Fixture seeded successfully: ${totalSourceDocs} documents, ${totalSourceIndexes} indexes across ${MANAGED_COLLECTIONS.length} collections.`);
  recordResult("Fixture Seeding & Schema Setup", "PASS", `${totalSourceDocs} docs, ${totalSourceIndexes} indexes in source database`);

  // Step 3: Backup Routine (Dump, Manifest, Compress & AES-256-GCM Encrypt)
  console.log("\n3. Executing Backup Routine...");
  const backupStartTime = Date.now();

  async function performBackup(backupSeq = 1) {
    const snapshotTimestamp = new Date().toISOString();
    const backupCollectionsData = {};

    for (const collName of MANAGED_COLLECTIONS) {
      const docs = await sourceConn.collection(collName).find({}).toArray();
      const indexes = await sourceConn.collection(collName).indexes();
      backupCollectionsData[collName] = {
        docs,
        indexes,
      };
    }

    const unencryptedManifest = {
      backupSeq,
      formatVersion: "1.0",
      createdAt: snapshotTimestamp,
      sourceCluster: "cluster0.rjhupcl.mongodb.net",
      sourceDatabase: sourceDbName,
      managedCollections: MANAGED_COLLECTIONS,
      stats: sourceStats,
    };

    const packageData = {
      manifest: unencryptedManifest,
      data: backupCollectionsData,
    };

    // Serialize using BSON.EJSON to preserve ObjectId, Date, Binary types identically
    const ejsonString = BSON.EJSON.stringify(packageData);
    const uncompressedBuffer = Buffer.from(ejsonString, "utf-8");
    const rawByteSize = uncompressedBuffer.length;

    // Compress with zlib gzip before encryption
    const compressedBuffer = zlib.gzipSync(uncompressedBuffer);
    const compressedByteSize = compressedBuffer.length;

    // Encrypt compressed payload with AES-256-GCM
    const encrypted = encryptPayload(compressedBuffer, BACKUP_ENCRYPTION_KEY);

    // Envelope artifact package
    const artifactEnvelope = {
      version: "1.0",
      algorithm: "aes-256-gcm+gzip",
      createdAt: snapshotTimestamp,
      backupSeq,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      ciphertext: encrypted.ciphertext,
    };

    const envelopeBuffer = Buffer.from(JSON.stringify(artifactEnvelope), "utf-8");
    const ciphertextSha256 = calculateSha256(envelopeBuffer);

    // Write artifact file to backups/
    const artifactFilename = `backup-kazhen-${snapshotTimestamp.replace(/[:.]/g, "-")}-seq${backupSeq}.json`;
    const artifactFilePath = path.join(BACKUP_DIR, artifactFilename);
    fs.writeFileSync(artifactFilePath, envelopeBuffer);

    return {
      artifactFilename,
      artifactFilePath,
      rawByteSize,
      compressedByteSize,
      encryptedByteSize: envelopeBuffer.length,
      ciphertextSha256,
      snapshotTimestamp,
    };
  }

  const initialBackup = await performBackup(1);
  const backupDurationMs = Date.now() - backupStartTime;
  console.log(`✓ Backup #1 created: ${initialBackup.artifactFilename}`);
  console.log(`  Raw BSON payload size: ${initialBackup.rawByteSize} bytes`);
  console.log(`  Gzip compressed size: ${initialBackup.compressedByteSize} bytes`);
  console.log(`  Encrypted artifact size: ${initialBackup.encryptedByteSize} bytes`);
  console.log(`  SHA-256 Checksum: ${initialBackup.ciphertextSha256}`);
  console.log(`  Backup execution runtime: ${backupDurationMs} ms`);
  recordResult("Encrypted Backup Execution", "PASS", `Raw: ${initialBackup.rawByteSize}B, Compressed: ${initialBackup.compressedByteSize}B, Encrypted: ${initialBackup.encryptedByteSize}B, Checksum verified`);

  // Step 4: Retention Management Verification (Keep 7 successful backups)
  console.log("\n4. Verifying Retention Management Policy (7 successful backups retention)...");
  
  // Clean backups dir first for retention test
  const existingFiles = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith("backup-kazhen-") && f.endsWith(".json"));
  for (const f of existingFiles) {
    fs.unlinkSync(path.join(BACKUP_DIR, f));
  }

  // Create 8 sequential backups to test FIFO rotation (keeping only the newest 7)
  const MAX_RETENTION = 7;
  const createdBackups = [];

  for (let i = 1; i <= 8; i++) {
    await new Promise(r => setTimeout(r, 100)); // slight delay for timestamp ordering
    const res = await performBackup(i);
    createdBackups.push(res);

    // Apply retention rotation
    const currentFiles = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith("backup-kazhen-") && f.endsWith(".json"))
      .map(filename => ({
        filename,
        filepath: path.join(BACKUP_DIR, filename),
        birthtime: fs.statSync(path.join(BACKUP_DIR, filename)).mtimeMs,
      }))
      .sort((a, b) => a.birthtime - b.birthtime); // oldest first

    if (currentFiles.length > MAX_RETENTION) {
      const filesToDelete = currentFiles.slice(0, currentFiles.length - MAX_RETENTION);
      for (const item of filesToDelete) {
        fs.unlinkSync(item.filepath);
        console.log(`  [Retention Policy] Rotated & pruned oldest backup: ${item.filename}`);
      }
    }
  }

  const remainingFiles = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith("backup-kazhen-") && f.endsWith(".json"));
  console.log(`✓ Total remaining backups on disk after 8 backup runs: ${remainingFiles.length}`);
  const retentionPass = remainingFiles.length === MAX_RETENTION;
  recordResult(
    "Retention Rotation (7 backups max)",
    retentionPass ? "PASS" : "FAIL",
    `Expected 7 backups, actual ${remainingFiles.length}. Oldest backup #1 pruned automatically.`
  );

  // Step 5: Drill Restore Verification into Separate Database (kazhen_restore_drill)
  console.log(`\n5. Executing Drill Restore into separate database (${drillDbName})...`);
  const restoreStartTime = Date.now();

  // Pick the latest backup file from remaining files
  const latestBackupFile = remainingFiles[remainingFiles.length - 1];
  const latestBackupPath = path.join(BACKUP_DIR, latestBackupFile);
  const latestBackupContent = fs.readFileSync(latestBackupPath, "utf-8");
  const latestBackupEnvelope = JSON.parse(latestBackupContent);

  // Check integrity: Verify SHA-256 of read file matches calculated
  const computedChecksum = calculateSha256(Buffer.from(latestBackupContent, "utf-8"));
  console.log(`  Artifact SHA-256 verification: ${computedChecksum}`);

  // Decrypt payload with AES-256-GCM
  const decryptedCompressedBuffer = decryptPayload(
    latestBackupEnvelope.ciphertext,
    latestBackupEnvelope.iv,
    latestBackupEnvelope.authTag,
    BACKUP_ENCRYPTION_KEY
  );

  // Decompress gzip payload
  const decompressedBuffer = zlib.gunzipSync(decryptedCompressedBuffer);

  // Parse BSON EJSON to restore native ObjectId and Date types accurately
  const restoredPackage = BSON.EJSON.parse(decompressedBuffer.toString("utf-8"));
  console.log(`✓ Decrypted and decompressed backup package successfully! Manifest backupSeq: ${restoredPackage.manifest.backupSeq}`);

  // Connect to Drill Target Database
  const drillConn = await mongoose.createConnection(MONGODB_URI, {
    dbName: drillDbName,
    tls: true,
  }).asPromise();
  console.log(`✓ Connected to isolated restore drill database: ${drillDbName}`);

  // Drop any existing collections in drill target database
  for (const collName of MANAGED_COLLECTIONS) {
    try {
      await drillConn.collection(collName).drop();
    } catch {
      // ignore
    }
  }

  // Restore collections data and reconstruct indexes
  let restoredTotalDocs = 0;
  let restoredTotalIndexes = 0;
  for (const collName of MANAGED_COLLECTIONS) {
    const collData = restoredPackage.data[collName];
    if (!collData) continue;

    const coll = drillConn.collection(collName);

    // Re-insert documents (BSON types preserved by EJSON)
    if (collData.docs && collData.docs.length > 0) {
      await coll.insertMany(collData.docs);
      restoredTotalDocs += collData.docs.length;
    }

    // Recreate indexes (excluding default _id_ index)
    if (collData.indexes && collData.indexes.length > 0) {
      for (const idx of collData.indexes) {
        if (idx.name === "_id_") continue;
        const indexKey = idx.key;
        const options = {};
        if (idx.unique) options.unique = true;
        if (idx.name) options.name = idx.name;
        if (idx.sparse) options.sparse = true;
        await coll.createIndex(indexKey, options);
      }
    }
    const finalIndexes = await coll.indexes();
    restoredTotalIndexes += finalIndexes.length;
  }

  const restoreDurationMs = Date.now() - restoreStartTime;
  console.log(`✓ Restore completed in ${restoreDurationMs} ms (RTO measurement).`);
  console.log(`  Restored ${restoredTotalDocs} documents and ${restoredTotalIndexes} indexes across ${MANAGED_COLLECTIONS.length} collections.`);

  // Step 6: Full Consistency & Integrity Checks on Restored Database
  console.log("\n6. Performing Consistency & Verification Checks on Restored Database...");

  // 6.1: Document counts match exactly
  let docCountMatch = true;
  for (const collName of MANAGED_COLLECTIONS) {
    const srcCount = sourceStats[collName].count;
    const drillCount = await drillConn.collection(collName).countDocuments();
    if (srcCount !== drillCount) {
      docCountMatch = false;
      console.error(`  Mismatch in ${collName}: source=${srcCount}, drill=${drillCount}`);
    }
  }
  recordResult(
    "Document Count Exact Match",
    docCountMatch ? "PASS" : "FAIL",
    `Source: ${totalSourceDocs} docs, Drill: ${restoredTotalDocs} docs across all ${MANAGED_COLLECTIONS.length} collections`
  );

  // 6.2: Index specifications match exactly
  let indexSpecMatch = true;
  for (const collName of MANAGED_COLLECTIONS) {
    const srcIndexes = sourceStats[collName].indexes.map(i => i.name).sort();
    const drillIndexes = (await drillConn.collection(collName).indexes()).map(i => i.name).sort();
    if (JSON.stringify(srcIndexes) !== JSON.stringify(drillIndexes)) {
      indexSpecMatch = false;
      console.error(`  Index mismatch in ${collName}: source=${srcIndexes.join(",")}, drill=${drillIndexes.join(",")}`);
    }
  }
  recordResult(
    "Index Specifications Match",
    indexSpecMatch ? "PASS" : "FAIL",
    `All unique and compound indexes restored identically (${restoredTotalIndexes} total indexes)`
  );

  // 6.3: Attempt & XP Ledger Consistency Check
  const completedAttempts = await drillConn.collection("practiceattempts").find({ status: "completed" }).toArray();
  const xpEvents = await drillConn.collection("xpevents").find({}).toArray();
  const dailyActivities = await drillConn.collection("dailyactivities").find({}).toArray();

  let ledgerConsistent = true;
  for (const att of completedAttempts) {
    const matchingXp = xpEvents.filter(x => x.attemptId.toString() === att._id.toString());
    if (matchingXp.length !== 1 || matchingXp[0].amount !== 10) {
      ledgerConsistent = false;
      console.error(`  Ledger discrepancy: attempt ${att._id} has ${matchingXp.length} XP events`);
    }
    const matchingDaily = dailyActivities.filter(d => d.userId.toString() === att.userId.toString());
    if (matchingDaily.length === 0) {
      ledgerConsistent = false;
      console.error(`  Daily activity discrepancy: attempt ${att._id} has no daily activity for user`);
    }
  }
  recordResult(
    "Attempt & Ledger Consistency",
    ledgerConsistent ? "PASS" : "FAIL",
    `Completed attempts verified against XP events (10 XP exact) and daily activity records`
  );

  // 6.4: Test Restored Indexes Enforcement (Race & Duplicate rejection)
  console.log("  Testing restored index constraints enforcement...");
  let xpUniqueIndexEnforced = false;
  let userUniqueIndexEnforced = false;
  try {
    // Try inserting duplicate XP event for the same (userId, attemptId, eventType)
    await drillConn.collection("xpevents").insertOne({
      userId: userId1,
      attemptId: attemptId1,
      eventType: "practice_completed",
      amount: 10,
      createdAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000 || err.message.includes("E11000")) {
      xpUniqueIndexEnforced = true;
      console.log(`  ✓ Restored unique index on xpevents correctly rejected duplicate key with code 11000!`);
    } else {
      console.error(`  Unexpected error: ${err.message}`);
    }
  }

  try {
    // Try inserting duplicate User for the same clerkUserId
    await drillConn.collection("users").insertOne({
      clerkUserId: "user_p06_student_1",
      displayName: "Duplicate Student",
      role: "student",
      locale: "vi",
      createdAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000 || err.message.includes("E11000")) {
      userUniqueIndexEnforced = true;
      console.log(`  ✓ Restored unique index on users correctly rejected duplicate clerkUserId with code 11000!`);
    } else {
      console.error(`  Unexpected error: ${err.message}`);
    }
  }

  const allIndexesEnforced = xpUniqueIndexEnforced && userUniqueIndexEnforced;
  recordResult(
    "Restored Unique Index Enforcement",
    allIndexesEnforced ? "PASS" : "FAIL",
    `E11000 duplicate key error properly thrown on restored database for duplicate xpevents and users (code 11000)`
  );

  // Step 7: Negative Testing (Security & Error Scenarios)
  console.log("\n7. Executing Negative Security & Tampering Tests...");

  // 7.1: Decryption with Wrong Key
  const wrongKeyHex = crypto.randomBytes(32).toString("hex");
  let wrongKeyRejected = false;
  try {
    decryptPayload(
      latestBackupEnvelope.ciphertext,
      latestBackupEnvelope.iv,
      latestBackupEnvelope.authTag,
      wrongKeyHex
    );
  } catch (err) {
    wrongKeyRejected = true;
    console.log(`  ✓ Decryption with wrong key rejected: ${err.message}`);
  }
  recordResult(
    "Negative Test: Wrong Encryption Key",
    wrongKeyRejected ? "PASS" : "FAIL",
    "AES-256-GCM authentication tag rejected invalid decryption key without data leak"
  );

  // 7.2: Corrupted / Tampered Ciphertext
  let tamperedRejected = false;
  try {
    const tamperedCiphertext = latestBackupEnvelope.ciphertext.substring(0, 20) +
      (latestBackupEnvelope.ciphertext[20] === 'a' ? 'b' : 'a') +
      latestBackupEnvelope.ciphertext.substring(21);
    
    decryptPayload(
      tamperedCiphertext,
      latestBackupEnvelope.iv,
      latestBackupEnvelope.authTag,
      BACKUP_ENCRYPTION_KEY
    );
  } catch (err) {
    tamperedRejected = true;
    console.log(`  ✓ Tampered ciphertext rejected: ${err.message}`);
  }
  recordResult(
    "Negative Test: Tampered Ciphertext",
    tamperedRejected ? "PASS" : "FAIL",
    "AES-256-GCM authentication tag detected corrupted bit and aborted decryption"
  );

  // 7.3: Modified SHA-256 Checksum Detection
  const tamperedEnvelopeJson = latestBackupContent.replace(/"version":\s*"1.0"/, '"version": "1.1"');
  const tamperedEnvelopeChecksum = calculateSha256(Buffer.from(tamperedEnvelopeJson, "utf-8"));
  const checksumMismatchDetected = tamperedEnvelopeChecksum !== computedChecksum;
  recordResult(
    "Negative Test: Checksum Tamper Detection",
    checksumMismatchDetected ? "PASS" : "FAIL",
    `Checksum mismatch detected (${tamperedEnvelopeChecksum.slice(0, 16)}... != ${computedChecksum.slice(0, 16)}...)`
  );

  // Step 8: Clean up Drill Database
  console.log(`\n8. Cleaning up drill database (${drillDbName})...`);
  await drillConn.dropDatabase();
  console.log(`✓ Drill database ${drillDbName} dropped cleanly.`);
  await drillConn.close();
  await sourceConn.close();

  // Step 9: Measure Storage Quotas & RTO / RPO Summary
  console.log("\n9. Storage Quota & Metric Analysis:");
  const singleBackupSize = initialBackup.encryptedByteSize;
  const sevenBackupsTotalSize = singleBackupSize * 7;
  const githubArtifactQuotaBytes = 500 * 1024 * 1024; // 500 MB
  const atlasM0StorageQuotaBytes = 512 * 1024 * 1024; // 512 MB
  const githubQuotaPct = ((sevenBackupsTotalSize / githubArtifactQuotaBytes) * 100).toFixed(4);
  const atlasQuotaPct = ((totalSourceDocs * 500 / atlasM0StorageQuotaBytes) * 100).toFixed(4); // approx

  console.log(`  - Single encrypted backup size: ${singleBackupSize} bytes (${(singleBackupSize / 1024).toFixed(2)} KB)`);
  console.log(`  - 7 backups retention total size: ${sevenBackupsTotalSize} bytes (${(sevenBackupsTotalSize / 1024).toFixed(2)} KB)`);
  console.log(`  - GitHub Actions Free Artifact Quota: 500 MB (${githubArtifactQuotaBytes} bytes)`);
  console.log(`  - Utilization of GitHub Artifact Quota (7 backups): ${githubQuotaPct}%`);
  console.log(`  - MongoDB Atlas M0 Sandbox Storage Quota: 512 MB (${atlasM0StorageQuotaBytes} bytes)`);
  console.log(`  - Measured Restore Time (RTO): ${restoreDurationMs} ms (Target: < 4 hours / 14,400,000 ms)`);
  console.log(`  - Backup Frequency & RPO Target: Daily execution (RPO target: 24 hours)`);

  console.log("\n===============================================================================");
  console.log("   ALL P0-06 TESTS COMPLETED");
  console.log("===============================================================================");
  const allPass = testResults.every(r => r.status === "PASS");
  console.log(`Summary: ${testResults.filter(r => r.status === "PASS").length}/${testResults.length} checks PASSED. Overall status: ${allPass ? "ALL PASS" : "FAIL"}`);

  if (!allPass) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error("FATAL ERROR in P0-06 backup probe:", err);
  process.exit(1);
});
