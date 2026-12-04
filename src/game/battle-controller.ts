import { GAME_CONFIG } from '../config';
import {
  applyFsrsReview,
  createInitialLearnerCard,
  getCardRetrievability,
  isCardDue,
  mapTelemetryToRating,
} from '../engine/fsrs';
import { syncQuarantineQueue } from '../engine/quarantine';
import { gradeManualSpelling } from '../engine/spelling-diff';
import { ensureTodayLog, scheduleSave, touchStudyStreak } from '../engine/storage';
import type {
  BattleOutcomeSummary,
  BattlePrompt,
  GameDataBundle,
  GymId,
  ManualSpellingGrade,
  MasteryStage,
  SaveData,
  VocabItem,
} from '../types';
import { buildBattlePrompt } from './prompts';
import { evaluateCompanionAndBadges, GYMS } from './world';

export interface ActiveBattleSession {
  gymId: GymId;
  isBoss: boolean;
  queue: BattlePrompt[];
  cursor: number;
  startedAtMs: number;
  promptShownAtMs: number;
  totalInitial: number;
  firstTryCorrect: number;
  missedWordIds: Set<string>;
  newLearnedCount: number;
  mistPurifiedCount: number;
  mistAddedCount: number;
  starEnergyEarned: number;
  xpEarned: number;
  streak: number;
  monsterMaxHp: number;
  monsterHp: number;
  answeredCurrent: boolean;
  lastResult?: {
    correct: boolean;
    spellingGrade?: ManualSpellingGrade;
    chosenLabel?: string;
    trapNote?: string;
    purifiedMist?: boolean;
    becameMist?: boolean;
  };
}

export function startGymBattle(
  gymId: GymId,
  isBoss: boolean,
  save: SaveData,
  bundle: GameDataBundle,
): ActiveBattleSession {
  const gymItems = bundle.byGym.get(gymId) || [];
  const waveSize = isBoss ? GAME_CONFIG.battle.bossWaveSize : GAME_CONFIG.battle.normalWaveSize;
  const now = new Date();

  const mistItems: VocabItem[] = [];
  const dueItems: VocabItem[] = [];
  const newItems: VocabItem[] = [];
  const reviewItems: VocabItem[] = [];

  for (const item of gymItems) {
    const card = save.cards[item.id];
    if (!card || card.status === 'new') {
      newItems.push(item);
    } else if (card.isMist) {
      mistItems.push(item);
    } else if (isCardDue(card, now)) {
      dueItems.push(item);
    } else if (card.status !== 'assumed_known') {
      reviewItems.push(item);
    }
  }

  // Sort due items by lowest retrievability first (most urgent to reinforce)
  dueItems.sort(
    (a, b) =>
      getCardRetrievability(save.cards[a.id], now) - getCardRetrievability(save.cards[b.id], now),
  );

  const selected: VocabItem[] = [];
  const used = new Set<string>();
  const pushUnique = (list: VocabItem[], limit: number) => {
    let added = 0;
    for (const item of list) {
      if (selected.length >= waveSize || added >= limit) break;
      if (used.has(item.id)) continue;
      used.add(item.id);
      selected.push(item);
      added += 1;
    }
  };

  if (isBoss) {
    // Boss wave emphasizes Mist + Due + Learned consolidation + a sprinkle of new challenges
    pushUnique(mistItems, 4);
    pushUnique(dueItems, 4);
    pushUnique(reviewItems, 4);
    pushUnique(newItems, waveSize);
  } else {
    // Normal wave: prioritize urgent Mist/Due, then fresh new words to drive rapid progress
    const targetNew = Math.round(waveSize * GAME_CONFIG.battle.newWordsRatioNormal);
    pushUnique(mistItems, 2);
    pushUnique(dueItems, Math.max(1, waveSize - targetNew - selected.length));
    pushUnique(newItems, waveSize);
    pushUnique(dueItems, waveSize);
    pushUnique(reviewItems, waveSize);
    // If the entire gym is assumed_known, allow practicing gym items directly
    pushUnique(gymItems, waveSize);
  }

  const saltBase = Math.floor(Date.now() / 1000) % 997;
  const queue: BattlePrompt[] = selected.map((item, idx) => {
    const card = save.cards[item.id];
    const stage: MasteryStage = isBoss
      ? Math.max(2, card?.stage || 2) as MasteryStage
      : (card?.stage || 1);
    return buildBattlePrompt(item, bundle, stage, isBoss, Boolean(card?.isMist), saltBase + idx);
  });

  const monsterMaxHp = queue.length * 100;
  return {
    gymId,
    isBoss,
    queue,
    cursor: 0,
    startedAtMs: Date.now(),
    promptShownAtMs: Date.now(),
    totalInitial: queue.length,
    firstTryCorrect: 0,
    missedWordIds: new Set<string>(),
    newLearnedCount: 0,
    mistPurifiedCount: 0,
    mistAddedCount: 0,
    starEnergyEarned: 0,
    xpEarned: 0,
    streak: 0,
    monsterMaxHp,
    monsterHp: monsterMaxHp,
    answeredCurrent: false,
  };
}

export function submitBattleChoice(
  session: ActiveBattleSession,
  choiceId: string,
  usedHint: boolean,
  save: SaveData,
  bundle: GameDataBundle,
): void {
  if (session.answeredCurrent) return;
  const prompt = session.queue[session.cursor];
  if (!prompt || !prompt.choices) return;

  const picked = prompt.choices.find((c) => c.id === choiceId);
  const correct = Boolean(picked?.isCorrect);
  recordBattleAnswer(session, prompt, correct, usedHint, save, bundle, {
    chosenLabel: picked?.label,
    trapNote: picked?.trapNote,
  });
}

export function submitBattleSpelling(
  session: ActiveBattleSession,
  enteredRaw: string,
  usedHint: boolean,
  save: SaveData,
  bundle: GameDataBundle,
): ManualSpellingGrade | null {
  if (session.answeredCurrent) return null;
  const prompt = session.queue[session.cursor];
  if (!prompt) return null;

  const grade = gradeManualSpelling(
    enteredRaw,
    prompt.correctAnswer,
    prompt.acceptedAnswers,
    bundle.usUkVariants,
  );
  const today = ensureTodayLog(save);
  today.spellingAttempts += 1;
  if (grade.exactMatch) today.spellingCorrect += 1;

  recordBattleAnswer(session, prompt, grade.exactMatch, usedHint, save, bundle, {
    spellingGrade: grade,
    chosenLabel: enteredRaw,
  });
  return grade;
}

function recordBattleAnswer(
  session: ActiveBattleSession,
  prompt: BattlePrompt,
  correct: boolean,
  usedHint: boolean,
  save: SaveData,
  bundle: GameDataBundle,
  extra: {
    spellingGrade?: ManualSpellingGrade;
    chosenLabel?: string;
    trapNote?: string;
  },
): void {
  const now = new Date();
  const rtMs = Math.max(300, Date.now() - session.promptShownAtMs);
  const prevCard = save.cards[prompt.wordId];
  const wasNew = !prevCard || prevCard.status === 'new';
  const card = prevCard || createInitialLearnerCard(prompt.wordId, now);

  const recoveredFromMissInRun = session.missedWordIds.has(prompt.wordId);
  const rating = mapTelemetryToRating({
    correct,
    rtMs,
    usedHint,
    recoveredFromMissInRun,
  });

  const { updated, purifiedMist, becameMist } = applyFsrsReview(
    card,
    rating,
    prompt.format,
    rtMs,
    now,
    !correct ? extra.chosenLabel : undefined,
  );

  save.cards[prompt.wordId] = updated;
  syncQuarantineQueue(save);
  touchStudyStreak(save, now);

  const today = ensureTodayLog(save);
  if (wasNew) {
    today.newWords += 1;
    session.newLearnedCount += 1;
  } else {
    today.reviewedWords += 1;
  }

  if (purifiedMist) {
    today.purifiedMist += 1;
    session.mistPurifiedCount += 1;
    save.companion.mistPurifiedTotal += 1;
  }
  if (becameMist) {
    session.mistAddedCount += 1;
  }

  if (correct) {
    if (!recoveredFromMissInRun) session.firstTryCorrect += 1;
    session.streak += 1;

    const fireBonus = save.companion.activeStarter === 'pyrofox' ? 1.15 : 1;
    const leafPurifyBonus =
      purifiedMist && save.companion.activeStarter === 'verdantstag' ? 1.2 : 1;

    const energy = Math.round(GAME_CONFIG.battle.starEnergyPerCorrect * fireBonus);
    const xp = Math.round(
      (GAME_CONFIG.battle.xpPerCorrect + (purifiedMist ? GAME_CONFIG.battle.xpPerPurify : 0)) *
        leafPurifyBonus,
    );
    session.starEnergyEarned += energy;
    session.xpEarned += xp;
    save.companion.totalStarEnergy += energy;
    save.companion.starterXp[save.companion.activeStarter] =
      (save.companion.starterXp[save.companion.activeStarter] || 0) + xp;

    const dmg = Math.max(80, Math.round(session.monsterMaxHp / Math.max(1, session.totalInitial)));
    session.monsterHp = Math.max(0, session.monsterHp - dmg);
  } else {
    session.streak = 0;
    session.missedWordIds.add(prompt.wordId);
    // Re-queue missed word 3–5 turns later so child actively conquers it in the same run
    const remaining = session.queue.length - (session.cursor + 1);
    const gap = Math.min(remaining, GAME_CONFIG.battle.requeueGapMin + (session.cursor % 2));
    const insertAt = Math.min(session.queue.length, session.cursor + 1 + Math.max(1, gap));
    const retryPrompt = buildBattlePrompt(
      prompt.item,
      bundle,
      1,
      false,
      true,
      session.cursor + 77,
      prompt.format === 'full_spelling' || prompt.format === 'first_letter_cloze'
        ? prompt.format
        : 'cloze_choice',
    );
    session.queue.splice(insertAt, 0, retryPrompt);
  }

  session.answeredCurrent = true;
  session.lastResult = {
    correct,
    spellingGrade: extra.spellingGrade,
    chosenLabel: extra.chosenLabel,
    trapNote: extra.trapNote,
    purifiedMist,
    becameMist,
  };

  scheduleSave(save);
}

export function advanceBattleStep(session: ActiveBattleSession): boolean {
  if (!session.answeredCurrent) return false;
  session.cursor += 1;
  session.answeredCurrent = false;
  session.lastResult = undefined;
  session.promptShownAtMs = Date.now();
  return session.cursor < session.queue.length;
}

export function finalizeBattleSession(
  session: ActiveBattleSession,
  save: SaveData,
): BattleOutcomeSummary {
  const elapsedSeconds = Math.max(5, Math.round((Date.now() - session.startedAtMs) / 1000));
  const accuracy =
    session.totalInitial === 0
      ? 1
      : Number((session.firstTryCorrect / session.totalInitial).toFixed(2));

  const today = ensureTodayLog(save);
  today.studySeconds += elapsedSeconds;
  today.battlesCleared += 1;

  if (session.isBoss && accuracy >= 0.65) {
    session.starEnergyEarned += GAME_CONFIG.battle.starEnergyBossBonus;
    save.companion.totalStarEnergy += GAME_CONFIG.battle.starEnergyBossBonus;
  }

  const prevGym = save.gyms[session.gymId] || {
    gymId: session.gymId,
    battlesCleared: 0,
    bossCleared: false,
    bestAccuracy: 0,
  };
  prevGym.battlesCleared += 1;
  if (session.isBoss && accuracy >= 0.65) prevGym.bossCleared = true;
  prevGym.bestAccuracy = Math.max(prevGym.bestAccuracy, accuracy);
  prevGym.lastPlayedAt = new Date().toISOString();
  save.gyms[session.gymId] = prevGym;

  const { evolvedTo, unlockedStarter, newBadges } = evaluateCompanionAndBadges(save);
  scheduleSave(save);

  return {
    gymId: session.gymId,
    isBoss: session.isBoss,
    totalQuestions: session.totalInitial,
    firstTryCorrect: session.firstTryCorrect,
    accuracy,
    newLearned: session.newLearnedCount,
    mistPurified: session.mistPurifiedCount,
    mistAdded: session.mistAddedCount,
    starEnergyEarned: session.starEnergyEarned,
    xpEarned: session.xpEarned,
    evolvedTo,
    unlockedStarter,
    unlockedBadges: newBadges,
    elapsedSeconds,
  };
}

export function getGymStats(
  gymId: GymId,
  save: SaveData,
  bundle: GameDataBundle,
): { total: number; learned: number; mastered: number; mist: number; due: number; label: string } {
  const items = bundle.byGym.get(gymId) || [];
  const now = new Date();
  let learned = 0;
  let mastered = 0;
  let mist = 0;
  let due = 0;
  for (const item of items) {
    const c = save.cards[item.id];
    if (!c || c.status === 'new') continue;
    learned += 1;
    if (c.status === 'exam_locked' || c.status === 'assumed_known') mastered += 1;
    if (c.isMist) mist += 1;
    if (isCardDue(c, now)) due += 1;
  }
  return {
    total: items.length,
    learned,
    mastered,
    mist,
    due,
    label: GYMS[gymId].name,
  };
}
