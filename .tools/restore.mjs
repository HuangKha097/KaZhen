import { loadEnvironment, restoreBackup } from './backup-core.mjs';
loadEnvironment();
try {
  const [file, targetDatabase] = process.argv.slice(2);
  if (!file || !targetDatabase) throw new Error('Explicit artifact and isolated target required');
  const result = await restoreBackup({ uri: process.env.MONGODB_URI, file, targetDatabase,
    keyHex: process.env.BACKUP_ENCRYPTION_KEY, expectedChecksum: process.env.BACKUP_SHA256 });
  console.log(JSON.stringify(result, null, 2));
} catch {
  console.error('Restore failed. Verify artifact/checksum/key; target must be empty, isolated and explicitly enabled. No existing database is dropped.');
  process.exitCode = 1;
}
