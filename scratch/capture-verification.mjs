import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/5d683464-05e3-4dff-a928-b6c41daee7f3';

async function main() {
  console.log('Launching headless Chrome...');
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const chromeProc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--window-size=1440,950',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank',
  ]);

  let versionData = null;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 300));
    try {
      const res = await fetch('http://localhost:9222/json/version');
      versionData = await res.json();
      break;
    } catch {}
  }

  const listRes = await fetch('http://localhost:9222/json/list');
  const pages = await listRes.json();
  const pageWsUrl = pages[0]?.webSocketDebuggerUrl;
  const ws = new WebSocket(pageWsUrl);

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

  // 1. Navigate to login and log in
  console.log('Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 2000));

  console.log('Clicking 1-Click Super Admin login...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const superAdminBtn = buttons.find(b => b.textContent && b.textContent.includes('Super Admin'));
      if (superAdminBtn) {
        superAdminBtn.click();
      }
    `,
  });

  await new Promise((r) => setTimeout(r, 3000));

  // 2. Capture Dashboard with Stationary Sidebar & Sub-menus
  console.log('Capturing Dashboard with fixed sidebar...');
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'sidebar-dashboard-v2.png'), Buffer.from(shot.data, 'base64'));

  // 3. Capture Clients with Pagination
  console.log('Navigating to /clients...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 3000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-pagination.png'), Buffer.from(shot.data, 'base64'));

  // 4. Capture Clients with Add Subscriber modal opened (?new=true)
  console.log('Navigating to /clients?new=true...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients?new=true' });
  await new Promise((r) => setTimeout(r, 3000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-add-subscriber-modal.png'), Buffer.from(shot.data, 'base64'));

  // 5. Capture Users with Pagination
  console.log('Navigating to /users...');
  await send('Page.navigate', { url: 'http://localhost:3000/users' });
  await new Promise((r) => setTimeout(r, 3000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'users-pagination.png'), Buffer.from(shot.data, 'base64'));

  // 6. Capture Reports with Pagination
  console.log('Navigating to /reports...');
  await send('Page.navigate', { url: 'http://localhost:3000/reports' });
  await new Promise((r) => setTimeout(r, 3500));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'reports-pagination.png'), Buffer.from(shot.data, 'base64'));

  // 7. Capture Services with Pagination
  console.log('Navigating to /services...');
  await send('Page.navigate', { url: 'http://localhost:3000/services' });
  await new Promise((r) => setTimeout(r, 3000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-pagination.png'), Buffer.from(shot.data, 'base64'));

  ws.close();
  chromeProc.kill();
  console.log('All verification captures saved successfully!');
}

main().catch(console.error);

