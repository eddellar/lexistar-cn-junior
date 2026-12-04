#!/usr/bin/env node
/**
 * Generates `public/data/manifest.json` and `public/data/distractor-index.json`
 * after all 5 vocabulary packs (`tier0-primary`..`tier4-phrases`) are compiled.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');

const PACK_SPECS = [
  { id: 'tier0-primary', grade: 'G6_Bridge', label: '小学衔接稳固层', file: './data/tier0-primary.json' },
  { id: 'tier1-grade7', grade: 'G7', label: '初一核心词汇', file: './data/tier1-grade7.json' },
  { id: 'tier2-grade8', grade: 'G8', label: '初二跃迁词汇', file: './data/tier2-grade8.json' },
  { id: 'tier3-grade9', grade: 'G9_Zhongkao', label: '初三中考冲刺词汇', file: './data/tier3-grade9.json' },
  { id: 'tier4-phrases', grade: 'Phrases', label: '中考必考固定短语', file: './data/tier4-phrases.json' },
];

const packs = [];
const byPos = {};
const byGrade = {};
const byGym = {};

for (const spec of PACK_SPECS) {
  const full = path.join(ROOT, 'public', spec.file.replace(/^\.\//, ''));
  if (!fs.existsSync(full)) {
    throw new Error(`Missing pack: ${spec.file}`);
  }
  const arr = JSON.parse(fs.readFileSync(full, 'utf8'));
  packs.push({ ...spec, count: arr.length });

  for (const item of arr) {
    (byPos[item.pos] ||= []).push(item.id);
    (byGrade[item.grade] ||= []).push(item.id);
    (byGym[item.gym_id] ||= []).push(item.id);
  }
}

const manifest = {
  version: 1,
  schema: 'lexistar-cn-junior-v1',
  license: 'CC-BY-SA-4.0 (see public/data/DATA_LICENSE.md)',
  packs,
  irregularVerbs: './data/irregular-verbs.json',
  diagnostic: './data/diagnostic.json',
  distractorIndex: './data/distractor-index.json',
  usUkVariants: './data/us-uk-variants.json',
  audioManifest: './data/audio-manifest.json',
};

const distractorIndex = {
  version: 1,
  byPos,
  byGrade,
  byGym,
};

fs.writeFileSync(path.join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
fs.writeFileSync(path.join(DATA_DIR, 'distractor-index.json'), JSON.stringify(distractorIndex), 'utf8');
console.log(
  `[finalize-data] Wrote manifest.json (${packs.reduce((a, p) => a + p.count, 0)} items) & distractor-index.json`,
);
