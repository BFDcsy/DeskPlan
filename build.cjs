const fs = require('node:fs');
const path = require('node:path');
if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('请使用 Windows x64 和 64 位 Node.js 构建。');
}
const runtime = path.dirname(require('electron'));
const out = path.join(__dirname, 'dist', 'DeskPlan');
if (fs.existsSync(out)) throw new Error('dist/DeskPlan 已存在，请先移走旧构建。');
fs.cpSync(runtime, out, { recursive: true });
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'DeskPlan.exe'));
const app = path.join(out, 'resources', 'app');
fs.mkdirSync(app);
for (const name of [
  'app.js', 'dock.js', 'edge.js', 'icon-256.png', 'icon.ico', 'index.html',
  'LICENSE', 'main.js', 'package.json', 'preload.js', 'recovery.js',
  'style.css', 'tab-preload.js', 'tab.html', 'timeline.js'
]) {
  fs.copyFileSync(path.join(__dirname, name), path.join(app, name));
}
console.log(path.join(out, 'DeskPlan.exe'));
