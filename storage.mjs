import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, scrypt as rawScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { initialArchive } from './seed.mjs';
const scrypt = promisify(rawScrypt);
export const dataDir=path.resolve(process.env.HIRO_DATA_DIR || 'data');
export async function readJSON(file,fallback){
 try{return JSON.parse(await readFile(path.join(dataDir,file),'utf8'))}catch(e){if(e.code==='ENOENT')return structuredClone(fallback);throw e}
}
export async function writeJSON(file,data){
 await mkdir(dataDir,{recursive:true,mode:0o700});
 const target=path.join(dataDir,file), temp=target+'.'+randomBytes(6).toString('hex')+'.tmp';
 await writeFile(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});
 await rename(temp,target);
}

export const getArchive=()=>readJSON('archive.json',initialArchive);
export function validUsername(username){return typeof username==='string' && /^[a-zA-Z0-9_.-]{2,40}$/.test(username)}
export async function hashPassword(password,salt=randomBytes(16).toString('hex')){
 const hash=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return {salt,hash:hash.toString('hex')};
}
export async function verifyPassword(password,record){
 const {hash}=await hashPassword(password,record.salt);
 const a=Buffer.from(hash,'hex'),b=Buffer.from(record.hash,'hex');
 return a.length===b.length&&timingSafeEqual(a,b);
}
