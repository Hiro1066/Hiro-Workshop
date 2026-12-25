const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const state={user:null,archive:null,view:'home',category:null,search:'',section:'all',list:false,favourites:new Set(),modal:null};
const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
const svg=icon=>{const el=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+icon);el.append(use);return el};
const button=(cls,text,action)=>{const el=node('button',cls,text);el.type='button';el.addEventListener('click',action);return el};
const filePreview=location.protocol==='file:';
const music=$('background-audio'),cue=new Audio('./folder-open.wav');
music.loop=true;music.volume=0;
cue.preload='auto';cue.volume=.40;
const sound={enabled:!filePreview,phase:'before',musicAvailable:false,audioBeforeLogin:false,fade:0,starting:false};
function updateSound(){
 const toggle=$('sound-toggle');
 toggle.setAttribute('aria-pressed',String(sound.enabled));
 toggle.setAttribute('aria-label',sound.enabled?'Mute sound':'Enable sound');
 toggle.replaceChildren(svg(sound.enabled?'speaker-on':'speaker-off'),node('span','',sound.enabled?'Sound on':'Sound off'));
}
function beginMusic(){
 if(!sound.enabled||sound.phase!=='finished'||!sound.musicAvailable||!(sound.audioBeforeLogin||state.user)||sound.starting||!music.paused)return;
 if(!music.getAttribute('src'))return;
 music.volume=0;sound.starting=true;
 const sequence=++sound.fade;
 music.play().then(()=>{
  sound.starting=false;
  if(!sound.enabled||sequence!==sound.fade){music.pause();return}
  const start=performance.now(),duration=reduced?0:1500;
  const animate=now=>{
   if(!sound.enabled||sequence!==sound.fade)return;
   const fraction=duration?Math.min(1,(now-start)/duration):1;
   music.volume=.22*(fraction*fraction*(3-2*fraction));
   if(fraction<1)requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
 }).catch(()=>{sound.starting=false;$('sound-toggle').title='Click anywhere to resume music'});
}
function finishCue(){sound.phase='finished';beginMusic()}
function folderSound(){
 if(!sound.enabled){sound.phase='finished';return}
 if(sound.phase==='playing'||sound.phase==='finished')return;
 sound.phase='playing';
 try{cue.currentTime=0;cue.play().catch(err=>{if(sound.phase==='playing'){if(err?.name==='NotAllowedError')sound.phase='pending';else finishCue()}})}catch{finishCue()}
}
cue.addEventListener('ended',finishCue);
cue.addEventListener('error',()=>{if(sound.phase!=='before')finishCue()});
function enableSound(){
 sound.enabled=true;updateSound();
 if(sound.phase==='pending')folderSound();else beginMusic();
}
function stopSound(){
 sound.enabled=false;sound.fade++;music.pause();cue.pause();
 if(sound.phase!=='before')sound.phase='finished';
 updateSound();
}
function unlockOnGesture(event){
 if(filePreview||!sound.enabled||event.target?.closest?.('#sound-toggle'))return;
 if(sound.phase==='pending')folderSound();else if(sound.phase==='finished')beginMusic();
}
document.addEventListener('pointerdown',unlockOnGesture,{passive:true});
document.addEventListener('keydown',unlockOnGesture);
$('sound-toggle').onclick=()=>{if(filePreview)return;if(sound.enabled)stopSound();else enableSound()};
music.addEventListener('error',()=>{if(sound.musicAvailable){music.pause();$('sound-toggle').title='Audio playback failed; click sound to retry'}});
updateSound();

let session=null,library=null,audioUrl=null,dirty=false;
async function asset(file){
 const res=await fetch(new URL('./'+file,document.baseURI),{cache:'no-store'});
 if(!res.ok)throw Error('Missing '+file+'. Check the GitHub upload.');
 return new Uint8Array(await res.arrayBuffer());
}
async function loadAudio(user){
 try{
  const bytes=await Vault.open(user.key,await asset('music.bin'),'music');
  if(session!==user)return;
  audioUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/webm; codecs=opus'}));
  music.src=audioUrl;sound.musicAvailable=true;beginMusic();
 }catch{if(session===user)$('sound-toggle').title='Could not load music.bin'}
}
async function api(path,data){
 if(path==='login'){
  if(!crypto.subtle)throw Error('Use the HTTPS address for this site.');
  const accounts=JSON.parse(new TextDecoder().decode(await asset('keys.json')));
  let user;
  try{user=await Vault.unlock(accounts,data.username,data.password.trim())}catch{throw Error('Incorrect username or password.')}
  const encrypted=await asset('archive.bin');
  library=JSON.parse(new TextDecoder().decode(await Vault.open(user.key,encrypted,'archive')));
  session=user;loadAudio(user);return user;
 }
 if(!session)throw Error('Please sign in.');
 if(path==='archive')return library;
 if(path==='logout'){
  session=null;library=null;sound.musicAvailable=false;dirty=false;
  if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;
  $('modal-fields').replaceChildren();state.modal=null;$('archive-title').textContent='';$('archive-subtitle').textContent='';
  return;
 }
 if(session.role!=='admin')throw Error('Only Hiro can edit this copy.');
 const [group,operation]=path.split('/'),rows=library[group];
 const i=rows.findIndex(x=>x.id===data.id);
 if(operation==='delete'){
  if(group==='categories'&&library.resources.some(r=>r.category===data.id))throw Error('Move the resources first.');
  if(i>=0)rows.splice(i,1);
 }else{
  if(!(data.title||data.name||'').trim())throw Error('Enter a name.');
  if(data.url&&!/^https?:\/\//i.test(data.url))throw Error('Use an http or https URL.');
  if(group==='resources'&&data.type!=='note'&&!data.url)throw Error('Enter a website URL.');
  if(i<0)rows.push({...data,id:crypto.randomUUID()});else rows[i]={...rows[i],...data};
 }
 dirty=true;$('export-archive').textContent='Download changes';
 $('change-help').hidden=false;
}
$('export-archive').onclick=async()=>{
 if(session?.role!=='admin')return;
 const result=await Vault.seal(session.key,new TextEncoder().encode(JSON.stringify(library)),'archive');
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([result],{type:'application/octet-stream'}));link.download='archive.bin';link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 dirty=false;$('export-archive').textContent='Download archive';
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function showLogin(message=''){
 $('change-help').hidden=true;$('export-archive').textContent='Download archive';
 music.pause();music.removeAttribute('src');music.load();$('edit-dialog').close();$('password').type='password';$('show-password').textContent='SHOW';
 $('archive-screen').hidden=true;$('archive-body').replaceChildren();$('login-screen').hidden=false;$('login-error').textContent=message;$('password').value='';$('connection-label').textContent='WORKSHOP ONLINE';$('connection-state').textContent='READY';$('auth-status').textContent='AWAITING CREDENTIALS';
}
async function enter(user){
 state.user=user;state.archive=await api('archive');state.view='home';state.search='';state.category=null;state.section='all';$('search').value='';
 try{state.favourites=new Set(JSON.parse(localStorage.getItem('hiro:favourites:'+user.username)||'[]'))}catch{state.favourites=new Set()}
 $('profile-name').textContent=user.username;$('profile-role').textContent=user.role;$('avatar').textContent=user.username.slice(0,1).toUpperCase();$('login-screen').hidden=true;$('archive-screen').hidden=false;$('connection-label').textContent='ACCESS GRANTED';render();beginMusic();
}
async function intro(){
 const progress=$('progress'),number=$('percent');let n=0;
 const tick=setInterval(()=>{n=Math.min(88,n+8+Math.random()*10);progress.style.width=Math.round(n)+'%';number.textContent=Math.round(n)+'%'},90);
 await sleep(reduced?0:650);clearInterval(tick);progress.style.width='100%';number.textContent='100%';$('load-message').textContent='Workshop ready';
 showLogin();
 if(filePreview){
  $('login-error').textContent='Open your deployed workshop URL to sign in.';
  $('username').disabled=true;$('password').disabled=true;$('login-button').disabled=true;$('show-password').disabled=true;
  $('connection-label').textContent='PREVIEW MODE';$('connection-state').textContent='OFFLINE';$('auth-status').textContent='OPEN GITHUB PAGES';$('sound-toggle').disabled=true;
 }
 if(!reduced){await sleep(220);$('load-panel').classList.add('fade');await sleep(260);$('boot-folder').classList.add('visible');await sleep(450);$('boot-folder').classList.add('open');if(!filePreview)folderSound();await sleep(550);$('boot-folder').classList.add('dock');await sleep(680);}
 else if(!filePreview)folderSound();
 $('boot').classList.add('done');await sleep(reduced?0:450);$('boot').remove();
}
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();$('login-error').textContent='';$('login-button').disabled=true;$('auth-status').textContent='VERIFYING CREDENTIALS';
 try{const credentials={username:$('username').value,password:$('password').value};$('password').value='';const user=await api('login',credentials);$('auth-status').textContent='ACCESS GRANTED';await sleep(reduced?0:220);await enter(user);$('password').value='';$('username').value=''}
 catch(err){$('login-error').textContent=err.message;$('auth-status').textContent='ACCESS NOT GRANTED'}
 finally{$('login-button').disabled=false}
});
$('show-password').onclick=()=>{const isHidden=$('password').type==='password';$('password').type=isHidden?'text':'password';$('show-password').textContent=isHidden?'HIDE':'SHOW'};
$('logout').onclick=async()=>{try{if(dirty&&!confirm('Discard unpublished changes?'))return;await api('logout',{});state.user=null;state.archive=null;state.favourites.clear();if(!sound.audioBeforeLogin){music.pause();music.removeAttribute('src');music.load()}showLogin()}catch(e){alert(e.message)}};
function go(view,category=null){if(!state.user)return;state.view=view;state.category=category;state.search='';state.section='all';$('search').value='';render();if(!reduced)$('archive-body').animate([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:320,easing:'ease-out'});window.scrollTo({top:0,behavior:reduced?'auto':'smooth'})}
$('logo-button').onclick=()=>go('home');$('nav-home').onclick=()=>go('home');$('nav-favourites').onclick=()=>go('favourites');$('nav-directories').onclick=()=>go('directories');
$('search').addEventListener('input',()=>{state.search=$('search').value.trim().toLowerCase();render()});
$('view-toggle').onclick=()=>{state.list=!state.list;$('view-toggle').textContent=state.list?'Grid view':'List view';render()};
document.addEventListener('keydown',e=>{if(e.key==='/'&&state.user&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)&&!$('edit-dialog').open){e.preventDefault();$('search').focus()}});
function section(title,count){const el=node('div','section-title');el.append(node('h2','',title),node('span','',String(count)));return el}
function collectionIcon(c){
 const holder=node('span','card-icon');
 const id='topic-'+c.id;
 if($(id))holder.append(svg(id));else holder.textContent=c.icon;
 return holder;
}
function categoryCard(c,directory){
 const count=state.archive.resources.filter(r=>r.category===c.id).length;
 let external=null;try{const u=new URL(c.url);if(['http:','https:'].includes(u.protocol))external=u}catch{}
 const cls=directory?'directory-card':'collection-card';
 const el=external?node('a',cls+' external-card'):button(cls,'',()=>go('category',c.id));
 if(external){el.href=external.href;el.target='_blank';el.rel='noopener noreferrer';el.title=external.href}
 if(directory){
  const details=node('div');details.append(node('strong','',c.name),node('small','',external?external.hostname:count===1?'1 resource':count+' resources'));
  const folder=node('span','folder-emoji');folder.append(svg('folder-line'));el.append(folder,details,external?svg('external-link'):node('span','chevron','›'));
 }else{
  const details=node('div');details.append(node('h3','',c.name),node('p','',c.description));
  el.append(collectionIcon(c),external?svg('external-link'):node('span','card-count',count+' items'),details);
 }
 return el;
}
function empty(title,description){const el=node('div','empty-state');el.append(node('h3','',title),node('p','',description));return el}
function resourceCard(r){
 const el=node('article','resource-card'+(r.featured?' pick':'')),meta=node('div','resource-meta');
 const fav=button(state.favourites.has(r.id)?'saved':'','',()=>{if(state.favourites.has(r.id))state.favourites.delete(r.id);else state.favourites.add(r.id);try{localStorage.setItem('hiro:favourites:'+state.user.username,JSON.stringify([...state.favourites]))}catch{}render()});
 fav.append(svg('source-star'));fav.setAttribute('aria-label',state.favourites.has(r.id)?'Remove favourite':'Save favourite');
 const marker=node('span','source-marker'+(r.featured?' featured':''));
 marker.append(svg(r.warning?'warning-mark':r.featured?'goat-mark':'link-icon'),node('span','',r.warning?'Warning':r.featured?'GOAT status':r.type==='link'?'Link':r.type));
 if(r.featured)marker.title='Highly regarded by the pirate community, according to the supplied guide';if(r.warning)el.classList.add('warning-card');
 meta.append(marker,fav);el.append(meta,node('h3','',r.title));if(r.description)el.append(node('p','',r.description));
 const bottom=node('div','resource-bottom'),links=node('div','resource-links');
 function appendLink(url,alt=false){
  try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol))return;
   const a=node('a','resource-link'+(alt?' alt':''));
   a.append(svg('link-icon'),node('span','',u.hostname.replace(/^www\./,'')));a.href=u.href;a.title=u.href;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
  }catch{}
 }
 if(r.url)appendLink(r.url);
 for(const alt of Array.isArray(r.alternates)?r.alternates:[])appendLink(alt.url,true);
 if(links.childNodes.length)bottom.append(links);
 if(state.user.role==='admin')bottom.append(button('edit-resource','Edit',()=>edit('resource',r)));if(bottom.childNodes.length)el.append(bottom);return el;
}
function resources(parent,items,title='Resources'){
 if(!items.length){parent.append(section(title,0),empty('Nothing here yet',state.user.role==='admin'?'Add a resource to this collection.':'This collection has no saved resources yet.'));return}
 const groups=new Map();
 for(const item of items){const name=item.section||title;if(!groups.has(name))groups.set(name,[]);groups.get(name).push(item)}
 for(const [name,entries] of groups){
  const group=node('section','resource-group');group.append(section(name,entries.length));
  const grid=node('div','resource-grid'+(state.list?' list-view':''));for(const r of entries)grid.append(resourceCard(r));group.append(grid);parent.append(group);
 }
}
function guideNotice(unsafe=false){
 const line=node('div','legend');
 line.append(svg(unsafe?'warning-mark':'goat-mark'),node('strong','',unsafe?'Warning':'GOAT status'),node('span','',unsafe?'Avoid the listed domains.':'Highly regarded by the pirate community.'));
 return line;
}
function guideResources(parent,allItems,items,unsafe=false){
 const sections=[...new Set(allItems.map(r=>(r.section||'Other').split(' / ')[0]))];
 const filters=node('div','section-filters');
 for(const name of ['All',...sections]){
  const value=name==='All'?'all':name;
  const b=button('section-filter'+(state.section===value?' active':''),name,()=>{state.section=value;render()});
  b.setAttribute('aria-pressed',String(state.section===value));filters.append(b);
 }
 parent.append(guideNotice(unsafe),filters);
 resources(parent,items.filter(r=>state.section==='all'||(r.section||'Other').split(' / ')[0]===state.section));
}
function render(){
 if(!state.user||!state.archive)return;
 const root=$('archive-body'),isAdmin=state.user.role==='admin',query=state.search,all=state.archive.categories,rs=state.archive.resources;
 const matches=(...args)=>args.join(' ').toLowerCase().includes(query),filteredCategories=all.filter(c=>matches(c.name,c.description,c.url)),filteredResources=rs.filter(r=>matches(r.title,r.description,r.url,r.section,...(r.alternates||[]).map(a=>a.url)));
 $('export-archive').hidden=!isAdmin;root.replaceChildren();root.dataset.layout=state.list?'list':'grid';$('add-category').hidden=!isAdmin||state.view==='category';$('add-resource').hidden=!isAdmin;
 ['home','favourites','directories'].forEach(v=>$('nav-'+v).classList.toggle('active',state.view===v));
 const title=$('archive-title'),sub=$('archive-subtitle'),crumb=$('breadcrumb');
 if(state.view==='category'){
  const c=all.find(x=>x.id===state.category);if(!c){go('home');return}
  title.textContent=c.name;sub.textContent=c.description||'Saved resources';crumb.textContent=c.group==='directories'?'DIRECTORIES / FOLDER':'COLLECTIONS / FOLDER';
  const controls=node('div','category-tools');controls.append(button('subtle-button','‹ All folders',()=>go(c.group==='directories'?'directories':'home')));if(isAdmin)controls.append(button('subtle-button','Edit folder',()=>edit('category',c)));root.append(controls);if(c.guide||c.id==='anime')guideResources(root,rs.filter(r=>r.category===c.id),filteredResources.filter(r=>r.category===c.id),c.id==='unsafe-sites');else resources(root,filteredResources.filter(r=>r.category===c.id));return;
 }
 if(state.view==='favourites'){title.textContent='Favourites';sub.textContent='Your bookmarked resources.';crumb.textContent='YOUR ARCHIVE';resources(root,filteredResources.filter(r=>state.favourites.has(r.id)),'Saved resources');return}
 title.textContent=state.view==='directories'?'Directories':"Hiro's Workshop.";sub.textContent=state.view==='directories'?all.filter(c=>c.group==='directories').length+' directories':rs.length.toLocaleString()+' entries across '+all.filter(c=>c.group==='categories').length+' collections';crumb.textContent='YOUR ARCHIVE';
 if(state.view!=='directories'){
  const cats=filteredCategories.filter(c=>c.group==='categories');root.append(section('Collections',cats.length));if(cats.length){const grid=node('div','collection-grid'+(state.list?' list-view':''));for(const c of cats)grid.append(categoryCard(c,false));root.append(grid)}else if(!query)root.append(empty('No collections','Create a new folder to begin.'));
 }
 const dirs=filteredCategories.filter(c=>c.group==='directories');root.append(section('Directories',dirs.length));const grid=node('div','directory-grid'+(state.list?' list-view':''));for(const d of dirs)grid.append(categoryCard(d,true));root.append(grid);
 if(query&&filteredResources.length)resources(root,filteredResources,'Matching resources');
 if(query&&!filteredCategories.length&&!filteredResources.length)root.append(empty('No matches','Try a different search.'));
}
function input(field,label,value='',options=null){
 const wrapper=node('div','modal-field'),l=node('label','',label);l.htmlFor='m-'+field;
 let control;
 if(options){control=node('select');for(const [val,text] of options){const o=node('option','',text);o.value=val;control.append(o)}}
 else if(field==='description')control=node('textarea');else control=node('input');
 control.id='m-'+field;control.name=field;control.value=value;wrapper.append(l,control);return wrapper;
}
function edit(type,item=null){
 state.modal={type,item};$('modal-title').textContent=item?(type==='category'?'Edit folder':'Edit resource'):(type==='category'?'New folder':'Add resource');$('modal-error').textContent='';$('delete-item').hidden=!item;
 const fields=$('modal-fields');fields.replaceChildren();
 if(type==='category')fields.append(input('name','Name',item?.name||''),input('icon','Icon / emoji',item?.icon||'📁'),input('description','Description',item?.description||''),input('url','Direct website URL (optional)',item?.url||''),input('group','Location',item?.group||(state.view==='directories'?'directories':'categories'),[['categories','Collections'],['directories','Directories']]));
 else fields.append(input('title','Title',item?.title||''),input('category','Folder',item?.category||state.category||state.archive.categories[0]?.id,state.archive.categories.map(c=>[c.id,c.name])),input('type','Type',item?.type||'link',[['link','Website link'],['video','Video link'],['image','Image link'],['note','Note']]),input('url','Web URL (optional for notes)',item?.url||''),input('section','Section (optional)',item?.section||''),input('description','Description or note',item?.description||''));
 $('edit-dialog').showModal();
}
$('add-category').onclick=()=>edit('category');$('add-resource').onclick=()=>edit('resource');$('close-modal').onclick=()=>$('edit-dialog').close();
async function refresh(){state.archive=await api('archive');render()}
$('edit-form').addEventListener('submit',async e=>{e.preventDefault();const {type,item}=state.modal,data=Object.fromEntries(new FormData(e.target));if(item)data.id=item.id;
 try{await api(type==='category'?'categories':'resources',data);$('edit-dialog').close();await refresh()}catch(err){$('modal-error').textContent=err.message}
});
$('delete-item').onclick=async()=>{const {type,item}=state.modal;if(!item||!confirm('Delete this '+(type==='category'?'folder':'resource')+'?'))return;
 try{await api((type==='category'?'categories':'resources')+'/delete',{id:item.id});$('edit-dialog').close();await refresh()}catch(err){$('modal-error').textContent=err.message}
};
intro().catch(()=>{showLogin('Unable to initialize the workshop. Please refresh.');$('boot')?.remove()});
