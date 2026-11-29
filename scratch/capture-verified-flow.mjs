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

  console.log('Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 2000));

  console.log('Clicking 1-Click Super Admin login...');
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const superAdminBtn = buttons.find(b => b.textContent && b.textContent.includes('Super Admin'));
      if (superAdminBtn) superAdminBtn.click();
    `,
  });

  // Wait for login redirection to complete
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const loc = await send('Runtime.evaluate', { expression: 'window.location.pathname' });
    console.log('Current pathname:', loc.result.value);
    if (loc.result.value === '/') break;
  }

  await new Promise((r) => setTimeout(r, 2000));

  // Now navigate to /services using client-side router navigation
  console.log('Navigating to /services...');
  await send('Runtime.evaluate', {
    expression: 'window.location.href = "/services"'
  });
  await new Promise((r) => setTimeout(r, 3000));

  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-plans-catalog.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured services-plans-catalog.png');

  // Switch to Categories & Subcategories tab
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const catBtn = buttons.find(b => b.textContent && b.textContent.includes('Categories & Subcategories'));
      if (catBtn) catBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1500));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'services-categories-subcategories.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured services-categories-subcategories.png');

  // Navigate to /clients
  console.log('Navigating to /clients...');
  await send('Runtime.evaluate', {
    expression: 'window.location.href = "/clients"'
  });
  await new Promise((r) => setTimeout(r, 3000));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'clients-directory-no-territory.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured clients-directory-no-territory.png');

  // Open Add Subscriber Modal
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
  console.log('Captured client-onboard-cable-mac.png');

  // Switch to Internet category inside modal
  await send('Runtime.evaluate', {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const netBtn = buttons.find(b => b.textContent && b.textContent.trim() === 'Internet');
      if (netBtn) netBtn.click();
    `
  });
  await new Promise((r) => setTimeout(r, 1000));

  // Click Add Secondary Provider twice
  await send('Runtime.evaluate', {
    expression: `
      const addSecBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Add Secondary Provider'));
      if (addSecBtn) {
        addSecBtn.click();
      }
    `
  });
  await new Promise((r) => setTimeout(r, 500));
  await send('Runtime.evaluate', {
    expression: `
      const addSecBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Add Secondary Provider'));
      if (addSecBtn) {
        addSecBtn.click();
      }
    `
  });
  await new Promise((r) => setTimeout(r, 1000));

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'client-onboard-internet-providers.png'), Buffer.from(shot.data, 'base64'));
  console.log('Captured client-onboard-internet-providers.png');

  // Switch to Both (Combo) category inside modal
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
  console.log('Captured client-onboard-both-bundle.png');

  ws.close();
  chromeProc.kill();
  console.log('All verification captures saved successfully!');
}

main().catch(console.error);

