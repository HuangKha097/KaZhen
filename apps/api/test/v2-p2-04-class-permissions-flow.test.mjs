import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

test('V2-P2-04 real Clerk/Atlas/Cloudinary API and Chrome class lifecycle', { timeout: 720000 }, async (t) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const child = spawn(process.execPath, ['.tools/v2-p204-runtime.mjs'], { cwd: root, stdio: 'inherit', windowsHide: true });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  assert.equal(exitCode, 0, 'Runtime/browser assertions must all pass');
  const evidence = JSON.parse(await readFile(new URL('../../../docs/validation/V2-P2-04-runtime-evidence.json', import.meta.url), 'utf8'));
  assert.equal(evidence.success, true);
  assert.equal(evidence.cleanup.databaseDropped, true);
  assert.equal(evidence.cleanup.browser.profileRemoved, true);
  assert.deepEqual(evidence.cleanup.errors, []);
});
