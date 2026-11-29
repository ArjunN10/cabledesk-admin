import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/5d683464-05e3-4dff-a928-b6c41daee7f3';

async function main() {
  console.log('Logging in to get auth cookies...');
  const loginRes = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cabledesk.com', password: 'Admin@CableDesk123!' }),
  });
  const loginData = await loginRes.json();
  const cookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie')];
  console.log('Login successful:', loginData.success);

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

  console.log('Launching headless Chrome with debugging port 9222...');
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const chromeProc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--window-size=1440,900',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank',
  ]);

  // Wait for Chrome CDP to be available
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
    throw new Error('Chrome CDP not reachable');
  }

  const listRes = await fetch('http://localhost:9222/json/list');
  const pages = await listRes.json();
  const pageWsUrl = pages[0]?.webSocketDebuggerUrl;
  console.log('Connecting to WebSocket:', pageWsUrl);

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

  console.log('Enabling Network and Page...');
  await send('Network.enable');
  await send('Page.enable');

  // Set cookies for localhost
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

  console.log('Navigating to http://localhost:3000/...');
  await send('Page.navigate', { url: 'http://localhost:3000/' });

  // Wait 3 seconds for load and render
  await new Promise((r) => setTimeout(r, 3000));

  console.log('Capturing dark mode screenshot...');
  const darkShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const darkPath = path.join(ARTIFACT_DIR, 'dashboard-dark.png');
  fs.writeFileSync(darkPath, Buffer.from(darkShot.data, 'base64'));
  console.log('Dark mode saved to:', darkPath);

  // Toggle theme to light mode
  console.log('Toggling theme to light mode...');
  await send('Runtime.evaluate', {
    expression: `
      const toggle = document.querySelector('button[aria-label="Toggle theme"]');
      if (toggle) toggle.click();
      else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
      }
    `,
  });

  // Wait 1.5 seconds for theme transition
  await new Promise((r) => setTimeout(r, 1500));

  console.log('Capturing light mode screenshot...');
  const lightShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const lightPath = path.join(ARTIFACT_DIR, 'dashboard-light.png');
  fs.writeFileSync(lightPath, Buffer.from(lightShot.data, 'base64'));
  console.log('Light mode saved to:', lightPath);

  ws.close();
  chromeProc.kill();
  console.log('Finished successfully!');
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
