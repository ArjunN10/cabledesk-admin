const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(ARTIFACTS_DIR, 'scratch', 'chrome_verify_modal_profile_v2');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9245',
      `--user-data-dir=${USER_DATA}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  console.log('Chrome launched on port 9245, PID:', chrome.pid);

  try {
    let wsUrl = '';
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9245/json/list');
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not connect to Chrome DevTools port 9245');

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
    await sleep(2500);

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
    await sleep(2000);

    console.log('3. Navigating to /clients...');
    await send('Page.navigate', { url: 'http://localhost:3000/clients' });
    await sleep(3500);

    // Open Collect modal on Zara Sheikh
    console.log('4. Clicking Collect button...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const btn = buttons.find(b => b.textContent && b.textContent.includes('Collect') && !b.textContent.includes('Collected'));
          if (btn) btn.click();
        })()
      `,
    });
    await sleep(1500);

    // Enter partial payment 200 using React value setter
    console.log('5. Entering partial payment 200...');
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const input = document.querySelector('input[type="number"]');
          if (input) {
            const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            nativeSetter.call(input, '200');
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        })()
      `,
    });
    await sleep(1000);

    // Screenshot of partial rollover notice in modal
    const shotPartial = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'agent-collection-modal-partial-rollover.png'),
      Buffer.from(shotPartial.result.data, 'base64')
    );
    console.log('Saved agent-collection-modal-partial-rollover.png');

    // Close modal
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const closeBtn = document.querySelector('button[aria-label="Close modal"]');
          if (closeBtn) closeBtn.click();
        })()
      `,
    });
    await sleep(800);

    // Get the first Dashboard link href
    console.log('6. Finding first Dashboard link...');
    const dashHref = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const links = Array.from(document.querySelectorAll('a'));
          const dashLink = links.find(a => a.textContent && a.textContent.includes('Dashboard'));
          return dashLink ? dashLink.href : null;
        })()
      `,
      returnByValue: true,
    });

    console.log('Dashboard href:', dashHref.result?.value);
    if (dashHref.result?.value) {
      console.log('Navigating to client 360 profile:', dashHref.result.value);
      await send('Page.navigate', { url: dashHref.result.value });
      await sleep(3500);

      // Scroll to Monthly Subscription section
      await send('Runtime.evaluate', {
        expression: `
          (() => {
            const h = Array.from(document.querySelectorAll('h2, h3')).find(el => el.textContent && el.textContent.includes('Monthly Subscription'));
            if (h) h.scrollIntoView({ behavior: 'instant', block: 'center' });
          })()
        `,
      });
      await sleep(1200);

      const shotGrid = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(
        path.join(ARTIFACTS_DIR, 'agent-client-360-paid-dates-grid.png'),
        Buffer.from(shotGrid.result.data, 'base64')
      );
      console.log('Saved agent-client-360-paid-dates-grid.png');

      // Click Timeline toggle button
      console.log('7. Switching to Timeline view...');
      await send('Runtime.evaluate', {
        expression: `
          (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const timelineBtn = btns.find(b => b.textContent && b.textContent.includes('Timeline'));
            if (timelineBtn) timelineBtn.click();
          })()
        `,
      });
      await sleep(1200);

      const shotTimeline = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(
        path.join(ARTIFACTS_DIR, 'agent-client-360-paid-dates-timeline.png'),
        Buffer.from(shotTimeline.result.data, 'base64')
      );
      console.log('Saved agent-client-360-paid-dates-timeline.png');
    }

    console.log('All steps completed!');
    ws.close();
  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    try {
      chrome.kill();
    } catch (e) {}
  }
}

run();
