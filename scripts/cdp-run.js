/* CDP-помощник для проверки страниц и скриншотов:
   node scripts/cdp-run.js --url http://127.0.0.1:3000/library.html [--out shot.png] [--script file.js] [--width 1280] [--height 900] [--mobile] [--wait 1800] [--full] */
'use strict';
const fs = require('fs');
const http = require('http');

const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
}
const flag = (n) => args.includes('--' + n);

const URL_ = arg('url', 'http://127.0.0.1:3000/');
const OUT = arg('out', '');
const SCRIPT = arg('script', '');
const WIDTH = Number(arg('width', 1280));
const HEIGHT = Number(arg('height', 900));
const MOBILE = flag('mobile');
const WAIT = Number(arg('wait', 1800));
const SCROLL = arg('scroll', '');
const FULL = flag('full');

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (r) => {
      let b = '';
      r.on('data', (c) => (b += c));
      r.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

(async () => {
  /* Всегда отдельная вкладка: cdp-run не должен занимать общие вкладки других агентов */
  const target = await new Promise((resolve, reject) => {
    const req = http.request('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' }, (r) => {
      let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('error', reject); req.end();
  });
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0; const waiting = new Map();
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  });
  function send(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, (m) => m.error ? reject(new Error(m.error.message)) : resolve(m.result));
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: MOBILE ? 2 : 1, mobile: MOBILE });
  if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL_ });
  await new Promise((r) => setTimeout(r, WAIT));
  if (SCROLL) {
    await send('Runtime.evaluate', { expression: 'window.scrollTo({top: ' + Number(SCROLL) + ', behavior: "auto"});' });
    await new Promise((r) => setTimeout(r, 900));
  }
  if (SCRIPT) {
    const code = fs.readFileSync(SCRIPT, 'utf8');
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
    const val = r.result && r.result.value !== undefined ? r.result.value : r;
    const txt = OUT + '.json';
    try { fs.writeFileSync(txt, JSON.stringify(val, null, 1)); console.log('SCRIPT RESULT FILE:', txt); } catch (e) {}
    console.log('SCRIPT RESULT:', JSON.stringify(val));
    if (r.exceptionDetails) console.log('SCRIPT EXC:', JSON.stringify(r.exceptionDetails.text || r.exceptionDetails));
    await new Promise((r2) => setTimeout(r2, 600));
  }
  if (OUT) {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
    console.log('SCREENSHOT:', OUT);
  }
  ws.close();
  try { await new Promise((resolve) => { const req = http.request('http://127.0.0.1:9222/json/close/' + target.id, { method: 'GET' }, (r) => { r.on('data', () => {}); r.on('end', resolve); }); req.on('error', resolve); req.end(); }); } catch (e) {}
  process.exit(0);
})().catch((e) => { console.error('CDP ERROR:', e.message); process.exit(1); });
