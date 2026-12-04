import type {
  DiagnosticDataset,
  DiagnosticItem,
  GameDataBundle,
  SaveData,
} from '../types';
import { createInitialLearnerCard, toIsoDate } from './fsrs';

export interface DiagnosticResponse {
  itemId: string;
  band: 0 | 1 | 2 | 3;
  isPseudoword: boolean;
  choseUnknown: boolean;
  correct: boolean;
}

export interface DiagnosticSummary {
  recommendedBand: 0 | 1 | 2 | 3;
  recommendedLabel: string;
  recommendedGymId: string;
  bandAccuracy: Record<0 | 1 | 2 | 3, { correct: number; total: number }>;
  pseudoFalseAlarms: number;
  skippedBridgeWords: number;
  summaryNote: string;
}

export function buildDiagnosticChoices(item: DiagnosticItem): string[] {
  const pool = [item.correct_cn, ...item.distractors_cn];
  // Deterministic shuffle per item id
  let hash = 0;
  for (let i = 0; i < item.id.length; i += 1) {
    hash = (hash * 31 + item.id.charCodeAt(i)) >>> 0;
  }
  const out = [...pool];
  for (let i = out.length - 1; i > 0; i -= 1) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function evaluateDiagnostic(
  dataset: DiagnosticDataset,
  responses: DiagnosticResponse[],
): DiagnosticSummary {
  const byBand: Record<0 | 1 | 2 | 3, { correct: number; total: number }> = {
    0: { correct: 0, total: 0 },
    1: { correct: 0, total: 0 },
    2: { correct: 0, total: 0 },
    3: { correct: 0, total: 0 },
  };
  let pseudoFalseAlarms = 0;

  for (const r of responses) {
    if (r.isPseudoword) {
      // Pseudo-word is "correct" ONLY when learner clicks "我不认识 / 跳过"
      if (!r.choseUnknown) pseudoFalseAlarms += 1;
      continue;
    }
    byBand[r.band].total += 1;
    if (r.correct) byBand[r.band].correct += 1;
  }

  const acc = (b: 0 | 1 | 2 | 3) =>
    byBand[b].total === 0 ? 0 : byBand[b].correct / byBand[b].total;

  // Penalize guessing if learner claimed to know >=2 fake words
  const guessPenalty = pseudoFalseAlarms >= 2 ? 0.12 : 0;
  const a0 = Math.max(0, acc(0) - guessPenalty);
  const a1 = Math.max(0, acc(1) - guessPenalty);
  const a2 = Math.max(0, acc(2) - guessPenalty);

  let recommendedBand: 0 | 1 | 2 | 3 = 0;
  let recommendedLabel = '星域一 · 小学衔接稳固起点';
  let recommendedGymId = 'gym-01';
  let summaryNote =
    '我们先在「启航星港」快速夯实小学核心词与拼写基础，很快就能一路直冲初一道馆！';

  if (a0 >= 0.78 && a1 >= 0.75 && a2 >= 0.7) {
    recommendedBand = 3;
    recommendedLabel = '星域四 · 初三中考极速冲刺起点';
    recommendedGymId = 'gym-10';
    summaryNote =
      '哇！你的词汇储备已经超越绝大多数同龄人！已自动为你跳过稳会的小学基础词，可以直接挑战初二/初三高频道馆与中考短语！';
  } else if (a0 >= 0.78 && a1 >= 0.72) {
    recommendedBand = 2;
    recommendedLabel = '星域三 · 初二跃迁起点';
    recommendedGymId = 'gym-06';
    summaryNote =
      '小学与初一基础非常扎实！系统已自动为你跳过大部分小学熟词，建议从初二「云海学院」起步，重点突破核心长难词与词形变形！';
  } else if (a0 >= 0.75) {
    recommendedBand = 1;
    recommendedLabel = '星域二 · 初一核心速通起点';
    recommendedGymId = 'gym-03';
    summaryNote =
      '小学核心词汇过关啦！系统已自动为你跳过已掌握的小学衔接词，现在直接进入初一「青翠星野」开启初中三年速通之旅！';
  }

  return {
    recommendedBand,
    recommendedLabel,
    recommendedGymId,
    bandAccuracy: byBand,
    pseudoFalseAlarms,
    skippedBridgeWords: 0,
    summaryNote:
      dataset.items.length > 0 && pseudoFalseAlarms >= 2
        ? `${summaryNote}（小提示：测验里藏着几个虚拟干扰词，遇到不认识的词直接点「不太确定」能让摸底更精准哦）`
        : summaryNote,
  };
}

/**
 * Applies diagnostic results to learner save:
 * - If Band 0 accuracy >= 75%, marks ~70–85% of G6_Bridge words as `assumed_known`
 *   (keeping trickier/spelling-heavy Bridge words active so nothing important is missed).
 */
export function applyDiagnosticToSave(
  save: SaveData,
  bundle: GameDataBundle,
  summary: DiagnosticSummary,
): number {
  const today = toIsoDate();
  const bridgeItems = bundle.byGrade.get('G6_Bridge') || [];
  let skipped = 0;

  if (summary.recommendedBand >= 1) {
    const skipRatio = summary.recommendedBand >= 2 ? 0.82 : 0.68;
    const maxSkip = Math.floor(bridgeItems.length * skipRatio);
    for (let i = 0; i < bridgeItems.length && skipped < maxSkip; i += 1) {
      const item = bridgeItems[i];
      // Keep multi-syllable or UK/US variant words in active pool for spelling polish
      if (item.headword.length >= 9 || item.has_uk_audio) continue;
      const existing = save.cards[item.id];
      if (!existing || existing.status === 'new') {
        const card = createInitialLearnerCard(item.id);
        card.status = 'assumed_known';
        card.stage = 2;
        card.fsrs.stability = 30;
        card.firstLearnedDate = today;
        card.lastSeenDate = today;
        save.cards[item.id] = card;
        skipped += 1;
      }
    }
  }

  save.profile.diagnosticDone = true;
  save.profile.diagnosticBand = summary.recommendedBand;
  save.profile.skippedCount = skipped;
  summary.skippedBridgeWords = skipped;
  return skipped;
}
