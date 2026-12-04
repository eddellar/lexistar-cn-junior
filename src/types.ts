// Canonical TypeScript contracts for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior v1.0)
// China 2022 New Curriculum Standard + Zhongkao 2,100 words + 250 essential phrases + 80 irregular verbs.

export type GradeTier = 'G6_Bridge' | 'G7' | 'G8' | 'G9_Zhongkao' | 'Phrases';
export type RealmId = 'realm_bridge' | 'realm_g7' | 'realm_g8' | 'realm_g9';
export type GymId =
  | 'gym-01'
  | 'gym-02'
  | 'gym-03'
  | 'gym-04'
  | 'gym-05'
  | 'gym-06'
  | 'gym-07'
  | 'gym-08'
  | 'gym-09'
  | 'gym-10'
  | 'gym-11'
  | 'gym-12';

export type StarterId = 'pyrofox' | 'aquawhale' | 'verdantstag';
export type EvolutionStage = 1 | 2 | 3 | 4;
export type DailyGoalTier = 15 | 25 | 35;
export type BgmTrackId = 'baroque' | 'rainy_lofi' | 'harp' | 'soft_rain' | 'off';

export type PartOfSpeech =
  | 'verb'
  | 'noun'
  | 'adj'
  | 'adv'
  | 'prep'
  | 'conj'
  | 'pron'
  | 'num'
  | 'interj'
  | 'phrase';

export type ExamFocus = 'meaning' | 'collocation' | 'word_form' | 'first_letter';

export interface WordForms {
  plural?: string;
  past?: string;
  pp?: string;
  ing?: string;
  comparative?: string;
  superlative?: string;
  derivatives?: string[];
}

export interface VocabCloze {
  sentence: string;
  cn_translation: string;
  answer: string;
  accepted_forms: string[];
  exam_focus: ExamFocus;
}

export interface ConfusableItem {
  word: string;
  cn: string;
  diff_note: string;
}

export interface VocabItem {
  id: string;
  headword: string;
  item_type: 'word' | 'phrase';
  grade: GradeTier;
  gym_id: GymId;
  us_ipa: string;
  uk_ipa?: string;
  syllables: string;
  pos: PartOfSpeech;
  cn_gloss: string;
  en_gloss: string;
  memory_tip: string;
  word_forms?: WordForms;
  cloze: VocabCloze;
  collocations: string[];
  confusables: ConfusableItem[];
  us_uk_note?: string | null;
  has_uk_audio?: boolean;
  license_attribution: string[];
}

export type IrregularVerbPattern = 'AAA' | 'ABB' | 'ABC' | 'ABA';

export interface IrregularVerbItem {
  id: string;
  base: string;
  past: string;
  pp: string;
  cn: string;
  pattern: IrregularVerbPattern;
  example: string;
  example_cn: string;
}

export interface DiagnosticItem {
  id: string;
  band: 0 | 1 | 2 | 3;
  is_pseudoword: boolean;
  headword: string;
  us_ipa: string;
  syllables: string;
  pos: string;
  correct_cn: string;
  distractors_cn: string[];
}

export interface DiagnosticDataset {
  version: number;
  items: DiagnosticItem[];
}

export interface PackManifestEntry {
  id: string;
  grade: GradeTier;
  label: string;
  file: string;
  count: number;
}

export interface DataManifest {
  version: number;
  schema: string;
  license: string;
  packs: PackManifestEntry[];
  irregularVerbs: string;
  diagnostic: string;
  distractorIndex: string;
  usUkVariants: string;
  audioManifest: string;
}

export interface DistractorIndex {
  version: number;
  byPos: Record<string, string[]>;
  byGrade: Record<string, string[]>;
  byGym: Record<string, string[]>;
}

export interface UsUkVariantsData {
  version: number;
  usToUk: Record<string, string>;
  ukToUs: Record<string, string>;
  notes: Record<string, string>;
}

export interface AudioClipRef {
  sprite: string;
  start: number;
  dur: number;
}

export interface AudioManifest {
  version: number;
  primaryVoice: string;
  ukDiffVoice: string;
  sprites: Record<string, string>;
  clips: Record<string, AudioClipRef>;
  ukDiffClips: Record<string, AudioClipRef>;
  verbClips: Record<string, AudioClipRef>;
}

// ---------- Persistent Learner State & FSRS-5 ----------

export type MasteryStage = 1 | 2 | 3;
export type FsrsRatingNum = 1 | 2 | 3 | 4;
export type CardLifecycleStatus =
  | 'new'
  | 'learning'
  | 'review'
  | 'exam_locked'
  | 'assumed_known'
  | 'skip_pending_verify';

export interface SerializedFsrsCard {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  last_review?: string;
}

export interface LearnerCard {
  wordId: string;
  stage: MasteryStage;
  stageStreak: number;
  stage2FormatsCleared: PromptFormat[];
  status: CardLifecycleStatus;
  fsrs: SerializedFsrsCard;
  avgRtMs: number;
  reviewCount: number;
  correctCount: number;
  missCount: number;
  isMist: boolean;
  isLeech: boolean;
  firstLearnedDate?: string;
  lastSeenDate?: string;
  confusedWith: Record<string, number>;
}

export interface DailyStudyRecord {
  date: string;
  newWords: number;
  reviewedWords: number;
  purifiedMist: number;
  spellingAttempts: number;
  spellingCorrect: number;
  studySeconds: number;
  battlesCleared: number;
}

export interface CompanionState {
  activeStarter: StarterId;
  unlockedStarters: StarterId[];
  starterXp: Record<StarterId, number>;
  starterStage: Record<StarterId, EvolutionStage>;
  totalStarEnergy: number;
  mistPurifiedTotal: number;
  seenEvolutions: string[];
}

export interface GymProgress {
  gymId: GymId;
  battlesCleared: number;
  bossCleared: boolean;
  bestAccuracy: number;
  lastPlayedAt?: string;
}

export interface LearnerProfile {
  nickname: string;
  dailyGoal: DailyGoalTier;
  createdAt: string;
  updatedAt: string;
  streakDays: number;
  lastStudyDate: string | null;
  diagnosticDone: boolean;
  diagnosticBand: number;
  skippedCount: number;
  bgmTrack: BgmTrackId;
  sfxEnabled: boolean;
  autoPlayAudio: boolean;
  speechRate: 1 | 0.85;
  showSyllablesInBattle: boolean;
  unlockedBadges: string[];
}

export interface SaveData {
  version: 1;
  app: 'lexistar-cn-junior';
  profile: LearnerProfile;
  companion: CompanionState;
  cards: Record<string, LearnerCard>;
  gyms: Record<string, GymProgress>;
  dailyLogs: Record<string, DailyStudyRecord>;
  quarantineQueue: string[];
}

// ---------- Game Prompts, Battle & Review Types ----------

export type PromptFormat =
  | 'audio_to_cn'
  | 'en_to_cn_context'
  | 'cloze_choice'
  | 'word_form_forge'
  | 'syllable_spell'
  | 'first_letter_cloze'
  | 'full_spelling'
  | 'confusable_duel';

export interface PromptChoice {
  id: string;
  label: string;
  sublabel?: string;
  isCorrect: boolean;
  trapNote?: string;
}

export interface WordFormPromptMeta {
  baseWord: string;
  targetLabel: string; // e.g. "过去式" / "过去分词" / "复数形式" / "形容词形式"
  expectedForm: string;
}

export interface BattlePrompt {
  id: string;
  wordId: string;
  item: VocabItem;
  format: PromptFormat;
  stage: MasteryStage;
  isBossWave: boolean;
  isRequeueMist: boolean;
  promptHeading: string;
  stem: string;
  stemHint?: string;
  sentence?: string;
  sentenceCn?: string;
  choices?: PromptChoice[];
  syllableBlocks?: string[];
  correctAnswer: string;
  acceptedAnswers: string[];
  firstLetterHint?: string;
  wordFormMeta?: WordFormPromptMeta;
}

export type SpellingDiffStatus = 'match' | 'wrong' | 'missing' | 'extra';

export interface SpellingDiffSegment {
  text: string;
  status: SpellingDiffStatus;
}

export interface ManualSpellingGrade {
  exactMatch: boolean;
  variantMatched: 'us' | 'uk' | null;
  variantNote: string | null;
  entered: string;
  expected: string;
  segments: SpellingDiffSegment[];
  accuracyRatio: number;
}

export type ReviewTabId = 'flashcard' | 'spelling' | 'drill' | 'listen' | 'wordbook';
export type ReviewScopeFilter = 'today' | 'due' | 'mist' | 'all_learned';
export type ReviewGradeFilter = 'all' | GradeTier;
export type DrillFocusMode = 'mixed' | 'audio' | 'cloze_phrase' | 'word_form' | 'first_letter';

export interface BattleOutcomeSummary {
  gymId: GymId;
  isBoss: boolean;
  totalQuestions: number;
  firstTryCorrect: number;
  accuracy: number;
  newLearned: number;
  mistPurified: number;
  mistAdded: number;
  starEnergyEarned: number;
  xpEarned: number;
  evolvedTo?: { starter: StarterId; from: EvolutionStage; to: EvolutionStage };
  unlockedStarter?: StarterId;
  unlockedBadges: string[];
  elapsedSeconds: number;
}

export interface GameDataBundle {
  manifest: DataManifest;
  items: VocabItem[];
  byId: Map<string, VocabItem>;
  byGym: Map<GymId, VocabItem[]>;
  byGrade: Map<GradeTier, VocabItem[]>;
  irregularVerbs: IrregularVerbItem[];
  diagnostic: DiagnosticDataset;
  distractorIndex: DistractorIndex;
  usUkVariants: UsUkVariantsData;
  audioManifest: AudioManifest;
}
