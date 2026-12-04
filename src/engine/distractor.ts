import type { GameDataBundle, VocabItem } from '../types';

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffleWithSeed<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Selects 3 plausible Chinese or English distractors for a target vocabulary item:
 * 1. Prioritize authored `confusables` first (pedagogically sharpest contrast),
 * 2. Fill remaining slots from same POS + same/adjacent grade in `distractorIndex`,
 * 3. Guarantee distinct labels and never duplicate the target headword or Chinese gloss.
 */
export function selectDistractorItems(
  target: VocabItem,
  bundle: GameDataBundle,
  count: number = 3,
  salt: number = 0,
): VocabItem[] {
  const chosen: VocabItem[] = [];
  const usedIds = new Set<string>([target.id]);
  const usedCn = new Set<string>([target.cn_gloss.trim()]);
  const usedHw = new Set<string>([target.headword.trim().toLowerCase()]);

  const tryAdd = (cand: VocabItem | undefined): boolean => {
    if (!cand) return false;
    const hw = cand.headword.trim().toLowerCase();
    const cn = cand.cn_gloss.trim();
    if (usedIds.has(cand.id) || usedHw.has(hw) || usedCn.has(cn)) return false;
    usedIds.add(cand.id);
    usedHw.add(hw);
    usedCn.add(cn);
    chosen.push(cand);
    return true;
  };

  // 1. Try matching confusable headwords that exist in catalog
  if (target.confusables.length > 0) {
    const confWords = new Set(target.confusables.map((c) => c.word.trim().toLowerCase()));
    for (const item of bundle.items) {
      if (chosen.length >= count) break;
      if (confWords.has(item.headword.trim().toLowerCase())) {
        tryAdd(item);
      }
    }
  }

  // 2. Same POS & same grade pool
  const seed = hashStr(`${target.id}:${salt}`);
  const samePosIds = bundle.distractorIndex.byPos[target.pos] || [];
  const sameGradeIds = new Set(bundle.distractorIndex.byGrade[target.grade] || []);
  const tier1Ids = samePosIds.filter((id) => sameGradeIds.has(id) && id !== target.id);

  for (const id of shuffleWithSeed(tier1Ids, seed)) {
    if (chosen.length >= count) break;
    tryAdd(bundle.byId.get(id));
  }

  // 3. Same POS any grade
  if (chosen.length < count) {
    for (const id of shuffleWithSeed(samePosIds, seed + 17)) {
      if (chosen.length >= count) break;
      tryAdd(bundle.byId.get(id));
    }
  }

  // 4. Fallback same gym or full catalog
  if (chosen.length < count) {
    const gymItems = bundle.byGym.get(target.gym_id) || bundle.items;
    for (const item of shuffleWithSeed(gymItems, seed + 53)) {
      if (chosen.length >= count) break;
      tryAdd(item);
    }
  }

  return chosen;
}
