const {ipcRenderer}=require('electron');
for(const event of ['pointermove','pointerdown','pointerover']){
  window.addEventListener(event,()=>ipcRenderer.send('edge-open'))
}

ipcRenderer.on('pending',(_,n)=>{
 document.querySelector('b').textContent=n>99?'99+':n||'';
 document.body.title=n?'待处理 '+n+' 项':'展开桌面计划'
})
