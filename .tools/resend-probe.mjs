import fs from "node:fs";

async function main() {
  console.log("Reading apps/api/.env...");
  const envContent = fs.readFileSync("apps/api/.env", "utf-8");
  const match = envContent.match(/RESEND_API_KEY=(.+)/);
  if (!match) {
    throw new Error("RESEND_API_KEY not found");
  }

  const apiKey = match[1].trim();
  console.log(`Resend API key prefix: ${apiKey.substring(0, 7)}...`);

  // Call Resend API endpoint GET /api-keys
  console.log("Calling Resend API endpoint GET https://api.resend.com/api-keys...");
  const res = await fetch("https://api.resend.com/api-keys", {
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  console.log(`HTTP status: ${res.status} ${res.statusText}`);
  if (res.ok) {
    const data = await res.json();
    console.log(`Resend API authentication succeeded! Keys count: ${data.data?.length ?? 0}`);
  } else {
    const errText = await res.text();
    console.log(`Resend API response: ${errText}`);
  }
}

main().catch((err) => {
  console.error("Resend probe failed:", err.message);
  process.exit(1);
});
