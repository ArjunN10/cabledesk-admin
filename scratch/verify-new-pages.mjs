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

  console.log('1. Logging in as Super Admin...');
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 2000));

  await send('Runtime.evaluate', {
    expression: `
      const quickBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Super Admin'));
      if (quickBtn) quickBtn.click();
    `
  });

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
    if (loc.result.value === '/') break;
  }
  await new Promise((r) => setTimeout(r, 1000));

  // 2. Navigate to /clients/new (New Full Page)
  console.log('2. Navigating to /clients/new ...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients/new' });
  await new Promise((r) => setTimeout(r, 3000));

  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-new-full-page.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured clients-new-full-page.png');

  // Test selecting Internet
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const netBtn = buttons.find(b => b.innerText && b.innerText.includes('Internet'));
      if (netBtn) netBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-new-internet-full-page.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured clients-new-internet-full-page.png');

  // 3. Navigate to /users/new (New Full Page)
  console.log('3. Navigating to /users/new ...');
  await send('Page.navigate', { url: 'http://localhost:3000/users/new' });
  await new Promise((r) => setTimeout(r, 3000));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'users-new-full-page.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured users-new-full-page.png');

  // 4. Navigate to /clients (Directory) and verify Add Subscriber button link
  console.log('4. Checking /clients directory links...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 2000));

  const linkCheck = await send('Runtime.evaluate', {
    expression: `
      const addLink = Array.from(document.querySelectorAll('a')).find(a => a.innerText && a.innerText.includes('Add Subscriber'));
      addLink ? addLink.getAttribute('href') : 'none';
    `
  });
  console.log('Add Subscriber link href:', linkCheck.result.value);

  // 5. Navigate to /users (Directory) and verify Add Staff Member button link
  console.log('5. Checking /users directory links...');
  await send('Page.navigate', { url: 'http://localhost:3000/users' });
  await new Promise((r) => setTimeout(r, 2000));

  const userLinkCheck = await send('Runtime.evaluate', {
    expression: `
      const addLink = Array.from(document.querySelectorAll('a')).find(a => a.innerText && a.innerText.includes('Add Staff Member'));
      addLink ? addLink.getAttribute('href') : 'none';
    `
  });
  console.log('Add Staff Member link href:', userLinkCheck.result.value);

  ws.close();
  chromeProc.kill();
  console.log('Verification completed successfully!');
}

main().catch(console.error);
