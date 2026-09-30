import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const exe = resolve('.tools/browser/node_modules/agent-browser/bin/agent-browser-win32-x64.exe');
function b(...args) {
  const argStr = args.map(a => `"${a.replace(/"/g, '`"')}"`).join(' ');
  const cmd = `& "${exe}" --session test_wrap ${argStr}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
    encoding: 'utf8',
    timeout: 25000,
  });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim();
}

console.log('1. Open result:', b('open', 'http://localhost:3000/'));
console.log('2. Eval title:', b('eval', 'document.title'));
console.log('3. Close result:', b('close'));
