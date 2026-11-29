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

  // Navigate to login
  console.log('Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 2000));

  // Click 1-click Super Admin login pill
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

  // Wait for login redirection to dashboard
  await new Promise((r) => setTimeout(r, 3000));

  const routes = [
    { url: 'http://localhost:3000/', filename: 'sidebar-dashboard.png' },
    { url: 'http://localhost:3000/clients', filename: 'clients-management.png' },
    { url: 'http://localhost:3000/users', filename: 'users-management.png' },
    { url: 'http://localhost:3000/reports', filename: 'reports-module.png' },
    { url: 'http://localhost:3000/services', filename: 'services-management.png' },
    { url: 'http://localhost:3000/settings', filename: 'settings-module.png' },
  ];

  for (const r of routes) {
    console.log(`Navigating to ${r.url}...`);
    // Use client-side pushState or Page.navigate
    await send('Page.navigate', { url: r.url });
    await new Promise((res) => setTimeout(res, 3000));

    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const outPath = path.join(ARTIFACT_DIR, r.filename);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log(`Captured: ${r.filename}`);
  }

  ws.close();
  chromeProc.kill();
  console.log('Complete!');
}

main().catch(console.error);

