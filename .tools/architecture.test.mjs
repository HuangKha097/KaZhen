import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyze } from './architecture.mjs';

test('working-tree index resolves runtime imports and detects new, modified and removed source', () => {
  const probe = fileURLToPath(new URL('../apps/ai-service/architecture-drift-probe.mjs', import.meta.url));
  assert.equal(fs.existsSync(probe), false, 'probe must not overwrite existing work');
  const baseline = analyze();
  assert.equal(baseline.unresolved.length, 0);
  assert.deepEqual(baseline.crossAppImports, []);
  assert.ok(baseline.modules['api:billing'].tests.some(p => p.includes('billing-contract')));
  assert.ok(baseline.files['apps/api/src/app.module.ts'].imports.includes('apps/api/src/auth/auth.module.ts'));
  try {
    fs.writeFileSync(probe, "export { createAiServer } from './server.mjs';\n");
    const added = analyze();
    assert.notEqual(added.fingerprint, baseline.fingerprint);
    assert.deepEqual(added.files['apps/ai-service/architecture-drift-probe.mjs'].imports, ['apps/ai-service/server.mjs']);
    fs.appendFileSync(probe, '\n// uncommitted modification\n');
    assert.notEqual(analyze().fingerprint, added.fingerprint);
  } finally { fs.unlinkSync(probe); }
  assert.equal(analyze().fingerprint, baseline.fingerprint);
});
