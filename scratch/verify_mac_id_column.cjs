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
      '--remote-debugging-port=9241',
      `--user-data-dir=${USER_DATA}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  console.log('Chrome launched on port 9241, PID:', chrome.pid);

  try {
    let wsUrl = '';
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9241/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect to Chrome DevTools port 9241');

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
      return res.result ? res.result.value : null;
    }

    await send('Page.enable');
    await send('DOM.enable');

    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('Navigating to login...');
    await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
    await sleep(2000);

    console.log('Logging in as Super Admin...');
    await evaluate(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Super Admin'));
      if (btn) btn.click();
    `);
    await sleep(1000);

    for (let i = 0; i < 15; i++) {
      await sleep(500);
      const pathname = await evaluate(`window.location.pathname`);
      if (pathname && !pathname.includes('/auth/login')) break;
    }
    await sleep(1500);

    console.log('Navigating to /clients...');
    await send('Page.navigate', { url: 'http://localhost:3000/clients' });
    await sleep(2500);

    // Wait for rows to render
    for (let i = 0; i < 20; i++) {
      const count = await evaluate(`document.querySelectorAll('tbody tr').length`);
      if (count && count > 0) {
        console.log(`Found ${count} subscriber rows in table.`);
        break;
      }
      await sleep(500);
    }

    // Inspect headers and rows
    const tableInfo = await evaluate(`
      ({
        headers: Array.from(document.querySelectorAll('thead th')).map(th => th.innerText.trim()),
        firstRowCells: Array.from(document.querySelectorAll('tbody tr:first-child td')).map(td => td.innerText.trim().replace(/\\n+/g, ' | ')),
        containerWidth: document.querySelector('.overflow-x-auto') ? document.querySelector('.overflow-x-auto').clientWidth : 0,
        tableWidth: document.querySelector('table') ? document.querySelector('table').clientWidth : 0,
        scrollWidth: document.querySelector('.overflow-x-auto') ? document.querySelector('.overflow-x-auto').scrollWidth : 0,
        thWidths: Array.from(document.querySelectorAll('thead th')).map(th => ({ text: th.innerText.trim(), width: Math.round(th.getBoundingClientRect().width) }))
      })
    `);
    console.log('Table layout info:', JSON.stringify(tableInfo, null, 2));

    // Capture Desktop screenshot
    const shotDesktop = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'clients-table-mac-id-column-desktop.png'),
      Buffer.from(shotDesktop.result.data, 'base64')
    );
    console.log('Saved clients-table-mac-id-column-desktop.png');

    // 2. Set Mobile Viewport
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(1000);

    const shotMobile = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'clients-table-mac-id-column-mobile.png'),
      Buffer.from(shotMobile.result.data, 'base64')
    );
    console.log('Saved clients-table-mac-id-column-mobile.png');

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
