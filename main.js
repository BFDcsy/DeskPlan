const { app, BrowserWindow, Tray, Menu, ipcMain, screen, Notification, shell } = require("electron");
const path = require("path");
const fs = require("fs");

// 任务栏/通知归组用；与 package.json 的 appId 保持一致
app.setAppUserModelId("local.deskplan.widget");

const ICON = path.join(__dirname, "icon.ico");
const pad2 = n => (n < 10 ? "0" + n : "" + n);

let win = null;
let tray, mode='week', saveTimer;
const MIN_W=300, MIN_H=240;
const sizes={day:[340,410],week:[840,490],month:[980,710]};
const [FULL_W,FULL_H]=sizes.week;
/* ---------- 窗口位置记忆（存 userData/win-state.json） ---------- */
const stateFile = () => path.join(app.getPath("userData"), "win-state.json");

function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), "utf8")) || {}; }
  catch (e) { return {}; }
}

const {detect,place}=require('./dock');
let dock={}, displayId, dragging=false, resizing=false;
function displayFor(bounds){
  return screen.getAllDisplays().find(d=>d.id===displayId)||screen.getDisplayMatching(bounds)
}
function persist(){
  if(!win || win.isDestroyed() || win.isMinimized() || win.isMaximized() || dragging || resizing)return;
  clearTimeout(saveTimer);
  const s=loadState(), {x,y,width,height}=win.getBounds();
  Object.assign(s,{x,y,width,height,dock,displayId,[mode]:[width,height]});
  fs.writeFileSync(stateFile(),JSON.stringify(s));
}
function saveState(){
  clearTimeout(saveTimer);
  saveTimer=setTimeout(persist,250);
}
// Choose the screen using the old bounds, before a larger view crosses monitors.
function align(size={},manualMove=false){
  if(!win||win.isDestroyed()||win.isMinimized()||win.isMaximized())return;
  const current=win.getBounds();
  const display=manualMove?screen.getDisplayMatching(current):displayFor(current);
  displayId=display.id;
  if(manualMove)dock=detect(current,display.workArea);
  const target=place({...current,...size},display.workArea,dock);
  if(Object.keys(target).some(k=>current[k]!==target[k]))win.setBounds(target);
  saveState()
}
function finishDrag(){
  if(!dragging&&!resizing)return;
  const manualMove=dragging&&!resizing;
  dragging=resizing=false;
  align({},manualMove)
}
ipcMain.on('mode',(_,next)=>{
  if(!Object.hasOwn(sizes,next)||mode===next)return;
  finishDrag();
  persist();
  mode=next;
  const [width,height]=loadState()[mode]||sizes[mode];
  align({width,height});
});
let resetEdge=()=>{};
function hidePlan(){resetEdge();win.hide()}
ipcMain.on('hide',hidePlan);

const acrylic = process.platform==='win32' && Number(require('os').release().split('.')[2])>=22621;
ipcMain.on('material',(event,on)=>{
  if(acrylic && win && event.sender===win.webContents)win.setBackgroundMaterial(on?'acrylic':'none')
});
function showPlan(){
  if(!win || win.isDestroyed())return;
  resetEdge();
  if(win.isMinimized())win.restore();
  win.setSkipTaskbar(true);
  win.show();
  win.focus();
}
function createWindow() {
  const st = loadState();
  const hasSaved = Number.isFinite(st.x) && Number.isFinite(st.y);
  const width=st.week?.[0]||FULL_W,height=st.week?.[1]||FULL_H;
  const previous={x:st.x,y:st.y,width:st.width||width,height:st.height||height};
  displayId=st.displayId;
  const display=hasSaved?displayFor(previous):screen.getPrimaryDisplay();
  displayId=display.id;
  // Infer the anchor once for legacy profiles. A free window stays free on resize.
  dock=st.dock??(hasSaved?detect(previous,display.workArea):{});
  const init=hasSaved?place({...previous,width,height},display.workArea,dock):{width,height};

  win = new BrowserWindow(Object.assign({
    minWidth: MIN_W,
    minHeight: MIN_H,
    frame: false,               // 无边框：用看板顶栏代替系统标题栏
    transparent: true,          // 桌面透明：可透过应用看到壁纸与桌面图标
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: true,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    backgroundMaterial: 'none',
    icon: ICON,
    title: "桌面计划",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  }, init));

  if (!hasSaved) win.center();

  resetEdge=require('./edge')(win,()=>dock,()=>dragging||resizing);
  win.once('ready-to-show',showPlan);
  win.on('minimize',()=>win.hide());
  win.loadFile(path.join(__dirname, "index.html"));
  win.setMenuBarVisibility(false);

  win.on('will-move',()=>{dragging=true});
  win.on('will-resize',()=>{resizing=true});
  win.on('moved',finishDrag);
  win.on('resized',finishDrag);
  // Also handle Windows exiting a move/size loop without a final bounds change.
  if(process.platform==='win32')win.hookWindowMessage(0x0232,()=>setImmediate(finishDrag));
  const reflow=()=>{if(!dragging&&!resizing)align()};
  screen.on('display-removed',reflow);
  screen.on('display-metrics-changed',reflow);
  win.on('closed',()=>{
    screen.off('display-removed',reflow);
    screen.off('display-metrics-changed',reflow);
    clearTimeout(saveTimer)
  });
  win.on("move", saveState);
  win.on("resize", saveState);
  win.on("close",persist);
  win.on("closed", () => { win = null; });
}

/* ---------- 窗口置顶 ---------- */
function setTop(on) {
  if (!win) return;
  win.setAlwaysOnTop(!!on, "floating");
  if (win.webContents && !win.webContents.isDestroyed()) {
    win.webContents.send("top-changed", !!on);
  }
}

/* ---------- 单实例：重复双击只唤起已有窗口，不会开出两份数据 ---------- */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) { createWindow(); return; }
    showPlan();
  });

  app.whenReady().then(() => {
    require('electron').nativeTheme.themeSource='dark';
    createWindow();

    tray=new Tray(ICON);
    tray.setToolTip('桌面计划');
    tray.on('click',showPlan);
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'显示计划',click:showPlan},
      {label:'隐藏到托盘',click:hidePlan},
      {type:'separator'},
      {label:'退出',click:()=>app.quit()}
    ]));
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

/* ---------- 渲染进程发来的窗口控制指令 ---------- */

ipcMain.on("win-close", () => { if (win) win.close(); });

ipcMain.on("win-set-top", (e, on) => setTop(on));

ipcMain.on("win-get-top", (e) => {
  e.returnValue = win ? win.isAlwaysOnTop() : false;
});

/* 窗口贴合看板：让透明窗口紧贴内容，避免大片透明区域挡住桌面点击 */
ipcMain.on("win-fit", (e, w, h) => {
  if (!win || !Number.isFinite(w) || !Number.isFinite(h)) return;
  const b = win.getBounds();
  const d = Math.abs(b.width - w) > 2 || Math.abs(b.height - h) > 2;
  if (!d) return;
  align({width:Math.ceil(w),height:Math.ceil(h)});
});

/* 开机自启 */
ipcMain.handle("win-get-autolaunch", () => {
  try { return app.getLoginItemSettings().openAtLogin; } catch (e) { return false; }
});

ipcMain.handle("win-set-autolaunch", (e, on) => {
  try {
    app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: false, path: process.execPath });
    return app.getLoginItemSettings().openAtLogin;
  } catch (err) { return false; }
});

/* 让渲染进程知道当前是否在桌面客户端里跑（决定是否显示窗口按钮） */
ipcMain.handle("win-info", () => ({
  desktop: true,
  platform: process.platform
}));

/* 到点提醒：渲染进程到点后请求弹系统通知 */
const activeNotifications = new Set();
ipcMain.handle("notify", (e, payload) => new Promise(resolve => {
  let settled=false;
  const finish=result=>{if(!settled){settled=true;clearTimeout(timer);resolve(result);}};
  const timer=setTimeout(()=>finish({ok:false,reason:"timeout"}),10000);
  try {
    if (!Notification.isSupported()) return finish({ok:false,reason:"unsupported"});
    const n = new Notification({
      title: (payload && payload.title) || "日程提醒",
      body: (payload && payload.body) || "",
      icon: ICON,
      urgency: "critical",
      timeoutType: "never"
    });
    activeNotifications.add(n);
    n.on("show",()=>finish({ok:true}));
    n.on("failed",(event,error)=>{activeNotifications.delete(n);finish({ok:false,reason:String(error)});});
    n.on("close",()=>activeNotifications.delete(n));
    n.on("click", () => { showPlan(); });
    n.show();
  } catch (err) { finish({ok:false,reason:String(err)}); }
}));

/* 每日自动备份：把渲染进程传来的数据快照写进 userData\backups，只留最近 7 份 */
function backupDir() { return path.join(app.getPath("userData"), "backups"); }

function historyFiles(){
  const root=backupDir(), result=[];
  for(const dir of [root,path.join(root,'恢复前')]){
    if(!fs.existsSync(dir)||fs.lstatSync(dir).isSymbolicLink())continue;
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      if(!entry.isFile()||!(/^(日程看板_\d{4}-\d{2}-\d{2}|DeskPlan-[\dT.Z-]+)\.json$/).test(entry.name))continue;
      const file=path.join(dir,entry.name),stat=fs.statSync(file);
      if(stat.size<=10*1024*1024)result.push({file,name:entry.name,when:stat.mtimeMs,safety:dir!==root})
    }
  }
  return result.sort((a,b)=>b.when-a.when)
}
ipcMain.handle('history',e=>e.sender===win.webContents?historyFiles().map(({name,when,safety})=>({name,when,safety})):[]);
ipcMain.handle('history-read',(e,name)=>{
  if(e.sender!==win.webContents)return;
  const hit=historyFiles().find(f=>f.name===name);
  if(hit)return fs.readFileSync(hit.file,'utf8')
});
ipcMain.handle('backup-safety',(e,json)=>{
  try{
    if(e.sender!==win.webContents||typeof json!=='string')return false;
    const dir=path.join(backupDir(),'恢复前');
    fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,'DeskPlan-'+new Date().toISOString().replace(/:/g,'-')+'.json');
    fs.writeFileSync(file,json,{flag:'wx',encoding:'utf8'});
    return fs.readFileSync(file,'utf8')===json
  }catch{return false}
});
ipcMain.handle("backup-save", (e, json) => {
  try {
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date();
    const name = "日程看板_" + d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + ".json";
    const target=path.join(dir,name);
    fs.writeFileSync(target+'.tmp', String(json), 'utf8');
    fs.renameSync(target+'.tmp',target);
    const files = fs.readdirSync(dir).filter(f => /^日程看板_\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    while (files.length > 7) {
      const old = files.shift();
      try { fs.unlinkSync(path.join(dir, old)); } catch (err) { }
    }
    return { ok: true, file: name, kept: fs.readdirSync(dir).filter(f => /^日程看板_\d{4}-\d{2}-\d{2}\.json$/.test(f)).length };
  } catch (err) {
    return { ok: false, msg: String(err && err.message) };
  }
});

ipcMain.handle("open-backup-dir", () => {
  try {
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
    return dir;
  } catch (err) { return ""; }
});

app.on("window-all-closed", () => app.quit());
