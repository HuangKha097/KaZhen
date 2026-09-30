import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { v2 as cloudinary } from "../apps/api/node_modules/cloudinary/cloudinary.js";
import mongoose from "../apps/api/node_modules/mongoose/index.js";
import { assertFixtureDatabase } from "../apps/api/dist/database/database-config.js";

// Helper to load env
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
assertFixtureDatabase(process.env.MONGODB_DB_NAME ?? "");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const PORT = 3001;
const BASE_URL = `http://localhost:${PORT}/api/v1`;

const results = [];

function recordResult(scenario, status, details) {
  results.push({ scenario, status, details });
  console.log(`[${status}] ${scenario} - ${details}`);
}

async function waitForServer(retries = 30, delayMs = 500) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/api/v1/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.status === "ok") return true;
      }
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

// Helpers to build audio fixtures
function createWavBuffer(seconds = 1, sampleRate = 8000) {
  const numSamples = sampleRate * seconds;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    buffer.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * t) * 30000), 44 + i * 2);
  }
  return buffer;
}

function createMp3Buffer(numFrames = 50) {
  const frameSize = 417; // 128kbps, 44.1kHz
  const mp3Buf = Buffer.alloc(frameSize * numFrames);
  for (let f = 0; f < numFrames; f++) {
    const offset = f * frameSize;
    mp3Buf[offset] = 0xFF;
    mp3Buf[offset + 1] = 0xFB;
    mp3Buf[offset + 2] = 0x90;
    mp3Buf[offset + 3] = 0x64;
  }
  return mp3Buf;
}

async function runProbe() {
  console.log("=== P0-05 Spike: Private Audio, Expiry, Range & Instant Revocation Probe ===");

  // 1. Start NestJS API Server
  console.log("\nStarting NestJS API server on port 3001...");
  const serverProcess = spawn(process.execPath, ["apps/api/dist/main.js"], {
    env: { ...process.env, PORT: "3001" },
    stdio: "pipe",
  });

  serverProcess.stderr.on("data", (d) => {
    console.error(`[API STDERR] ${d.toString().trim()}`);
  });

  const ready = await waitForServer();
  if (!ready) {
    serverProcess.kill();
    throw new Error("NestJS server failed to start within timeout");
  }
  console.log("NestJS API server is live on port 3001!");

  await mongoose.connect(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME || "kazhen_dev",
  });
  const db = mongoose.connection.db;

  const testAssetsToClean = [];
  const testClassId = `class_p005_${Date.now()}`;
  const teacherId = `teacher_p005_${Date.now()}`;
  const studentApproved = `student_approved_${Date.now()}`;
  const studentPending = `student_pending_${Date.now()}`;
  const studentOther = `student_other_${Date.now()}`;

  try {
    // Set up class memberships in Atlas
    console.log("\nSetting up class memberships fixture in MongoDB Atlas...");
    await db.collection("classmemberships").insertMany([
      { classId: testClassId, userId: studentApproved, status: "approved", createdAt: new Date(), updatedAt: new Date() },
      { classId: testClassId, userId: studentPending, status: "pending", createdAt: new Date(), updatedAt: new Date() },
    ]);

    // -------------------------------------------------------------
    // SCENARIO 1: Media Fixtures Upload & Eager Transformation (10A, 11A)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 1: Upload Fixtures & Format Validation (10A, 11A) ---");

    // 1a. Upload valid WAV fixture with eager MP3 conversion
    const wavBuffer = createWavBuffer(1);
    const resWav = await fetch(`${BASE_URL}/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileBase64: wavBuffer.toString("base64"),
        mimetype: "audio/wav",
        scope: "class",
        classId: testClassId,
        ownerId: teacherId,
      }),
    });
    const wavData = await resWav.json();
    if (resWav.status === 201 && wavData.asset?.assetId) {
      testAssetsToClean.push(wavData.asset.assetId);
      recordResult(
        "Upload WAV & Eager MP3",
        "PASS",
        `HTTP 201, assetId: ${wavData.asset.assetId}, format: ${wavData.asset.format}, duration: ${wavData.asset.duration}s`
      );
    } else {
      recordResult(
        "Upload WAV & Eager MP3",
        "FAIL",
        `Status: ${resWav.status}, body: ${JSON.stringify(wavData)}`
      );
    }

    const testAssetId = wavData.asset?.assetId;

    // 1b. Upload valid MP3 fixture
    const mp3Buffer = createMp3Buffer(50);
    const resMp3 = await fetch(`${BASE_URL}/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileBase64: mp3Buffer.toString("base64"),
        mimetype: "audio/mpeg",
        scope: "class",
        classId: testClassId,
        ownerId: teacherId,
      }),
    });
    const mp3Data = await resMp3.json();
    if (resMp3.status === 201 && mp3Data.asset?.assetId) {
      testAssetsToClean.push(mp3Data.asset.assetId);
      recordResult(
        "Upload MP3 Audio",
        "PASS",
        `HTTP 201, assetId: ${mp3Data.asset.assetId}, format: ${mp3Data.asset.format}, duration: ${mp3Data.asset.duration}s`
      );
    } else {
      recordResult(
        "Upload MP3 Audio",
        "FAIL",
        `Status: ${resMp3.status}, body: ${JSON.stringify(mp3Data)}`
      );
    }

    // 1c. Negative test: File size exceeding 20 MB limit (11A)
    console.log("Testing oversized upload (>20 MB limit)...");
    const fakeOversizedBuffer = Buffer.alloc(10); // simulate 20,000,001 bytes via simulated size check
    // We will test sending invalid size through API validation
    const resOversize = await fetch(`${BASE_URL}/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // generate base64 of 20MB + 1 byte
        fileBase64: Buffer.alloc(20_000_001).toString("base64"),
        mimetype: "audio/wav",
        scope: "class",
        classId: testClassId,
        ownerId: teacherId,
      }),
    });
    const oversizeData = await resOversize.json();
    if (resOversize.status === 400 && oversizeData.message?.includes("20 MB")) {
      recordResult(
        "Reject Oversized File (>20 MB)",
        "PASS",
        `HTTP 400 rejected, message: '${oversizeData.message}'`
      );
    } else {
      recordResult(
        "Reject Oversized File (>20 MB)",
        "FAIL",
        `Status ${resOversize.status}, body: ${JSON.stringify(oversizeData)}`
      );
    }

    // 1d. Negative test: Disallowed video MIME type
    const resVideo = await fetch(`${BASE_URL}/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileBase64: Buffer.from("fake video content").toString("base64"),
        mimetype: "video/mp4",
        scope: "class",
        classId: testClassId,
        ownerId: teacherId,
      }),
    });
    const videoData = await resVideo.json();
    if (resVideo.status === 400 && videoData.message?.includes("Invalid audio MIME type")) {
      recordResult(
        "Reject Video MIME (video/mp4)",
        "PASS",
        `HTTP 400 rejected, message: '${videoData.message}'`
      );
    } else {
      recordResult(
        "Reject Video MIME (video/mp4)",
        "FAIL",
        `Status ${resVideo.status}, body: ${JSON.stringify(videoData)}`
      );
    }

    // 1e. Negative test: Disallowed text MIME type
    const resText = await fetch(`${BASE_URL}/media/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileBase64: Buffer.from("plain text content").toString("base64"),
        mimetype: "text/plain",
        scope: "class",
        classId: testClassId,
        ownerId: teacherId,
      }),
    });
    const textData = await resText.json();
    if (resText.status === 400 && textData.message?.includes("Invalid audio MIME type")) {
      recordResult(
        "Reject Non-Audio MIME (text/plain)",
        "PASS",
        `HTTP 400 rejected, message: '${textData.message}'`
      );
    } else {
      recordResult(
        "Reject Non-Audio MIME (text/plain)",
        "FAIL",
        `Status ${resText.status}, body: ${JSON.stringify(textData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 2: Access Protection on Raw / Derived Cloudinary URLs
    // -------------------------------------------------------------
    console.log("\n--- Scenario 2: Access Protection on Raw & Derived URLs ---");
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

    // 2a. Direct unauthenticated fetch to original WAV URL
    const plainWavUrl = `https://res.cloudinary.com/${cloudName}/video/authenticated/${testAssetId}.wav`;
    const resPlainWav = await fetch(plainWavUrl);
    if (resPlainWav.status === 401) {
      recordResult(
        "Protect Original Asset",
        "PASS",
        `HTTP 401 Unauthorized from Cloudinary CDN for direct access to original .wav`
      );
    } else {
      recordResult(
        "Protect Original Asset",
        "FAIL",
        `Expected 401, got ${resPlainWav.status} for ${plainWavUrl}`
      );
    }

    // 2b. Direct unauthenticated fetch to derived MP3 URL
    const plainMp3Url = `https://res.cloudinary.com/${cloudName}/video/authenticated/${testAssetId}.mp3`;
    const resPlainMp3 = await fetch(plainMp3Url);
    if (resPlainMp3.status === 401) {
      recordResult(
        "Protect Derived MP3",
        "PASS",
        `HTTP 401 Unauthorized from Cloudinary CDN for direct access to derived .mp3`
      );
    } else {
      recordResult(
        "Protect Derived MP3",
        "FAIL",
        `Expected 401, got ${resPlainMp3.status} for ${plainMp3Url}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 3: Class Permissions & Membership Gate (BR-04)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 3: Class Permissions & Membership Gate (BR-04) ---");

    // 3a. Approved student requests grant
    const resGrantApproved = await fetch(`${BASE_URL}/media/${encodeURIComponent(testAssetId)}/grant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: studentApproved }),
    });
    const grantApprovedData = await resGrantApproved.json();
    let approvedGrantTicket = grantApprovedData.grantTicket;

    if (resGrantApproved.status === 201 && approvedGrantTicket) {
      recordResult(
        "Grant Access - Approved Student",
        "PASS",
        `HTTP 201 Created, grantTicket: ${approvedGrantTicket.substring(0, 15)}..., expiresAt: ${grantApprovedData.expiresAt}`
      );
    } else {
      recordResult(
        "Grant Access - Approved Student",
        "FAIL",
        `Status ${resGrantApproved.status}, body: ${JSON.stringify(grantApprovedData)}`
      );
    }

    // 3b. Pending student requests grant
    const resGrantPending = await fetch(`${BASE_URL}/media/${encodeURIComponent(testAssetId)}/grant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: studentPending }),
    });
    const grantPendingData = await resGrantPending.json();
    if (resGrantPending.status === 403 && grantPendingData.message?.includes("pending")) {
      recordResult(
        "Deny Access - Pending Student",
        "PASS",
        `HTTP 403 Forbidden, message: '${grantPendingData.message}'`
      );
    } else {
      recordResult(
        "Deny Access - Pending Student",
        "FAIL",
        `Status ${resGrantPending.status}, body: ${JSON.stringify(grantPendingData)}`
      );
    }

    // 3c. Other student (not in class) requests grant
    const resGrantOther = await fetch(`${BASE_URL}/media/${encodeURIComponent(testAssetId)}/grant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: studentOther }),
    });
    const grantOtherData = await resGrantOther.json();
    if (resGrantOther.status === 403 && grantOtherData.message?.includes("not a member")) {
      recordResult(
        "Deny Access - Non-member Student",
        "PASS",
        `HTTP 403 Forbidden, message: '${grantOtherData.message}'`
      );
    } else {
      recordResult(
        "Deny Access - Non-member Student",
        "FAIL",
        `Status ${resGrantOther.status}, body: ${JSON.stringify(grantOtherData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 4: HTTP Range Streaming & Seeking (13A)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 4: HTTP Range Streaming & Seeking (13A) ---");

    // 4a. Chrome Emulation (Range: bytes=0-, then Seek: Range: bytes=1000-)
    const streamUrl = `${BASE_URL}/media/${encodeURIComponent(testAssetId)}/stream?grantTicket=${approvedGrantTicket}`;
    const resChromeInit = await fetch(streamUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
        Range: "bytes=0-",
      },
    });
    const chromeCr = resChromeInit.headers.get("content-range");
    const chromeAr = resChromeInit.headers.get("accept-ranges");
    const chromeCt = resChromeInit.headers.get("content-type");

    if (resChromeInit.status === 206 && chromeAr === "bytes" && chromeCt?.includes("audio/mpeg")) {
      recordResult(
        "Chrome - Initial Range Request",
        "PASS",
        `HTTP 206 Partial Content, Content-Range: ${chromeCr}, Accept-Ranges: ${chromeAr}, Content-Type: ${chromeCt}`
      );
    } else {
      recordResult(
        "Chrome - Initial Range Request",
        "FAIL",
        `Status ${resChromeInit.status}, Content-Range: ${chromeCr}`
      );
    }

    // Chrome seek to offset 1000
    const resChromeSeek = await fetch(streamUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
        Range: "bytes=1000-",
      },
    });
    const chromeSeekCr = resChromeSeek.headers.get("content-range");
    if (resChromeSeek.status === 206 && chromeSeekCr?.startsWith("bytes 1000-")) {
      recordResult(
        "Chrome - Seek Range (bytes=1000-)",
        "PASS",
        `HTTP 206 Partial Content, Content-Range: ${chromeSeekCr}`
      );
    } else {
      recordResult(
        "Chrome - Seek Range (bytes=1000-)",
        "FAIL",
        `Status ${resChromeSeek.status}, Content-Range: ${chromeSeekCr}`
      );
    }

    // 4b. Safari / iPhone Emulation
    // Step 1: Safari initial probe request: bytes=0-1
    const resSafariProbe = await fetch(streamUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
        Range: "bytes=0-1",
      },
    });
    const safariProbeCr = resSafariProbe.headers.get("content-range");
    const safariProbeCl = resSafariProbe.headers.get("content-length");
    if (resSafariProbe.status === 206 && safariProbeCr?.startsWith("bytes 0-1/") && safariProbeCl === "2") {
      recordResult(
        "Safari iPhone - Probe (bytes=0-1)",
        "PASS",
        `HTTP 206 Partial Content, Content-Range: ${safariProbeCr}, Content-Length: ${safariProbeCl}`
      );
    } else {
      recordResult(
        "Safari iPhone - Probe (bytes=0-1)",
        "FAIL",
        `Status ${resSafariProbe.status}, Content-Range: ${safariProbeCr}`
      );
    }

    // Step 2: Safari Seek request in player
    const resSafariSeek = await fetch(streamUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
        Range: "bytes=500-1500",
      },
    });
    const safariSeekCr = resSafariSeek.headers.get("content-range");
    const safariSeekCl = resSafariSeek.headers.get("content-length");
    if (resSafariSeek.status === 206 && safariSeekCr?.startsWith("bytes 500-1500/") && safariSeekCl === "1001") {
      recordResult(
        "Safari iPhone - Seek Range (bytes=500-1500)",
        "PASS",
        `HTTP 206 Partial Content, Content-Range: ${safariSeekCr}, Content-Length: ${safariSeekCl}`
      );
    } else {
      recordResult(
        "Safari iPhone - Seek Range (bytes=500-1500)",
        "FAIL",
        `Status ${resSafariSeek.status}, Content-Range: ${safariSeekCr}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 5: 300s Grant Expiry & Renewal Preserving Position (12A)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 5: 300s Grant Expiry & Renewal (12A) ---");

    // 5a. Access with expired grant ticket
    // Manually expire the grant ticket in DB to simulate passing of 300 seconds
    await db.collection("mediagrants").updateOne(
      { grantTicket: approvedGrantTicket },
      { $set: { expiresAt: new Date(Date.now() - 5000) } }
    );
    const resExpiredGrant = await fetch(streamUrl, {
      headers: { Range: "bytes=1000-" },
    });
    const expiredData = await resExpiredGrant.json();
    if (resExpiredGrant.status === 401 && expiredData.message?.includes("GRANT_EXPIRED")) {
      recordResult(
        "Deny Expired Grant (TTL Exceeded)",
        "PASS",
        `HTTP 401 Unauthorized, message: '${expiredData.message}'`
      );
    } else {
      recordResult(
        "Deny Expired Grant (TTL Exceeded)",
        "FAIL",
        `Status ${resExpiredGrant.status}, body: ${JSON.stringify(expiredData)}`
      );
    }

    // 5b. Renewal while preserving playback position
    const resRenew = await fetch(`${BASE_URL}/media/${encodeURIComponent(testAssetId)}/renew`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grantTicket: approvedGrantTicket, userId: studentApproved }),
    });
    const renewData = await resRenew.json();
    if (resRenew.status === 201 && renewData.grantTicket) {
      // Resume playback from preserved position 1000
      const resResumed = await fetch(
        `${BASE_URL}/media/${encodeURIComponent(testAssetId)}/stream?grantTicket=${renewData.grantTicket}`,
        { headers: { Range: "bytes=1000-" } }
      );
      if (resResumed.status === 206) {
        recordResult(
          "Renew Grant & Resume Playback",
          "PASS",
          `HTTP 201 renewed (+300s), resumed playback at offset 1000 with HTTP 206 Partial Content`
        );
        approvedGrantTicket = renewData.grantTicket;
      } else {
        recordResult(
          "Renew Grant & Resume Playback",
          "FAIL",
          `Resumed status ${resResumed.status}`
        );
      }
    } else {
      recordResult(
        "Renew Grant & Resume Playback",
        "FAIL",
        `Renew status ${resRenew.status}, body: ${JSON.stringify(renewData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 6: Instant Revocation during Playback (14A, BR-04)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 6: Instant Revocation during Playback (14A, BR-04) ---");

    // Student has a valid unexpired grant ticket and is listening
    // Now, admin/teacher revokes membership in Atlas
    console.log("Revoking student membership in class...");
    await fetch(`${BASE_URL}/media/membership/set-status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classId: testClassId,
        userId: studentApproved,
        status: "revoked",
      }),
    });

    // Student tries to request next audio range (seek or buffer next chunk) with the unexpired grant ticket
    const currentStreamUrl = `${BASE_URL}/media/${encodeURIComponent(testAssetId)}/stream?grantTicket=${approvedGrantTicket}`;
    const resRevokedStream = await fetch(currentStreamUrl, {
      headers: { Range: "bytes=2000-" },
    });
    const revokedData = await resRevokedStream.json();

    if (resRevokedStream.status === 403 && revokedData.message?.includes("revoked")) {
      recordResult(
        "Instant Revocation on Range Request",
        "PASS",
        `HTTP 403 Forbidden immediately rejected active grant ticket. Message: '${revokedData.message}'`
      );
    } else {
      recordResult(
        "Instant Revocation on Range Request",
        "FAIL",
        `Status ${resRevokedStream.status}, body: ${JSON.stringify(revokedData)}`
      );
    }

    // Comparison with direct Cloudinary signed URL
    console.log("Evaluating Direct Cloudinary Signed URL behavior after revocation...");
    const directSignedUrl = cloudinary.utils.private_download_url(testAssetId, "mp3", {
      resource_type: "video",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });
    const resDirectAfterRevoke = await fetch(directSignedUrl, {
      headers: { Range: "bytes=2000-" },
    });

    if (resDirectAfterRevoke.status === 206) {
      recordResult(
        "Direct Cloudinary Comparison",
        "PASS",
        `Confirmed limitation: Direct Cloudinary URL still returned 206 after revocation (Cloudinary CDN decoupled from DB). Backend proxy is REQUIRED to enforce 14A.`
      );
    } else {
      recordResult(
        "Direct Cloudinary Comparison",
        "INFO",
        `Direct status: ${resDirectAfterRevoke.status}`
      );
    }

  } finally {
    // Cleanup
    console.log("\nCleaning up Cloudinary assets and MongoDB test fixtures...");
    for (const id of testAssetsToClean) {
      try {
        await cloudinary.uploader.destroy(id, { resource_type: "video", type: "authenticated" });
      } catch {}
    }
    await db.collection("mediaassets").deleteMany({ classId: testClassId });
    await db.collection("mediagrants").deleteMany({});
    await db.collection("classmemberships").deleteMany({ classId: testClassId });

    await mongoose.disconnect();
    serverProcess.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 1000));
  }

  // Summary
  console.log("\n========================================================");
  console.log("                  P0-05 PROBE SUMMARY                  ");
  console.log("========================================================");
  let allPass = true;
  for (const r of results) {
    const symbol = r.status === "PASS" ? "✓" : r.status === "INFO" ? "ℹ" : "✗";
    console.log(`${symbol} [${r.status}] ${r.scenario.padEnd(36)} : ${r.details}`);
    if (r.status === "FAIL") allPass = false;
  }
  console.log("========================================================");
  console.log(`TOTAL SCENARIOS: ${results.length} | PASS: ${results.filter(r => r.status === "PASS").length} | FAIL: ${results.filter(r => r.status === "FAIL").length}`);
  console.log(`FINAL RESULT: ${allPass ? "ALL TESTS PASSED (100%)" : "SOME TESTS FAILED"}`);
  console.log("========================================================\n");

  if (!allPass) process.exit(1);
}

runProbe().catch((err) => {
  console.error("Probe error:", err);
  process.exit(1);
});
