#!/usr/bin/env node
/**
 * Converts all 13 bespoke anime .jpg artworks into optimized .webp assets
 * and renders 4 cohesive cel-shaded Verdantstag (翠叶鹿 1-4阶) portraits at 640x640 .webp
 * via local headless Edge CDP + FFmpeg libwebp.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ART_DIR = path.join(ROOT, 'public', 'assets', 'art');
const BRAIN_DIR = 'C:\\Users\\eddellar\\.gemini\\antigravity\\brain\\91618215-6af5-49ab-8d05-e31144ce6b2c';

fs.mkdirSync(ART_DIR, { recursive: true });

const RASTER_JOBS = [
  { src: 'starport_dawn_background_1796371947505.jpg', dst: 'bg-realm-bridge.webp', w: 1280, h: 720, q: 82 },
  { src: 'emerald_starfield_bg_1796371951946.jpg', dst: 'bg-realm-g7.webp', w: 1280, h: 720, q: 82 },
  { src: 'cloudsea_academy_bg_1796371950622.jpg', dst: 'bg-realm-g8.webp', w: 1280, h: 720, q: 82 },
  { src: 'celestial_summit_hall_1796371952719.jpg', dst: 'bg-realm-g9.webp', w: 1280, h: 720, q: 82 },
  { src: 'mist_leximon_boss_cyan_runes_1796371999924.jpg', dst: 'pet-mist-boss.webp', w: 640, h: 640, q: 84 },
  { src: 'pyrofox_stage1_portrait_1796372322947.jpg', dst: 'pet-fire-1.webp', w: 640, h: 640, q: 84 },
  { src: 'pyrofox_stage2_1796372327710.jpg', dst: 'pet-fire-2.webp', w: 640, h: 640, q: 84 },
  { src: 'pyrofox_stage3_1796372473255.jpg', dst: 'pet-fire-3.webp', w: 640, h: 640, q: 84 },
  { src: 'pyrofox_stage4_legendary_1796372324928.jpg', dst: 'pet-fire-4.webp', w: 640, h: 640, q: 84 },
  { src: 'aquawhale_stage1_1796372329117.jpg', dst: 'pet-water-1.webp', w: 640, h: 640, q: 84 },
  { src: 'aquawhale_stage2_portrait_1796372329023.jpg', dst: 'pet-water-2.webp', w: 640, h: 640, q: 84 },
  { src: 'aquawhale_stage3_1796372423744.jpg', dst: 'pet-water-3.webp', w: 640, h: 640, q: 84 },
  { src: 'aquawhale_stage4_legendary_1796372429407.jpg', dst: 'pet-water-4.webp', w: 640, h: 640, q: 84 },
];

function convertImageToWebp(srcPath, dstPath, w, h, q) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      srcPath,
      '-vf',
      `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`,
      '-c:v',
      'libwebp',
      '-quality',
      String(q),
      '-compression_level',
      '5',
      dstPath,
    ],
    { windowsHide: true },
  );
}

for (const job of RASTER_JOBS) {
  const srcPath = path.join(BRAIN_DIR, job.src);
  const dstPath = path.join(ART_DIR, job.dst);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source art: ${srcPath}`);
  }
  convertImageToWebp(srcPath, dstPath, job.w, job.h, job.q);
  console.log(`[process-art] ${job.dst} (${(fs.statSync(dstPath).size / 1024).toFixed(1)} KiB)`);
}

// High-craft 3/4-angle anime cel-shaded Verdantstag (翠叶鹿 1..4 阶) portrait generator
function buildVerdantstagSvg(stage) {
  const palettes = {
    1: { bg1: '#115e59', bg2: '#09182e', aura: '#6ee7b7', body1: '#ecfdf5', body2: '#86efac', body3: '#15803d', chest: '#fef9c3', eye: '#10b981', accent: '#fde047' },
    2: { bg1: '#0f5132', bg2: '#0b1630', aura: '#34d399', body1: '#f0fdf4', body2: '#5eead4', body3: '#0f766e', chest: '#fef3c7', eye: '#06b6d4', accent: '#facc15' },
    3: { bg1: '#114b5f', bg2: '#111438', aura: '#a7f3d0', body1: '#ffffff', body2: '#6ee7b7', body3: '#047857', chest: '#fef08a', eye: '#34d399', accent: '#fbbf24' },
    4: { bg1: '#1d3b5c', bg2: '#0a0f26', aura: '#fde68a', body1: '#ffffff', body2: '#a7f3d0', body3: '#059669', chest: '#fef9c3', eye: '#38bdf8', accent: '#fbbf24' },
  };
  const p = palettes[stage];

  const stars = Array.from({ length: 34 }, (_, i) => {
    const x = ((i * 149 + 37) % 590) + 25;
    const y = ((i * 97 + 19) % 540) + 25;
    const r = (i % 3) * 0.9 + 1.2;
    const op = (0.3 + (i % 5) * 0.14).toFixed(2);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 3 === 0 ? p.accent : '#ffffff'}" opacity="${op}"/>`;
  }).join('');

  const leaves = Array.from({ length: stage * 3 + 5 }, (_, i) => {
    const x = 70 + ((i * 127) % 500);
    const y = 70 + ((i * 91) % 450);
    const rot = (i * 53) % 360;
    return `<path d="M${x} ${y} Q${x + 12} ${y - 8} ${x + 22} ${y} Q${x + 12} ${y + 8} ${x} ${y} Z" transform="rotate(${rot} ${x} ${y})" fill="${i % 2 === 0 ? p.aura : p.accent}" opacity="0.62"/>`;
  }).join('');

  const antlers =
    stage === 1
      ? `
        <path d="M242 224 C228 198, 212 192, 206 172 C226 172, 244 188, 250 218 Z" fill="#4ade80" stroke="#064e3b" stroke-width="3.5"/>
        <path d="M286 218 C294 190, 312 182, 326 170 C322 190, 306 206, 294 222 Z" fill="#22c55e" stroke="#064e3b" stroke-width="3.5"/>
        <circle cx="212" cy="176" r="6" fill="${p.accent}" filter="url(#glow)"/>
        <circle cx="322" cy="174" r="6" fill="${p.accent}" filter="url(#glow)"/>`
      : stage === 2
        ? `
          <path d="M244 214 C216 170, 178 154, 158 110 M210 166 C202 140, 214 118, 228 106 M186 144 C160 144, 146 134, 134 122" fill="none" stroke="url(#antlerGrad)" stroke-width="11" stroke-linecap="round"/>
          <path d="M294 210 C318 164, 354 148, 376 106 M326 160 C332 134, 322 114, 310 102 M348 140 C372 138, 388 128, 400 116" fill="none" stroke="url(#antlerGrad)" stroke-width="11" stroke-linecap="round"/>
          <path d="M158 110 Q174 96 184 114 Q168 126 158 110 Z" fill="#4ade80"/>
          <path d="M376 106 Q360 92 350 110 Q366 122 376 106 Z" fill="#4ade80"/>
          <circle cx="228" cy="106" r="8" fill="${p.accent}" filter="url(#glow)"/>
          <circle cx="310" cy="102" r="8" fill="${p.accent}" filter="url(#glow)"/>`
        : stage === 3
          ? `
            <circle cx="272" cy="186" r="146" fill="none" stroke="${p.accent}" stroke-width="3" stroke-dasharray="14 10" opacity="0.68"/>
            <path d="M242 204 C208 150, 152 132, 122 76 M202 154 C188 116, 204 88, 222 68 M172 128 C138 130, 114 114, 98 96" fill="none" stroke="url(#antlerGrad)" stroke-width="13" stroke-linecap="round"/>
            <path d="M298 202 C334 148, 392 128, 422 72 M340 150 C354 114, 340 84, 324 66 M372 126 C406 128, 430 112, 446 92" fill="none" stroke="url(#antlerGrad)" stroke-width="13" stroke-linecap="round"/>
            <circle cx="122" cy="76" r="11" fill="#fef08a" filter="url(#glow)"/>
            <circle cx="422" cy="72" r="11" fill="#fef08a" filter="url(#glow)"/>
            <circle cx="222" cy="68" r="8" fill="#6ee7b7"/>
            <circle cx="324" cy="66" r="8" fill="#6ee7b7"/>`
          : `
            <ellipse cx="285" cy="172" rx="224" ry="88" fill="none" stroke="${p.accent}" stroke-width="4" opacity="0.82" transform="rotate(-10 285 172)"/>
            <ellipse cx="285" cy="172" rx="184" ry="64" fill="none" stroke="#6ee7b7" stroke-width="3" stroke-dasharray="12 10" opacity="0.85" transform="rotate(8 285 172)"/>
            <circle cx="278" cy="96" r="30" fill="url(#orbGrad)" filter="url(#glow)"/>
            <path d="M240 198 C202 138, 138 118, 102 54 M198 148 C178 104, 198 72, 222 48 M164 122 C124 124, 96 106, 78 86 M188 86 C168 68, 158 48, 154 32" fill="none" stroke="url(#antlerGrad)" stroke-width="14" stroke-linecap="round"/>
            <path d="M302 196 C344 136, 410 116, 448 52 M346 144 C368 102, 352 68, 330 46 M382 120 C422 122, 452 104, 470 84 M360 84 C380 66, 390 46, 394 30" fill="none" stroke="url(#antlerGrad)" stroke-width="14" stroke-linecap="round"/>
            <circle cx="102" cy="54" r="13" fill="#fef08a" filter="url(#glow)"/>
            <circle cx="448" cy="52" r="13" fill="#fef08a" filter="url(#glow)"/>
            <circle cx="222" cy="48" r="9" fill="#f9a8d4"/><circle cx="330" cy="46" r="9" fill="#f9a8d4"/>`;

  const scaleTransform = stage === 1 ? 'translate(22, 36) scale(0.88)' : stage === 2 ? 'translate(10, 14) scale(0.95)' : 'translate(0, 0) scale(1)';

  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#091428;overflow:hidden;">
  <svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
    <defs>
      <radialGradient id="bg" cx="50%" cy="46%" r="62%">
        <stop offset="0%" stop-color="${p.bg1}"/>
        <stop offset="66%" stop-color="${p.bg2}"/>
        <stop offset="100%" stop-color="#050a18"/>
      </radialGradient>
      <radialGradient id="aura" cx="48%" cy="48%" r="46%">
        <stop offset="0%" stop-color="${p.aura}" stop-opacity="0.5"/>
        <stop offset="68%" stop-color="${p.aura}" stop-opacity="0.08"/>
        <stop offset="100%" stop-color="${p.aura}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="coat" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stop-color="${p.body1}"/>
        <stop offset="56%" stop-color="${p.body2}"/>
        <stop offset="100%" stop-color="${p.body3}"/>
      </linearGradient>
      <linearGradient id="chestGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="100%" stop-color="${p.chest}"/>
      </linearGradient>
      <linearGradient id="antlerGrad" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#059669"/>
        <stop offset="52%" stop-color="#6ee7b7"/>
        <stop offset="100%" stop-color="#fef08a"/>
      </linearGradient>
      <radialGradient id="orbGrad" cx="35%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="50%" stop-color="#fef08a"/>
        <stop offset="100%" stop-color="#34d399"/>
      </radialGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="8" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>

    <rect width="640" height="640" fill="url(#bg)"/>
    <circle cx="320" cy="316" r="286" fill="url(#aura)"/>
    ${stars}
    ${leaves}

    <g transform="${scaleTransform}" transform-origin="320 340">
      <!-- Radiant forest ground pool -->
      <ellipse cx="330" cy="562" rx="196" ry="26" fill="${p.aura}" opacity="0.26"/>
      <ellipse cx="330" cy="562" rx="126" ry="14" fill="#ffffff" opacity="0.16"/>

      <!-- Flowing Emerald Ribbon Tail -->
      <path d="M446 392 C518 360, 560 302, 542 252 C516 286, 488 308, 452 346 C496 346, 544 374, 532 426 C496 418, 466 410, 438 408 Z" fill="url(#antlerGrad)" stroke="#064e3b" stroke-width="4" stroke-linejoin="round"/>

      <!-- Back Legs (graceful deer stance) -->
      <path d="M398 424 C422 468, 436 502, 432 548 L452 548 C462 496, 448 456, 432 414 Z" fill="${p.body3}" stroke="#064e3b" stroke-width="4"/>
      <path d="M276 426 C268 474, 260 508, 258 548 L278 548 C286 508, 294 474, 304 426 Z" fill="${p.body3}" stroke="#064e3b" stroke-width="4"/>

      <!-- Sleek Deer Body (3/4 graceful curve) -->
      <path d="M242 362 C256 332, 344 338, 412 350 C456 358, 476 396, 456 436 C434 468, 326 472, 266 446 C234 432, 228 394, 242 362 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4.5"/>
      <!-- Soft fawn spots / starlight speckles on back -->
      <ellipse cx="364" cy="376" rx="10" ry="6" fill="#fef9c3" opacity="0.82"/>
      <ellipse cx="394" cy="386" rx="8" ry="5" fill="#fef9c3" opacity="0.76"/>
      <ellipse cx="420" cy="374" rx="7" ry="4.5" fill="#fef9c3" opacity="0.72"/>

      <!-- Front Legs -->
      <path d="M244 416 C232 468, 224 510, 224 556 L246 556 C252 512, 264 470, 276 424 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4"/>
      <path d="M372 428 C384 476, 396 512, 396 556 L418 556 C422 508, 410 468, 400 422 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4"/>
      <!-- Hooves -->
      <path d="M222 548 L248 548 L244 562 L218 562 Z" fill="#064e3b"/>
      <path d="M256 540 L280 540 L276 554 L252 554 Z" fill="#064e3b"/>
      <path d="M394 548 L420 548 L416 562 L390 562 Z" fill="#064e3b"/>
      <path d="M430 540 L454 540 L450 554 L426 554 Z" fill="#064e3b"/>

      <!-- Slender Graceful Neck -->
      <path d="M236 374 C232 332, 240 296, 250 264 L314 276 C318 312, 326 346, 336 376 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4.5"/>

      <!-- Fluffy Botanical Leaf Mane / Collar -->
      <path d="M214 342 C242 396, 286 408, 336 374 C324 352, 304 344, 278 346 C252 346, 232 334, 214 342 Z" fill="#10b981" stroke="#064e3b" stroke-width="4"/>
      <path d="M228 352 C254 388, 288 394, 316 372 C294 362, 264 358, 228 352 Z" fill="url(#chestGrad)"/>
      <polygon points="274,362 286,380 274,398 262,380" fill="${p.accent}" stroke="#064e3b" stroke-width="3.5"/>

      <!-- Antlers behind head -->
      ${antlers}

      <!-- Expressive Long Anime Deer Ears -->
      <path d="M224 236 C174 202, 146 226, 174 260 C192 278, 218 274, 234 262 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4"/>
      <path d="M216 242 C184 222, 168 236, 184 254 C196 264, 214 262, 224 254 Z" fill="#a7f3d0"/>
      <path d="M312 232 C358 198, 392 216, 370 252 C356 272, 330 272, 310 260 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4"/>
      <path d="M320 238 C350 218, 368 228, 354 248 C344 260, 326 260, 316 252 Z" fill="#a7f3d0"/>

      <!-- Graceful Anime Fawn/Stag Head (3/4 view with delicate muzzle) -->
      <path d="M212 268 C212 226, 246 202, 282 206 C318 210, 334 242, 326 276 C318 308, 286 324, 244 322 C208 320, 186 306, 184 288 C184 274, 198 270, 212 268 Z" fill="url(#coat)" stroke="#064e3b" stroke-width="4.5"/>
      <!-- Soft cream snout highlight -->
      <path d="M186 288 C192 274, 218 276, 236 292 C238 308, 216 320, 196 312 C186 308, 184 298, 186 288 Z" fill="url(#chestGrad)" opacity="0.92"/>
      <!-- Forehead Starlight Crest -->
      <polygon points="266,216 272,232 288,238 272,244 266,260 260,244 244,238 260,232" fill="${p.accent}" filter="url(#glow)"/>

      <!-- Large Sparkling Anime Doe Eyes -->
      <g>
        <ellipse cx="238" cy="272" rx="15" ry="20" fill="#064e3b"/>
        <ellipse cx="237" cy="275" rx="11.5" ry="15.5" fill="${p.eye}"/>
        <ellipse cx="236" cy="277" rx="7" ry="10" fill="#022c22"/>
        <circle cx="231" cy="264" r="5.5" fill="#ffffff"/>
        <circle cx="242" cy="282" r="2.6" fill="#d1fae5"/>

        <ellipse cx="294" cy="272" rx="16" ry="20" fill="#064e3b"/>
        <ellipse cx="293" cy="275" rx="12" ry="15.5" fill="${p.eye}"/>
        <ellipse cx="292" cy="277" rx="7.5" ry="10" fill="#022c22"/>
        <circle cx="287" cy="264" r="5.5" fill="#ffffff"/>
        <circle cx="298" cy="282" r="2.6" fill="#d1fae5"/>
      </g>
      <!-- Blush, Delicate Deer Nose & Gentle Smile -->
      <ellipse cx="216" cy="292" rx="11" ry="5.5" fill="#fbcfe8" opacity="0.6"/>
      <ellipse cx="308" cy="292" rx="11" ry="5.5" fill="#fbcfe8" opacity="0.5"/>
      <ellipse cx="195" cy="288" rx="6" ry="4" fill="#064e3b"/>
      <path d="M196 298 Q208 308 220 298" fill="none" stroke="#064e3b" stroke-width="3.5" stroke-linecap="round"/>
    </g>
  </svg></body></html>`;
}

async function renderVerdantstagPortraits() {
  const edgePaths = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  const edgeBin = edgePaths.find((p) => fs.existsSync(p));
  if (!edgeBin) throw new Error('Microsoft Edge not found for SVG portrait rasterization');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexistar-art-'));
  const port = 9347;
  const proc = spawn(
    edgeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${path.join(tmpDir, 'profile')}`,
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  );

  try {
    let wsUrl = '';
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        const pages = await res.json();
        const target = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (target) {
          wsUrl = target.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
    }
    if (!wsUrl) throw new Error('Edge CDP failed to start');

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 1;
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = msgId++;
        const onMsg = (ev) => {
          const data = JSON.parse(String(ev.data));
          if (data.id === id) {
            ws.removeEventListener('message', onMsg);
            if (data.error) reject(new Error(data.error.message));
            else resolve(data.result);
          }
        };
        ws.addEventListener('message', onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 640,
      height: 640,
      deviceScaleFactor: 1,
      mobile: false,
    });

    for (const stage of [1, 2, 3, 4]) {
      const htmlPath = path.join(tmpDir, `leaf-${stage}.html`);
      const pngPath = path.join(tmpDir, `leaf-${stage}.png`);
      const webpPath = path.join(ART_DIR, `pet-leaf-${stage}.webp`);
      fs.writeFileSync(htmlPath, buildVerdantstagSvg(stage), 'utf8');
      await send('Page.navigate', { url: `file:///${htmlPath.replace(/\\/g, '/')}` });
      await new Promise((r) => setTimeout(r, 260));
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(pngPath, Buffer.from(data, 'base64'));
      convertImageToWebp(pngPath, webpPath, 640, 640, 86);
      console.log(`[process-art] pet-leaf-${stage}.webp (${(fs.statSync(webpPath).size / 1024).toFixed(1)} KiB)`);
    }

    ws.close();
  } finally {
    proc.kill();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

await renderVerdantstagPortraits();
console.log('[process-art] All 17 WebP artworks ready!');
