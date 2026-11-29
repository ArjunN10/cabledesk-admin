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

  console.log('Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 2000));

  await send('Runtime.evaluate', {
    expression: `
      new Promise((resolve) => {
        const emailInput = document.querySelector('input[type="email"], input[placeholder*="admin"]');
        const passInput = document.querySelector('input[type="password"]');
        const nativeInputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeInputSetter.call(emailInput, 'admin@cabledesk.com');
        emailInput.dispatchEvent(new Event('input', { bubbles: true }));
        nativeInputSetter.call(passInput, 'Admin@CableDesk123!');
        passInput.dispatchEvent(new Event('input', { bubbles: true }));
        
        const submitBtn = document.querySelector('button[type="submit"]');
        submitBtn.click();
        resolve(true);
      })
    `,
    awaitPromise: true,
  });

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
    if (loc.result.value === '/') break;
  }
  await new Promise((r) => setTimeout(r, 1000));

  // 1. SERVICES - Subscription Plans Tab
  console.log('Navigating to /services...');
  await send('Page.navigate', { url: 'http://localhost:3000/services' });
  await new Promise((r) => setTimeout(r, 2500));

  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const planBtn = buttons.find(b => b.innerText && b.innerText.includes('Subscription Plans'));
      if (planBtn) planBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1000));
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-plans-catalog.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured services-plans-catalog.png');

  // 2. CLIENTS - Open Add Subscriber Modal
  console.log('Navigating to /clients...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 2500));

  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const addBtn = buttons.find(b => b.innerText && b.innerText.includes('Add Subscriber'));
      if (addBtn) addBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1500));

  // 2A. Internet selection
  console.log('Clicking Internet button...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const netBtn = buttons.find(b => b.innerText && b.innerText.trim().includes('Internet'));
      if (netBtn) netBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1000));

  // Add 2 secondary providers
  console.log('Adding secondary providers...');
  await send('Runtime.evaluate', {
    expression: `
      const addSecBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Add Secondary Provider'));
      if (addSecBtn) {
        addSecBtn.click();
        setTimeout(() => {
          const addSecBtn2 = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Add Secondary Provider'));
          if (addSecBtn2) addSecBtn2.click();
        }, 300);
      }
    `
  });
  await new Promise((r) => setTimeout(r, 1500));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-internet-providers.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured client-onboard-internet-providers.png');

  // 2B. Both (Combo) selection
  console.log('Clicking Both (Combo) button...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const bothBtn = buttons.find(b => b.innerText && b.innerText.includes('Both (Combo)'));
      if (bothBtn) bothBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1200));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-both-bundle.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured client-onboard-both-bundle.png');

  ws.close();
  chromeProc.kill();
  console.log('Done!');
}

main().catch(console.error);
