import fs from "node:fs";

async function main() {
  console.log("Reading apps/api/.env...");
  const envContent = fs.readFileSync("apps/api/.env", "utf-8");
  const match = envContent.match(/CLOUDINARY_CLOUD_NAME=(.+)/);
  if (!match) {
    throw new Error("CLOUDINARY_CLOUD_NAME not found");
  }

  const cloudName = match[1].trim();
  console.log(`Cloudinary cloud name: ${cloudName}`);

  // Test reachability of Cloudinary CDN endpoint for this cloud name
  const url = `https://res.cloudinary.com/${cloudName}/image/upload/v1/sample.jpg`;
  console.log(`Testing reachability of Cloudinary CDN: ${url}...`);
  const res = await fetch(url, { method: "HEAD" });
  console.log(`HTTP status: ${res.status} ${res.statusText}`);
  if (res.status === 200 || res.status === 404) {
    // 200 means sample exists, 404 means cloud exists but sample.jpg doesn't exist yet, both prove the cloud name routes on Cloudinary CDN
    console.log(`Cloudinary CDN endpoint for ${cloudName} responded with HTTP ${res.status}!`);
  } else {
    console.log(`Cloudinary response: ${res.status}`);
  }
}

main().catch((err) => {
  console.error("Cloudinary probe failed:", err.message);
  process.exit(1);
});
