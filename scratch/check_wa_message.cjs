const { spawn } = require('child_process');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\5d683464-05e3-4dff-a928-b6c41daee7f3\\scratch\\chrome_client_dash_profile3';

async function check() {
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9244',
      `--user-data-dir=${USER_DATA}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let wsUrl = '';
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await fetch('http://127.0.0.1:9244/json/list');
      const list = await res.json();
      if (list.length > 0 && list[0].webSocketDebuggerUrl) {
        wsUrl = list[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('Could not connect to Chrome on port 9244');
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
  await send('Page.navigate', { url: 'http://localhost:3000/auth/login' });
  await new Promise((r) => setTimeout(r, 1500));
  await send('Runtime.evaluate', {
    expression: `
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Super Admin'));
      if (btn) btn.click();
    `,
  });
  await new Promise((r) => setTimeout(r, 1500));

  await send('Page.navigate', { url: 'http://localhost:3000/clients' });
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const check = await send('Runtime.evaluate', {
      expression: 'document.querySelectorAll("tbody tr").length',
      returnByValue: true,
    });
    if (check.result?.result?.value > 0) break;
  }
  const evalRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const row = document.querySelector('tbody tr:first-child');
        const links = Array.from(document.querySelectorAll('a')).map(a => a.href);
        const waLinks = links.filter(h => h.includes('wa.me'));
        return {
          rowFound: !!row,
          rowCount: document.querySelectorAll('tbody tr').length,
          allLinksCount: links.length,
          waLinksCount: waLinks.length,
          firstWaLink: waLinks[0] ? {
            href: waLinks[0],
            decoded: decodeURIComponent(waLinks[0])
          } : null
        };
      })()
    `,
    returnByValue: true,
  });
  console.log('Eval response:', JSON.stringify(evalRes, null, 2));
  ws.close();
  chrome.kill();
}
check().catch(console.error);
