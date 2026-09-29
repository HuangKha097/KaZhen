import dns from "node:dns/promises";
import tls from "node:tls";
import fs from "node:fs";

async function main() {
  console.log("Reading apps/api/.env...");
  const envContent = fs.readFileSync("apps/api/.env", "utf-8");
  const match = envContent.match(/MONGODB_URI=(.+)/);
  if (!match) {
    throw new Error("MONGODB_URI not found in apps/api/.env");
  }

  const rawUri = match[1].trim();
  // Parse without exposing password
  const urlObj = new URL(rawUri);
  const host = urlObj.host; // e.g. cluster0.rjhupcl.mongodb.net
  console.log(`Cluster host extracted: ${host}`);

  // 1. Resolve SRV record
  console.log(`Resolving SRV records for _mongodb._tcp.${host}...`);
  const srvRecords = await dns.resolveSrv(`_mongodb._tcp.${host}`);
  console.log(`Found ${srvRecords.length} replica set members:`);
  for (const s of srvRecords) {
    console.log(` - ${s.name}:${s.port} (priority: ${s.priority}, weight: ${s.weight})`);
  }

  // 2. Resolve TXT record (replicaSet name)
  console.log(`Resolving TXT records for ${host}...`);
  try {
    const txtRecords = await dns.resolveTxt(host);
    console.log(`TXT records: ${JSON.stringify(txtRecords)}`);
  } catch (err) {
    console.log(`No TXT records found or error: ${err.message}`);
  }

  // 3. Test TLS connection to each replica set member on port 27017
  console.log("\nTesting TLS connection to primary/replica members...");
  for (const s of srvRecords) {
    await new Promise((resolve, reject) => {
      const socket = tls.connect(
        {
          host: s.name,
          port: s.port,
          servername: s.name,
          rejectUnauthorized: true,
          timeout: 5000,
        },
        () => {
          const cert = socket.getPeerCertificate();
          console.log(`✓ TLS connected to ${s.name}:${s.port}`);
          console.log(`  Subject: ${cert.subject?.CN}`);
          console.log(`  Issuer: ${cert.issuer?.O} (${cert.issuer?.CN})`);
          console.log(`  Valid to: ${cert.valid_to}`);
          socket.end();
          resolve();
        }
      );

      socket.on("timeout", () => {
        socket.destroy();
        reject(new Error(`Connection to ${s.name}:${s.port} timed out`));
      });

      socket.on("error", (err) => {
        reject(new Error(`Connection error to ${s.name}:${s.port}: ${err.message}`));
      });
    });
  }

  console.log("\nAll MongoDB Atlas cluster members are reachable via TLS from this machine!");
}

main().catch((err) => {
  console.error("Atlas probe failed:", err.message);
  process.exit(1);
});
