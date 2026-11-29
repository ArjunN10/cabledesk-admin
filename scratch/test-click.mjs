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

  console.log('Clicking 1-Click Super Admin login...');
  await send('Runtime.evaluate', {
    expression: `
      const quickBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Super Admin'));
      if (quickBtn) quickBtn.click();
    `
  });

  console.log('Polling for redirection to / ...');
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
    console.log(`Poll ${i}: ${loc.result.value}`);
    if (loc.result.value === '/') break;
  }
  await new Promise((r) => setTimeout(r, 1000));

  console.log('Navigating to /clients...');
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 2500));

  // Open Add Subscriber Modal
  console.log('Opening modal...');
  await send('Runtime.evaluate', {
    expression: `
      const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Add Subscriber'));
      if (addBtn) addBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1500));

  // Click Internet button
  console.log('Clicking Internet...');
  await send('Runtime.evaluate', {
    expression: `
      const netBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Internet'));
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

  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-internet-providers.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved client-onboard-internet-providers.png');

  // Click Both (Combo)
  console.log('Clicking Both (Combo)...');
  await send('Runtime.evaluate', {
    expression: `
      const bothBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Both (Combo)'));
      if (bothBtn) bothBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1500));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-both-bundle.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved client-onboard-both-bundle.png');

  ws.close();
  chromeProc.kill();
  console.log('Finished capturing modal states!');
}

main().catch(console.error);