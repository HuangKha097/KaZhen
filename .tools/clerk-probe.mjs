import fs from "node:fs";

async function main() {
  console.log("Reading apps/web/.env.local...");
  const envContent = fs.readFileSync("apps/web/.env.local", "utf-8");
  const match = envContent.match(/NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=(.+)/);
  if (!match) {
    throw new Error("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY not found in apps/web/.env.local");
  }

  const pk = match[1].trim();
  console.log(`Publishable key prefix: ${pk.substring(0, 10)}...`);

  // Decode the domain from pk_test_<base64>
  const parts = pk.split("_");
  const b64 = parts[2];
  const decoded = Buffer.from(b64, "base64").toString("utf-8");
  const domain = decoded.replace(/\$$/, "");
  console.log(`Clerk Frontend API domain: ${domain}`);

  // Ping Clerk JWKS endpoint
  const jwksUrl = `https://${domain}/.well-known/jwks.json`;
  console.log(`Fetching JWKS from ${jwksUrl}...`);
  const res = await fetch(jwksUrl);
  console.log(`HTTP status: ${res.status} ${res.statusText}`);
  if (res.ok) {
    const data = await res.json();
    console.log(`JWKS fetched successfully! Keys count: ${data.keys?.length ?? 0}`);
  } else {
    throw new Error(`Failed to fetch JWKS: ${res.status}`);
  }

  console.log("Clerk development instance is live and reachable!");
}

main().catch((err) => {
  console.error("Clerk probe failed:", err.message);
  process.exit(1);
});
