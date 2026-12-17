const {BrowserWindow,ipcMain,screen}=require('electron');
const path=require('path');

// The handle has its own window so collapsing cannot overwrite the saved bounds.
module.exports=function installEdge(main,getDock,busy){
  let count=0,tab=null,enabled=false,blocked=false,outside=0,ready=false;
  function reset(){
    outside=0;
    if(tab&&!tab.isDestroyed())tab.hide();
  }
  function reveal(){
    if(!tab?.isVisible())return;
    reset();
    main.showInactive();
    main.moveTop()
  }
  function prepare(){
    tab=new BrowserWindow({width:32,height:68,transparent:true,frame:false,show:false,
      resizable:false,focusable:false,skipTaskbar:true,alwaysOnTop:true,hasShadow:false,
      webPreferences:{sandbox:true,contextIsolation:true,preload:path.join(__dirname,'tab-preload.js')}});
    tab.once('ready-to-show',()=>{ready=true;tab.webContents.send('pending',count)});
    tab.loadFile(path.join(__dirname,'tab.html'))
  }
  const options=(e,on,hold,n)=>{
    if(e.sender!==main.webContents)return;
    count=n;if(ready)tab.webContents.send("pending",count);
    enabled=!!on;blocked=!!hold;outside=0;
    if(!enabled||blocked)reveal()
  };
  function hover(e){if(tab&&e.sender===tab.webContents)reveal()}
  ipcMain.on('edge-state',options);
  ipcMain.on('edge-open',hover);
  let inside;
  function update(){
    if(!main.isVisible()||main.isMinimized()){outside=0;inside=undefined;return}
    const b=main.getBounds(),p=screen.getCursorScreenPoint();
    const over=p.x>=b.x&&p.x<b.x+b.width&&p.y>=b.y&&p.y<b.y+b.height;
    if(inside!==over){
      inside=over;
      main.webContents.send('pointer-inside',over)
    }
    const {horizontal:h,vertical:v}=getDock();
    if(over||!enabled||blocked||busy()||(!h&&!v)){outside=0;return}
    if(!outside)outside=Date.now();
    if(Date.now()-outside<3000)return;
    if(!tab)prepare();
    if(!ready)return;
    const width=h?32:68,height=h?68:32;
    const x=b.x+(h===1?b.width-width:h===-1?0:Math.floor((b.width-width)/2));
    const y=b.y+(v===1?b.height-height:v===-1?0:Math.floor((b.height-height)/2));
    tab.setBounds({x,y,width,height});
    tab.showInactive();
    if(tab.isVisible())main.hide();
    outside=0
  }
  const clock=setInterval(update,180);
  main.on('show',reset);
  screen.on('display-removed',reveal);
  screen.on('display-metrics-changed',reveal);
  main.once('closed',()=>{
    clearInterval(clock);
    screen.off('display-removed',reveal);
    screen.off('display-metrics-changed',reveal);
    ipcMain.off('edge-state',options);
    ipcMain.off('edge-open',hover);
    tab?.destroy()
  });
  return reset
}
