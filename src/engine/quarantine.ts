import type { GameDataBundle, GradeTier, LearnerCard, SaveData } from '../types';

export function syncQuarantineQueue(save: SaveData): void {
  const mistIds = Object.values(save.cards)
    .filter((c) => c.isMist)
    .sort((a, b) => (b.missCount || 0) - (a.missCount || 0))
    .map((c) => c.wordId);
  save.quarantineQueue = mistIds;
}

export function getMistCards(
  save: SaveData,
  bundle: GameDataBundle,
  gradeFilter: 'all' | GradeTier = 'all',
): LearnerCard[] {
  return Object.values(save.cards)
    .filter((c) => {
      if (!c.isMist) return false;
      if (gradeFilter === 'all') return true;
      return bundle.byId.get(c.wordId)?.grade === gradeFilter;
    })
    .sort((a, b) => {
      if (b.missCount !== a.missCount) return b.missCount - a.missCount;
      return (b.fsrs.lapses || 0) - (a.fsrs.lapses || 0);
    });
}

export function getTopStubbornWords(
  save: SaveData,
  bundle: GameDataBundle,
  limit: number = 30,
): Array<{ wordId: string; headword: string; cn: string; grade: GradeTier; misses: number; isMist: boolean }> {
  return Object.values(save.cards)
    .filter((c) => c.missCount > 0 || c.isMist)
    .sort((a, b) => {
      if (a.isMist !== b.isMist) return a.isMist ? -1 : 1;
      if (b.missCount !== a.missCount) return b.missCount - a.missCount;
      return b.fsrs.lapses - a.fsrs.lapses;
    })
    .slice(0, limit)
    .map((c) => {
      const item = bundle.byId.get(c.wordId);
      return {
        wordId: c.wordId,
        headword: item?.headword || c.wordId,
        cn: item?.cn_gloss || '',
        grade: item?.grade || 'G7',
        misses: c.missCount,
        isMist: c.isMist,
      };
    });
}
