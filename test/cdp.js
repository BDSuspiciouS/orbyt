// Test helper: drive the running Orbyt window over Chrome DevTools Protocol.
// usage: node test/cdp.js eval "<js>"   |   node test/cdp.js shot out.png
const fs = require('fs');
(async () => {
  const [, , mode, arg] = process.argv;
  const targets = await (await fetch('http://127.0.0.1:' + (process.env.CDP_PORT || 9333) + '/json')).json();
  const want = process.env.TARGET || 'index.html';
  const t = targets.find((x) => x.type === 'page' && x.url.includes(want));
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = {};
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  if (mode === 'eval') {
    const r = await send('Runtime.evaluate', { expression: arg, awaitPromise: true, returnByValue: true });
    console.log(JSON.stringify(r.result.result.value ?? r.result.exceptionDetails ?? r.result, null, 1));
  } else {
    const jpg = /\.jpe?g$/i.test(arg);
    const r = await send('Page.captureScreenshot', jpg ? { format: 'jpeg', quality: 88 } : { format: 'png' });
    fs.writeFileSync(arg, Buffer.from(r.result.data, 'base64'));
    console.log('saved', arg);
  }
  ws.close();
})();
