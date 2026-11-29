import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/5d683464-05e3-4dff-a928-b6c41daee7f3';

async function main() {
  console.log('Logging in to API to retrieve session tokens...');
  const loginRes = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cabledesk.com', password: 'Admin@CableDesk123!' }),
  });
  const loginData = await loginRes.json();
  const cookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie')];
  console.log('Login success:', loginData.success);

  let accessToken = '';
  let refreshToken = '';
  for (const c of cookies) {
    if (c.includes('access_token=')) {
      accessToken = c.split('access_token=')[1].split(';')[0];
    }
    if (c.includes('refresh_token=')) {
      refreshToken = c.split('refresh_token=')[1].split(';')[0];
    }
  }

  console.log('Launching headless Chrome on port 9222...');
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

  if (!versionData) {
    chromeProc.kill();
    throw new Error('Chrome CDP unreachable');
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
  await send('Network.enable');
  await send('Page.enable');

  await send('Network.setCookie', {
    name: 'access_token',
    value: accessToken,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
  });

  await send('Network.setCookie', {
    name: 'refresh_token',
    value: refreshToken,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
  });

  const routes = [
    { url: 'http://localhost:3000/', filename: 'sidebar-dashboard.png' },
    { url: 'http://localhost:3000/users', filename: 'users-management.png' },
    { url: 'http://localhost:3000/reports', filename: 'reports-module.png' },
    { url: 'http://localhost:3000/services', filename: 'services-management.png' },
    { url: 'http://localhost:3000/settings', filename: 'settings-module.png' },
    { url: 'http://localhost:3000/clients', filename: 'clients-management.png' },
  ];

  for (const r of routes) {
    console.log(`Navigating to ${r.url}...`);
    await send('Page.navigate', { url: r.url });
    await new Promise((res) => setTimeout(res, 2200));

    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const outPath = path.join(ARTIFACT_DIR, r.filename);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved screenshot to: ${outPath}`);
  }

  ws.close();
  chromeProc.kill();
  console.log('All screenshots captured successfully!');
}

main().catch((err) => {
  console.error('Capture error:', err);
  process.exit(1);
});

