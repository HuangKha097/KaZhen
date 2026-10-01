#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    apiUrl: process.env.PREVIEW_API_URL ?? "",
    webUrl: process.env.PREVIEW_WEB_URL ?? "",
    outputPath: "docs/validation/P5-01-preview-evidence.json",
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--api-url" && args[i + 1]) {
      options.apiUrl = args[++i];
    } else if (args[i] === "--web-url" && args[i + 1]) {
      options.webUrl = args[++i];
    } else if (args[i] === "--output" && args[i + 1]) {
      options.outputPath = args[++i];
    }
  }

  // Normalize URLs (remove trailing slash)
  if (options.apiUrl.endsWith("/")) {
    options.apiUrl = options.apiUrl.slice(0, -1);
  }
  // Ensure api prefix is correct
  if (options.apiUrl.endsWith("/api/v1")) {
    options.apiBase = options.apiUrl;
  } else if (options.apiUrl) {
    options.apiBase = `${options.apiUrl}/api/v1`;
  } else {
    options.apiBase = "";
  }

  if (options.webUrl.endsWith("/")) {
    options.webUrl = options.webUrl.slice(0, -1);
  }

  return options;
}

async function runProbe() {
  const options = parseArgs();
  console.log("=== KaZhen P5-01 Preview Verification Probe ===");
  console.log(`API Base: ${options.apiBase || "(not specified)"}`);
  console.log(`Web URL:  ${options.webUrl || "(not specified)"}`);
  console.log(`Output:   ${options.outputPath}`);
  console.log("===============================================\n");

  if (!options.apiBase || !options.webUrl) {
    console.error("Usage: node .tools/preview-probe.mjs --api-url <url> --web-url <url> [--output <path>]");
    console.error("Or set PREVIEW_API_URL and PREVIEW_WEB_URL environment variables.");
    process.exit(1);
  }

  const results = {
    timestamp: new Date().toISOString(),
    apiBase: options.apiBase,
    webUrl: options.webUrl,
    tests: [],
    allPassed: false,
  };

  let allPassed = true;

  // 1. API Health Check & Cold Start measurement
  {
    console.log("1. Checking API Health endpoint...");
    const healthUrl = `${options.apiBase}/health`;
    const start = performance.now();
    try {
      const res = await fetch(healthUrl, { method: "GET" });
      const durationMs = Math.round(performance.now() - start);
      const isColdStart = durationMs > 5000;
      const json = await res.json().catch(() => null);

      const statusOk = json?.status === "ok" || json?.data?.status === "ok";
      const serviceOk = json?.service === "api" || json?.data?.service === "api";
      const passed = res.status === 200 && statusOk && serviceOk;
      results.tests.push({
        name: "API Health Check",
        endpoint: healthUrl,
        method: "GET",
        status: res.status,
        durationMs,
        isColdStart,
        body: json,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status} (${durationMs}ms${isColdStart ? " - cold start detected" : ""})`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] Health check failed: ${err.message}`);
      results.tests.push({
        name: "API Health Check",
        endpoint: healthUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 2. CORS Allowlist test with Web URL Origin
  {
    console.log(`2. Checking CORS allowlist with Origin: ${options.webUrl}...`);
    const healthUrl = `${options.apiBase}/health`;
    try {
      const res = await fetch(healthUrl, {
        method: "GET",
        headers: { Origin: options.webUrl },
      });
      const allowOrigin = res.headers.get("access-control-allow-origin");
      const normalizedExpected = options.webUrl.replace(/\/+$/, "");
      const normalizedActual = (allowOrigin ?? "").replace(/\/+$/, "");
      const passed = res.status === 200 && normalizedActual === normalizedExpected;
      results.tests.push({
        name: "CORS Allowlist Check",
        origin: options.webUrl,
        status: res.status,
        expectedAllowOrigin: options.webUrl,
        actualAllowOrigin: allowOrigin,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] Allow-Origin: ${allowOrigin}`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] CORS allowlist failed: ${err.message}`);
      results.tests.push({
        name: "CORS Allowlist Check",
        origin: options.webUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 3. CORS Preflight OPTIONS test
  {
    console.log(`3. Checking CORS Preflight OPTIONS...`);
    const healthUrl = `${options.apiBase}/health`;
    try {
      const res = await fetch(healthUrl, {
        method: "OPTIONS",
        headers: {
          Origin: options.webUrl,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
      });
      const allowOrigin = res.headers.get("access-control-allow-origin");
      const allowMethods = res.headers.get("access-control-allow-methods");
      const normalizedExpected = options.webUrl.replace(/\/+$/, "");
      const normalizedActual = (allowOrigin ?? "").replace(/\/+$/, "");
      const passed = (res.status === 204 || res.status === 200) && normalizedActual === normalizedExpected;
      results.tests.push({
        name: "CORS Preflight OPTIONS",
        status: res.status,
        allowOrigin,
        allowMethods,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status}, Allow-Methods: ${allowMethods}`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] CORS preflight failed: ${err.message}`);
      results.tests.push({
        name: "CORS Preflight OPTIONS",
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 4. CORS Rejection test for unauthorized origin
  {
    console.log(`4. Checking CORS rejection for unauthorized origin...`);
    const healthUrl = `${options.apiBase}/health`;
    const unauthorizedOrigin = "https://unauthorized-attacker.example.com";
    try {
      const res = await fetch(healthUrl, {
        method: "GET",
        headers: { Origin: unauthorizedOrigin },
      });
      const allowOrigin = res.headers.get("access-control-allow-origin");
      const passed = allowOrigin === null || allowOrigin !== unauthorizedOrigin;
      results.tests.push({
        name: "CORS Unauthorized Origin Rejection",
        origin: unauthorizedOrigin,
        actualAllowOrigin: allowOrigin,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] Allow-Origin returned: ${allowOrigin ?? "None (Rejected as expected)"}`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] CORS rejection check error: ${err.message}`);
      results.tests.push({
        name: "CORS Unauthorized Origin Rejection",
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 5. Backend Database / Lessons API Check
  {
    console.log(`5. Checking Backend MongoDB Atlas connectivity via Lessons API...`);
    const lessonsUrl = `${options.apiBase}/lessons`;
    try {
      const res = await fetch(lessonsUrl, { method: "GET" });
      const json = await res.json().catch(() => null);
      const isArrayOrData = Array.isArray(json) || (json && typeof json === "object");
      const passed = res.status === 200 && isArrayOrData;
      results.tests.push({
        name: "Database Connectivity (Lessons API)",
        endpoint: lessonsUrl,
        status: res.status,
        itemCount: Array.isArray(json) ? json.length : json?.data?.length ?? 0,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status}, MongoDB query returned successfully`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] Lessons API check failed: ${err.message}`);
      results.tests.push({
        name: "Database Connectivity (Lessons API)",
        endpoint: lessonsUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 6. Frontend Vercel Web Root Check
  {
    console.log(`6. Checking Frontend Web Root (${options.webUrl})...`);
    try {
      const res = await fetch(options.webUrl, { method: "GET" });
      const html = await res.text();
      const passed = res.status === 200 && (html.includes("<html") || html.includes("<!DOCTYPE html>"));
      results.tests.push({
        name: "Frontend Web Root Check",
        url: options.webUrl,
        status: res.status,
        htmlLength: html.length,
        hasHtmlTag: html.includes("<html"),
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status}, HTML length: ${html.length} chars`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] Frontend Web Root check failed: ${err.message}`);
      results.tests.push({
        name: "Frontend Web Root Check",
        url: options.webUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 7. Frontend Sign-In Route Check
  {
    console.log(`7. Checking Frontend Sign-In Route (${options.webUrl}/sign-in)...`);
    const signInUrl = `${options.webUrl}/sign-in`;
    try {
      const res = await fetch(signInUrl, { method: "GET" });
      const html = await res.text();
      const passed = res.status === 200;
      results.tests.push({
        name: "Frontend Sign-In Route Check",
        url: signInUrl,
        status: res.status,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status}`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] Sign-In Route check failed: ${err.message}`);
      results.tests.push({
        name: "Frontend Sign-In Route Check",
        url: signInUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  // 8. Frontend Teacher Route Check
  {
    console.log(`8. Checking Frontend Teacher Route (${options.webUrl}/teacher)...`);
    const teacherUrl = `${options.webUrl}/teacher`;
    try {
      const res = await fetch(teacherUrl, { method: "GET" });
      const html = await res.text();
      const passed = res.status === 200;
      results.tests.push({
        name: "Frontend Teacher Route Check",
        url: teacherUrl,
        status: res.status,
        passed,
      });
      console.log(`   [${passed ? "PASS" : "FAIL"}] HTTP ${res.status}`);
      if (!passed) allPassed = false;
    } catch (err) {
      console.error(`   [FAIL] Teacher Route check failed: ${err.message}`);
      results.tests.push({
        name: "Frontend Teacher Route Check",
        url: teacherUrl,
        error: err.message,
        passed: false,
      });
      allPassed = false;
    }
  }

  results.allPassed = allPassed;

  // Write evidence file
  const fullOutputPath = resolve(process.cwd(), options.outputPath);
  writeFileSync(fullOutputPath, JSON.stringify(results, null, 2), "utf-8");
  console.log(`\nEvidence written to: ${fullOutputPath}`);
  console.log(`Overall status: ${allPassed ? "ALL CHECKS PASSED (ĐẠT)" : "SOME CHECKS FAILED (CHƯA ĐẠT)"}`);

  process.exit(allPassed ? 0 : 1);
}

runProbe().catch((err) => {
  console.error("Probe error:", err);
  process.exit(1);
});
