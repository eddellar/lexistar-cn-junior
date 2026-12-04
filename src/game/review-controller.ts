import {
  applyFsrsReview,
  createInitialLearnerCard,
  getCardRetrievability,
  isCardDue,
  isCardMastered,
  toIsoDate,
} from '../engine/fsrs';
import { syncQuarantineQueue } from '../engine/quarantine';
import { gradeManualSpelling } from '../engine/spelling-diff';
import { ensureTodayLog, scheduleSave, touchStudyStreak } from '../engine/storage';
import type {
  BattlePrompt,
  DrillFocusMode,
  FsrsRatingNum,
  GameDataBundle,
  GradeTier,
  ManualSpellingGrade,
  PromptFormat,
  ReviewGradeFilter,
  ReviewScopeFilter,
  SaveData,
  VocabItem,
} from '../types';
import { buildBattlePrompt } from './prompts';
import { evaluateCompanionAndBadges } from './world';

export interface ReviewHealthSnapshot {
  totalLearned: number;
  mastered: number;
  consolidating: number;
  dueToday: number;
  mistCount: number;
  todayLearned: number;
  byGrade: Record<GradeTier, { total: number; learned: number; mastered: number; mist: number }>;
}

export function computeReviewHealth(
  save: SaveData,
  bundle: GameDataBundle,
): ReviewHealthSnapshot {
  const now = new Date();
  const today = toIsoDate(now);
  const grades: GradeTier[] = ['G6_Bridge', 'G7', 'G8', 'G9_Zhongkao', 'Phrases'];
  const byGrade = {} as ReviewHealthSnapshot['byGrade'];

  for (const g of grades) {
    byGrade[g] = { total: (bundle.byGrade.get(g) || []).length, learned: 0, mastered: 0, mist: 0 };
  }

  let totalLearned = 0;
  let mastered = 0;
  let dueToday = 0;
  let mistCount = 0;
  let todayLearned = 0;

  for (const item of bundle.items) {
    const c = save.cards[item.id];
    if (!c || c.status === 'new') continue;
    totalLearned += 1;
    byGrade[item.grade].learned += 1;

    if (isCardMastered(c)) {
      mastered += 1;
      byGrade[item.grade].mastered += 1;
    }
    if (c.isMist) {
      mistCount += 1;
      byGrade[item.grade].mist += 1;
    }
    if (isCardDue(c, now)) {
      dueToday += 1;
    }
    if (c.firstLearnedDate === today || c.lastSeenDate === today) {
      todayLearned += 1;
    }
  }

  return {
    totalLearned,
    mastered,
    consolidating: Math.max(0, totalLearned - mastered),
    dueToday,
    mistCount,
    todayLearned,
    byGrade,
  };
}

/**
 * Selects strictly LEARNED (0 new) vocabulary items matching Scope × Grade filters.
 */
export function selectReviewPool(
  save: SaveData,
  bundle: GameDataBundle,
  scope: ReviewScopeFilter,
  grade: ReviewGradeFilter,
  limit: number = 40,
): VocabItem[] {
  const now = new Date();
  const today = toIsoDate(now);

  const candidates: Array<{ item: VocabItem; priority: number }> = [];

  for (const item of bundle.items) {
    if (grade !== 'all' && item.grade !== grade) continue;
    const c = save.cards[item.id];
    if (!c || c.status === 'new') continue;

    if (scope === 'today') {
      if (c.firstLearnedDate !== today && c.lastSeenDate !== today) continue;
      candidates.push({ item, priority: c.isMist ? 0 : 1 });
    } else if (scope === 'mist') {
      if (!c.isMist) continue;
      candidates.push({ item, priority: -(c.missCount || 1) });
    } else if (scope === 'due') {
      if (!isCardDue(c, now) && !c.isMist) continue;
      candidates.push({ item, priority: getCardRetrievability(c, now) });
    } else {
      // all_learned
      candidates.push({ item, priority: c.isMist ? -1 : getCardRetrievability(c, now) });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.slice(0, limit).map((x) => x.item);
}

export function gradeFlashcardRating(
  wordId: string,
  rating: FsrsRatingNum,
  save: SaveData,
): { purifiedMist: boolean } {
  const now = new Date();
  const card = save.cards[wordId] || createInitialLearnerCard(wordId, now);
  const { updated, purifiedMist } = applyFsrsReview(card, rating, 'audio_to_cn', 3200, now);
  save.cards[wordId] = updated;
  syncQuarantineQueue(save);
  touchStudyStreak(save, now);

  const today = ensureTodayLog(save);
  today.reviewedWords += 1;
  if (purifiedMist) {
    today.purifiedMist += 1;
    save.companion.mistPurifiedTotal += 1;
  }
  if (rating >= 3) {
    save.companion.totalStarEnergy += 6;
    save.companion.starterXp[save.companion.activeStarter] =
      (save.companion.starterXp[save.companion.activeStarter] || 0) + 8;
  }
  evaluateCompanionAndBadges(save);
  scheduleSave(save);
  return { purifiedMist };
}

export function gradeReviewManualSpelling(
  item: VocabItem,
  enteredRaw: string,
  usedHint: boolean,
  save: SaveData,
  bundle: GameDataBundle,
): { grade: ManualSpellingGrade; purifiedMist: boolean } {
  const accepted = Array.from(
    new Set([item.headword, item.cloze.answer, ...(item.cloze.accepted_forms || [])]),
  );
  const grade = gradeManualSpelling(enteredRaw, item.headword, accepted, bundle.usUkVariants);
  const now = new Date();
  const card = save.cards[item.id] || createInitialLearnerCard(item.id, now);
  const rating: FsrsRatingNum = !grade.exactMatch ? 1 : usedHint ? 2 : 4;

  const { updated, purifiedMist } = applyFsrsReview(card, rating, 'full_spelling', 4500, now);
  save.cards[item.id] = updated;
  syncQuarantineQueue(save);
  touchStudyStreak(save, now);

  const today = ensureTodayLog(save);
  today.reviewedWords += 1;
  today.spellingAttempts += 1;
  if (grade.exactMatch) {
    today.spellingCorrect += 1;
    save.companion.totalStarEnergy += 10;
    save.companion.starterXp[save.companion.activeStarter] =
      (save.companion.starterXp[save.companion.activeStarter] || 0) + 12;
  }
  if (purifiedMist) {
    today.purifiedMist += 1;
    save.companion.mistPurifiedTotal += 1;
  }
  evaluateCompanionAndBadges(save);
  scheduleSave(save);
  return { grade, purifiedMist };
}

export function buildReviewDrillPrompts(
  items: VocabItem[],
  bundle: GameDataBundle,
  focus: DrillFocusMode,
  count: number,
): BattlePrompt[] {
  const slice = items.slice(0, count);
  const saltBase = Math.floor(Date.now() / 1000) % 733;
  return slice.map((item, idx) => {
    let forced: PromptFormat | undefined;
    if (focus === 'audio') forced = 'audio_to_cn';
    else if (focus === 'cloze_phrase') forced = 'cloze_choice';
    else if (focus === 'word_form') forced = 'word_form_forge';
    else if (focus === 'first_letter') forced = 'first_letter_cloze';
    else {
      const cycle: PromptFormat[] = [
        'audio_to_cn',
        'cloze_choice',
        'word_form_forge',
        'first_letter_cloze',
        'confusable_duel',
      ];
      forced = cycle[idx % cycle.length];
    }
    return buildBattlePrompt(item, bundle, 2, false, false, saltBase + idx, forced);
  });
}

export function recordReviewDrillAnswer(
  prompt: BattlePrompt,
  correct: boolean,
  usedHint: boolean,
  save: SaveData,
  isSpellingFormat: boolean,
): { purifiedMist: boolean } {
  const now = new Date();
  const card = save.cards[prompt.wordId] || createInitialLearnerCard(prompt.wordId, now);
  const rating: FsrsRatingNum = !correct ? 1 : usedHint ? 2 : 3;
  const { updated, purifiedMist } = applyFsrsReview(card, rating, prompt.format, 4000, now);
  save.cards[prompt.wordId] = updated;
  syncQuarantineQueue(save);
  touchStudyStreak(save, now);

  const today = ensureTodayLog(save);
  today.reviewedWords += 1;
  if (isSpellingFormat) {
    today.spellingAttempts += 1;
    if (correct) today.spellingCorrect += 1;
  }
  if (purifiedMist) {
    today.purifiedMist += 1;
    save.companion.mistPurifiedTotal += 1;
  }
  if (correct) {
    save.companion.totalStarEnergy += 8;
    save.companion.starterXp[save.companion.activeStarter] =
      (save.companion.starterXp[save.companion.activeStarter] || 0) + 10;
  }
  evaluateCompanionAndBadges(save);
  scheduleSave(save);
  return { purifiedMist };
}
