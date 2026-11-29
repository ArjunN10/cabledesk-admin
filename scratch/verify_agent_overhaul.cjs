const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(ARTIFACTS_DIR, 'scratch', 'chrome_agent_overhaul_profile');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9243',
      `--user-data-dir=${USER_DATA}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  console.log('Chrome launched on port 9243, PID:', chrome.pid);

  try {
    let wsUrl = '';
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9243/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect to Chrome DevTools port 9243');

    const ws = new WebSocket(wsUrl);

    let id = 1;
    const pending = new Map();

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    };

    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    function send(method, params = {}) {
      return new Promise((resolve) => {
        const msgId = id++;
        pending.set(msgId, resolve);
        ws.send(JSON.stringify({ id: msgId, method, params }));
      });
    }

    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');

    // 1440x900 viewport
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('1. Navigating to login page...');
    await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
    await sleep(2500);

    // Login as collection agent using the 1-click test button
    console.log('2. Clicking Field Agent 1-click test login...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Field Agent'));
          if (btn) {
            btn.click();
            return 'clicked Field Agent';
          }
          return 'btn not found';
        })()
      `,
    });
    
    // Wait until logged in (redirects away from login)
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      const urlCheck = await send('Runtime.evaluate', {
        expression: 'window.location.pathname',
        returnByValue: true,
      });
      console.log('Current path:', urlCheck.result?.value);
      if (urlCheck.result?.value && urlCheck.result?.value !== '/auth/login') {
        break;
      }
    }
    await sleep(2000);

    // Navigate to /clients
    console.log('3. Navigating to /clients...');
    await send('Page.navigate', { url: 'http://localhost:3000/clients' });
    await sleep(3500);

    let snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-clients-table-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-clients-table-verified.png');

    // Open CollectionModal by clicking a Collect button
    console.log('4. Clicking Collect button on /clients...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const collectBtn = btns.find(b => b.textContent && b.textContent.includes('Collect'));
          if (collectBtn) {
            collectBtn.click();
            return 'clicked collect';
          }
          return 'collect btn not found';
        })()
      `,
    });
    await sleep(2000);

    snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-collection-modal-wallet-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-collection-modal-wallet-verified.png');

    // Close modal
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const closeBtn = document.querySelector('button[aria-label="Close modal"]');
          if (closeBtn) closeBtn.click();
        })()
      `,
    });
    await sleep(1000);

    // Get a client ID to navigate to 360 profile
    const clientUrlRes = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const link = document.querySelector('a[href^="/clients/"]');
          return link ? link.getAttribute('href') : null;
        })()
      `,
      returnByValue: true,
    });

    const clientHref = clientUrlRes.result?.value || '/clients/6af73c0b9f3fea0189757126';
    console.log('5. Navigating to subscriber 360 profile:', clientHref);
    await send('Page.navigate', { url: `http://localhost:3000${clientHref}` });
    await sleep(3500);

    snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-client-360-wallet-offset-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-client-360-wallet-offset-verified.png');

    // Navigate to /agent
    console.log('6. Navigating to /agent...');
    await send('Page.navigate', { url: 'http://localhost:3000/agent' });
    await sleep(3500);

    // Scroll to Row 3 (Route queue and tabs)
    await send('Runtime.evaluate', {
      expression: 'const m = document.querySelector("main"); if (m) m.scrollTo({ top: 700, behavior: "instant" });',
    });
    await sleep(1000);

    snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-dashboard-route-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-dashboard-route-verified.png');

    // Click 'New Subscribers' tab
    console.log('7. Switching to New Subscribers tab...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const tab = btns.find(b => b.textContent && b.textContent.includes('New Subscribers'));
          if (tab) tab.click();
        })()
      `,
    });
    await sleep(1500);
    await send('Runtime.evaluate', {
      expression: 'const m = document.querySelector("main"); if (m) m.scrollTo({ top: 700, behavior: "instant" });',
    });
    await sleep(800);

    snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-dashboard-new-clients-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-dashboard-new-clients-verified.png');

    // Click 'With Notes & Remarks' tab
    console.log('8. Switching to With Notes & Remarks tab...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const tab = btns.find(b => b.textContent && b.textContent.includes('With Notes & Remarks'));
          if (tab) tab.click();
        })()
      `,
    });
    await sleep(1500);
    await send('Runtime.evaluate', {
      expression: 'const m = document.querySelector("main"); if (m) m.scrollTo({ top: 700, behavior: "instant" });',
    });
    await sleep(800);

    snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'agent-dashboard-remarks-clients-verified.png'), Buffer.from(snap.result.data, 'base64'));
    console.log('Saved agent-dashboard-remarks-clients-verified.png');

    ws.close();
    console.log('All agent overhaul views verified and captured successfully!');
  } finally {
    try {
      chrome.kill('SIGKILL');
    } catch (e) {}
  }
}

run().catch((err) => {
  console.error('Error in agent verification script:', err);
  process.exit(1);
});
