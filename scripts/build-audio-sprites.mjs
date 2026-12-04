#!/usr/bin/env node
/**
 * Offline Neural Audio Synthesizer & FFmpeg MP3 Sprite Packer
 * for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior).
 *
 * Generates:
 *   1. Primary US neural voice (`en-US-JennyNeural`) sprites for all 2,350 vocab items
 *      (100 clips/sprite -> g6-01..06, g7-01..05, g8-01..06, g9-01..05, phr-01..03).
 *   2. Dedicated UK-diff contrast sprite (`uk-diff-01.mp3`, `en-GB-SoniaNeural`) for all
 *      items marked `has_uk_audio: true` (~35-55 accent-divergent Zhongkao words).
 *   3. Irregular verbs sprite (`verb-01.mp3`, `en-US-JennyNeural`, speaking "base, past, pp")
 *      for all 80 junior high irregular verbs.
 *
 * Usage:
 *   node scripts/build-audio-sprites.mjs
 *   node scripts/build-audio-sprites.mjs --verify-only
 *   node scripts/build-audio-sprites.mjs --concurrency 8
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const DATA_MANIFEST_PATH = path.join(ROOT, 'public', 'data', 'manifest.json');
const AUDIO_MANIFEST_PATH = path.join(ROOT, 'public', 'data', 'audio-manifest.json');
const SPRITES_DIR = path.join(ROOT, 'public', 'assets', 'audio', 'sprites');
const CACHE_DIR = path.join(ROOT, '.cache', 'audio-clips');
const RAW_DIR = path.join(CACHE_DIR, 'raw');
const WAV_DIR = path.join(CACHE_DIR, 'wav');

const PRIMARY_VOICE = 'en-US-JennyNeural';
const UK_DIFF_VOICE = 'en-GB-SoniaNeural';
const SAMPLE_RATE = 24000;
const MP3_BITRATE = '48k';
const CLIPS_PER_SPRITE = 100;
const LEAD_SILENCE_SEC = 0.05;
const GAP_SILENCE_SEC = 0.14;
const DUR_PAD_SEC = 0.04;

const args = process.argv.slice(2);
const verifyOnly = args.includes('--verify-only');
const concIdx = args.indexOf('--concurrency');
const CONCURRENCY = concIdx >= 0 ? Math.max(1, Math.min(12, Number(args[concIdx + 1]) || 8)) : 8;

fs.mkdirSync(SPRITES_DIR, { recursive: true });
fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(WAV_DIR, { recursive: true });

function hash10(str) {
  return crypto.createHash('sha1').update(str).digest('hex').slice(0, 10);
}

function round3(n) {
  return Number(n.toFixed(3));
}

function cleanSpokenText(raw) {
  return String(raw || '')
    .replace(/\.\.\./g, ' ')
    .replace(/\bsb\./gi, 'somebody')
    .replace(/\bsth\./gi, 'something')
    .replace(/\bone's\b/gi, "one's")
    .replace(/\s+/g, ' ')
    .trim();
}

function getWavDuration(wavPath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', wavPath],
    { encoding: 'utf8', windowsHide: true },
  ).trim();
  const dur = Number.parseFloat(out);
  if (!Number.isFinite(dur) || dur <= 0.05) {
    throw new Error(`Invalid audio duration for ${wavPath}: ${out}`);
  }
  return dur;
}

function synthesizeEdgeTts(text, voice, outMp3Path) {
  return new Promise((resolve, reject) => {
    const pyScript = `
import asyncio, sys, edge_tts
async def main():
    comm = edge_tts.Communicate(sys.argv[1], sys.argv[2])
    await comm.save(sys.argv[3])
asyncio.run(main())
`;
    const child = spawn('python', ['-c', pyScript, text, voice, outMp3Path], {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += String(d);
    });
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 400) {
        resolve();
      } else {
        reject(new Error(`edge-tts exit ${code}: ${stderr.trim().slice(0, 200)}`));
      }
    });
  });
}

function normalizeToWav(rawMp3Path, wavPath) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      rawMp3Path,
      '-af',
      'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wavPath,
    ],
    { windowsHide: true },
  );
  // Guard against overly aggressive trim on super-short monosyllables
  const dur = getWavDuration(wavPath);
  if (dur < 0.2) {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        rawMp3Path,
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-ar',
        String(SAMPLE_RATE),
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        wavPath,
      ],
      { windowsHide: true },
    );
  }
}

async function ensureClipWav(job) {
  const key = `${job.voice}:${job.text}`;
  const tag = `${job.clipId}_${hash10(key)}`;
  const rawMp3 = path.join(RAW_DIR, `${tag}.mp3`);
  const wavPath = path.join(WAV_DIR, `${tag}.wav`);

  if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 2000) {
    return { ...job, wavPath, dur: getWavDuration(wavPath) };
  }

  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      if (!fs.existsSync(rawMp3) || fs.statSync(rawMp3).size < 400) {
        await synthesizeEdgeTts(job.text, job.voice, rawMp3);
      }
      normalizeToWav(rawMp3, wavPath);
      const dur = getWavDuration(wavPath);
      return { ...job, wavPath, dur };
    } catch (err) {
      lastErr = err;
      try {
        fs.rmSync(rawMp3, { force: true });
      } catch {
        // ignore
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw new Error(`Failed clip ${job.clipId} ("${job.text}", ${job.voice}): ${lastErr?.message}`);
}

async function runPool(jobs, workerFn, concurrency) {
  const results = new Array(jobs.length);
  let cursor = 0;
  let completed = 0;
  const total = jobs.length;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= total) break;
      results[idx] = await workerFn(jobs[idx]);
      completed += 1;
      if (completed % 100 === 0 || completed === total) {
        console.log(`[build-audio] Synthesized ${completed}/${total} clips`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  return results;
}

function ensureSilenceWav(name, durSec) {
  const p = path.join(CACHE_DIR, `${name}.wav`);
  if (!fs.existsSync(p)) {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        `anullsrc=r=${SAMPLE_RATE}:cl=mono`,
        '-t',
        String(durSec),
        '-c:a',
        'pcm_s16le',
        p,
      ],
      { windowsHide: true },
    );
  }
  return p;
}

function packSprite(spriteId, clipEntries, leadWav, gapWav) {
  const outMp3 = path.join(SPRITES_DIR, `${spriteId}.mp3`);
  const listPath = path.join(CACHE_DIR, `concat-${spriteId}.txt`);
  const lines = [];
  const offsets = {};
  let cursorSec = 0;

  const addFile = (p) => lines.push(`file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);

  addFile(leadWav);
  cursorSec += LEAD_SILENCE_SEC;

  for (let i = 0; i < clipEntries.length; i += 1) {
    const entry = clipEntries[i];
    offsets[entry.clipId] = {
      sprite: spriteId,
      start: round3(cursorSec),
      dur: round3(entry.dur + DUR_PAD_SEC),
    };
    addFile(entry.wavPath);
    cursorSec += entry.dur;
    addFile(gapWav);
    cursorSec += GAP_SILENCE_SEC;
  }

  fs.writeFileSync(listPath, lines.join('\n'), 'utf8');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      MP3_BITRATE,
      '-write_xing',
      '0',
      outMp3,
    ],
    { windowsHide: true },
  );

  // Verify packed MP3 via ffprobe
  const mp3Dur = getWavDuration(outMp3);
  if (mp3Dur < cursorSec - 0.5) {
    throw new Error(`Packed sprite ${spriteId} truncated: expected ~${cursorSec.toFixed(2)}s, got ${mp3Dur.toFixed(2)}s`);
  }
  return {
    relPath: `./assets/audio/sprites/${spriteId}.mp3`,
    offsets,
    sizeBytes: fs.statSync(outMp3).size,
  };
}

function verifyExistingSprites() {
  const am = JSON.parse(fs.readFileSync(AUDIO_MANIFEST_PATH, 'utf8'));
  let totalBytes = 0;
  for (const [sid, rel] of Object.entries(am.sprites || {})) {
    const full = path.join(ROOT, 'public', rel.replace(/^\.\//, ''));
    if (!fs.existsSync(full)) throw new Error(`Missing sprite ${sid}: ${full}`);
    const dur = getWavDuration(full);
    const sz = fs.statSync(full).size;
    totalBytes += sz;
    if (dur < 1) throw new Error(`Sprite ${sid} duration too short: ${dur}`);
  }
  console.log(
    `[build-audio] VERIFY PASS: ${Object.keys(am.sprites).length} sprites (${(totalBytes / (1024 * 1024)).toFixed(2)} MiB), ${Object.keys(am.clips).length} US clips, ${Object.keys(am.ukDiffClips).length} UK-diff clips, ${Object.keys(am.verbClips).length} verb clips`,
  );
}

if (verifyOnly) {
  verifyExistingSprites();
  process.exit(0);
}

const manifest = JSON.parse(fs.readFileSync(DATA_MANIFEST_PATH, 'utf8'));
const PREFIX_BY_PACK = {
  'tier0-primary': 'g6',
  'tier1-grade7': 'g7',
  'tier2-grade8': 'g8',
  'tier3-grade9': 'g9',
  'tier4-phrases': 'phr',
};

const packJobs = [];
const ukDiffJobs = [];

for (const pack of manifest.packs) {
  const full = path.join(ROOT, 'public', pack.file.replace(/^\.\//, ''));
  const items = JSON.parse(fs.readFileSync(full, 'utf8'));
  const prefix = PREFIX_BY_PACK[pack.id] || pack.id;
  for (const item of items) {
    const spoken = cleanSpokenText(item.headword);
    packJobs.push({
      bucket: prefix,
      clipId: item.id,
      text: spoken,
      voice: PRIMARY_VOICE,
    });
    if (item.has_uk_audio) {
      ukDiffJobs.push({
        bucket: 'uk-diff',
        clipId: item.id,
        text: spoken,
        voice: UK_DIFF_VOICE,
      });
    }
  }
}

const ivPath = path.join(ROOT, 'public', manifest.irregularVerbs.replace(/^\.\//, ''));
const ivItems = JSON.parse(fs.readFileSync(ivPath, 'utf8'));
const verbJobs = ivItems.map((v) => ({
  bucket: 'verb',
  clipId: v.id,
  text: `${v.base}, ${v.past}, ${v.pp}`,
  voice: PRIMARY_VOICE,
}));

const allJobs = [...packJobs, ...ukDiffJobs, ...verbJobs];
console.log(
  `[build-audio] Synthesizing ${packJobs.length} US clips + ${ukDiffJobs.length} UK-diff clips + ${verbJobs.length} irregular verb clips (concurrency=${CONCURRENCY})...`,
);

const done = await runPool(allJobs, ensureClipWav, CONCURRENCY);
const leadWav = ensureSilenceWav('lead-silence', LEAD_SILENCE_SEC);
const gapWav = ensureSilenceWav('gap-silence', GAP_SILENCE_SEC);

const sprites = {};
const clips = {};
const ukDiffClips = {};
const verbClips = {};
let totalSpriteBytes = 0;

// Group by bucket preserving order
const byBucket = new Map();
for (const entry of done) {
  if (!byBucket.has(entry.bucket)) byBucket.set(entry.bucket, []);
  byBucket.get(entry.bucket).push(entry);
}

for (const [bucket, entries] of byBucket.entries()) {
  const chunkCount = Math.ceil(entries.length / CLIPS_PER_SPRITE);
  for (let i = 0; i < chunkCount; i += 1) {
    const slice = entries.slice(i * CLIPS_PER_SPRITE, (i + 1) * CLIPS_PER_SPRITE);
    const spriteId = `${bucket}-${String(i + 1).padStart(2, '0')}`;
    const packed = packSprite(spriteId, slice, leadWav, gapWav);
    sprites[spriteId] = packed.relPath;
    totalSpriteBytes += packed.sizeBytes;
    if (bucket === 'uk-diff') Object.assign(ukDiffClips, packed.offsets);
    else if (bucket === 'verb') Object.assign(verbClips, packed.offsets);
    else Object.assign(clips, packed.offsets);
  }
}

const audioManifest = {
  version: 1,
  primaryVoice: PRIMARY_VOICE,
  ukDiffVoice: UK_DIFF_VOICE,
  sprites,
  clips,
  ukDiffClips,
  verbClips,
};

fs.writeFileSync(AUDIO_MANIFEST_PATH, JSON.stringify(audioManifest, null, 2), 'utf8');
console.log(
  `[build-audio] DONE! ${Object.keys(sprites).length} sprites (${(totalSpriteBytes / (1024 * 1024)).toFixed(2)} MiB) -> public/data/audio-manifest.json`,
);
verifyExistingSprites();
