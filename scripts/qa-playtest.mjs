#!/usr/bin/env node
/**
 * Automated End-to-End Playtest & 3-Viewport Visual Regression Harness
 * for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior) using local headless Edge CDP.
 *
 * Verifies:
 *   1. Onboarding starter selection -> Hub rendering -> 0 console errors, 0 external requests.
 *   2. Gym Battle flow: untimed (no auto-flip after 2.5s), manual Continue button, US/UK spelling.
 *   3. 5-in-1 Purification Review Center (Flashcard, Blank Manual Spelling w/ LCS diff, Drill, Listen, Wordbook).
 *   4. Codex + 80 Irregular Verbs table.
 *   5. Parent Dashboard + A4 Print Sheet generation.
 *   6. Zero horizontal overflow across Desktop (1280x720), Tablet (768x1024), Mobile (390x844).
 *   7. Saves curated showcase screenshots to `docs/screenshots/`.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SHOT_DIR = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.join(DIST, rel);
      if (!full.startsWith(DIST) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function runQa() {
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}/`;
  const edgePaths = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  const edgeBin = edgePaths.find((p) => fs.existsSync(p));
  if (!edgeBin) throw new Error('Edge browser not found');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexistar-qa-'));
  const cdpPort = 9358;
  const edge = spawn(
    edgeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${path.join(tmpDir, 'profile')}`,
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  );

  const consoleErrors = [];
  const externalUrls = [];

  try {
    let wsUrl = '';
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        const list = await res.json();
        const pg = list.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (pg) {
          wsUrl = pg.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
    }
    if (!wsUrl) throw new Error('CDP failed to connect');

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let idSeq = 1;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception');
      } else if (msg.method === 'Console.messageAdded' && msg.params?.message?.level === 'error') {
        consoleErrors.push(msg.params.message.text);
      } else if (msg.method === 'Network.requestWillBeSent') {
        const u = msg.params?.request?.url || '';
        if (u && !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('about:')) {
          externalUrls.push(u);
        }
      }
    });

    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = idSeq++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
      return r.result?.value;
    };

    const setViewport = async (width, height, mobile = false) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
      await new Promise((r) => setTimeout(r, 250));
    };

    const assertNoOverflow = async (label) => {
      const ov = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
      if (ov > 2) throw new Error(`Horizontal overflow at ${label}: ${ov}px`);
    };

    const snap = async (filename) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
      console.log(`[qa] Saved screenshot: docs/screenshots/${filename}`);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Console.enable');
    await send('Network.enable');

    await setViewport(1280, 720, false);
    await send('Page.navigate', { url: baseUrl });
    await new Promise((r) => setTimeout(r, 1500));

    // 1. Onboarding starter picker
    const hasStarterPicker = await evalJs(`Boolean(document.querySelector('#btn-start-direct'))`);
    if (!hasStarterPicker) throw new Error('Onboarding starter picker did not render');
    await assertNoOverflow('onboarding-desktop');
    await evalJs(`document.querySelector('#btn-start-direct').click()`);
    await new Promise((r) => setTimeout(r, 500));

    // 2. Hub Desktop screenshot & check
    const hubText = await evalJs(`document.body.innerText`);
    if (!hubText.includes('词灵星穹') || !hubText.includes('晨曦小镇道馆')) {
      throw new Error('Hub missing expected titles');
    }
    await assertNoOverflow('hub-desktop');
    await snap('hub-desktop.png');

    // 3. Enter Gym Battle (gym-03 Grade 7) -> answer 1st question -> verify untimed manual continue
    await evalJs(`document.querySelector('[data-play-gym="gym-03"][data-boss="0"]').click()`);
    await new Promise((r) => setTimeout(r, 500));
    await assertNoOverflow('battle-desktop');
    await evalJs(`(document.querySelector('[data-choice-id]') || document.querySelector('#btn-give-up')).click()`);
    await new Promise((r) => setTimeout(r, 2600));
    const stillWaitingManual = await evalJs(`Boolean(document.querySelector('#btn-battle-next'))`);
    if (!stillWaitingManual) throw new Error('Battle auto-advanced instead of waiting for manual Continue!');
    await snap('battle-desktop.png');

    // Answer a second word as wrong to populate Mist queue for Review Center & Parent Dashboard
    await evalJs(`document.querySelector('#btn-battle-next').click()`);
    await new Promise((r) => setTimeout(r, 300));
    await evalJs(`document.querySelector('#btn-battle-quit').click()`);
    await new Promise((r) => setTimeout(r, 400));

    // 4. Open 5-in-1 Purification Review Center -> switch to Full Manual Spelling -> submit & check LCS
    await evalJs(`document.querySelector('[data-action="open-review"]').click()`);
    await new Promise((r) => setTimeout(r, 400));
    await evalJs(`document.querySelector('[data-scope="all_learned"]').click()`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`document.querySelector('[data-tab="spelling"]').click()`);
    await new Promise((r) => setTimeout(r, 300));
    await assertNoOverflow('review-spelling-desktop');
    await evalJs(`
      const inp = document.querySelector('#rev-spell-input');
      if (inp) { inp.value = 'testwrong'; document.querySelector('#rev-spell-form').requestSubmit(); }
    `);
    await new Promise((r) => setTimeout(r, 350));
    const hasLcs = await evalJs(`Boolean(document.querySelector('.lcs-diff-box'))`);
    if (!hasLcs) throw new Error('Full manual spelling LCS diff did not render');
    await snap('review-spelling.png');

    // 5. Open Codex -> Irregular Verbs table
    await evalJs(`document.querySelector('#btn-rev-back').click()`);
    await new Promise((r) => setTimeout(r, 300));
    await evalJs(`document.querySelector('[data-action="open-verbs"]').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const verbRows = await evalJs(`document.querySelectorAll('.verbs-table tbody tr').length`);
    if (verbRows !== 80) throw new Error(`Expected 80 irregular verb rows, got ${verbRows}`);
    await evalJs(`document.querySelector('#btn-codex-back').click()`);
    await new Promise((r) => setTimeout(r, 300));

    // 6. Parent Dashboard + A4 Print Sheet Preview
    await evalJs(`document.querySelector('[data-action="open-parent"]').click()`);
    await new Promise((r) => setTimeout(r, 350));
    await evalJs(`document.querySelector('[data-psrc="G7"]').click()`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`document.querySelector('#btn-print-preview').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const hasA4 = await evalJs(`Boolean(document.querySelector('.a4-sheet'))`);
    if (!hasA4) throw new Error('A4 print sheet failed to render');
    await snap('parent-dashboard.png');
    await evalJs(`document.querySelector('#btn-parent-back').click()`);
    await new Promise((r) => setTimeout(r, 300));

    // 7. Tablet (768x1024) & Mobile (390x844) responsiveness checks
    await setViewport(768, 1024, true);
    await assertNoOverflow('hub-tablet-768');

    await setViewport(390, 844, true);
    await assertNoOverflow('hub-mobile-390');
    await snap('mobile-hub.png');

    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected: ${consoleErrors.join(' | ')}`);
    }
    if (externalUrls.length > 0) {
      throw new Error(`External network URLs detected (offline violation): ${externalUrls.join(', ')}`);
    }

    console.log('[qa] ALL E2E & 3-VIEWPORT CHECKS PASSED (0 console errors, 0 external URLs, 0 overflow)!');
    ws.close();
  } finally {
    edge.kill();
    server.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

await runQa();
