#!/usr/bin/env node
/**
 * Automated End-to-End Playtest & 3-Viewport Visual Regression Harness
 * for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior v1.1.0) using local headless Edge CDP.
 *
 * Verifies:
 *   1. Onboarding starter selection -> Hub rendering -> 0 console errors, 0 external requests.
 *   2. Gym Battle flow: untimed (no auto-flip after 2.5s), manual Continue button, clean correct answer UI.
 *   3. Wrong-answer bilingual whole-sentence CN translation (both sentence-stem & injected example-box)
 *      + mandatory instant-recall auto-masked spelling remediation:
 *        - Next button locked + Enter/Space blocked until passed
 *        - No masking before typing; `.is-remediation-masked` on first typed char
 *        - `👀 看一眼` peek toggle + re-mask on next char
 *        - Paste blocking + keyboard isolation (`r`, `1`, ` `)
 *        - Typo retry LCS diff + unlimited retries
 *        - US/UK dual-variant acceptance (`flavor` <-> `flavour`)
 *        - 220ms Enter cooldown on pass + Mist preservation
 *      across Main Gym Battle AND Review Center Tab 2 (Spelling) + Tab 3 (Drill).
 *   4. Codex + 80 Irregular Verbs table.
 *   5. Parent Dashboard + A4 Print Sheet generation.
 *   6. Zero horizontal overflow across Desktop (1280x720), Tablet (768x1024), Mobile (390x844),
 *      plus >= 52px mobile remediation touch targets.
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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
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
  const cdpPort = 9400 + (process.pid % 400);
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
    ws.addEventListener('close', () => {
      for (const { reject } of pending.values()) {
        reject(new Error('CDP WebSocket closed unexpectedly'));
      }
      pending.clear();
    });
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
        if (
          u &&
          !u.startsWith('http://127.0.0.1') &&
          !u.startsWith('data:') &&
          !u.startsWith('blob:') &&
          !u.startsWith('about:')
        ) {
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

    const typeText = async (text) => {
      for (const ch of text) {
        if (ch === ' ') {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ' });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' });
        } else {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
        }
      }
    };

    const pressEnter = async () => {
      await send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        text: '\r',
      });
      await send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
    };

    // Helper: load all lexicon items into window.__qaItems for deterministic right/wrong matching
    const loadQaLexicon = async () => {
      await evalJs(`(async () => {
        if (window.__qaItems) return;
        const packs = ['tier0-primary.json', 'tier1-grade7.json', 'tier2-grade8.json', 'tier3-grade9.json', 'tier4-phrases.json'];
        const all = [];
        for (const p of packs) {
          const r = await fetch('./data/' + p);
          all.push(...(await r.json()));
        }
        window.__qaItems = all;
        window.__qaByHw = new Map(all.map(x => [x.headword, x]));
      })()`);
    };

    // Helper: run full remediation E2E verification on an active wrong-answer card
    const verifyRemediationFlow = async ({ cardSel, nextBtnSel, targetWord, headword, expectSentenceCn, isExampleBox, label }) => {
      // 1. Next button must be locked before remediation
      const locked = await evalJs(`Boolean(document.querySelector('${nextBtnSel}')?.disabled)`);
      assert(locked, `${label}: Next button must be disabled before remediation`);

      // 2. Enter / Space outside input must NOT advance
      await evalJs(`document.activeElement?.blur()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' });
      await pressEnter();
      await new Promise((r) => setTimeout(r, 120));
      const stillPresent = await evalJs(`Boolean(document.querySelector('${nextBtnSel}')?.disabled)`);
      assert(stillPresent, `${label}: Space/Enter must not advance while remediation locked`);

      // 3. Whole-sentence CN translation rendered & non-sentence example box check
      const cnInfo = await evalJs(`(() => {
        const cnEl = document.querySelector('[data-remediation="sentence-cn"]');
        const exBox = document.querySelector('[data-remediation="example-box"]');
        const filled = document.querySelector('.cloze-blank-filled[data-remediation-mask="word"]');
        const card = document.querySelector('${cardSel}');
        return {
          cnText: cnEl ? cnEl.textContent.trim() : '',
          hasExBox: Boolean(exBox),
          hasFilled: Boolean(filled),
          maskedInitially: Boolean(card?.classList.contains('is-remediation-masked')),
        };
      })()`);
      assert(cnInfo.cnText === expectSentenceCn, `${label}: expected sentence CN "${expectSentenceCn}", got "${cnInfo.cnText}"`);
      assert(cnInfo.hasFilled, `${label}: expected filled blank wrapped with data-remediation-mask="word"`);
      assert(cnInfo.hasExBox === isExampleBox, `${label}: expected hasExBox=${isExampleBox}, got ${cnInfo.hasExBox}`);
      assert(!cnInfo.maskedInitially, `${label}: card must NOT be masked before typing begins`);

      // 4. Paste blocking check
      const pasteBlocked = await evalJs(`(() => {
        const inp = document.querySelector('[data-remediation="input"]');
        if (!inp) return false;
        const ev = new Event('paste', { bubbles: true, cancelable: true });
        inp.dispatchEvent(ev);
        return ev.defaultPrevented;
      })()`);
      assert(pasteBlocked, `${label}: paste must be prevented on remediation input`);

      // 5. Focus input, type 1st char (or 'r' to test keyboard isolation!) -> auto-mask activates
      await evalJs(`document.querySelector('[data-remediation="input"]').focus()`);
      await typeText('r');
      await new Promise((r) => setTimeout(r, 80));
      const maskCheck = await evalJs(`(() => {
        const card = document.querySelector('${cardSel}');
        const inp = document.querySelector('[data-remediation="input"]');
        const maskEl = document.querySelector('[data-remediation-mask="word"]');
        const cnEl = document.querySelector('[data-remediation="sentence-cn"]');
        return {
          masked: Boolean(card?.classList.contains('is-remediation-masked')),
          val: inp?.value || '',
          maskColor: maskEl ? getComputedStyle(maskEl).color : '',
          cnColor: cnEl ? getComputedStyle(cnEl).color : '',
        };
      })()`);
      assert(maskCheck.masked, `${label}: typing char #1 must apply .is-remediation-masked`);
      assert(maskCheck.val === 'r', `${label}: typing "r" while focused must not be hijacked, got "${maskCheck.val}"`);
      assert(maskCheck.maskColor === 'rgba(0, 0, 0, 0)', `${label}: masked word color must be transparent, got ${maskCheck.maskColor}`);
      assert(maskCheck.cnColor !== 'rgba(0, 0, 0, 0)', `${label}: sentence-cn must stay visible while masked`);

      // 5b. Verify zero visible (non-transparent) leaks of targetWord / headword inside card while masked
      const leakedTargets = await evalJs(`(() => {
        const card = document.querySelector('${cardSel}');
        if (!card) return ['missing-card'];
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        const visibleParts = [];
        let node;
        while ((node = walker.nextNode())) {
          const txt = node.textContent || '';
          if (!txt.trim()) continue;
          const el = node.parentElement;
          if (!el) continue;
          const st = getComputedStyle(el);
          if (st.color === 'rgba(0, 0, 0, 0)' || st.display === 'none' || st.visibility === 'hidden') continue;
          visibleParts.push(txt);
        }
        const combined = visibleParts.join(' ');
        const targets = ${JSON.stringify(Array.from(new Set([targetWord, ...(headword ? [headword] : [])])).filter((w) => w && w.length >= 2))};
        const leaked = [];
        for (const t of targets) {
          const esc = t.replace(/[^a-zA-Z0-9\s'-]/g, (ch) => '\\\\' + ch);
          const re = new RegExp('(?<![a-zA-Z])' + esc + '(?![a-zA-Z])', 'i');
          if (re.test(combined)) leaked.push(t);
        }
        return leaked;
      })()`);
      assert(leakedTargets.length === 0, `${label}: visible text leaked target word(s) while masked: ${JSON.stringify(leakedTargets)}`);

      // 6. Peek button toggles visibility; next char re-masks
      await evalJs(`document.querySelector('[data-remediation="peek-btn"]').click()`);
      await new Promise((r) => setTimeout(r, 60));
      const unmaskedOnPeek = await evalJs(`!document.querySelector('${cardSel}').classList.contains('is-remediation-masked')`);
      assert(unmaskedOnPeek, `${label}: peek button must unmask`);
      await typeText('1');
      await new Promise((r) => setTimeout(r, 60));
      const remaskedOnType = await evalJs(`document.querySelector('${cardSel}').classList.contains('is-remediation-masked')`);
      assert(remaskedOnType, `${label}: typing next char after peek must re-mask (and "1" must not hijack)`);

      // 7. Wrong remediation submit -> keeps Next locked, shows LCS diff, unmasks briefly
      await pressEnter();
      await new Promise((r) => setTimeout(r, 80));
      const wrongRetry = await evalJs(`(() => {
        const nextBtn = document.querySelector('${nextBtnSel}');
        const errBox = document.querySelector('[data-remediation="error-diff"]');
        const card = document.querySelector('${cardSel}');
        return {
          stillLocked: Boolean(nextBtn?.disabled),
          hasDiff: Boolean(errBox && errBox.querySelector('.lcs-diff-box')),
          unmaskedOnErr: !card?.classList.contains('is-remediation-masked'),
        };
      })()`);
      assert(wrongRetry.stillLocked, `${label}: wrong remediation must keep Next locked`);
      assert(wrongRetry.hasDiff, `${label}: wrong remediation must show LCS diff`);
      assert(wrongRetry.unmaskedOnErr, `${label}: wrong remediation must briefly unmask to show diff`);

      // 8. Clear and type exact/variant target word + Enter -> passes, unlocks Next, 220ms cooldown
      await evalJs(`(() => {
        const inp = document.querySelector('[data-remediation="input"]');
        inp.value = '';
        inp.focus();
      })()`);
      await typeText(targetWord);
      const maskedAgain = await evalJs(`document.querySelector('${cardSel}').classList.contains('is-remediation-masked')`);
      assert(maskedAgain, `${label}: typing target word must re-mask`);
      await pressEnter();
      // Immediately press Enter again (<120ms) to verify 220ms cooldown prevents accidental skip
      await pressEnter();
      await new Promise((r) => setTimeout(r, 80));
      const passInfo = await evalJs(`(() => {
        const nextBtn = document.querySelector('${nextBtnSel}');
        const passMsg = document.querySelector('[data-remediation="pass-msg"]');
        const card = document.querySelector('${cardSel}');
        return {
          hasNextBtn: Boolean(nextBtn),
          unlocked: Boolean(nextBtn && !nextBtn.disabled),
          passText: passMsg ? passMsg.textContent.trim() : '',
          unmasked: !card?.classList.contains('is-remediation-masked'),
        };
      })()`);
      assert(passInfo.hasNextBtn, `${label}: 220ms Enter cooldown must prevent immediate skip`);
      assert(passInfo.unlocked, `${label}: passing remediation must unlock Next button`);
      assert(passInfo.passText.includes('拼写纠错通过'), `${label}: expected pass message, got "${passInfo.passText}"`);
      assert(passInfo.unmasked, `${label}: passing remediation must remove .is-remediation-masked`);
      await new Promise((r) => setTimeout(r, 200));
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
    assert(hasStarterPicker, 'Onboarding starter picker did not render');
    await assertNoOverflow('onboarding-desktop');
    await evalJs(`document.querySelector('#btn-start-direct').click()`);
    await new Promise((r) => setTimeout(r, 500));

    // 2. Hub Desktop screenshot & check
    const hubText = await evalJs(`document.body.innerText`);
    assert(hubText.includes('词灵星穹') && hubText.includes('晨曦小镇道馆'), 'Hub missing expected titles');
    await assertNoOverflow('hub-desktop');
    await snap('hub-desktop.png');
    await loadQaLexicon();

    // 3. Enter Gym Battle (gym-03 Grade 7)
    await evalJs(`document.querySelector('[data-play-gym="gym-03"][data-boss="0"]').click()`);
    await new Promise((r) => setTimeout(r, 500));
    await assertNoOverflow('battle-desktop');

    // 3a. Answer Q1 CORRECT -> verify clean UI (no remediation), untimed manual continue
    const q1Item = await evalJs(`(() => {
      const hw = document.querySelector('.big-word')?.textContent?.trim();
      const it = hw ? window.__qaByHw.get(hw) : null;
      const btns = Array.from(document.querySelectorAll('[data-choice-id]'));
      if (it && btns.length > 0) {
        const okBtn = btns.find(b => b.dataset.choiceId === it.id);
        if (okBtn) okBtn.click();
        return it;
      }
      return null;
    })()`);
    assert(q1Item, 'Q1 item lookup failed in gym-03');
    await new Promise((r) => setTimeout(r, 2600));
    const q1Clean = await evalJs(`(() => ({
      stillWaiting: Boolean(document.querySelector('#btn-battle-next')),
      nextEnabled: !document.querySelector('#btn-battle-next')?.disabled,
      hasRemBox: Boolean(document.querySelector('[data-remediation="spell-box"]')),
    }))()`);
    assert(q1Clean.stillWaiting, 'Battle auto-advanced instead of waiting for manual Continue!');
    assert(q1Clean.nextEnabled, 'Correct answer must keep Next enabled');
    assert(!q1Clean.hasRemBox, 'Correct answer must NOT show remediation box');
    await snap('battle-desktop.png');

    await evalJs(`document.querySelector('#btn-battle-next').click()`);
    await new Promise((r) => setTimeout(r, 350));

    // 3b. Answer Q2 WRONG (detect whether prompt has .prompt-sentence based on salt parity)
    const q2Info = await evalJs(`(() => {
      const hasSentence = Boolean(document.querySelector('.prompt-sentence'));
      const hw = document.querySelector('.big-word')?.textContent?.trim();
      const it = hw ? window.__qaByHw.get(hw) : null;
      const btns = Array.from(document.querySelectorAll('[data-choice-id]'));
      if (it && btns.length > 0) {
        const wrongBtn = btns.find(b => b.dataset.choiceId !== it.id);
        if (wrongBtn) wrongBtn.click();
        return { item: it, hasSentence };
      }
      return null;
    })()`);
    assert(q2Info?.item, 'Q2 item lookup failed in gym-03');
    await new Promise((r) => setTimeout(r, 250));
    await verifyRemediationFlow({
      cardSel: '.prompt-card',
      nextBtnSel: '#btn-battle-next',
      targetWord: q2Info.item.headword,
      expectSentenceCn: q2Info.item.cloze.cn_translation,
      isExampleBox: !q2Info.hasSentence,
      label: q2Info.hasSentence ? 'battle-q2-sentence-stem' : 'battle-q2-example-box',
    });
    // Verify Mist preserved after passing remediation
    const q2Mist = await evalJs(`JSON.parse(localStorage.getItem('lexistar_cn_junior_save_v1')).cards['${q2Info.item.id}'].isMist`);
    assert(q2Mist === true, 'Battle Q2: passing remediation must NOT clear isMist');

    await evalJs(`document.querySelector('#btn-battle-next').click()`);
    await new Promise((r) => setTimeout(r, 350));

    // 3c. Answer Q3 WRONG (covers the opposite stem format from Q2!)
    const q3Info = await evalJs(`(() => {
      const hasSentence = Boolean(document.querySelector('.prompt-sentence'));
      const hw = document.querySelector('.big-word')?.textContent?.trim();
      const it = hw ? window.__qaByHw.get(hw) : null;
      const btns = Array.from(document.querySelectorAll('[data-choice-id]'));
      if (it && btns.length > 0) {
        const wrongBtn = btns.find(b => b.dataset.choiceId !== it.id);
        if (wrongBtn) wrongBtn.click();
        return { item: it, hasSentence };
      }
      return null;
    })()`);
    assert(q3Info?.item, 'Q3 item lookup failed in gym-03');
    assert(
      q2Info.hasSentence !== q3Info.hasSentence,
      `Expected Q2 and Q3 to cover both sentence-stem and non-sentence formats, got q2=${q2Info.hasSentence}, q3=${q3Info.hasSentence}`,
    );
    await new Promise((r) => setTimeout(r, 250));
    await verifyRemediationFlow({
      cardSel: '.prompt-card',
      nextBtnSel: '#btn-battle-next',
      targetWord: q3Info.item.headword,
      expectSentenceCn: q3Info.item.cloze.cn_translation,
      isExampleBox: !q3Info.hasSentence,
      label: q3Info.hasSentence ? 'battle-q3-sentence-stem' : 'battle-q3-example-box',
    });
    await evalJs(`document.querySelector('#btn-battle-quit').click()`);
    await new Promise((r) => setTimeout(r, 400));

    // 4. Seed US/UK variant Mist item (`g7-0021`: flavor / flavour) with newer timestamp & reload
    await evalJs(`(() => {
      const save = JSON.parse(localStorage.getItem('lexistar_cn_junior_save_v1'));
      const nowIso = new Date(Date.now() + 60000).toISOString();
      const today = nowIso.slice(0, 10);
      save.cards['g7-0021'] = {
        wordId: 'g7-0021',
        stage: 1,
        stageStreak: 0,
        stage2FormatsCleared: [],
        status: 'learning',
        fsrs: { due: nowIso, stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 1, lapses: 1, state: 1, last_review: nowIso },
        avgRtMs: 4000,
        reviewCount: 1,
        correctCount: 0,
        missCount: 9,
        isMist: true,
        isLeech: false,
        firstLearnedDate: today,
        lastSeenDate: today,
        confusedWith: {},
      };
      save.profile.updatedAt = nowIso;
      localStorage.setItem('lexistar_cn_junior_save_v1', JSON.stringify(save));
    })()`);
    await send('Page.reload', { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 1200));
    await loadQaLexicon();

    // 5. Open 5-in-1 Purification Review Center -> Tab 2 Full Manual Spelling (US/UK remediation test!)
    await evalJs(`document.querySelector('[data-action="open-review"]').click()`);
    await new Promise((r) => setTimeout(r, 400));
    await evalJs(`document.querySelector('[data-scope="mist"]').click()`);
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
    assert(hasLcs, 'Full manual spelling LCS diff did not render');
    await snap('review-spelling.png');

    const spExpectCn = await evalJs(`window.__qaByHw.get('flavor').cloze.cn_translation`);
    await verifyRemediationFlow({
      cardSel: '.spell-card',
      nextBtnSel: '#btn-sp-next',
      targetWord: 'flavour', // UK spelling accepted for US headword 'flavor'!
      headword: 'flavor',
      expectSentenceCn: spExpectCn,
      isExampleBox: true,
      label: 'review-tab2-us-uk-spelling',
    });
    const hasVariantBadge = await evalJs(`Boolean(document.querySelector('[data-remediation="pass-msg"] .variant-ok-badge'))`);
    assert(hasVariantBadge, 'Tab 2 US/UK variant remediation must display variant-ok-badge');
    const spMistPreserved = await evalJs(`JSON.parse(localStorage.getItem('lexistar_cn_junior_save_v1')).cards['g7-0021'].isMist`);
    assert(spMistPreserved === true, 'Tab 2: passing remediation must NOT clear isMist');
    await evalJs(`document.querySelector('#btn-sp-next').click()`);
    await new Promise((r) => setTimeout(r, 250));

    // 6. Review Center Tab 3 Story-free Drill -> trigger wrong answer -> verify remediation
    await evalJs(`document.querySelector('[data-tab="drill"]').click()`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`document.querySelector('#btn-dr-start').click()`);
    await new Promise((r) => setTimeout(r, 300));

    const drWrongSetup = await evalJs(`(() => {
      const choiceBtns = Array.from(document.querySelectorAll('[data-dr-choice]'));
      if (choiceBtns.length > 0) {
        const wrongBtn = choiceBtns.find(b => b.dataset.drChoice === '0');
        if (wrongBtn) wrongBtn.click();
      } else {
        const inp = document.querySelector('#dr-spell-input');
        if (inp) { inp.value = 'wrongdrill'; document.querySelector('#dr-spell-form').requestSubmit(); }
      }
      const hw = document.querySelector('.fb-headword span[data-remediation-mask]')?.textContent?.trim()
        || document.querySelector('.fb-headword')?.textContent?.trim().split(' ')[0];
      const it = hw ? window.__qaByHw.get(hw) : null;
      return it ? { headword: it.headword, cn: it.cloze.cn_translation, hasExBox: Boolean(document.querySelector('[data-remediation="example-box"]')) } : null;
    })()`);
    assert(drWrongSetup, 'Tab 3 drill wrong setup failed');
    await new Promise((r) => setTimeout(r, 250));
    await verifyRemediationFlow({
      cardSel: '.prompt-card',
      nextBtnSel: '#btn-dr-next',
      targetWord: drWrongSetup.headword,
      expectSentenceCn: drWrongSetup.cn,
      isExampleBox: drWrongSetup.hasExBox,
      label: 'review-tab3-drill',
    });

    // Trigger another wrong answer in Drill to test 390x844 mobile & 768x1024 tablet remediation layout
    await evalJs(`document.querySelector('#btn-dr-next').click()`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`(() => {
      const choiceBtns = Array.from(document.querySelectorAll('[data-dr-choice]'));
      if (choiceBtns.length > 0) {
        const wrongBtn = choiceBtns.find(b => b.dataset.drChoice === '0');
        if (wrongBtn) wrongBtn.click();
      } else {
        const inp = document.querySelector('#dr-spell-input');
        if (inp) { inp.value = 'wrongdrill'; document.querySelector('#dr-spell-form').requestSubmit(); }
      }
    })()`);
    await new Promise((r) => setTimeout(r, 250));

    await setViewport(768, 1024, true);
    await assertNoOverflow('remediation-tablet-768');

    await setViewport(390, 844, true);
    await assertNoOverflow('remediation-mobile-390');
    const mobileBtnHeights = await evalJs(`(() => {
      const peek = document.querySelector('[data-remediation="peek-btn"]')?.getBoundingClientRect().height || 0;
      const submit = document.querySelector('[data-remediation="submit-btn"]')?.getBoundingClientRect().height || 0;
      const next = document.querySelector('#btn-dr-next')?.getBoundingClientRect().height || 0;
      return { peek, submit, next };
    })()`);
    assert(
      mobileBtnHeights.peek >= 52 && mobileBtnHeights.submit >= 52 && mobileBtnHeights.next >= 52,
      `Mobile remediation buttons must be >= 52px, got ${JSON.stringify(mobileBtnHeights)}`,
    );

    // Return to desktop for Codex & Parent Dashboard checks
    await setViewport(1280, 720, false);

    // 7. Open Codex -> Irregular Verbs table
    await evalJs(`document.querySelector('#btn-rev-back').click()`);
    await new Promise((r) => setTimeout(r, 300));
    await evalJs(`document.querySelector('[data-action="open-verbs"]').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const verbRows = await evalJs(`document.querySelectorAll('.verbs-table tbody tr').length`);
    assert(verbRows === 80, `Expected 80 irregular verb rows, got ${verbRows}`);
    await evalJs(`document.querySelector('#btn-codex-back').click()`);
    await new Promise((r) => setTimeout(r, 300));

    // 8. Parent Dashboard + A4 Print Sheet Preview
    await evalJs(`document.querySelector('[data-action="open-parent"]').click()`);
    await new Promise((r) => setTimeout(r, 350));
    await evalJs(`document.querySelector('[data-psrc="G7"]').click()`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`document.querySelector('#btn-print-preview').click()`);
    await new Promise((r) => setTimeout(r, 350));
    const hasA4 = await evalJs(`Boolean(document.querySelector('.a4-sheet'))`);
    assert(hasA4, 'A4 print sheet failed to render');
    await snap('parent-dashboard.png');
    await evalJs(`document.querySelector('#btn-parent-back').click()`);
    await new Promise((r) => setTimeout(r, 300));

    // 9. Tablet (768x1024) & Mobile (390x844) Hub responsiveness checks
    await setViewport(768, 1024, true);
    await assertNoOverflow('hub-tablet-768');

    await setViewport(390, 844, true);
    await assertNoOverflow('hub-mobile-390');
    await snap('mobile-hub.png');

    assert(consoleErrors.length === 0, `Console errors detected: ${consoleErrors.join(' | ')}`);
    assert(externalUrls.length === 0, `External network URLs detected (offline violation): ${externalUrls.join(', ')}`);

    console.log('[qa] ALL v1.1.0 REMEDIATION, E2E & 3-VIEWPORT CHECKS PASSED (0 console errors, 0 external URLs, 0 overflow)!');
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
