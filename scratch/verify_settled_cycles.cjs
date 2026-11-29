const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(ARTIFACTS_DIR, 'scratch', 'chrome_verify_360_settled_v2');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9248',
      `--user-data-dir=${USER_DATA}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    let wsUrl = '';
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9248/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect');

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

    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
    await sleep(2500);

    // Login as Field Agent
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Field Agent'));
          if (btn) btn.click();
        })()
      `,
    });

    for (let i = 0; i < 20; i++) {
      await sleep(500);
      const urlCheck = await send('Runtime.evaluate', {
        expression: 'window.location.pathname',
        returnByValue: true,
      });
      if (urlCheck.result?.value && urlCheck.result?.value !== '/auth/login') break;
    }
    await sleep(2000);

    const clientUrl = 'http://localhost:3000/clients/6af73c0b9f3fea018975711d';
    await send('Page.navigate', { url: clientUrl });

    // Wait until profile is fully loaded
    for (let i = 0; i < 30; i++) {
      await sleep(600);
      const loaded = await send('Runtime.evaluate', {
        expression: 'Boolean(document.querySelector("h1") && document.querySelector("h1").textContent.includes("Zara Sheikh"))',
        returnByValue: true,
      });
      if (loaded.result?.value) {
        console.log('Client 360 profile loaded for Zara Sheikh');
        break;
      }
    }
    await sleep(1500);

    // Click Active Cycles tab
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const activeBtn = btns.find(b => b.textContent && b.textContent.includes('Active Cycles'));
          if (activeBtn) activeBtn.click();
        })()
      `,
    });
    await sleep(1000);

    // Scroll to Monthly Subscription section
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const h = Array.from(document.querySelectorAll('h2, h3, div')).find(el => el.textContent && el.textContent.includes('Monthly Subscription'));
          if (h) h.scrollIntoView({ behavior: 'instant', block: 'start' });
        })()
      `,
    });
    await sleep(1000);

    // Capture Grid view
    console.log('Capturing Grid view...');
    const shotActiveGrid = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'agent-client-360-active-grid-dates.png'),
      Buffer.from(shotActiveGrid.result.data, 'base64')
    );
    console.log('Saved agent-client-360-active-grid-dates.png');

    // Switch to Timeline view
    console.log('Switching to Timeline view...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const timelineBtn = btns.find(b => b.textContent && b.textContent.includes('Timeline'));
          if (timelineBtn) timelineBtn.click();
        })()
      `,
    });
    await sleep(1000);

    const shotActiveCycles = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'agent-client-360-active-cycles-dates.png'),
      Buffer.from(shotActiveCycles.result.data, 'base64')
    );
    console.log('Saved agent-client-360-active-cycles-dates.png');

    ws.close();
  } catch (e) {
    console.error(e);
  } finally {
    try {
      chrome.kill();
    } catch (e) {}
  }
}

run();
