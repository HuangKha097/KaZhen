import { loadEnvironment, writeBackup } from './backup-core.mjs';
loadEnvironment();
try {
  const result = await writeBackup({ uri: process.env.MONGODB_URI,
    sourceDatabase: process.env.SOURCE_DB_NAME, keyHex: process.env.BACKUP_ENCRYPTION_KEY,
    directory: process.env.BACKUP_DIR || 'backups' });
  console.log(JSON.stringify(result, null, 2));
} catch {
  // Driver errors may contain credentials, query values or private records.
  console.error('Backup failed; do not treat this run as successful. Check source, key, network and snapshot/catalog availability.');
  process.exitCode = 1;
}
