import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";

async function main() {
  console.log("Starting API process for CORS validation...");
  const child = spawn(
    process.execPath,
    ["apps/api/dist/main.js"],
    {
      env: {
        ...process.env,
        PORT: "3001",
        ALLOWED_ORIGINS: "http://localhost:3000,http://preview.example.com",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  child.stdout.on("data", (d) => process.stdout.write(`[API stdout] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[API stderr] ${d}`));

  let ready = false;
  for (let i = 0; i < 30; i++) {
    await setTimeout(300);
    try {
      const res = await fetch("http://127.0.0.1:3001/api/v1/health");
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // waiting
    }
  }

  if (!ready) {
    child.kill();
    throw new Error("API failed to become ready on port 3001");
  }

  console.log("API is ready. Running CORS probe test cases...");

  const results = [];

  // Test 1: Allowed origin 1
  {
    const res = await fetch("http://127.0.0.1:3001/api/v1/health", {
      headers: { Origin: "http://localhost:3000" },
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const passed = allowOrigin === "http://localhost:3000";
    results.push({
      test: "Allowed origin (http://localhost:3000)",
      origin: "http://localhost:3000",
      expectedAllowOrigin: "http://localhost:3000",
      actualAllowOrigin: allowOrigin,
      status: res.status,
      passed,
    });
  }

  // Test 2: Allowed origin 2
  {
    const res = await fetch("http://127.0.0.1:3001/api/v1/health", {
      headers: { Origin: "http://preview.example.com" },
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const passed = allowOrigin === "http://preview.example.com";
    results.push({
      test: "Allowed origin (http://preview.example.com)",
      origin: "http://preview.example.com",
      expectedAllowOrigin: "http://preview.example.com",
      actualAllowOrigin: allowOrigin,
      status: res.status,
      passed,
    });
  }

  // Test 3: Disallowed origin
  {
    const res = await fetch("http://127.0.0.1:3001/api/v1/health", {
      headers: { Origin: "http://malicious-domain.com" },
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const passed = allowOrigin === null || allowOrigin === undefined;
    results.push({
      test: "Disallowed origin (http://malicious-domain.com)",
      origin: "http://malicious-domain.com",
      expectedAllowOrigin: null,
      actualAllowOrigin: allowOrigin,
      status: res.status,
      passed,
    });
  }

  // Test 4: No origin (server-to-server / curl)
  {
    const res = await fetch("http://127.0.0.1:3001/api/v1/health");
    const body = await res.json();
    const passed = res.status === 200 && body.status === "ok";
    results.push({
      test: "No origin (direct curl / probe)",
      origin: null,
      status: res.status,
      body,
      passed,
    });
  }

  // Test 5: Preflight OPTIONS request
  {
    const res = await fetch("http://127.0.0.1:3001/api/v1/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization,Content-Type",
      },
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const allowMethods = res.headers.get("access-control-allow-methods");
    const allowHeaders = res.headers.get("access-control-allow-headers");
    const passed =
      allowOrigin === "http://localhost:3000" &&
      (allowMethods?.includes("POST") ?? false);
    results.push({
      test: "Preflight OPTIONS request",
      origin: "http://localhost:3000",
      status: res.status,
      allowOrigin,
      allowMethods,
      allowHeaders,
      passed,
    });
  }

  console.log("Shutting down API process...");
  child.kill();
  await setTimeout(500);

  console.log("\n--- CORS PROBE RESULTS ---");
  console.log(JSON.stringify(results, null, 2));

  const allPassed = results.every((r) => r.passed);
  if (!allPassed) {
    console.error("Some CORS test cases failed!");
    process.exit(1);
  }
  console.log("All CORS test cases passed successfully!");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
