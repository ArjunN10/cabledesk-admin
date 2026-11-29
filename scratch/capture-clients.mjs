import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/5d683464-05e3-4dff-a928-b6c41daee7f3';

async function main() {
  const loginRes = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cabledesk.com', password: 'Admin@CableDesk123!' }),
  });
  const cookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie')];

  let accessToken = '';
  let refreshToken = '';
  for (const c of cookies) {
    if (c.includes('access_token=')) accessToken = c.split('access_token=')[1].split(';')[0];
    if (c.includes('refresh_token=')) refreshToken = c.split('refresh_token=')[1].split(';')[0];
  }

  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--window-size=1440,900',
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
  const ws = new WebSocket(pages[0]?.webSocketDebuggerUrl);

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

  await send('Network.setCookie', { name: 'access_token', value: accessToken, domain: 'localhost', path: '/', httpOnly: true });
  await send('Network.setCookie', { name: 'refresh_token', value: refreshToken, domain: 'localhost', path: '/', httpOnly: true });

  // Navigate to clients page
  console.log('Navigating to http://localhost:3000/clients...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 3000));

  console.log('Capturing clients dark mode screenshot...');
  const clientsDark = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-dark.png'), Buffer.from(clientsDark.data, 'base64'));

  // Toggle theme to light mode
  console.log('Toggling theme to light mode...');
  await send('Runtime.evaluate', {
    expression: `
      const toggle = document.querySelector('button[aria-label="Toggle theme"]');
      if (toggle) toggle.click();
    `,
  });
  await new Promise((r) => setTimeout(r, 1500));

  console.log('Capturing clients light mode screenshot...');
  const clientsLight = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-light.png'), Buffer.from(clientsLight.data, 'base64'));

  ws.close();
  chromeProc.kill();
  console.log('Clients screenshots captured successfully!');
}

main().catch(console.error);

