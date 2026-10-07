import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import http from 'node:http';

// Use the caller's installed creator MCP entry instead of a user's npm cache.
const creatorEntry = process.argv[2];
if (!creatorEntry) throw new Error('Usage: node .tools/lottie-mcp-session.mjs PATH_TO_CREATOR_MCP_ENTRY');
const creatorRequire = createRequire(resolve(creatorEntry));
const { Client } = await import(pathToFileURL(creatorRequire.resolve('@modelcontextprotocol/sdk/client/index.js')).href);
const { StdioClientTransport } = await import(pathToFileURL(creatorRequire.resolve('@modelcontextprotocol/sdk/client/stdio.js')).href);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [resolve(creatorEntry)],
  stderr: 'inherit',
});
const client = new Client({ name: 'kazhen-animation-authoring', version: '1.0.0' });
await client.connect(transport);
const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'POST' || req.url !== '/tool') {
      res.writeHead(404).end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const result = input.name === '$list'
      ? await client.listTools()
      : await client.callTool({ name: input.name, arguments: input.arguments ?? {} }, undefined, { timeout: 60000 });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: error.message }));
  }
});
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: server.address().port })));
async function close() { server.close(); await client.close(); process.exit(0); }
process.on('SIGINT', close);
process.on('SIGTERM', close);
