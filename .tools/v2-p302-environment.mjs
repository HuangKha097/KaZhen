import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
process.loadEnvFile('apps/api/.env');
const require = createRequire(resolve('apps/api/package.json'));
const { createClerkClient } = require('@clerk/backend');
const html = await (await fetch('https://ka-zhen.vercel.app/sign-in')).text();
const key = html.match(/pk_test_[A-Za-z0-9]+/)?.[0];
const host = key ? Buffer.from(key.slice(8), 'base64').toString().replaceAll('$', '') : null;
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const list = await clerk.users.getUserList({ limit: 100 });
const evidence = { ticket: 'V2-P3-02', timestamp: new Date().toISOString(),
  previewClerkHost: host, localClerkMode: process.env.CLERK_SECRET_KEY?.startsWith('sk_test_') ? 'development' : 'other',
  clerkExistingUsers: list.totalCount, ownedQaUsersCreated: 0,
  localConfiguredDbName: process.env.MONGODB_DB_NAME ?? 'kazhen_dev',
  deploymentCredentialNames: Object.keys(process.env).filter(k => /VERCEL|RENDER/.test(k)),
  desktop: { os: 'Windows 11', version: '10.0.26100',
    chromeInstalled: '154.0.8037.93', edgeInstalled: '154.0.4258.53',
    device: 'Physical Windows workstation', network: '4G not verified' },
  physicalAndroid: 'NOT_AVAILABLE', physicalIPhone: 'NOT_AVAILABLE',
  previousBrowserMajorVersions: 'NOT_AVAILABLE',
};
writeFileSync('docs/validation/V2-P3-02-environment-evidence.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
