import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID,randomInt} from 'node:crypto';
test('Hosted archive and role boundaries',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'workshop-')),port=randomInt(21000,45000),base='http://127.0.0.1:'+port,origin=base.replace('http:','https:');
 const secrets={HIRO_PASSWORD:randomUUID(),AJ_PASSWORD:randomUUID()};
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,...secrets,PORT:String(port),HIRO_DATA_DIR:dir}});
 t.after(async()=>{child.kill();await rm(dir,{recursive:true,force:true})});
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('start timeout')),8000);child.stdout.once('data',()=>{clearTimeout(timeout);resolve()});child.stderr.on('data',d=>console.error(String(d)))});
 const request=(path,auth={},data)=>fetch(base+path,{headers:{Origin:origin,'Content-Type':'application/json',...auth},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined});
 for(const path of ['/api/archive','/media/background.opus'])assert.equal((await request(path)).status,401);
 for(const path of ['/private/archive.json','/private/background.opus','/server.mjs','/users.json'])assert.equal((await request(path)).status,404);
 async function sign(username,password){
  const res=await request('/api/login',{}, {username,password});assert.equal(res.status,200);
  const cookie=res.headers.get('set-cookie');assert.match(cookie,/Secure/);assert.match(cookie,/HttpOnly/);
  return {Cookie:cookie.split(';')[0],'X-CSRF-Token':(await res.json()).csrf}
 }
 const admin=await sign('Hiro',secrets.HIRO_PASSWORD),viewer=await sign('Aj',secrets.AJ_PASSWORD);
 const archive=await (await request('/api/archive',viewer)).json();assert.equal(archive.resources.length,836);
 const item={category:'anime',type:'note',title:'Test'};
 assert.equal((await request('/api/resources',viewer,item)).status,403);
 assert.equal((await request('/api/resources',{Cookie:admin.Cookie},item)).status,403);
 assert.equal((await request('/api/resources',admin,item)).status,200);
 assert.equal((await (await request('/api/archive',viewer)).json()).resources.length,837);
 assert.equal((await request('/media/background.opus',{...admin,Range:'bytes=0-12'})).status,206);
 await request('/api/logout',admin,{});assert.equal((await request('/api/archive',admin)).status,401);
});
