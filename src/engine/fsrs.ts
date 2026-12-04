import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import { GAME_CONFIG } from '../config';
import type {
  FsrsRatingNum,
  LearnerCard,
  MasteryStage,
  PromptFormat,
  SaveData,
  SerializedFsrsCard,
} from '../types';

export function toIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function serializeFsrsCard(card: Card): SerializedFsrsCard {
  return {
    due: card.due instanceof Date ? card.due.toISOString() : new Date(card.due).toISOString(),
    stability: Number(card.stability.toFixed(4)),
    difficulty: Number(card.difficulty.toFixed(4)),
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps ?? 0,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as 0 | 1 | 2 | 3,
    last_review: card.last_review
      ? card.last_review instanceof Date
        ? card.last_review.toISOString()
        : new Date(card.last_review).toISOString()
      : undefined,
  };
}

export function deserializeFsrsCard(raw: SerializedFsrsCard): Card {
  return {
    due: new Date(raw.due),
    stability: raw.stability,
    difficulty: raw.difficulty,
    elapsed_days: raw.elapsed_days,
    scheduled_days: raw.scheduled_days,
    learning_steps: raw.learning_steps ?? 0,
    reps: raw.reps,
    lapses: raw.lapses,
    state: raw.state as State,
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  };
}

export function createInitialLearnerCard(wordId: string, now: Date = new Date()): LearnerCard {
  const empty = createEmptyCard(now);
  return {
    wordId,
    stage: 1,
    stageStreak: 0,
    stage2FormatsCleared: [],
    status: 'new',
    fsrs: serializeFsrsCard(empty),
    avgRtMs: 0,
    reviewCount: 0,
    correctCount: 0,
    missCount: 0,
    isMist: false,
    isLeech: false,
    confusedWith: {},
  };
}

const sharedScheduler = fsrs(
  generatorParameters({
    request_retention: GAME_CONFIG.fsrs.requestRetention,
    maximum_interval: GAME_CONFIG.fsrs.maxIntervalDays,
    enable_fuzz: true,
    enable_short_term: true,
    learning_steps: ['10m'],
    relearning_steps: ['15m'],
  }),
);

export function getScheduler() {
  return sharedScheduler;
}

export interface TelemetryRatingInput {
  correct: boolean;
  rtMs: number;
  usedHint?: boolean;
  recoveredFromMissInRun?: boolean;
}

export function mapTelemetryToRating(input: TelemetryRatingInput): FsrsRatingNum {
  if (!input.correct) return 1;
  if (input.usedHint || input.recoveredFromMissInRun) return 2;
  if (input.rtMs <= GAME_CONFIG.timing.antiMashFloorMs) return 3;
  if (input.rtMs < GAME_CONFIG.timing.untimedEasyMaxMs) return 4;
  if (input.rtMs < GAME_CONFIG.timing.untimedGoodMaxMs) return 3;
  return 2;
}

export function getCardRetrievability(card: LearnerCard, now: Date = new Date()): number {
  if (card.status === 'new' || card.fsrs.reps === 0) return 0;
  if (card.status === 'assumed_known') return 0.96;
  const raw = deserializeFsrsCard(card.fsrs);
  const r = sharedScheduler.get_retrievability(raw, now, false);
  return typeof r === 'number' && Number.isFinite(r) ? r : 0;
}

export function isCardDue(card: LearnerCard, now: Date = new Date()): boolean {
  if (card.status === 'new' || card.status === 'assumed_known') return false;
  if (card.status === 'skip_pending_verify') return true;
  const dueMs = new Date(card.fsrs.due).getTime();
  return Number.isFinite(dueMs) && dueMs <= now.getTime();
}

export function isCardMastered(card: LearnerCard | undefined): boolean {
  if (!card) return false;
  return card.status === 'exam_locked' || card.status === 'assumed_known';
}

export function isCardLearned(card: LearnerCard | undefined): boolean {
  if (!card) return false;
  return card.status !== 'new';
}

export function applyFsrsReview(
  card: LearnerCard,
  rating: FsrsRatingNum,
  format: PromptFormat,
  rtMs: number,
  now: Date = new Date(),
  confusedWord?: string,
): { updated: LearnerCard; becameMastered: boolean; purifiedMist: boolean; becameMist: boolean } {
  const prevMastered = isCardMastered(card);
  const prevMist = card.isMist;
  const today = toIsoDate(now);
  const raw = deserializeFsrsCard(card.fsrs);

  const fsrsGrade: Grade =
    rating === 1
      ? Rating.Again
      : rating === 2
        ? Rating.Hard
        : rating === 3
          ? Rating.Good
          : Rating.Easy;

  const nextFsrs = sharedScheduler.next(raw, now, fsrsGrade).card;
  const serialized = serializeFsrsCard(nextFsrs);

  const reviewCount = card.reviewCount + 1;
  const avgRtMs =
    card.reviewCount === 0
      ? Math.round(rtMs)
      : Math.round((card.avgRtMs * card.reviewCount + rtMs) / reviewCount);

  let stage: MasteryStage = card.stage;
  let stageStreak = card.stageStreak;
  const stage2Cleared = new Set<PromptFormat>(card.stage2FormatsCleared || []);
  const confusedWith = { ...(card.confusedWith || {}) };

  let correctCount = card.correctCount || 0;
  let missCount = card.missCount || 0;
  let isMist = card.isMist;

  if (rating === 1) {
    missCount += 1;
    stageStreak = 0;
    isMist = true;
    if (stage > 1 && missCount >= 3) {
      stage = (stage - 1) as MasteryStage;
    }
    if (confusedWord) {
      confusedWith[confusedWord] = (confusedWith[confusedWord] || 0) + 1;
    }
  } else {
    correctCount += 1;
    stageStreak += 1;
    // Purify Mist status once answered cleanly (Good/Easy or 2 consecutive Hard+)
    if (isMist && (rating >= 3 || stageStreak >= 2)) {
      isMist = false;
    }

    if (
      format === 'cloze_choice' ||
      format === 'word_form_forge' ||
      format === 'syllable_spell'
    ) {
      stage2Cleared.add(format);
    }

    // Staged 4-Skills progression:
    // Stage 1 -> Stage 2 after 1 clean hit (fast recognition -> Zhongkao context/forms)
    // Stage 2 -> Stage 3 after 2 hits or Stage 2 format cleared with Good/Easy
    if (stage === 1 && (stageStreak >= 1 && rating >= 3 || stageStreak >= 2)) {
      stage = 2;
      stageStreak = 0;
    } else if (
      stage === 2 &&
      ((stage2Cleared.size >= 1 && rating >= 3) || stageStreak >= 2)
    ) {
      stage = 3;
      stageStreak = 0;
    }
  }

  const isLeech = serialized.lapses >= 4 || missCount >= 5;
  let status = card.status;

  if (rating === 1) {
    status = 'learning';
  } else if (
    serialized.stability >= GAME_CONFIG.fsrs.examLockedStabilityDays &&
    stage >= GAME_CONFIG.fsrs.examLockedMinStage &&
    !isMist
  ) {
    status = 'exam_locked';
  } else if (
    stage === 3 &&
    rating >= 3 &&
    correctCount >= 3 &&
    !isMist &&
    serialized.stability >= 5
  ) {
    status = 'exam_locked';
  } else if (serialized.state === State.Review) {
    status = 'review';
  } else {
    status = 'learning';
  }

  const updated: LearnerCard = {
    ...card,
    stage,
    stageStreak,
    stage2FormatsCleared: Array.from(stage2Cleared),
    status,
    fsrs: serialized,
    avgRtMs,
    reviewCount,
    correctCount,
    missCount,
    isMist,
    isLeech,
    firstLearnedDate: card.firstLearnedDate || today,
    lastSeenDate: today,
    confusedWith,
  };

  return {
    updated,
    becameMastered: !prevMastered && isCardMastered(updated),
    purifiedMist: prevMist && !updated.isMist,
    becameMist: !prevMist && updated.isMist,
  };
}

export function computeProjectedDaysToFinish(
  save: SaveData,
  totalCatalogCount: number,
): { remainingNew: number; projectedDays: number; learnedCount: number; masteredCount: number } {
  let learnedCount = 0;
  let masteredCount = 0;
  for (const card of Object.values(save.cards)) {
    if (card.status !== 'new') learnedCount += 1;
    if (isCardMastered(card)) masteredCount += 1;
  }
  const remainingNew = Math.max(0, totalCatalogCount - learnedCount);
  const dailyGoal = Math.max(10, save.profile.dailyGoal || 25);
  const projectedDays = remainingNew === 0 ? 0 : Math.ceil(remainingNew / dailyGoal);
  return { remainingNew, projectedDays, learnedCount, masteredCount };
}
