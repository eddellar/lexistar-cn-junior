#!/usr/bin/env node
/**
 * Strict Zero-Dependency Schema, Deduplication & Audio Manifest Validator
 * for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior).
 *
 * Usage:
 *   node scripts/validate-schema.mjs
 *   node scripts/validate-schema.mjs --require-audio
 *   node scripts/validate-schema.mjs --pack public/data/tier0-primary.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');

const VALID_GRADES = new Set(['G6_Bridge', 'G7', 'G8', 'G9_Zhongkao', 'Phrases']);
const VALID_GYMS = new Set([
  'gym-01', 'gym-02', 'gym-03', 'gym-04', 'gym-05', 'gym-06',
  'gym-07', 'gym-08', 'gym-09', 'gym-10', 'gym-11', 'gym-12',
]);
const VALID_POS = new Set([
  'verb', 'noun', 'adj', 'adv', 'prep', 'conj', 'pron', 'num', 'interj', 'phrase',
]);
const VALID_FOCUS = new Set(['meaning', 'collocation', 'word_form', 'first_letter']);

const args = process.argv.slice(2);
const requireAudio = args.includes('--require-audio');
const singlePackIdx = args.indexOf('--pack');
const singlePackPath = singlePackIdx >= 0 ? args[singlePackIdx + 1] : null;

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (raw.includes('\uFFFD')) {
    fail(`${path.relative(ROOT, filePath)} contains UTF-8 replacement character U+FFFD`);
  }
  return JSON.parse(raw);
}

function validateVocabItem(item, fileLabel, idx, seenIds, seenHeadwords) {
  const ref = `${fileLabel}[${idx}] (${item?.id || item?.headword || '?'})`;
  if (!item || typeof item !== 'object') {
    fail(`${ref}: not an object`);
    return;
  }
  if (!item.id || typeof item.id !== 'string') fail(`${ref}: missing string id`);
  else if (seenIds.has(item.id)) fail(`${ref}: duplicate id "${item.id}"`);
  else seenIds.add(item.id);

  if (!item.headword || typeof item.headword !== 'string' || !item.headword.trim()) {
    fail(`${ref}: missing headword`);
  } else {
    const key = item.headword.trim().toLowerCase();
    if (seenHeadwords.has(key)) {
      fail(`${ref}: duplicate headword "${item.headword}" (already seen in ${seenHeadwords.get(key)})`);
    } else {
      seenHeadwords.set(key, `${fileLabel}:${item.id}`);
    }
  }

  if (item.item_type !== 'word' && item.item_type !== 'phrase') {
    fail(`${ref}: invalid item_type "${item.item_type}"`);
  }
  if (!VALID_GRADES.has(item.grade)) fail(`${ref}: invalid grade "${item.grade}"`);
  if (!VALID_GYMS.has(item.gym_id)) fail(`${ref}: invalid gym_id "${item.gym_id}"`);
  if (!VALID_POS.has(item.pos)) fail(`${ref}: invalid pos "${item.pos}"`);

  if (!item.us_ipa || typeof item.us_ipa !== 'string' || !item.us_ipa.includes('/')) {
    fail(`${ref}: invalid us_ipa "${item.us_ipa}"`);
  }
  if (!item.syllables || typeof item.syllables !== 'string') {
    fail(`${ref}: missing syllables`);
  }
  if (!item.cn_gloss || typeof item.cn_gloss !== 'string' || !/[\u4e00-\u9fff]/.test(item.cn_gloss)) {
    fail(`${ref}: invalid cn_gloss "${item.cn_gloss}"`);
  }
  if (!item.en_gloss || typeof item.en_gloss !== 'string' || item.en_gloss.trim().length < 3) {
    fail(`${ref}: missing en_gloss`);
  }
  if (!item.memory_tip || typeof item.memory_tip !== 'string' || item.memory_tip.trim().length < 4) {
    fail(`${ref}: missing memory_tip`);
  }

  if (!item.cloze || typeof item.cloze !== 'object') {
    fail(`${ref}: missing cloze`);
  } else {
    if (typeof item.cloze.sentence !== 'string' || !item.cloze.sentence.includes('_____')) {
      fail(`${ref}: cloze.sentence must contain "_____"`);
    }
    if (!item.cloze.cn_translation || !/[\u4e00-\u9fff]/.test(item.cloze.cn_translation)) {
      fail(`${ref}: cloze.cn_translation missing Chinese text`);
    }
    if (!item.cloze.answer || typeof item.cloze.answer !== 'string') {
      fail(`${ref}: missing cloze.answer`);
    }
    if (!Array.isArray(item.cloze.accepted_forms) || item.cloze.accepted_forms.length === 0) {
      fail(`${ref}: cloze.accepted_forms must be a non-empty array`);
    } else if (
      item.cloze.answer &&
      !item.cloze.accepted_forms.some(
        (f) => String(f).trim().toLowerCase() === item.cloze.answer.trim().toLowerCase(),
      )
    ) {
      fail(`${ref}: cloze.accepted_forms does not include cloze.answer "${item.cloze.answer}"`);
    }
    if (!VALID_FOCUS.has(item.cloze.exam_focus)) {
      fail(`${ref}: invalid cloze.exam_focus "${item.cloze.exam_focus}"`);
    }
  }

  if (!Array.isArray(item.collocations) || item.collocations.length < 1) {
    fail(`${ref}: collocations must have >= 1 entry`);
  }
  if (!Array.isArray(item.confusables)) {
    fail(`${ref}: confusables must be an array`);
  } else {
    for (const c of item.confusables) {
      if (!c?.word || !c?.cn || !c?.diff_note) {
        fail(`${ref}: malformed confusable entry`);
      }
    }
  }
  if (!Array.isArray(item.license_attribution) || item.license_attribution.length === 0) {
    fail(`${ref}: missing license_attribution`);
  }
}

function runSinglePackMode(packArg) {
  const full = path.isAbsolute(packArg) ? packArg : path.join(ROOT, packArg);
  const arr = readJson(full);
  if (!Array.isArray(arr)) {
    fail(`${packArg} must be a JSON array`);
  } else {
    const seenIds = new Set();
    const seenHeadwords = new Map();
    arr.forEach((item, idx) => validateVocabItem(item, path.basename(full), idx, seenIds, seenHeadwords));
    console.log(`[validate-schema] Checked ${arr.length} items in ${path.basename(full)}`);
  }
}

function runFullValidation() {
  const manifestPath = path.join(DATA_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    fail('Missing public/data/manifest.json');
    return;
  }
  const manifest = readJson(manifestPath);
  const seenIds = new Set();
  const seenHeadwords = new Map();
  const allItems = [];
  const gymCounts = {};
  const gradeCounts = {};

  for (const pack of manifest.packs || []) {
    const rel = String(pack.file).replace(/^\.\//, '');
    const full = path.join(ROOT, 'public', rel);
    if (!fs.existsSync(full)) {
      fail(`Missing pack file: ${rel}`);
      continue;
    }
    const arr = readJson(full);
    if (!Array.isArray(arr)) {
      fail(`${rel}: root must be an array`);
      continue;
    }
    if (arr.length !== pack.count) {
      fail(`${rel}: manifest count=${pack.count}, actual=${arr.length}`);
    }
    arr.forEach((item, idx) => {
      validateVocabItem(item, path.basename(rel), idx, seenIds, seenHeadwords);
      allItems.push(item);
      gymCounts[item.gym_id] = (gymCounts[item.gym_id] || 0) + 1;
      gradeCounts[item.grade] = (gradeCounts[item.grade] || 0) + 1;
    });
  }

  // Validate irregular verbs
  const ivPath = path.join(ROOT, 'public', String(manifest.irregularVerbs).replace(/^\.\//, ''));
  let ivList = [];
  if (!fs.existsSync(ivPath)) {
    fail('Missing irregular-verbs.json');
  } else {
    ivList = readJson(ivPath);
    if (!Array.isArray(ivList) || ivList.length < 75) {
      fail(`irregular-verbs.json expected >=75 entries, got ${ivList?.length}`);
    }
    const seenIv = new Set();
    for (const v of ivList) {
      if (!v.id || !v.base || !v.past || !v.pp || !v.cn || !['AAA', 'ABB', 'ABC', 'ABA'].includes(v.pattern)) {
        fail(`Invalid irregular verb entry: ${JSON.stringify(v)}`);
      }
      if (seenIv.has(v.base.toLowerCase())) fail(`Duplicate irregular verb: ${v.base}`);
      seenIv.add(v.base.toLowerCase());
    }
  }

  // Validate diagnostic
  const diagPath = path.join(ROOT, 'public', String(manifest.diagnostic).replace(/^\.\//, ''));
  if (!fs.existsSync(diagPath)) {
    fail('Missing diagnostic.json');
  } else {
    const diag = readJson(diagPath);
    if (!Array.isArray(diag.items) || diag.items.length < 30) {
      fail(`diagnostic.json expected >=30 items, got ${diag.items?.length}`);
    }
  }

  // Validate US/UK variants
  const varPath = path.join(ROOT, 'public', String(manifest.usUkVariants).replace(/^\.\//, ''));
  if (!fs.existsSync(varPath)) {
    fail('Missing us-uk-variants.json');
  } else {
    const variants = readJson(varPath);
    if (!variants.usToUk || !variants.ukToUs || Object.keys(variants.usToUk).length < 40) {
      fail('us-uk-variants.json is incomplete');
    }
  }

  // Validate distractor index
  const idxPath = path.join(ROOT, 'public', String(manifest.distractorIndex).replace(/^\.\//, ''));
  if (!fs.existsSync(idxPath)) {
    fail('Missing distractor-index.json');
  }

  // Validate all 12 gyms populated
  for (const g of VALID_GYMS) {
    if (!gymCounts[g] || gymCounts[g] < 50) {
      warn(`Gym ${g} has low item count: ${gymCounts[g] || 0}`);
    }
  }

  // Optional strict audio check
  if (requireAudio) {
    const audioPath = path.join(ROOT, 'public', String(manifest.audioManifest).replace(/^\.\//, ''));
    if (!fs.existsSync(audioPath)) {
      fail('Missing audio-manifest.json (--require-audio)');
    } else {
      const am = readJson(audioPath);
      const sprites = am.sprites || {};
      for (const [sid, rel] of Object.entries(sprites)) {
        const sp = path.join(ROOT, 'public', String(rel).replace(/^\.\//, ''));
        if (!fs.existsSync(sp) || fs.statSync(sp).size < 1024) {
          fail(`Missing or empty audio sprite "${sid}" at ${rel}`);
        }
      }
      const clips = am.clips || {};
      const ukDiffClips = am.ukDiffClips || {};
      const verbClips = am.verbClips || {};
      for (const item of allItems) {
        const c = clips[item.id];
        if (!c || !sprites[c.sprite] || !(c.dur > 0.1)) {
          fail(`Missing primary audio clip for ${item.id} (${item.headword})`);
        }
        if (item.has_uk_audio) {
          const ukc = ukDiffClips[item.id];
          if (!ukc || !sprites[ukc.sprite] || !(ukc.dur > 0.1)) {
            fail(`Missing UK-diff audio clip for ${item.id} (${item.headword})`);
          }
        }
      }
      for (const v of ivList) {
        const vc = verbClips[v.id];
        if (!vc || !sprites[vc.sprite] || !(vc.dur > 0.1)) {
          fail(`Missing irregular verb audio clip for ${v.id} (${v.base})`);
        }
      }
      console.log(
        `[validate-schema] Audio verified: ${Object.keys(sprites).length} sprites, ${Object.keys(clips).length} US clips, ${Object.keys(ukDiffClips).length} UK-diff clips, ${Object.keys(verbClips).length} verb clips`,
      );
    }
  }

  console.log(`[validate-schema] Total vocab items: ${allItems.length} | Irregular verbs: ${ivList.length}`);
  console.log('[validate-schema] By grade:', JSON.stringify(gradeCounts));
  console.log('[validate-schema] By gym:', JSON.stringify(gymCounts));
}

if (singlePackPath) {
  runSinglePackMode(singlePackPath);
} else {
  runFullValidation();
}

if (warnings.length > 0) {
  console.warn(`[validate-schema] ${warnings.length} warnings:`);
  warnings.slice(0, 20).forEach((w) => console.warn(`  - ${w}`));
}
if (errors.length > 0) {
  console.error(`[validate-schema] FAILED with ${errors.length} error(s):`);
  errors.slice(0, 40).forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}

console.log('[validate-schema] PASS');
