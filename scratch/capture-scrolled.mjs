import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/5d683464-05e3-4dff-a928-b6c41daee7f3';

async function main() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const chromeProc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--window-size=1440,950',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank',
  ]);

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 300));
    try {
      const res = await fetch('http://localhost:9222/json/version');
      if (res.ok) break;
    } catch {}
  }

  const listRes = await fetch('http://localhost:9222/json/list');
  const pages = await listRes.json();
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);

  let id = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const msgId = id++;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });

  await new Promise((r) => (ws.onopen = r));
  await send('Page.enable');
  await send('Runtime.enable');

  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 1500));
  await send('Runtime.evaluate', {
    expression: `Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Super Admin')).click()`
  });
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
    if (loc.result.value === '/') break;
  }

  // 1. Clients new scrolled
  await send('Page.navigate', { url: 'http://localhost:3000/clients/new' });
  await new Promise((r) => setTimeout(r, 2000));
  await send('Runtime.evaluate', { expression: `
    const main = document.querySelector('main') || document.documentElement;
    main.scrollTop = 700;
    window.scrollTo(0, 700);
  ` });
  await new Promise((r) => setTimeout(r, 800));
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-new-full-page-scrolled.png'), Buffer.from(shot.data, 'base64'));

  // 2. Users new scrolled
  await send('Page.navigate', { url: 'http://localhost:3000/users/new' });
  await new Promise((r) => setTimeout(r, 2000));
  await send('Runtime.evaluate', { expression: `
    const main = document.querySelector('main') || document.documentElement;
    main.scrollTop = 500;
    window.scrollTo(0, 500);
  ` });
  await new Promise((r) => setTimeout(r, 800));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'users-new-full-page-scrolled.png'), Buffer.from(shot.data, 'base64'));

  ws.close();
  chromeProc.kill();
  console.log('Scrolled captures saved successfully!');
}

main().catch(console.error);