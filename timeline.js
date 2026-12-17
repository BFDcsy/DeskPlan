'use strict';
// A deadline includes the whole local day, even for one-day tasks.
function elapsedPercent(project, now=Date.now()){
  if(!project.start||!project.end)return null;
  const start=new Date(project.start+'T00:00:00').getTime();
  const until=new Date(project.end+'T00:00:00');
  until.setDate(until.getDate()+1);
  const duration=until-start;
  if(!(duration>0))return null;
  return Math.max(0,Math.min(100,Math.floor((now-start)*100/duration)))
}

function timeline(p,percent,elapsed){
  if(p.done)return '';
  if(elapsed===null)return '<div class="no-period">设置开始和截止日期后可对比时间进度</div>';
  const gap=Math.round((percent-elapsed)*100)/100;
  const state=p.pause?'已暂停，时间按原计划计算':p.start>today()?'计划尚未开始':
    gap===0?'完成进度与时间进度一致':'完成进度'+(gap<0?'落后':'领先')+' '+Math.abs(gap)+' 个百分点';
  const bar=(label,value)=>'<span>'+label+'</span><progress aria-label="'+label+'" max="100" value="'+value+'"></progress><b>'+value+'%</b>';
  return '<div class="comparison" title="从开始日零点计算至截止日结束，按自然时间线性估算，仅供参考">'+
    '<div class="meters">'+bar('完成进度',percent)+bar('时间进度',elapsed)+'</div>'+
    '<div class="pace"><span class="'+(gap<0&&!p.pause?'behind':'')+'">'+state+'</span><span>'+esc(p.start)+' 至 '+esc(p.end)+'</span></div></div>'
}

function refreshTimelines(){
  for(const el of document.querySelectorAll('.task[data-period]')){
    const p=db.projects.find(x=>x.id===el.dataset.p);
    if(!p||p.done)continue;
    const t=elapsedPercent(p);
    if(t===null||String(t)===el.dataset.period)continue;
    el.dataset.period=t;
    el.style.setProperty('--elapsed',t+'%');
    const detail=el.querySelector('.comparison');
    if(detail)detail.outerHTML=timeline(p,projectInfo(p).percent,t)
  }
}
