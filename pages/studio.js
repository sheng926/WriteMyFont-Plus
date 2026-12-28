(async function(){
'use strict';
const $id=id=>document.getElementById(id), params=new URLSearchParams(location.search);
const uid=params.get('user'), pid=params.get('project'), legacy='FontDrawerDB';
function request(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function open(name){
 const r=indexedDB.open(name);
 r.onupgradeneeded=()=>r.result.createObjectStore('FontData',{keyPath:'key'});
 return request(r)
}
const catalog=await open('WMF.Catalog.1');
const store=db=>db.transaction('FontData').objectStore('FontData');
const all=db=>request(store(db).getAll());
function write(db,rows){
 return new Promise((ok,no)=>{
  const tx=db.transaction('FontData','readwrite');
  tx.oncomplete=ok;tx.onabort=()=>no(tx.error);
  for(const row of rows)tx.objectStore('FontData').put(row)
 })
}
function id(){return Array.from(crypto.getRandomValues(new Uint32Array(4)),i=>i.toString(16).padStart(8,'0')).join('')}
const dbFor=p=>'WMF.Font.'+p.key;
const records=await all(catalog), users=records.filter(r=>r.type==='user'), projects=records.filter(r=>r.type==='font');
const user=users.find(r=>r.key===uid), mine=projects.filter(p=>p.owner===uid);
const home='index.html', shelf=home+'?user='+uid;
if($id('switcher')){
 const project=mine.find(p=>p.key===pid);
 if(!user||!project)return location.replace(home);
 fdrawer.dbName=dbFor(project);
 $id('who').textContent=user.avatar+' '+user.name+' ▾';
 $id('which').textContent=project.name+' ▾';
 for(const [key,url] of [['who',home],['which',shelf]]){
  $id(key).onclick=async()=>{
   document.body.inert=true;
   try{await window.finishWriting();location.assign(url)}
   catch(e){document.body.inert=false;alert('儲存失敗，請先備份。'+e)}
  }
 }
 const script=document.createElement('script');script.src='fontdrawer.js';document.body.append(script);
 return
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
const panel=$id('panel');panel.replaceChildren();
function el(parent,tag,text,cls=''){
 const node=document.createElement(tag);node.textContent=text;node.className=cls;parent.append(node);return node
}
function btn(parent,title,action,cls=''){
 const b=el(parent,'button',title,cls);
 b.onclick=async()=>{b.disabled=true;try{await action()}catch(e){alert('操作未完成。'+e.message)}finally{b.disabled=false}}
}
const dialog=document.querySelector('dialog'), input=dialog.querySelector('input'), select=dialog.querySelector('select');
for(const a of ['🐻','🐰','🐼','🐱','🦊','🐶','🐯','🐸','🐳','🌻'])el(select,'option',a);
dialog.querySelector('button').onclick=()=>dialog.close('');
function ask(title,initial='',avatar=''){
 dialog.querySelector('strong').textContent=title;input.value=initial;
 select.hidden=!avatar;select.value=avatar;dialog.returnValue='';
 dialog.showModal();input.focus();input.select();
 return new Promise(ok=>dialog.onclose=()=>ok(dialog.returnValue==='ok'&&input.value.trim()?input.value.trim():null))
}
async function profile(u){
 const name=await ask(u?'編輯使用者':'新增使用者',u?.name,u?.avatar||'🐻');
 if(!name)return;
 if(users.some(v=>v.name===name&&u!==v))throw Error('此名稱已使用');
 const key=u?.key||id();
 await write(catalog,[{key,name,type:'user',avatar:select.value}]);location.href=home+'?user='+key
}
async function readDB(name,keysOnly=false){
 const db=await open(name);
 try{return await (keysOnly?request(store(db).getAllKeys()):all(db))}finally{db.close()}
}
const glyphs=keys=>keys.filter(k=>k.startsWith('g_')).map(k=>k.slice(2));
async function backup(db,name){
 const rows=await readDB(db),a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'wmf-1',name,rows})],{type:'application/json'}));
 a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function create(initial='',rows=[],source=false){
 const name=await ask(source?'移轉到新專案':'建立字型專案',initial);
 if(!name)return;
 if(mine.some(p=>p.name===name))throw Error('請使用不同的專案名稱');
 const p={key:id(),name,owner:uid,type:'font',source};
 if(!rows.length)rows=[{key:'fontNameCJK',value:Array.from(name).slice(0,10).join('')},{key:'fontNameEng',value:'Hand'+p.key.slice(0,10)}];
 const db=await open(dbFor(p));
 try{
  await write(db,rows);
  const copy=await all(db), expected=new Map(rows.map(r=>[r.key,r.value]));
  if(copy.length!==rows.length||copy.some(r=>r.value!==expected.get(r.key)))throw Error('資料核對失敗');
  await write(catalog,[p])
 }catch(e){db.close();indexedDB.deleteDatabase(dbFor(p));throw e}
 db.close();location.href=shelf
}
function parse(text){
 let rows;
 if(text.trimStart().startsWith('{')){
  const obj=JSON.parse(text);if(obj.format==='wmf-1')rows=obj.rows;
 }else rows=text.split(/\r?\n/).filter(Boolean).map(line=>{
  const i=line.indexOf('\t');if(i<1)throw Error('備份格式不符');
  return {key:line.slice(0,i),value:line.slice(i+1)}
 });
 if(!Array.isArray(rows)||!rows.length)throw Error('空白或不支援的備份');
 for(const {key:k,value:v} of rows){
  if(typeof k!=='string'||!/^[\w.-]+$/.test(k)||!['string','number','boolean'].includes(typeof v)||
    (k.startsWith('g_')&&!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(v))||
    (k.startsWith('s_')&&!/^[a-z0-9.,+\s-]*$/i.test(v))||
    (k==='customGlyphs'&&v&&String(v).split(',').some(x=>!/^u(ni)?[0-9a-f]{4,6}$/i.test(x)||parseInt(x.replace(/^u(ni)?/,''),16)>1114111)))throw Error('無法辨識備份內容')
 }
 if(!rows.some(r=>/^(g_|fontName|notNewFlag|lastList)/.test(r.key)))throw Error('非字型備份');
 return rows
}
const old=projects.some(p=>p.source)?[]:glyphs(await readDB(legacy,true));
if(user)btn(panel,'‹ 切換使用者',()=>location.href=home);
el(panel,'h1',user?user.avatar+' '+user.name+' 的字型工作室':'今天，誰來寫字？');
el(panel,'p',user?'選擇一套字型，從上次停筆的地方繼續。':'選擇自己的頭像，或為新成員建立個人字型工作室。');
if(old.length){
 const note=el(panel,'aside','');el(note,'div','找到舊版 '+old.length+' 個字形。'+(user?'移轉會複製資料並保留原件。':'請先選擇資料擁有者。'));
 btn(note,'備份舊資料',()=>backup(legacy,'舊版手寫字型'));
 if(user)btn(note,'移轉給 '+user.name,async()=>create('原有手寫體',await readDB(legacy),true),'primary')
}
const grid=el(panel,'section','');
const counts=new Map();
for(const p of (user?mine:projects))counts.set(p.key,glyphs(await readDB(dbFor(p),true)));
if(!user){
 for(const u of users){
  const card=el(grid,'article',''),ps=projects.filter(p=>p.owner===u.key);
  el(card,'strong',u.avatar+' '+u.name);
  el(card,'p',ps.length+' 套字型 · 共 '+ps.reduce((n,p)=>n+counts.get(p.key).length,0)+' 個字形');
  btn(card,'進入工作室',()=>location.href=home+'?user='+u.key,'primary');btn(card,'編輯名稱與頭像',()=>profile(u))
 }
 btn(panel,'＋ 新增使用者',()=>profile(),'primary')
}else{
 for(const p of mine){
  const card=el(grid,'article',''),keys=new Set(counts.get(p.key));
  el(card,'strong',p.name);el(card,'p','已採集 '+keys.size+' 個字形');
  const db=await open(dbFor(p)),list=(await request(store(db).get('lastList')))?.value||Object.keys(glyphList)[0];
  const group=glyphList[list]||(await request(store(db).get('customGlyphs')))?.value?.split(',');
  db.close();
  if(group)el(card,'div',list+'　'+group.filter(k=>keys.has(k)).length+' / '+group.length);
  btn(card,keys.size?'繼續書寫':'開始書寫',()=>location.href='editor.html?user='+uid+'&project='+p.key,'primary');
  btn(card,'備份',()=>backup(dbFor(p),p.name));
  btn(card,'重新命名',async()=>{
   const name=await ask('重新命名專案',p.name);
   if(!name)return;
   if(mine.some(q=>q!==p&&q.name===name))throw Error('專案已存在');
   await write(catalog,[{...p,name}]);location.reload()
  })
 }
 btn(panel,'＋ 建立新字型',()=>create(),'primary');
 const file=el(panel,'input','');file.type='file';file.accept='.json,.txt';file.hidden=true;
 file.onchange=async()=>{const f=file.files[0];if(!f)return;
  try{await create(f.name.replace(/\.[^.]+$/,'')+' 副本',parse(await f.text()))}catch(e){alert('匯入失敗。'+e.message)}finally{file.value=''}};
 btn(panel,'匯入專案',()=>file.click());
 el(panel,'p','支援新版 JSON 與原版 TXT 備份。每次匯入都會建立新專案。')
}
})().catch(e=>{document.body.style.visibility='visible';document.body.textContent='無法開啟工作室，請確認瀏覽器允許本機儲存。'+e.message});
