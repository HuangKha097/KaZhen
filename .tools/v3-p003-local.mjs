import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const port=Number(process.env.V3_SPIKE_PORT||43103),root=path.resolve('tmp/V3-P0-03-local');fs.mkdirSync(root,{recursive:true});
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'");
  if(req.headers.host!==`127.0.0.1:${port}`&&req.headers.host!==`localhost:${port}`){res.writeHead(403).end();return}
  const routes={'/':'index.html','/recorder.js':'recorder.js'};
  if(req.method==='GET'&&routes[req.url]){res.setHeader('Content-Type',req.url==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join('.tools/v3-p003-browser',routes[req.url])));return}
  if(req.method==='POST'&&['/capture','/report'].includes(req.url)){
    if(req.headers.origin!==`http://${req.headers.host}`){res.writeHead(403).end();return}
    const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>5*1024*1024){res.writeHead(413).end();return}chunks.push(chunk)}const body=Buffer.concat(chunks);
    if(req.url==='/capture'){const mime=req.headers['content-type']||'';const ext=mime.startsWith('audio/mp4')?'mp4':mime.startsWith('audio/webm')?'webm':null;if(!ext||!bytes){res.writeHead(415).end();return}if(fs.readdirSync(root).filter(f=>/^capture-/.test(f)).length>=10){res.writeHead(409).end();return}const name=`capture-${Date.now()}.${ext}`;fs.writeFileSync(path.join(root,name),body);res.setHeader('Content-Type','application/json');res.end(JSON.stringify({file:name,mime,bytes,sha256:crypto.createHash('sha256').update(body).digest('hex')}));return}
    try{const input=JSON.parse(body.toString());if(input.ticket!=='V3-P0-03'||!Array.isArray(input.events))throw new Error();fs.writeFileSync(path.join(root,'browser-report.json'),JSON.stringify(input,null,2));res.end('{}')}catch{res.writeHead(400).end()}return
  }res.writeHead(404).end();
});
server.listen(port,'127.0.0.1',()=>console.log(`V3-P0-03 local spike http://127.0.0.1:${port}; no HTTPS / no production API.`));
