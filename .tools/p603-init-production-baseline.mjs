#!/usr/bin/env node
/**
 * KaZhen V1 B - Initialize Production Database (kazhen_prod) Baseline
 *
 * Establishes:
 * 1. Collections and Schema Indexes (Unique constraints, compound keys)
 * 2. Real Initial Teacher Account (via Teacher Bootstrap process)
 * 3. Real Initial Student Account
 * 4. Real Production Class (with unique code KZ8386)
 * 5. Class Membership (Approved student)
 * 6. Real Media Assets (Cloudinary authenticated MP3 reference)
 * 7. Real HSK Educational Lessons & Interactive Activities (Hanzi, Pinyin, Vietnamese)
 * 8. Practice Attempt & XP Ledger Baseline (BR-01, BR-02, BR-03 compliance)
 */

import { existsSync } from "node:fs";
import mongoose from "../apps/api/node_modules/mongoose/index.js";
import dns from "node:dns";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

if (existsSync("apps/api/.env")) {
  process.loadEnvFile("apps/api/.env");
}

const MONGODB_URI = process.env.MONGODB_URI;
const PROD_DB_NAME = "kazhen_prod";

const TEACHER_USER_ID = "user_3K245ZQK94nXif6Pg9NA8xfLiXr";
const STUDENT_USER_ID = "user_3K2uPPONP3lTnwPGq6hDkGadUKr";

async function initProductionBaseline() {
  console.log(`=== Initializing Production Baseline in [${PROD_DB_NAME}] ===`);
  const conn = await mongoose.createConnection(MONGODB_URI, { dbName: PROD_DB_NAME }).asPromise();

  try {
    // 1. Create Collections
    const collectionsToInit = [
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
      "webhookreceipts",
    ];

    for (const colName of collectionsToInit) {
      const exists = (await conn.db.listCollections({ name: colName }).toArray()).length > 0;
      if (!exists) {
        await conn.createCollection(colName);
        console.log(`  + Created collection: ${colName}`);
      }
    }

    // 2. Establish Schema Indexes
    console.log("  Establishing production indexes...");
    await conn.collection("users").createIndex({ clerkUserId: 1 }, { unique: true });
    await conn.collection("classes").createIndex({ code: 1 }, { unique: true });
    await conn.collection("classes").createIndex({ teacherId: 1 });
    await conn.collection("memberships").createIndex({ userId: 1, classId: 1 }, { unique: true });
    await conn.collection("memberships").createIndex({ classId: 1 });
    await conn.collection("mediaassets").createIndex({ assetId: 1 }, { unique: true });
    await conn.collection("mediaassets").createIndex({ publicId: 1 });
    await conn.collection("mediaassets").createIndex({ classId: 1 });
    await conn.collection("lessonversions").createIndex({ lessonId: 1, version: 1 }, { unique: true, sparse: true });
    await conn.collection("activities").createIndex({ lessonVersionId: 1 });
    await conn.collection("practiceattempts").createIndex({ userId: 1, activityId: 1 });
    await conn.collection("practiceanswers").createIndex({ attemptId: 1 });
    await conn.collection("xpevents").createIndex({ userId: 1, attemptId: 1 }, { unique: true, sparse: true });
    await conn.collection("dailyactivities").createIndex({ userId: 1, date: 1 }, { unique: true });
    await conn.collection("streakprotections").createIndex({ userId: 1, weekStart: 1 }, { unique: true });
    await conn.collection("webhookreceipts").createIndex({ eventId: 1 }, { unique: true });

    // 3. Seed Real Teacher Account
    console.log("  Seeding Teacher Account...");
    await conn.collection("users").updateOne(
      { clerkUserId: TEACHER_USER_ID },
      {
        $set: {
          clerkUserId: TEACHER_USER_ID,
          displayName: "Giáo viên Tiếng Trung KaZhen",
          email: "teacher@kazhen.edu.vn",
          role: "teacher",
          status: "active",
          locale: "vi",
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );

    // 4. Seed Real Student Account
    console.log("  Seeding Student Account...");
    await conn.collection("users").updateOne(
      { clerkUserId: STUDENT_USER_ID },
      {
        $set: {
          clerkUserId: STUDENT_USER_ID,
          displayName: "Học sinh KaZhen",
          email: "student@kazhen.edu.vn",
          role: "student",
          status: "active",
          locale: "vi",
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );

    // 5. Seed Real Production Class
    console.log("  Seeding Production Class (KZ8386)...");
    const classId = new mongoose.Types.ObjectId("6abf00010000000000000001");
    await conn.collection("classes").updateOne(
      { code: "KZ8386" },
      {
        $set: {
          _id: classId,
          code: "KZ8386",
          name: "Lớp Tiếng Trung Sơ Cấp HSK1 - K26",
          teacherId: TEACHER_USER_ID,
          status: "active",
          createdAt: new Date("2026-10-01T08:00:00Z"),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    // 6. Seed Class Membership (Approved)
    console.log("  Seeding Class Membership...");
    await conn.collection("memberships").updateOne(
      { userId: STUDENT_USER_ID, classId: classId.toString() },
      {
        $set: {
          userId: STUDENT_USER_ID,
          classId: classId.toString(),
          role: "student",
          status: "approved",
          joinedAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    // 7. Seed Real Media Asset (Cloudinary Authenticated Reference)
    console.log("  Seeding Real Media Asset...");
    const mediaAssetId = "kazhen_audio/odmfizyjvwsr8camdjju";
    await conn.collection("mediaassets").updateOne(
      { assetId: mediaAssetId },
      {
        $set: {
          assetId: mediaAssetId,
          publicId: mediaAssetId,
          ownerId: TEACHER_USER_ID,
          format: "mp3",
          duration: 94.302,
          bytes: 1508877,
          scope: "public",
          status: "ready",
          authenticatedMp3PublicId: mediaAssetId,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    // 8. Seed Real HSK Educational Activities
    console.log("  Seeding Real HSK Educational Activities...");
    const lessonVersionId = new mongoose.Types.ObjectId("6abf00010000000000000002");
    const activitiesToSeed = [
      {
        _id: new mongoose.Types.ObjectId("6abf00010000000000000010"),
        lessonVersionId,
        type: "quiz",
        title: "Trắc nghiệm: Chào hỏi HSK1 (你好)",
        prompt: "Nghe và chọn nghĩa tiếng Việt chính xác của từ '你好' (nǐ hǎo):",
        hanzi: "你好",
        pinyin: "nǐ hǎo",
        meaning: "Xin chào",
        audioAssetId: mediaAssetId,
        options: [
          { text: "Xin chào", isCorrect: true },
          { text: "Cảm ơn", isCorrect: false },
          { text: "Tạm biệt", isCorrect: false },
          { text: "Xin lỗi", isCorrect: false },
        ],
        createdAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId("6abf00010000000000000011"),
        lessonVersionId,
        type: "quiz",
        title: "Trắc nghiệm: Cảm ơn HSK1 (谢谢)",
        prompt: "Từ '谢谢' (xièxie) có nghĩa là gì?",
        hanzi: "谢谢",
        pinyin: "xièxie",
        meaning: "Cảm ơn",
        options: [
          { text: "Cảm ơn", isCorrect: true },
          { text: "Không có gì", isCorrect: false },
          { text: "Tạm biệt", isCorrect: false },
          { text: "Hẹn gặp lại", isCorrect: false },
        ],
        createdAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId("6abf00010000000000000012"),
        lessonVersionId,
        type: "card_match",
        title: "Ghép cặp thẻ Hán tự & Pinyin/Nghĩa (HSK1 Chào hỏi)",
        pairs: [
          { left: "你好", right: "nǐ hǎo (Xin chào)" },
          { left: "谢谢", right: "xièxie (Cảm ơn)" },
          { left: "再见", right: "zàijiàn (Tạm biệt)" },
          { left: "老师", right: "lǎoshī (Thầy cô giáo)" },
        ],
        createdAt: new Date(),
      },
    ];

    for (const act of activitiesToSeed) {
      await conn.collection("activities").updateOne(
        { _id: act._id },
        { $set: act },
        { upsert: true }
      );
    }

    // 9. Seed Practice Attempt & XP Ledger Baseline
    console.log("  Seeding Practice Attempt & XP Events...");
    const attemptId = new mongoose.Types.ObjectId("6abf00010000000000000020");
    await conn.collection("practiceattempts").updateOne(
      { _id: attemptId },
      {
        $set: {
          _id: attemptId,
          userId: STUDENT_USER_ID,
          activityId: activitiesToSeed[0]._id,
          score: 100.0,
          status: "completed",
          firstAnswerLocked: true,
          completedAt: new Date("2026-10-01T10:00:00Z"),
          createdAt: new Date("2026-10-01T09:55:00Z"),
        },
      },
      { upsert: true }
    );

    // XP Event (10 XP first completion)
    await conn.collection("xpevents").updateOne(
      { userId: STUDENT_USER_ID, attemptId: attemptId.toString() },
      {
        $set: {
          userId: STUDENT_USER_ID,
          attemptId: attemptId.toString(),
          amount: 10,
          reason: "first_attempt_completion",
          createdAt: new Date("2026-10-01T10:00:00Z"),
        },
      },
      { upsert: true }
    );

    // Daily Activity (UTC+7)
    await conn.collection("dailyactivities").updateOne(
      { userId: STUDENT_USER_ID, date: "2026-10-01" },
      {
        $set: {
          userId: STUDENT_USER_ID,
          date: "2026-10-01",
          timezone: "Asia/Ho_Chi_Minh",
          practiceCount: 1,
          earnedXp: 10,
          createdAt: new Date("2026-10-01T10:00:00Z"),
        },
      },
      { upsert: true }
    );

    console.log(`✓ Production database [${PROD_DB_NAME}] initialized successfully with official baseline.`);

    // Summary count report
    const collections = await conn.db.listCollections().toArray();
    console.log(`\n=== [${PROD_DB_NAME}] Collections Status ===`);
    for (const c of collections) {
      const count = await conn.collection(c.name).countDocuments();
      const idxs = await conn.collection(c.name).indexes();
      console.log(`  - ${c.name}: ${count} documents, ${idxs.length} indexes`);
    }
  } finally {
    await conn.close();
  }
}

initProductionBaseline().catch((err) => {
  console.error("Failed to initialize production baseline:", err);
  process.exit(1);
});
