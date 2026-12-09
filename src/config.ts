import type { BgmTrackId, DailyGoalTier, EvolutionStage, GradeTier } from './types';

export const GAME_CONFIG = {
  appId: 'lexistar-cn-junior',
  appVersion: '1.1.0',
  backupPrefix: 'LXS1:',
  storageKey: 'lexistar_cn_junior_save_v1',
  dbName: 'lexistar_cn_junior_db',
  dbStore: 'saves',

  timing: {
    // Strictly untimed manual-continue mode per user requirement
    timersEnabled: false,
    antiMashFloorMs: 350,
    untimedEasyMaxMs: 4200,
    untimedGoodMaxMs: 11000,
  },

  fsrs: {
    requestRetention: 0.9,
    maxIntervalDays: 90,
    examLockedStabilityDays: 14,
    examLockedMinStage: 2 as const,
  },

  battle: {
    normalWaveSize: 10,
    bossWaveSize: 12,
    newWordsRatioNormal: 0.65,
    newWordsRatioBoss: 0.35,
    requeueGapMin: 3,
    requeueGapMax: 5,
    starEnergyPerCorrect: 12,
    starEnergyBossBonus: 45,
    xpPerCorrect: 15,
    xpPerPurify: 20,
  },

  dailyGoals: [
    {
      value: 15 as DailyGoalTier,
      label: '轻松稳步',
      desc: '每天 15 新词 · 课业繁忙期无压力',
    },
    {
      value: 25 as DailyGoalTier,
      label: '标准冲刺',
      desc: '每天 25 新词 · 约 2.5 个月通关初中',
    },
    {
      value: 35 as DailyGoalTier,
      label: '暑假速通',
      desc: '每天 35 新词 · 约 50 天极速扫平初中',
    },
  ],

  evolutionThresholds: {
    1: 0,
    2: 350, // 初一进阶态（掌握或稳固 ≥350 词 / 或通关星域二）
    3: 950, // 初二觉醒态（掌握或稳固 ≥950 词 / 或通关星域三）
    4: 1650, // 初三传说态（掌握或稳固 ≥1650 词 / 或通关终极殿）
  } as Record<EvolutionStage, number>,

  gradeMeta: {
    G6_Bridge: { label: '小学衔接', short: '小学', color: '#38bdf8' },
    G7: { label: '初一核心', short: '初一', color: '#34d399' },
    G8: { label: '初二跃迁', short: '初二', color: '#a78bfa' },
    G9_Zhongkao: { label: '初三中考', short: '初三', color: '#fbbf24' },
    Phrases: { label: '中考短语', short: '短语', color: '#fb7185' },
  } as Record<GradeTier, { label: string; short: string; color: string }>,

  bgmTracks: [
    {
      id: 'baroque' as BgmTrackId,
      label: '巴洛克慢板钢琴',
      icon: '🎹',
      bpm: '60 BPM',
      file: './assets/audio/bgm/bgm-baroque-piano.mp3',
    },
    {
      id: 'rainy_lofi' as BgmTrackId,
      label: '午后细雨电钢',
      icon: '🌧️',
      bpm: '66 BPM',
      file: './assets/audio/bgm/bgm-rainy-lofi.mp3',
    },
    {
      id: 'harp' as BgmTrackId,
      label: '星殿静谧竖琴',
      icon: '🌿',
      bpm: '64 BPM',
      file: './assets/audio/bgm/bgm-library-harp.mp3',
    },
    {
      id: 'soft_rain' as BgmTrackId,
      label: '纯细雨白噪音',
      icon: '☔',
      bpm: '纯自然声',
      file: './assets/audio/bgm/bgm-soft-rain.mp3',
    },
    {
      id: 'off' as BgmTrackId,
      label: '关闭背景音',
      icon: '🔇',
      bpm: '静音',
      file: '',
    },
  ],
};
