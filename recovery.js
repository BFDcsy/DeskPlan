'use strict';
// Only import schedule fields. Window preferences and local deletion history remain local.
function readPlan(text){
  const data=JSON.parse(text.replace(/^\uFEFF/,''));
  function ensure(v){if(!v)throw Error('备份格式或关联关系无效')}
  ensure(Array.isArray(data?.projects)&&Array.isArray(data.items));
  const ids=new Set();
  function base(x){
    ensure(typeof x?.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x.id)&&!ids.has(x.id));
    ids.add(x.id);
    ensure(typeof x.title==='string'&&x.title.trim()&&x.title.length<=120);
    ensure(x.done===undefined||typeof x.done==='boolean');
    return {id:x.id,title:x.title,done:!!x.done,priority:['urgent','important'].includes(x.priority)?x.priority:'normal'}
  }
  function day(s){
    if(s==null||s==='')return '';
    ensure(typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&key(date(s))===s);
    return s
  }
  const projects=data.projects.map(x=>{
    const p=base(x),start=day(x.start),end=day(x.end);
    ensure(!start||!end||start<=end);
    ensure(Number.isFinite(x.progress)&&x.progress>=0&&x.progress<=100);
    return {...p,start,end,progress:x.progress,pause:x.pause===true,manual:x.manual===true,updated:day(x.updated)||today()}
  });
  const parents=new Set(ids);
  const items=data.items.map(x=>{
    const i=base(x),d=day(x.date),time=x.time??'',parent=x.parent??'';
    ensure(typeof time==='string'&&(!time||/^([01]\d|2[0-3]):[0-5]\d$/.test(time)));
    ensure((parent===''||parents.has(parent))&&(parent||d));
    return {...i,date:d,time,parent,notify:x.notify===true,sent:typeof x.sent==='string'?x.sent:''}
  });
  return {projects,items}
}

function rememberDeletion(record){
  const deleted={...record,when:Date.now(),token:crypto.randomUUID()};
  db.bin=[deleted,...(db.bin||[])];
  return deleted
}
function undoDeletion(token){
  const record=db.bin?.find(r=>r.token===token);
  if(!record)return;
  if(record.project){
    if(db.projects.some(p=>p.id===record.project.id))return alert('该任务已存在。');
    db.projects.push(record.project);
    for(const i of record.items){
      const existing=db.items.find(x=>x.id===i.id);
      if(existing){if(!existing.parent)existing.parent=record.project.id}
      else if(!i.date)db.items.push(i)
    }
    archive=record.project.done;db.fold=false;expanded.add(record.project.id)
  }else{
    const i=record.item;
    if(db.items.some(x=>x.id===i.id))return alert('该事项已存在。');
    if(i.parent&&!owner(i)){
      if(!i.date)return alert('请先恢复所属长期任务，再恢复未排期子任务。');
      i.parent=''
    }
    db.items.push(i);
    const p=owner(i);
    if(p){
      if(!p.manual&&!i.done&&!record.wasArchived)p.done=false;
      archive=p.done;expanded.add(p.id);db.fold=false
    }
    if(i.date)cursor=i.date
  }
  db.bin=db.bin.filter(r=>r!==record);
  dialog.close();save();hint('已撤销删除')
}
function showUndo(){
  const record=db.bin[0],o=$('output');
  clearTimeout(timer);o.innerHTML='已删除 <button>撤销</button>';o.hidden=false;
  o.querySelector('button').onclick=()=>undoDeletion(record.token);
  timer=setTimeout(()=>o.hidden=true,10000)
}
function listDialog(title){
  if(dialog.open)dialog.close();
  form.innerHTML='<div class="row"><h3 class="grow"></h3><button type="button" id="dismiss">关闭</button></div><div id="rows"></div>';
  $('h3').textContent=title;$('#dismiss').onclick=()=>dialog.close();
  form.onsubmit=e=>e.preventDefault();dialog.showModal();
  return $('#rows')
}
function action(row,label,fn){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;row.append(b)
}
function line(rows,title,detail){
  const row=document.createElement('div');row.className='record';
  row.innerHTML='<div class="grow">'+esc(title)+'<br><small>'+esc(detail)+'</small></div>';
  rows.append(row);return row
}
function trash(){
  const rows=listDialog('回收站 · 保留 30 天');
  if(!db.bin?.length)rows.textContent='回收站为空';
  for(const r of db.bin||[]){
    const row=line(rows,(r.project||r.item).title,(r.project?'长期任务 · ':'事项 · ')+new Date(r.when).toLocaleString());
    action(row,'恢复',()=>undoDeletion(r.token))
  }
}
async function restoreFile(file){
  if(!file)return;
  let plan;
  try{
    if(file.size>10*1024*1024)throw Error();
    plan=readPlan(await file.text())
  }catch{return alert('无法识别这份 DeskPlan 备份，当前数据未更改。')}
  if(!confirm('将用备份中的 '+plan.projects.length+' 个长期任务、'+plan.items.length+' 条日程及子任务替换当前列表。会先另存当前数据，窗口设置不变。继续吗？'))return;
  const before=JSON.stringify(db);
  try{
    const ok=await api.safety(before);
    if(!ok||before!==JSON.stringify(db))throw Error();
    const next={...db,...plan};
    localStorage.setItem('plan-v1',JSON.stringify(next));
    db=next
  }catch{return alert('备份或写入失败，或当前数据已有变化，未执行恢复。')}
  archive=false;expanded.clear();cursor=today();dialog.close();save();hint('已恢复，原数据在备份目录的「恢复前」中')
}
function pending(){
  return db.items.filter(i=>i.date&&i.date<today()&&!i.done&&!owner(i)?.done&&!owner(i)?.pause)
    .sort((a,b)=>a.date.localeCompare(b.date)||sortItems(a,b))
}
function pendingList(){
  const rows=listDialog('待处理 · '+pending().length);
  for(const i of pending()){
    const row=line(rows,i.title,i.date+' · 已过 '+diff(today(),i.date)+' 天');
    action(row,'改期',()=>{dialog.close();editItem(i)});
    action(row,'完成',()=>{
      i.done=true;sync(owner(i));save();
      if(pending().length)pendingList();else dialog.close()
    })
  }
}
function edgeState(){
  api?.edge(db.edge!==false,dialog.open||!!document.querySelector('output:not([hidden]) button')||!!document.querySelector('.over')||holding,Number($('#pending').dataset.count))
}
let holding=false;
for(const e of ['pointerdown','pointerup','pointercancel','dragstart','dragend','drop','blur']){
  window.addEventListener(e,()=>{holding=e==='pointerdown'||e==='dragstart';edgeState()})
}
function observeEdge(){
  const observer=new MutationObserver(edgeState);
  observer.observe($('#pending'),{attributes:true,attributeFilter:['data-count']});
  observer.observe(dialog,{attributes:true,attributeFilter:['open']});
  observer.observe($('output'),{attributes:true,attributeFilter:['hidden'],childList:true})
}

async function showHistory(){
  const box=$('#history');
  box.hidden=!box.hidden;if(box.hidden)return;
  box.replaceChildren();
  action(box,'选择其他 JSON 文件…',()=>$('#pick').click());
  try{
    for(const record of await api.history()){
      const row=line(box,record.safety?'恢复前快照':'每日备份',new Date(record.when).toLocaleString());
      action(row,'选择',()=>restoreFile({text:()=>api.readHistory(record.name)}))
    }
  }catch{box.append('无法读取历史目录，请手动选择备份。')}
  box.scrollIntoView({block:'start'})
}
