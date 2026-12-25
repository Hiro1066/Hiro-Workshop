import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { randomBytes,createHash,timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hashPassword,getArchive,writeJSON,verifyPassword,validUsername,dataDir } from './storage.mjs';
const port=Number(process.env.PORT||10000),host='0.0.0.0',secure=true;
const accounts=[];
for(const [username,role,key] of [['Hiro','admin','HIRO_PASSWORD'],['Aj','viewer','AJ_PASSWORD']]){
 const password=process.env[key];
 if(!password||password.trim().length<16||password.length>256||process.env.HIRO_PASSWORD===process.env.AJ_PASSWORD)
  throw Error('Set distinct HIRO_PASSWORD and AJ_PASSWORD secrets of 16–256 characters.');
 accounts.push({username,role,revision:crypto.randomUUID(),...await hashPassword(password)});
}
const getUsers=async()=>accounts;
const sessions=new Map(), attempts=new Map(),ttl=1000*60*60*8;
const digest=x=>createHash('sha256').update(x).digest('hex');
const assets=new Map([['/','index.html'],['/app.js','app.js'],['/style.css','style.css'],['/favicon.svg','favicon.svg'],['/folder-open.wav','folder-open.wav']]);
const mime={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',wav:'audio/wav'};
const fake={salt:'e23f28d06d269627750a669383f3e873',hash:'0'.repeat(128)};
function reply(res,status,payload){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload))}
function cookie(token,maxAge){return 'hiro_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+maxAge+(secure?'; Secure':'')}
function tokenOf(req){return (req.headers.cookie||'').match(/(?:^|;\s*)hiro_session=([a-f0-9]{64})(?:;|$)/)?.[1]}
async function identity(req){const token=tokenOf(req);if(!token)return null;const session=sessions.get(digest(token));if(!session||session.expires<Date.now())return null;
 const user=(await getUsers()).find(u=>u.username===session.username&&u.revision===session.revision);
 return user?{username:user.username,role:user.role,csrf:session.csrf}:null;
}
async function body(req){let data='';for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>64*1024)throw Object.assign(Error('Request too large'),{status:413})}
 try{return JSON.parse(data||'{}')}catch{throw Object.assign(Error('Invalid JSON'),{status:400})}}
function sameOrigin(req){const actual=req.headers.origin,expected=(secure?'https:':'http:')+'//'+req.headers.host;return typeof actual==='string'&&actual===expected}
const backgroundPath=new URL('./private/background.opus',import.meta.url);
async function mediaAvailable(){try{return (await stat(backgroundPath)).isFile()}catch{return false}}
async function streamBackground(req,res){
 if(!await identity(req))return reply(res,401,{error:'Sign in required'});
 let info;try{info=await stat(backgroundPath)}catch{return reply(res,404,{error:'Background audio unavailable'})}
 const size=info.size,headers={'Content-Type':'audio/ogg; codecs=opus','Accept-Ranges':'bytes','Cache-Control':'private, no-store'};
 const range=req.headers.range;
 let start=0,end=size-1,status=200;
 if(range){
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  if(match[1]){start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),size-1):size-1}
  else {start=Math.max(0,size-Number(match[2]));end=size-1}
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
 }
 headers['Content-Length']=end-start+1;res.writeHead(status,headers);
 if(req.method==='HEAD')return res.end();
 const stream=createReadStream(backgroundPath,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
function clean(value,max=200){return typeof value==='string'?value.trim().slice(0,max):''}
function safeURL(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}}
let queue=Promise.resolve();
function mutate(fn){const job=queue.then(async()=>{const data=await getArchive();const result=fn(data);await writeJSON('archive.json',data);return result});queue=job.catch(()=>{});return job}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
 if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
 try{
 const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method;
 if(p==='/api/health'&&method==='GET')return reply(res,200,{service:'hiro-workshop',ready:true,audioBeforeLogin:false,musicAvailable:await mediaAvailable()});
 if(p==='/media/background.opus'&&['GET','HEAD'].includes(method))return await streamBackground(req,res);
 if(method==='GET'&&assets.has(p)){const file=assets.get(p);const content=await readFile(new URL('./public/'+file,import.meta.url));res.writeHead(200,{'Content-Type':mime[file.split('.').pop()],'Cache-Control':'no-cache'});return res.end(content)}
 if(!p.startsWith('/api/'))return reply(res,404,{error:'Not found'});
 if(method!=='GET'&&(!sameOrigin(req)||!(req.headers['content-type']||'').startsWith('application/json')))return reply(res,403,{error:'Invalid request origin or type'});
 if(p==='/api/login'&&method==='POST'){
  const address=req.socket.remoteAddress||'unknown',now=Date.now();let rate=attempts.get(address);
  if(!rate||now-rate.start>15*60*1000){rate={start:now,count:0};attempts.set(address,rate)}
  if(rate.count>=10)return reply(res,429,{error:'Too many attempts. Try again in 15 minutes.'});
  rate.count++;
  const data=await body(req),username=clean(data.username,40),password=typeof data.password==='string'&&data.password.length<=256?data.password:'';
  const user=validUsername(username)?(await getUsers()).find(u=>u.username.toLowerCase()===username.toLowerCase()):null;
  const ok=await verifyPassword(password,user||fake);
  if(!user||!ok)return reply(res,401,{error:'Incorrect username or password.'});
  rate.count=Math.max(0,rate.count-1);const old=tokenOf(req);if(old)sessions.delete(digest(old));
  const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');
  sessions.set(digest(token),{username:user.username,revision:user.revision,expires:now+ttl,csrf});
  res.setHeader('Set-Cookie',cookie(token,ttl/1000));
  return reply(res,200,{username:user.username,role:user.role,csrf});
 }
 const user=await identity(req);
 if(!user)return reply(res,401,{error:'Sign in required'});
 if(p==='/api/session'&&method==='GET')return reply(res,200,user);
 if(p==='/api/archive'&&method==='GET')return reply(res,200,await getArchive());
 if(method!=='GET'){
  if(req.headers['x-csrf-token']!==user.csrf)return reply(res,403,{error:'Invalid session token'});
  if(p==='/api/logout'&&method==='POST'){sessions.delete(digest(tokenOf(req)));res.setHeader('Set-Cookie',cookie('',0));return reply(res,200,{ok:true})}
  if(user.role!=='admin')return reply(res,403,{error:'Administrator access required'});
  if(p==='/api/resources'&&method==='POST'){
   const d=await body(req),item={id:clean(d.id,80)||crypto.randomUUID(),category:clean(d.category,80),title:clean(d.title,160),type:clean(d.type,20),url:safeURL(clean(d.url,2000)),description:clean(d.description,3000),section:clean(d.section,100),updatedAt:new Date().toISOString()};
   if(!item.title||!['link','video','image','note'].includes(item.type)||item.type!=='note'&&!item.url)return reply(res,400,{error:'Provide a title, type and valid web URL (except notes).'});
   const result=await mutate(a=>{if(!a.categories.some(c=>c.id===item.category))throw Object.assign(Error('Category not found'),{status:400});const i=a.resources.findIndex(r=>r.id===item.id);if(i<0)a.resources.push(item);else a.resources[i]={...a.resources[i],...item};return item});
   return reply(res,200,result)
  }
  if(p==='/api/resources/delete'&&method==='POST'){const d=await body(req);await mutate(a=>{a.resources=a.resources.filter(r=>r.id!==d.id)});return reply(res,200,{ok:true})}
  if(p==='/api/categories'&&method==='POST'){
   const d=await body(req),name=clean(d.name,80),description=clean(d.description,180),icon=clean(d.icon,12)||'📁',group=d.group==='directories'?'directories':'categories';
   if(!name)return reply(res,400,{error:'Category name is required'});
   const item={id:clean(d.id,80)||crypto.randomUUID(),name,description,icon,group,url:safeURL(clean(d.url,2000))};
   await mutate(a=>{const i=a.categories.findIndex(c=>c.id===item.id);if(i<0)a.categories.push(item);else a.categories[i]={...a.categories[i],...item}});
   return reply(res,200,item)
  }
  if(p==='/api/categories/delete'&&method==='POST'){const d=await body(req);await mutate(a=>{if(a.resources.some(r=>r.category===d.id))throw Object.assign(Error('Remove or move the resources first.'),{status:400});a.categories=a.categories.filter(c=>c.id!==d.id)});return reply(res,200,{ok:true})}
 }
 return reply(res,404,{error:'Not found'});
 }catch(e){console.error(e.name);if(!res.headersSent)reply(res,e.status||500,{error:e.status?e.message:'Server error'});else res.end()}
});
setInterval(()=>{const now=Date.now();for(const [k,v] of sessions)if(v.expires<now)sessions.delete(k);for(const [k,v] of attempts)if(now-v.start>15*60*1000)attempts.delete(k)},60000).unref();
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(port,host,()=>console.log('Hiro\'s Workshop listening at http://'+host+':'+port));