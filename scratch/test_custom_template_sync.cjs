const { spawn } = require('child_process');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3\\scratch\\chrome_client_dash_profile3';

async function check() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9245',
      `--user-data-dir=${USER_DATA}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let wsUrl = '';
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await fetch('http://127.0.0.1:9245/json/list');
      const list = await res.json();
      if (list.length > 0 && list[0].webSocketDebuggerUrl) {
        wsUrl = list[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('Could not connect to Chrome on port 9245');
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 1;
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const msgId = id++;
      const handler = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.id === msgId) {
          ws.removeEventListener('message', handler);
          resolve(msg);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://localhost:3000/settings' });
  await new Promise((r) => setTimeout(r, 2500));

  // Set custom template with {macId} and {clientCode}
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ta = document.querySelector('textarea');
        if (ta) {
          ta.value = 'Hello {clientName} (Account: {clientCode}), your pending dues of {amount} for {service} ({provider}, STB MAC: {macId}) are overdue. Please clear immediately to avoid disconnection. Regards, {businessName}.';
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          ta.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `,
  });
  await new Promise((r) => setTimeout(r, 500));

  // Click Save Changes button
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Save Changes'));
        if (btn) btn.click();
      })()
    `,
  });
  await new Promise((r) => setTimeout(r, 1500));

  // Navigate to /clients and inspect WhatsApp link
  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  await new Promise((r) => setTimeout(r, 3000));

  const evalRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const row = document.querySelector('tbody tr:first-child');
        const link = row ? row.querySelector('a[href*="wa.me"]') : null;
        if (!link) return { error: 'No link found' };
        const url = new URL(link.href);
        return {
          phone: url.pathname.replace('/', ''),
          message: url.searchParams.get('text')
        };
      })()
    `,
    returnByValue: true,
  });
  console.log('Decoded Dynamic WhatsApp Message with MAC ID:', JSON.stringify(evalRes.result?.result?.value || evalRes, null, 2));

  // Capture final screenshot of the table with the active synced WhatsApp
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const ARTIFACTS_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3';
  require('fs').writeFileSync(
    require('path').join(ARTIFACTS_DIR, 'clients-table-whatsapp-dynamic-synced.png'),
    Buffer.from(shot.result.data, 'base64')
  );
  console.log('Saved clients-table-whatsapp-dynamic-synced.png');

  ws.close();
  chrome.kill();
}
check().catch(console.error);
