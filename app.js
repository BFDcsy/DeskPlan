'use strict';
const $=s=>document.querySelector(s), api=window.mochi, modes=['day','week','month'];
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const pad=n=>String(n).padStart(2,'0');
const key=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const today=()=>key(new Date()), date=s=>new Date(s+'T12:00:00');
const shift=(s,n)=>{let d=date(s);d.setDate(d.getDate()+n);return key(d)};
const diff=(a,b)=>Math.round((date(a)-date(b))/86400000);
const monday=s=>shift(s,-((date(s).getDay()+6)%7));
const md=s=>s.slice(5).replace('-','/');
const dialog=$('dialog'), form=$('form');
let mode='week',cursor=today(),archive=false,expanded=new Set(),timer;
let db=JSON.parse(localStorage.getItem('plan-v1')||'null')||{projects:[],items:[],opacity:93,stale:7};
const children=p=>db.items.filter(i=>i.parent===p.id);
const owner=i=>db.projects.find(p=>p.id===i.parent);
let snapshotTimer;
function save(){
  try{localStorage.setItem('plan-v1',JSON.stringify(db))}
  catch{alert('本地保存失败，请检查磁盘空间。');return}
  clearTimeout(snapshotTimer);
  if(api&&(db.items.length||db.projects.length))snapshotTimer=setTimeout(()=>api.backup(JSON.stringify(db)).then(r=>{if(!r.ok)hint('自动备份失败，请检查磁盘空间')}),700);
  render()
}
function backup(){
  if(api && db.backed!==today() && (db.projects.length||db.items.length))
    api.backup(JSON.stringify(db)).then(r=>{if(r.ok){db.backed=today();save()}})
}
function hint(text){
  const o=$('output');o.textContent=text;o.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>o.hidden=true,2300)
}
function projectInfo(p){
  const list=children(p);
  const percent=p.done?100:p.manual||!list.length?p.progress:Math.round(100*list.filter(i=>i.done).length/list.length);
  let days=p.end?diff(p.end,today()):Infinity;
  let status=days<0?'逾期 '+(-days)+' 天':days===0?'今天到期':p.end?'剩 '+days+' 天':'长期进行';
  let tone=days<=2?'#ff969d':days<=7?'#ffcd80':'#81bdff';
  if(p.start>today()){status=md(p.start)+' 开始';tone='#b2c9e7'}
  const idle=diff(today(),p.updated);
  if(db.stale&&idle>=db.stale&&!(p.start>today())){
    status='停滞 '+idle+' 天'+(p.end?' · '+status:'');if(days>2)tone='#ffcd80'
  }
  if(p.pause){status='已暂停';tone='#adbbcd'}
  if(p.done){status='已完成';tone='#81bdff'}
  return {percent,status,tone}
}
// 旧记录没有 priority 时视为普通，排序只操作派生列表。
function rank(x){
  if(x.priority==='urgent'||(x.end&&diff(x.end,today())<=2))return 2;
  if(x.priority==='important'||(x.end&&diff(x.end,today())<=7))return 1;
  return 0
}
function compare(a,b,urgent,project=false){
  const state=x=>x.done?2:(project?x.pause:owner(x)?.pause||owner(x)?.done)?1:0;
  const when=x=>project?(x.end||'9999-12-31'):(x.date||'9999-12-31')+'T'+(x.time||'24:00');
  const byTime=when(a).localeCompare(when(b)), byRank=rank(b)-rank(a);
  return state(a)-state(b)||(urgent?byRank||byTime:byTime||byRank)
}
const sortItems=(a,b)=>compare(a,b,db.itemUrgent);
function badge(x){
  if(x.done||x.pause)return '';
  return ['','<span class="priority important">重要</span>','<span class="priority urgent">紧急</span>'][rank(x)]
}
const priorityField=x=>'<label>优先级<select name="priority">'+['普通','重要','紧急'].map((label,n)=>{
  const value=['normal','important','urgent'][n];
  return '<option value="'+value+'" '+(value===x.priority?'selected':'')+'>'+label+'</option>'
}).join('')+'</select></label>';
const split=$('#split'), panel=$('aside');
function layout(){
  const ratio=db.ratios?.[mode];
  split.hidden=!!db.fold;
  panel.style.flexBasis=ratio&&!db.fold?ratio+'%':'auto';
  panel.classList.toggle('manual',!!ratio&&!db.fold);
  split.setAttribute('aria-valuenow',Math.round(panel.offsetHeight/available()*100))
}
function available(){
  const main=$('main');
  return main.clientHeight-parseFloat(getComputedStyle(main).paddingBottom)
}
function resizePanel(percent){
  db.ratios??={};
  db.ratios[mode]=Math.max(5,Math.min(98,percent));layout()
}
split.onpointerdown=e=>{
  if(e.button!==0)return;
  split.setPointerCapture(e.pointerId)
};
split.onpointermove=e=>{
  if(split.hasPointerCapture(e.pointerId))resizePanel(100*(e.clientY-panel.getBoundingClientRect().top-split.offsetHeight/2)/available())
};
split.onlostpointercapture=()=>save();
split.ondblclick=()=>{if(db.ratios)delete db.ratios[mode];save()};
split.onkeydown=e=>{
  if(e.key==='Enter')return split.ondblclick();
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();resizePanel(100*panel.offsetHeight/available()+(e.key==='ArrowDown'?5:-5));save()
};
$('#projectSort').onclick=()=>{db.projectUrgent=!db.projectUrgent;save()};
$('#itemSort').onclick=()=>{db.itemUrgent=!db.itemUrgent;save()};
function entry(i,sub=false){
  const p=owner(i);
  const info=sub?(i.date?md(i.date):'待排期'):(p?p.title:'');
  return '<div class="entry" draggable="true" data-id="'+i.id+'"><input type="checkbox" aria-label="完成" '+(i.done?'checked':'')+'><button class="'+(i.done?'done':'')+'" title="'+esc(i.title+' '+info)+'">'+
    badge(i)+(i.time?'<time>'+i.time+'</time>':'')+esc(i.title)+(info?' <small>'+esc(info)+'</small>':'')+'</button></div>'
}
function projects(){
  const list=db.projects.filter(p=>!!p.done===archive).sort((a,b)=>compare(a,b,db.projectUrgent,true));
  $('#fold').textContent=(db.fold?'▸ ':'▾ ')+(archive?'已归档':'长期任务')+' · '+list.length;
  $('#archive').textContent=archive?'进行中':'归档';
  $('#projects').hidden=!!db.fold;
  $('#projects').innerHTML=list.map(p=>{
    const {percent,status,tone}=projectInfo(p), open=expanded.has(p.id);
    const elapsed=p.done?null:elapsedPercent(p);
    const track='<span class="track" title="'+(elapsed===null?'完成进度':'白线表示时间进度 '+elapsed+'%')+'"><progress max="100" value="'+percent+'"></progress>'+(elapsed===null?'':'<i></i>')+'</span>';
    return '<div class="task" data-period="'+elapsed+'" data-p="'+p.id+'" style="--tone:'+tone+';--elapsed:'+elapsed+'%"><div class="row"><span class="dot"></span>'+badge(p)+'<span class="name" title="'+esc(p.title)+'">'+esc(p.title)+'</span>'+track+'<small>'+percent+'%</small><small style="color:var(--tone)">'+status+'</small><button data-edit title="编辑任务">···</button></div>'+
      (open?timeline(p,percent,elapsed)+'<div class="sub">'+children(p).sort(sortItems).map(i=>entry(i,true)).join('')+(archive?'':'<button data-sub>＋ 子任务</button><small>拖到日期排期</small>')+'</div>':'')+'</div>'
  }).join('')+(list.length?'':archive?'<div class="empty">还没有已完成的任务</div>':'<button class="empty" id="first">＋ 添加一个长期任务，截止日期可留空</button>')
}
function render(){
  document.body.className=mode;
  document.body.classList.toggle('brighten',db.brighten!==false);
  const countPending=pending().length;
  $('#pending').hidden=!countPending;
  $('#pending').dataset.count=countPending;
  $('#pending').textContent='待处理 '+countPending;
  document.documentElement.style.setProperty('--opacity',db.opacity/100);
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  $('#small').disabled=mode==='day';$('#large').disabled=mode==='month';
  $('#projectSort').textContent=db.projectUrgent?'紧急 ↓':'截止 ↑';
  $('#itemSort').textContent=db.itemUrgent?'紧急 ↓':'时间 ↑';
  projects();layout();
  const month=cursor.slice(0,7),first=month+'-01';
  const start=mode==='day'?cursor:monday(mode==='week'?cursor:first);
  const end=mode==='month'?new Date(date(first).getFullYear(),date(first).getMonth()+1,0):null;
  const count=mode==='day'?1:mode==='week'?7:Math.ceil((diff(key(end),start)+1)/7)*7;
  $('#period').textContent=mode==='week'?md(start)+' – '+md(shift(start,6)):mode==='day'?cursor:month.replace('-',' 年 ')+' 月';
  let html='';
  for(let n=0;n<count;n++){
    const d=shift(start,n),now=d===today();
    const items=db.items.filter(i=>i.date===d).sort(sortItems);
    html+='<div data-date="'+d+'" class="cell '+(now?'current':d.slice(0,7)!==month&&mode==='month'?'other':'')+'"><button class="date" title="添加日程"><span>'+(now?'今天':'周'+'日一二三四五六'[date(d).getDay()])+'</span><b>'+Number(d.slice(-2))+'</b></button>'+items.map(i=>entry(i)).join('')+(!items.length&&mode!=='month'?'<button class="empty">'+(mode==='day'?'＋ 添加日程':'＋')+'</button>':'')+'</div>'
  }
  $('#grid').innerHTML=html
}
function switchMode(m){
  mode=m;cursor=today();api?.mode(m);render();$('#grid').scrollTop=0
}
function move(n){
  if(mode==='month'){let d=date(cursor);d.setDate(1);d.setMonth(d.getMonth()+n);cursor=key(d)}
  else cursor=shift(cursor,n*(mode==='week'?7:1));
  render();$('#grid').scrollTop=0
}
$('nav').onclick=e=>{if(e.target.dataset.mode)switchMode(e.target.dataset.mode)};
$('#small').onclick=()=>switchMode(modes[modes.indexOf(mode)-1]);
$('#large').onclick=()=>switchMode(modes[modes.indexOf(mode)+1]);
$('#today').onclick=()=>{cursor=today();render();$('.current')?.scrollIntoView({block:'nearest'})};
$('#prev').onclick=()=>move(-1);$('#next').onclick=()=>move(1);
$('#hide').onclick=()=>api?.hide();$('#quit').onclick=()=>api?.close();
$('#fold').onclick=()=>{db.fold=!db.fold;save()};
$('#archive').onclick=()=>{archive=!archive;db.fold=false;render()};
$('#project').onclick=()=>editProject();
$('#add').onclick=()=>editItem({date:cursor});
function sync(p){
  if(!p)return;
  p.updated=today();
  const list=children(p);
  const before=p.done;
  if(!p.manual)p.done=list.length>0&&list.every(i=>i.done);
  if(!before&&p.done)hint('任务已完成，可在归档中查看')

}
$('main').addEventListener('click',e=>{
  const el=e.target, row=el.closest('.entry'), task=el.closest('.task'), cell=el.closest('.cell');
  if(row){
    const i=db.items.find(x=>x.id===row.dataset.id);
    if(el.matches('input')){i.done=el.checked;sync(owner(i));save()}
    else editItem(i)
  }else if(task){
    const p=db.projects.find(x=>x.id===task.dataset.p);
    if(el.hasAttribute('data-edit'))editProject(p);
    else if(el.hasAttribute('data-sub'))editItem({parent:p.id});
    else {if(expanded.has(p.id))expanded.delete(p.id);else expanded.add(p.id);projects()}
  }else if(cell)editItem({date:cell.dataset.date});
  else if(el.id==='first')editProject()
});
document.addEventListener('dragstart',e=>{
  const row=e.target.closest('.entry');if(row)e.dataTransfer.setData('text/plain',row.dataset.id)
});
$('#grid').ondragover=e=>{const c=e.target.closest('.cell');if(c){e.preventDefault();c.classList.add('over')}};
$('#grid').ondragleave=e=>e.target.closest('.cell')?.classList.remove('over');
$('#grid').ondrop=e=>{
  e.preventDefault();const c=e.target.closest('.cell');if(!c)return;c.classList.remove('over');
  const i=db.items.find(x=>x.id===e.dataTransfer.getData('text/plain'));
  if(i){i.date=c.dataset.date;save();hint('已排到 '+i.date)}
};
const field=(label,name,value,type='text',attr='')=>'<label>'+label+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" '+attr+'></label>';
const check=(label,name,on)=>'<label><input type="checkbox" name="'+name+'" '+(on?'checked':'')+'>'+label+'</label>';
const titleField=o=>field('名称','title',o.title,'text','required maxlength="120" autofocus');
function modal(title,html,submit,remove){
  form.innerHTML='<h3>'+title+'</h3>'+html+'<div class="danger" id="error"></div><footer>'+(remove?'<button type="button" class="danger">删除</button>':'')+'<span class="grow"></span><button type="button" id="cancel">取消</button><button class="save">保存</button></footer>';
  $('#cancel').onclick=()=>dialog.close();
  if(remove)$('button.danger').onclick=()=>{if(remove()){dialog.close();save();showUndo()}};
  form.onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    if('title' in data&&!(data.title=data.title.trim()))return $('#error').textContent='请填写名称';
    const err=submit(data);if(err)return $('#error').textContent=err;
    dialog.close();save()
  };
  dialog.showModal()
}
function editProject(p={}){
  modal(p.id?'编辑长期任务':'新建长期任务',titleField(p)+priorityField(p)+'<small>距截止 7 天内自动提升为重要，2 天内或逾期提升为紧急。</small>'+'<div class="row">'+field('开始（可选）','start',p.start,'date')+field('截止（可选）','end',p.end,'date')+'</div>'+
    field('完成进度 %','progress',p.id?projectInfo(p).percent:0,'number','min="0" max="100" required')+
    check('手动设定进度，有子任务时也保留','manual',p.manual)+
    '<small>默认按子任务完成比例计算，全部完成后归档。</small>'+
    check('暂停','pause',p.pause)+check('归档（保留子任务原状态）','done',p.done),d=>{
      if(d.start&&d.end&&d.start>d.end)return '截止日期不能早于开始日期';
      const reopening=p.done&&!d.done;
      if(!p.id){p.id=crypto.randomUUID();db.projects.push(p)}
      Object.assign(p,d,{progress:+d.progress,manual:!!d.manual,pause:!!d.pause,done:!!d.done,updated:today()});
      if(reopening&&!children(p).length&&p.progress===100)p.progress=0;
      
      archive=p.done;db.fold=false;expanded.add(p.id)
    },p.id&&(()=>{
      if(!confirm('删除长期任务及未排期子任务？已排期的日程会保留。'))return false;
      rememberDeletion({project:p,items:structuredClone(children(p))});
      db.projects=db.projects.filter(x=>x!==p);
      db.items=db.items.filter(i=>i.parent!==p.id||i.date);
      children(p).forEach(i=>i.parent='');return true
    }))
}
function editItem(i={}){
  modal(i.id?'编辑事项':i.parent?'添加子任务':'新建日程',titleField(i)+priorityField(i)+
    '<label>关联长期任务<select name="parent"><option value="">独立日程</option>'+db.projects.filter(p=>!p.done||p.id===i.parent).map(p=>'<option value="'+p.id+'" '+(p.id===i.parent?'selected':'')+'>'+esc(p.title)+'</option>').join('')+'</select></label>'+
    '<div class="row">'+field('日期','date',i.date,'date')+field('时间（可选）','time',i.time,'time')+'</div><small>子任务可留空日期，之后拖到日历上。</small>'+
    check('到点提醒（需填写日期和时间）','notify',i.notify)+check('已完成','done',i.done),d=>{
      if(!d.date&&!d.parent)return '独立日程需要日期';
      if(d.notify&&(!d.date||!d.time))return '请填写提醒日期和时间';
      const old=owner(i);
      if(!i.id){i.id=crypto.randomUUID();db.items.push(i)}
      Object.assign(i,d,{done:!!d.done,notify:!!d.notify});
      sync(old);sync(owner(i))
    },i.id&&(()=>{
      if(!confirm('从日历和关联任务中删除此事项？'))return false;
      rememberDeletion({item:i,wasArchived:owner(i)?.done});
      db.items=db.items.filter(x=>x!==i);sync(owner(i));return true
    }))
}
$('#settings').onclick=async()=>{
  const auto=await api?.getAutoLaunch();
  modal('窗口与提醒 · 1.5','<div class="row">'+field('宽度','w',outerWidth,'number','min="300" required')+field('高度','h',outerHeight,'number','min="240" required')+'</div>'+
    field('背景不透明度 <span id="alpha">'+db.opacity+'%</span>','opacity',db.opacity,'range','min="25" max="100"')+
    field('停滞提示天数（0 关闭）','stale',db.stale,'number','min="0" max="365" required')+
    check('系统毛玻璃（关闭时使用纯色透明底）','glass',db.glass)+
    check('吸附后移出 3 秒自动隐藏','edge',db.edge!==false)+
    check('鼠标移入提高背景不透明度','brighten',db.brighten!==false)+
    check('窗口置顶','top',db.top)+check('开机启动','auto',auto)+
    '<div class="tools"><button type="button" id="trash">回收站</button><button type="button" id="backups">备份并打开目录</button><button type="button" id="restore">恢复备份</button></div><small>每日备份保留 7 个备份日，回收站保留 30 天</small><div id="history" hidden></div><input type="file" hidden id="pick" accept=".json">',d=>{
      db.glass=!!d.glass;db.edge=!!d.edge;db.brighten=!!d.brighten;
      db.opacity=+d.opacity;db.stale=+d.stale;db.top=!!d.top;
      api?.fit(+d.w,+d.h);api?.setTop(db.top);
      if(auto!==!!d.auto)api?.setAutoLaunch(!!d.auto).then(on=>{if(on!==!!d.auto)hint('自启设置未生效')})
    });
  $('#trash').onclick=trash;
  $('#restore').onclick=showHistory;
  $('#pick').onchange=e=>restoreFile(e.target.files[0]);
  form.elements.glass.onchange=e=>api?.material(e.target.checked);
  form.elements.opacity.oninput=e=>{
    $('#alpha').textContent=e.target.value+'%';
    document.documentElement.style.setProperty('--opacity',e.target.value/100)
  };
  $('#backups').onclick=async()=>{
    const result=await api?.backup(JSON.stringify(db));
    if(result?.ok)await api.openBackupDir();else $('#error').textContent='备份失败'
  }
};
dialog.onclose=()=>{
  api?.material(!!db.glass);
  document.documentElement.style.setProperty('--opacity',db.opacity/100)
};
let last=today();
function tick(){
  if(last!==today()){
    if(cursor===last)cursor=today();
    last=today();render()
  }
  for(const i of db.items){
    if(i.done||owner(i)?.done||owner(i)?.pause||!i.notify||!api)continue;
    const due=i.date+'T'+i.time,lag=Date.now()-new Date(due).getTime();
    if(lag>=0&&lag<86400000&&i.sent!==due){
      i.sent=due;save();
      api.notify('日程提醒 · '+i.time,i.title).then(r=>{if(!r.ok)hint('提醒 · '+i.title)})
    }
  }
}
$('#pending').onclick=pendingList;
document.addEventListener('keydown',e=>{
  if(!dialog.open&&e.ctrlKey&&!e.repeat&&e.key.toLowerCase()==='z'&&db.bin?.length){
    e.preventDefault();undoDeletion(db.bin[0].token)
  }
});
function prune(){
  const kept=(db.bin||[]).filter(r=>Date.now()-r.when<30*86400000);
  if(kept.length<db.bin?.length){db.bin=kept;save()}
}
prune();setInterval(prune,3600000);
api?.material(!!db.glass);
setInterval(refreshTimelines,60000);
api?.setTop(!!db.top);
api?.onPointer(inside=>document.documentElement.classList.toggle('inside',inside));
observeEdge();render();edgeState();backup();tick();setInterval(tick,10000);setInterval(backup,60000);
