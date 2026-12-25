'use strict';
const Vault=(()=>{
 const subtle=crypto.subtle,encode=s=>new TextEncoder().encode(s),random=n=>crypto.getRandomValues(new Uint8Array(n));
 const b64=bytes=>btoa(String.fromCharCode(...bytes)),un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 async function derive(name,password,salt){
  const root=await subtle.importKey('raw',encode(password),'PBKDF2',false,['deriveKey']);
  return subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:new Uint8Array([...salt,...encode(name)]),iterations:600000},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 async function seal(key,bytes,label){
  const iv=random(12),cipher=await subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(label)},key,bytes);
  const out=new Uint8Array(12+cipher.byteLength);out.set(iv);out.set(new Uint8Array(cipher),12);return out;
 }
 async function open(key,bytes,label){
  return subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:encode(label)},key,bytes.slice(12));
 }
 const keyFrom=bytes=>subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
 async function unlock(accounts,name,password){
  const slot=accounts.find(a=>a.user.toLowerCase()===name.trim().toLowerCase());
  if(!slot)throw Error('Unknown login');
  const key=await derive(slot.user,password,un64(slot.salt));
  return {key:await keyFrom(await open(key,un64(slot.box),slot.user)),username:slot.user,role:slot.user==='Hiro'?'admin':'viewer'};
 }
 async function make(names){
  const raw=random(32),accounts=[];
  for(const [user,password] of Object.entries(names)){
   const salt=random(16),key=await derive(user,password,salt);
   accounts.push({user,salt:b64(salt),box:b64(await seal(key,raw,user))});
  }
  return {accounts,key:await keyFrom(raw)};
 }
 return {make,unlock,seal,open};
})();
