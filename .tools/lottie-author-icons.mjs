import fs from 'node:fs/promises';
const name = process.argv[2];
const endpoint = process.argv[3];
if (!['xp', 'star', 'streak'].includes(name) || !endpoint) {
  throw new Error('Usage: node .tools/lottie-author-icons.mjs xp|star|streak MCP_HTTP_ENDPOINT');
}
const logPath = 'docs/validation/icon-motion-2026-10-05-mcp.jsonl';
async function call(name, args = {}) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, arguments: args }) });
  const result = await response.json();
  await fs.appendFile(logPath, JSON.stringify({ at: new Date().toISOString(), name, arguments: name === 'import_asset' ? { ...args, url: '[local icon PNG data URI]' } : args, result }) + '\n');
  if (!response.ok || result.isError) throw new Error(JSON.stringify(result));
  const output = result.content?.filter(c => c.type === 'text').map(c => c.text).join('\n');
  try { return JSON.parse(output); } catch { return output ?? result; }
}
const duration = {xp:0.7,star:1,streak:1}[name];
console.log('scene', JSON.stringify(await call('create_scene',{name:`KaZhen ${name}`,size:{width:256,height:256},framerate:30,duration})));
console.log('read', JSON.stringify(await call('read_scene')));
const data = await fs.readFile(`apps/web/public/images/icons/${name}.png`);
console.log('import', JSON.stringify(await call('import_asset',{asset_type:'IMAGE',url:`data:image/png;base64,${data.toString('base64')}`,name:`${name} artwork`,position:{x:128,y:128}})));
console.log('scene after import', JSON.stringify(await call('read_scene')));
