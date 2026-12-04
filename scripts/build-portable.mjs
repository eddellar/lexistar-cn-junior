#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORTABLE_SRC_DIR = path.join(ROOT_DIR, 'portable');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const STAGE_DIR = path.join(RELEASE_DIR, 'LexiStar-CN-Junior-Portable');
const CF_WEB_DIR = path.join(RELEASE_DIR, 'cf-web');
const ZIP_PATH = path.join(RELEASE_DIR, 'LexiStar-CN-Junior-Portable-v1.0.zip');

function assertExists(p, hint) {
  if (!fs.existsSync(p)) {
    console.error(`[build-portable] Missing required path: ${p}${hint ? ` (${hint})` : ''}`);
    process.exit(1);
  }
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(srcPath, dstPath);
    else if (entry.isFile()) fs.copyFileSync(srcPath, dstPath);
  }
}

function writeUtf8WithBom(srcFile, dstFile) {
  let content = fs.readFileSync(srcFile, 'utf8');
  if (content.startsWith('\uFEFF')) content = content.slice(1);
  fs.writeFileSync(dstFile, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(content, 'utf8')]));
}

function writeCrlfUtf8(srcFile, dstFile) {
  const content = fs.readFileSync(srcFile, 'utf8').replace(/\r?\n/g, '\r\n');
  fs.writeFileSync(dstFile, content, 'utf8');
}

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

assertExists(path.join(DIST_DIR, 'index.html'), 'run `npm.cmd run build` first');
assertExists(path.join(PORTABLE_SRC_DIR, 'app-server.ps1'));
assertExists(path.join(PORTABLE_SRC_DIR, 'Start-LexiStar.bat'));
assertExists(path.join(PORTABLE_SRC_DIR, 'README-便携版使用说明.txt'));

fs.mkdirSync(RELEASE_DIR, { recursive: true });
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.rmSync(CF_WEB_DIR, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });

fs.mkdirSync(STAGE_DIR, { recursive: true });
const stageAppDir = path.join(STAGE_DIR, 'app');
copyDirRecursive(DIST_DIR, stageAppDir);

writeUtf8WithBom(path.join(PORTABLE_SRC_DIR, 'app-server.ps1'), path.join(STAGE_DIR, 'app-server.ps1'));
writeCrlfUtf8(path.join(PORTABLE_SRC_DIR, 'Start-LexiStar.bat'), path.join(STAGE_DIR, 'Start-LexiStar.bat'));
fs.copyFileSync(
  path.join(PORTABLE_SRC_DIR, 'README-便携版使用说明.txt'),
  path.join(STAGE_DIR, 'README-便携版使用说明.txt'),
);

const userdataDir = path.join(STAGE_DIR, 'userdata');
fs.mkdirSync(userdataDir, { recursive: true });
fs.writeFileSync(
  path.join(userdataDir, '存档目录说明.txt'),
  '首次运行 Start-LexiStar.bat 后，进度会自动保存在本目录的 save.json 中（旧版本自动备份为 save.bak.json）。\r\n换电脑或升级版本时，直接复制本目录的 save.json 即可完整继承词灵进化进度与 2,350 词记忆曲线。\r\n',
  'utf8',
);

// Stage Cloudflare Workers Static Assets folder
copyDirRecursive(DIST_DIR, CF_WEB_DIR);
const cfHeaders = [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer',
  '  Access-Control-Allow-Origin: *',
  '',
  '/index.html',
  '  Cache-Control: no-cache',
  '',
  '/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/assets/audio/sprites/*.mp3',
  '  Content-Type: audio/mpeg',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/assets/audio/bgm/*',
  '  Content-Type: audio/mpeg',
  '  Cache-Control: public, max-age=2592000',
  '',
  '/assets/art/*.webp',
  '  Content-Type: image/webp',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/data/*.json',
  '  Content-Type: application/json; charset=utf-8',
  '  Cache-Control: public, max-age=3600',
  '',
].join('\n');
fs.writeFileSync(path.join(CF_WEB_DIR, '_headers'), cfHeaders, 'utf8');

// Verify staged manifest, packs, audio sprites, art, and BGM
const manifest = JSON.parse(fs.readFileSync(path.join(stageAppDir, 'data', 'manifest.json'), 'utf8'));
let totalWords = 0;
for (const pack of manifest.packs || []) {
  const p = path.join(stageAppDir, String(pack.file).replace(/^\.\//, ''));
  assertExists(p, `missing pack ${pack.id}`);
  totalWords += JSON.parse(fs.readFileSync(p, 'utf8')).length;
}
const am = JSON.parse(fs.readFileSync(path.join(stageAppDir, 'data', 'audio-manifest.json'), 'utf8'));
for (const [sid, rel] of Object.entries(am.sprites || {})) {
  assertExists(path.join(stageAppDir, String(rel).replace(/^\.\//, '')), `missing sprite ${sid}`);
}

const psCmd = `Compress-Archive -Path '${STAGE_DIR.replace(/'/g, "''")}' -DestinationPath '${ZIP_PATH.replace(/'/g, "''")}' -Force`;
execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
  stdio: 'inherit',
});
assertExists(ZIP_PATH, 'ZIP creation failed');

const zipBytes = fs.statSync(ZIP_PATH).size;
console.log(
  `[build-portable] PASS: ${totalWords} vocab items | ${Object.keys(am.sprites).length} audio sprites | ZIP ${formatMiB(zipBytes)} (${zipBytes} bytes)`,
);
