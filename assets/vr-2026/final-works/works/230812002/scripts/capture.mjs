/**
 * capture.mjs —— 用 CDP 精确等待页面就绪后截图（仅用于本地自测）
 * 用法：node scripts/capture.mjs <url> <out.png>
 */
import fs from 'node:fs';

const url = process.argv[2];
const out = process.argv[3];
const port = process.env.CDP_PORT || 9333;

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page');
if (!page) throw new Error('没有可用页面');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => {
  ws.addEventListener('open', r);
  ws.addEventListener('error', j);
});

let id = 0;
const pend = new Map();
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pend.has(msg.id)) {
    pend.get(msg.id)(msg);
    pend.delete(msg.id);
  }
});
const send = (method, params = {}) => new Promise(res => {
  const i = ++id;
  pend.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params }));
});

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// NO_NAV=1：复用已经加载好的页面（大模型不必反复下载/解析），直接截图
const noNav = process.env.NO_NAV === '1';
if (!noNav) {
  await send('Page.navigate', { url });

  let status = '';
  for (let i = 0; i < 80; i++) {
    await new Promise(r => setTimeout(r, 500));
    const r = await send('Runtime.evaluate', {
      expression: `(document.getElementById('bootStatusText')?.textContent || '') + '|' + (window.__app && window.__app.entered ? 'entered' : '')`,
      returnByValue: true,
    });
    status = r.result?.result?.value || '';
    if (status.includes('就绪') || status.includes('失败')) break;
  }
  console.log('status:', status);
}

const evalExpr = process.argv[4];
if (evalExpr) {
  // __snap 由 ?debug 的 4s 定时器创建，只有重新导航时才需要等它出现
  if (!noNav) await new Promise(r => setTimeout(r, 5000));
  // timeout 必须显式给：CDP 默认约 5s，带长等待/等模型的表达式会被掐断
  const r = await send('Runtime.evaluate', {
    expression: evalExpr,
    awaitPromise: true,
    returnByValue: true,
    timeout: Number(process.env.EVAL_TIMEOUT || 60000),
  });
  console.log('eval:', JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.text ?? 'ok'));
}

await new Promise(r => setTimeout(r, noNav ? 700 : 3500));
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved:', out);
ws.close();
process.exit(0);
