import http from 'node:http';
import fs from 'node:fs/promises';
const server = http.createServer(async (req,res) => {
  const match = /^\/(streak|xp|star)\.png$/.exec(req.url);
  res.setHeader('Access-Control-Allow-Origin','https://creator.lottiefiles.com');
  if (!match) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type','image/png');
  res.end(await fs.readFile(`apps/web/public/images/icons/${match[1]}.png`));
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port})));
