import { spawn } from 'child_process';
import fs from 'fs';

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

console.log('Navigating to login...');
await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
await new Promise((r) => setTimeout(r, 2000));

// Fill and click submit button
await send('Runtime.evaluate', {
  expression: `
    (async () => {
      const emailInput = document.querySelector('input[type="email"], input[placeholder*="admin"]');
      const passInput = document.querySelector('input[type="password"]');
      if (emailInput && passInput) {
        // Native value setter for React inputs
        const nativeInputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeInputSetter.call(emailInput, 'admin@cabledesk.com');
        emailInput.dispatchEvent(new Event('input', { bubbles: true }));

        nativeInputSetter.call(passInput, 'Admin@CableDesk123!');
        passInput.dispatchEvent(new Event('input', { bubbles: true }));

        const submitBtn = document.querySelector('button[type="submit"]');
        if (submitBtn) {
          submitBtn.click();
        }
      }
    })()
  `,
});

await new Promise((r) => setTimeout(r, 3000));
const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
console.log('Location after submit button click:', loc.result.value);

ws.close();
chromeProc.kill();

