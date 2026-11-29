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
  });

  await new Promise((r) => setTimeout(r, 3000));

  // 2. Navigate to /services (Categories & Subcategories)
  console.log('2. Capturing /services...');
  await send('Runtime.evaluate', { expression: 'window.location.href = "/services"' });
  await new Promise((r) => setTimeout(r, 3000));

  // Click Categories & Subcategories Tab
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const catBtn = buttons.find(b => b.textContent && b.textContent.includes('Categories & Subcategories'));
      if (catBtn) catBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1200));
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-categories-subcategories.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved services-categories-subcategories.png');

  // Click Subscription Plans Tab
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const planBtn = buttons.find(b => b.textContent && b.textContent.includes('Subscription Plans'));
      if (planBtn) planBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1200));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-plans-catalog.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved services-plans-catalog.png');

  // 3. Navigate to /clients (Directory Table with Service & Provider, No Territory)
  console.log('3. Capturing /clients...');
  await send('Runtime.evaluate', { expression: 'window.location.href = "/clients"' });
  await new Promise((r) => setTimeout(r, 3000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-directory-clean.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved clients-directory-clean.png');

  // 4. Open Add Subscriber Modal - Cable TV View (MAC ID activated, Asianet default)
  console.log('4. Capturing Cable TV Onboarding with MAC ID...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const addBtn = buttons.find(b => b.textContent && b.textContent.includes('Add Subscriber'));
      if (addBtn) addBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1500));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-cable-mac.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved client-onboard-cable-mac.png');

  // 5. Switch to Internet Category inside Modal (Dropdown + Multi-provider option)
  console.log('5. Capturing Internet Onboarding with Multi-Provider...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const netBtn = buttons.find(b => b.textContent && b.textContent.trim() === 'Internet');
      if (netBtn) netBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 800));

  // Add 2 secondary providers to demonstrate multi-provider up to 5
  await send('Runtime.evaluate', {
    expression: `
      const addSecBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Add Secondary Provider'));
      if (addSecBtn) {
        addSecBtn.click();
        setTimeout(() => {
          const addSecBtn2 = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Add Secondary Provider'));
          if (addSecBtn2) addSecBtn2.click();
        }, 300);
      }
    `
  });
  await new Promise((r) => setTimeout(r, 1200));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-internet-providers.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved client-onboard-internet-providers.png');

  // 6. Switch to Both (Combo) Category inside Modal (Both Cable MAC + Multi-ISP)
  console.log('6. Capturing Both (Combo) Onboarding...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const bothBtn = buttons.find(b => b.textContent && b.textContent.includes('Both (Combo)'));
      if (bothBtn) bothBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1000));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-both-bundle.png'), Buffer.from(shot.data, 'base64'));
  console.log('Saved client-onboard-both-bundle.png');

  ws.close();
  chromeProc.kill();
  console.log('All verification captures saved successfully!');
}

main().catch(console.error);

