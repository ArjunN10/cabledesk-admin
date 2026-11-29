const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(ARTIFACTS_DIR, 'scratch', 'chrome_client_dash_profile3');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9242',
      `--user-data-dir=${USER_DATA}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  console.log('Chrome launched on port 9242, PID:', chrome.pid);

  try {
    let wsUrl = '';
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9242/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect to Chrome DevTools port 9242');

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

    async function evaluate(expression) {
      const res = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      return res.result?.result?.value !== undefined
        ? res.result.result.value
        : res.result?.value;
    }

    await send('Page.enable');
    await send('DOM.enable');

    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 1. Ensure logged in as Super Admin
    console.log('Navigating to login...');
    await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
    await sleep(2000);

    await evaluate(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Super Admin'));
      if (btn) btn.click();
    `);
    await sleep(1500);

    // 2. Navigate to Settings page
    console.log('Navigating to /settings...');
    await send('Page.navigate', { url: 'http://localhost:3000/settings' });
    await sleep(2500);

    // Scroll down to the Reminder Templates and Live Preview section using main scroll container
    await evaluate(`
      const main = document.querySelector('main');
      if (main) main.scrollTop = 500;
    `);
    await sleep(1000);

    // Capture Settings page screenshot
    const shotSettings = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'settings-whatsapp-templates.png'),
      Buffer.from(shotSettings.result.data, 'base64')
    );
    console.log('Saved settings-whatsapp-templates.png');

    // 3. Test clicking a dynamic tag button to verify interactivity!
    console.log('Testing dynamic tag click...');
    await evaluate(`
      const tagBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('{macId}'));
      if (tagBtn) tagBtn.click();
      const main = document.querySelector('main');
      if (main) main.scrollTop = 650;
    `);
    await sleep(800);

    // Capture tag clicked and live preview screenshot
    const shotTagClicked = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'settings-whatsapp-tag-clicked.png'),
      Buffer.from(shotTagClicked.result.data, 'base64')
    );
    console.log('Saved settings-whatsapp-tag-clicked.png');

    // 4. Save changes so the updated template is in the database!
    console.log('Saving settings changes...');
    await evaluate(`
      const saveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Save Changes'));
      if (saveBtn) saveBtn.click();
    `);
    await sleep(1500);

    // 5. Navigate to Clients page to inspect generated WhatsApp URL
    console.log('Navigating to /clients...');
    await send('Page.navigate', { url: 'http://localhost:3000/clients' });
    await sleep(3000);

    // Wait for rows to load
    for (let i = 0; i < 20; i++) {
      const rows = await evaluate('document.querySelectorAll("tbody tr").length');
      if (rows && rows > 0) break;
      await sleep(500);
    }

    const whatsappLinkInfo = await evaluate(`
      (() => {
        const link = document.querySelector('tbody tr:first-child a[href*="wa.me"]');
        if (!link) return { found: false, anyLinks: document.querySelectorAll('a[href*="wa.me"]').length };
        const url = link.getAttribute('href');
        const parsed = new URL(url);
        return {
          found: true,
          href: url,
          phone: parsed.pathname.replace('/', ''),
          decodedMessage: decodeURIComponent(parsed.searchParams.get('text') || '')
        };
      })()
    `);
    console.log('Client Table WhatsApp Link Info:', JSON.stringify(whatsappLinkInfo, null, 2));

    const shotClients = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'clients-table-whatsapp-sync.png'),
      Buffer.from(shotClients.result.data, 'base64')
    );
    console.log('Saved clients-table-whatsapp-sync.png');

    ws.close();
  } finally {
    try {
      chrome.kill('SIGKILL');
    } catch (e) {}
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
