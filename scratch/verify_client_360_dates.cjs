const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(ARTIFACTS_DIR, 'scratch', 'chrome_verify_360_profile');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9246',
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
        const res = await fetch('http://127.0.0.1:9246/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect to Chrome DevTools port 9246');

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

    console.log('1. Navigating to login...');
    await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
    await sleep(2000);

    console.log('2. Logging in as Field Agent...');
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
      if (urlCheck.result?.value && urlCheck.result?.value !== '/auth/login') {
        console.log('Logged in, current path:', urlCheck.result?.value);
        break;
      }
    }
    await sleep(1500);

    const clientUrl = 'http://localhost:3000/clients/6af73c0b9f3fea018975711d';
    console.log('3. Navigating to client 360 profile:', clientUrl);
    await send('Page.navigate', { url: clientUrl });
    await sleep(3500);

    // Scroll to the Monthly Subscription section
    console.log('4. Scrolling to Monthly Subscription & Paid History section...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const headings = Array.from(document.querySelectorAll('h3, h2, div'));
          const target = headings.find(el => el.textContent && el.textContent.includes('Monthly Subscription & Paid History'));
          if (target) {
            target.scrollIntoView({ behavior: 'instant', block: 'start' });
          }
        })()
      `,
    });
    await sleep(1000);

    // Make sure we are on 2026 if current year is 2026
    const selectYearRes = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const select = document.querySelector('select');
          if (select) {
            select.value = '2026';
            select.dispatchEvent(new Event('change', { bubbles: true }));
            return 'changed year to 2026';
          }
          return 'no year select';
        })()
      `,
      returnByValue: true,
    });
    console.log('Year selection:', selectYearRes.result?.value);
    await sleep(1500);

    // Capture Grid view
    console.log('5. Capturing Bento Grid view...');
    const shotGrid = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'agent-client-360-paid-dates-grid.png'),
      Buffer.from(shotGrid.result.data, 'base64')
    );
    console.log('Saved agent-client-360-paid-dates-grid.png');

    // Switch to Timeline view
    console.log('6. Switching to Timeline view...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const timelineBtn = btns.find(b => b.textContent && b.textContent.includes('Timeline'));
          if (timelineBtn) timelineBtn.click();
        })()
      `,
    });
    await sleep(1500);

    // Capture Timeline view
    console.log('7. Capturing Timeline view...');
    const shotTimeline = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'agent-client-360-paid-dates-timeline.png'),
      Buffer.from(shotTimeline.result.data, 'base64')
    );
    console.log('Saved agent-client-360-paid-dates-timeline.png');

    console.log('360 Profile verification done!');
    ws.close();
  } catch (err) {
    console.error('Error during 360 verification:', err);
  } finally {
    try {
      chrome.kill();
    } catch (e) {}
  }
}

run();

