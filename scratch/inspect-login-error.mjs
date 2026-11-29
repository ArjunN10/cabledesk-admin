import { spawn } from 'child_process';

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
await new Promise((r) => setTimeout(r, 2000));

await send('Runtime.evaluate', {
  expression: `
    (async () => {
      const emailInput = document.querySelector('input[type="email"], input[placeholder*="admin"]');
      const passInput = document.querySelector('input[type="password"]');
      const nativeInputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      nativeInputSetter.call(emailInput, 'admin@cabledesk.com');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      nativeInputSetter.call(passInput, 'Admin@CableDesk123!');
      passInput.dispatchEvent(new Event('input', { bubbles: true }));
      
      const submitBtn = document.querySelector('button[type="submit"]');
      submitBtn.click();
    })()
  `,
  awaitPromise: true,
});

await new Promise((r) => setTimeout(r, 2500));
const errorText = await send('Runtime.evaluate', {
  expression: `
    (() => {
      const toast = document.querySelector('[data-sonner-toast]');
      const errBox = document.querySelector('.bg-destructive\\\\/15');
      return {
        toast: toast ? toast.innerText : null,
        errBox: errBox ? errBox.innerText : null,
        body: document.body.innerText.slice(0, 400),
        url: window.location.href
      };
    })()
  `,
  returnByValue: true
});
console.log('Error info:', errorText.result.value);

ws.close();
chromeProc.kill();

