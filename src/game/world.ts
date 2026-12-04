import { GAME_CONFIG } from '../config';
import type {
  EvolutionStage,
  GradeTier,
  GymId,
  RealmId,
  SaveData,
  StarterId,
} from '../types';
import { isCardMastered } from '../engine/fsrs';

export interface StarterEvolutionMeta {
  stage: EvolutionStage;
  name: string;
  tierLabel: string;
  art: string;
  quote: string;
}

export interface StarterDef {
  id: StarterId;
  name: string;
  enName: string;
  element: '火系 · 星焰' | '水系 · 沧澜' | '草系 · 翠灵';
  accentColor: string;
  glowColor: string;
  skillName: string;
  skillDesc: string;
  unlockHint: string;
  evolutions: Record<EvolutionStage, StarterEvolutionMeta>;
}

export const STARTERS: Record<StarterId, StarterDef> = {
  pyrofox: {
    id: 'pyrofox',
    name: '炎曜狐',
    enName: 'Pyrofox',
    element: '火系 · 星焰',
    accentColor: '#f97316',
    glowColor: 'rgba(249, 115, 22, 0.35)',
    skillName: '炽星连击',
    skillDesc: '答对额外获得 +15% 星能，连击士气更旺！',
    unlockHint: '开局可选，或通关星域二（初一）自动结缘',
    evolutions: {
      1: {
        stage: 1,
        name: '萌火狐',
        tierLabel: '萌芽态 · 小学衔接',
        art: './assets/art/pet-fire-1.webp',
        quote: '尾巴尖上的小火花亮起来啦！今天先收服 10 个词灵吧！',
      },
      2: {
        stage: 2,
        name: '星焰狐',
        tierLabel: '进阶态 · 初一突破',
        art: './assets/art/pet-fire-2.webp',
        quote: '星焰披风觉醒！初一词库完全挡不住我们的脚步！',
      },
      3: {
        stage: 3,
        name: '曜灵天狐',
        tierLabel: '觉醒态 · 初二跃迁',
        art: './assets/art/pet-fire-3.webp',
        quote: '星环环绕，长难词和词形变化在我们面前一清二楚！',
      },
      4: {
        stage: 4,
        name: '穹煌九尾神狐',
        tierLabel: '传说态 · 中考登峰',
        art: './assets/art/pet-fire-4.webp',
        quote: '传说形态降临！初中三年全部词灵尽在掌握，中考必胜！',
      },
    },
  },
  aquawhale: {
    id: 'aquawhale',
    name: '澜灵鲸',
    enName: 'Aquawhale',
    element: '水系 · 沧澜',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.35)',
    skillName: '听潮灵波',
    skillDesc: '听音辨词更清晰，做题时自带温和语境线索！',
    unlockHint: '开局可选，或通关星域二（初一）自动结缘',
    evolutions: {
      1: {
        stage: 1,
        name: '泡泡小鲸',
        tierLabel: '萌芽态 · 小学衔接',
        art: './assets/art/pet-water-1.webp',
        quote: '咕噜噜～跟着我的星海泡泡，听着地道美音轻松记单词！',
      },
      2: {
        stage: 2,
        name: '晶澜海豚鲸',
        tierLabel: '进阶态 · 初一突破',
        art: './assets/art/pet-water-2.webp',
        quote: '乘风破浪！初一听力和语境填空我们越游越顺畅啦！',
      },
      3: {
        stage: 3,
        name: '星月沧澜鲸',
        tierLabel: '觉醒态 · 初二跃迁',
        art: './assets/art/pet-water-3.webp',
        quote: '双月星环已亮，沉着冷静就能化解一切初二阅读长难词！',
      },
      4: {
        stage: 4,
        name: '银河星海巨鲸',
        tierLabel: '传说态 · 中考登峰',
        art: './assets/art/pet-water-4.webp',
        quote: '遨游苍穹星海！三年的英语词浪已汇成你脚下的力量！',
      },
    },
  },
  verdantstag: {
    id: 'verdantstag',
    name: '翠叶鹿',
    enName: 'Verdantstag',
    element: '草系 · 翠灵',
    accentColor: '#34d399',
    glowColor: 'rgba(52, 211, 153, 0.35)',
    skillName: '自然词根芽',
    skillDesc: '净化迷雾错词额外 +20% 经验，词根音节一目了然！',
    unlockHint: '开局可选，或通关星域三（初二）自动结缘',
    evolutions: {
      1: {
        stage: 1,
        name: '嫩芽小鹿',
        tierLabel: '萌芽态 · 小学衔接',
        art: './assets/art/pet-leaf-1.webp',
        quote: '头顶的小嫩芽发芽啦！用音节拆分记单词一点都不累！',
      },
      2: {
        stage: 2,
        name: '翠藤灵鹿',
        tierLabel: '进阶态 · 初一突破',
        art: './assets/art/pet-leaf-2.webp',
        quote: '枝叶舒展！每一个词根都像树根一样牢牢扎进记忆里！',
      },
      3: {
        stage: 3,
        name: '晶林星角鹿',
        tierLabel: '觉醒态 · 初二跃迁',
        art: './assets/art/pet-leaf-3.webp',
        quote: '花冠绽放！把迷雾错词一一净化，就是最棒的成长！',
      },
      4: {
        stage: 4,
        name: '世界树穹灵神鹿',
        tierLabel: '传说态 · 中考登峰',
        art: './assets/art/pet-leaf-4.webp',
        quote: '世界树之冠已成！你已亲手种出一整片初中英语森林！',
      },
    },
  },
};

export interface RealmDef {
  id: RealmId;
  name: string;
  subtitle: string;
  gradeLabel: string;
  backdrop: string;
  accentColor: string;
  gyms: GymId[];
}

export const REALMS: RealmDef[] = [
  {
    id: 'realm_bridge',
    name: '星域一 · 启航星港',
    subtitle: '小学衔接稳固层（550 词）',
    gradeLabel: '小学衔接',
    backdrop: './assets/art/bg-realm-bridge.webp',
    accentColor: '#38bdf8',
    gyms: ['gym-01', 'gym-02'],
  },
  {
    id: 'realm_g7',
    name: '星域二 · 青翠星野',
    subtitle: '初一 7上/7下核心（500 词）',
    gradeLabel: '初一',
    backdrop: './assets/art/bg-realm-g7.webp',
    accentColor: '#34d399',
    gyms: ['gym-03', 'gym-04', 'gym-05'],
  },
  {
    id: 'realm_g8',
    name: '星域三 · 云海学院',
    subtitle: '初二 8上/8下提分分水岭（550 词）',
    gradeLabel: '初二',
    backdrop: './assets/art/bg-realm-g8.webp',
    accentColor: '#a78bfa',
    gyms: ['gym-06', 'gym-07', 'gym-08', 'gym-09'],
  },
  {
    id: 'realm_g9',
    name: '星域四 · 苍穹星殿',
    subtitle: '初三冲刺 + 250 中考必考短语（750 词条）',
    gradeLabel: '初三中考',
    backdrop: './assets/art/bg-realm-g9.webp',
    accentColor: '#fbbf24',
    gyms: ['gym-10', 'gym-11', 'gym-12'],
  },
];

export interface GymDef {
  id: GymId;
  realmId: RealmId;
  grade: GradeTier;
  name: string;
  topic: string;
  bossName: string;
  badgeName: string;
  color: string;
  icon: string;
}

export const GYMS: Record<GymId, GymDef> = {
  'gym-01': {
    id: 'gym-01',
    realmId: 'realm_bridge',
    grade: 'G6_Bridge',
    name: '晨曦小镇道馆',
    topic: '家庭、日常、时间、服饰与基础动作',
    bossName: '晨雾时钟灵',
    badgeName: '晨曦启航徽章',
    color: '#38bdf8',
    icon: '🌅',
  },
  'gym-02': {
    id: 'gym-02',
    realmId: 'realm_bridge',
    grade: 'G6_Bridge',
    name: '绿荫学园道馆',
    topic: '校园学科、运动爱好、动植物与生活场所',
    bossName: '迷雾黑板精',
    badgeName: '学园星火徽章',
    color: '#0ea5e9',
    icon: '🏫',
  },
  'gym-03': {
    id: 'gym-03',
    realmId: 'realm_g7',
    grade: 'G7',
    name: '美食集市道馆',
    topic: '营养饮食、购物消费与身心健康',
    bossName: '迷香厨灵王',
    badgeName: '丰饶暖阳徽章',
    color: '#34d399',
    icon: '🍱',
  },
  'gym-04': {
    id: 'gym-04',
    realmId: 'realm_g7',
    grade: 'G7',
    name: '奇趣公园道馆',
    topic: '自然地貌、天气气候与户外探索',
    bossName: '雷雨云兽',
    badgeName: '森罗万象徽章',
    color: '#10b981',
    icon: '🌿',
  },
  'gym-05': {
    id: 'gym-05',
    realmId: 'realm_g7',
    grade: 'G7',
    name: '漫游车站道馆',
    topic: '交通出行、城市方位与日常交际',
    bossName: '迷途列车灵',
    badgeName: '星轨领航徽章',
    color: '#14b8a6',
    icon: '🚄',
  },
  'gym-06': {
    id: 'gym-06',
    realmId: 'realm_g8',
    grade: 'G8',
    name: '灵犀剧场道馆',
    topic: '情感性格、人际沟通与成长心理',
    bossName: '幻影心镜灵',
    badgeName: '灵犀共鸣徽章',
    color: '#a78bfa',
    icon: '🎭',
  },
  'gym-07': {
    id: 'gym-07',
    realmId: 'realm_g8',
    grade: 'G8',
    name: '智创工坊道馆',
    topic: '科学发明、数理工具与数字科技',
    bossName: '乱码齿轮怪',
    badgeName: '智创星核徽章',
    color: '#818cf8',
    icon: '🔬',
  },
  'gym-08': {
    id: 'gym-08',
    realmId: 'realm_g8',
    grade: 'G8',
    name: '青蓝生态园道馆',
    topic: '环保低碳、能源守护与防灾救助',
    bossName: '酸雾吞噬兽',
    badgeName: '青蓝守望徽章',
    color: '#22d3ee',
    icon: '🌍',
  },
  'gym-09': {
    id: 'gym-09',
    realmId: 'realm_g8',
    grade: 'G8',
    name: '锦绣古街道馆',
    topic: '传统节日、艺术音乐与历史传承',
    bossName: '残卷墨影灵',
    badgeName: '锦绣文心徽章',
    color: '#c084fc',
    icon: '🏮',
  },
  'gym-10': {
    id: 'gym-10',
    realmId: 'realm_g9',
    grade: 'G9_Zhongkao',
    name: '思辨穹顶道馆',
    topic: '社会规则、教育生涯、新闻与逻辑观点',
    bossName: '辩影裁决兽',
    badgeName: '思辨天秤徽章',
    color: '#f59e0b',
    icon: '🏛️',
  },
  'gym-11': {
    id: 'gym-11',
    realmId: 'realm_g9',
    grade: 'G9_Zhongkao',
    name: '变形秘境道馆',
    topic: '中考高频派生词、词形变化与阅读拓展',
    bossName: '千变词形王',
    badgeName: '千变破壁徽章',
    color: '#f97316',
    icon: '✨',
  },
  'gym-12': {
    id: 'gym-12',
    realmId: 'realm_g9',
    grade: 'Phrases',
    name: '登峰终极殿',
    topic: '全国中考必考 250 组固定短语与搭配',
    bossName: '苍穹迷雾霸主',
    badgeName: '中考登峰金冠',
    color: '#fb7185',
    icon: '👑',
  },
};

export interface BadgeDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'first_hatch', title: '初次结缘', desc: '唤醒你的第一位词灵伙伴', icon: '🥚' },
  { id: 'diag_done', title: '精准定星', desc: '完成小升初摸底测验', icon: '🧭' },
  { id: 'first_victory', title: '初露锋芒', desc: '赢得首场道馆词能对决', icon: '⚡' },
  { id: 'streak_3', title: '三日连燃', desc: '连续打卡学习 3 天', icon: '🔥' },
  { id: 'streak_7', title: '一周星耀', desc: '连续打卡学习 7 天', icon: '🌟' },
  { id: 'streak_21', title: '习惯成钢', desc: '连续打卡学习 21 天', icon: '💎' },
  { id: 'words_100', title: '百词新星', desc: '累计学习达到 100 个词条', icon: '🌱' },
  { id: 'words_500', title: '五百词猎手', desc: '累计学习达到 500 个词条', icon: '🌿' },
  { id: 'words_1200', title: '千词领航员', desc: '累计学习达到 1,200 个词条', icon: '🚀' },
  { id: 'words_2100', title: '初中词海制霸', desc: '累计学习达到 2,100 个词条', icon: '🏆' },
  { id: 'mist_purifier_10', title: '迷雾净化者', desc: '在净化中心成功净化 10 个错词', icon: '🧪' },
  { id: 'mist_purifier_50', title: '星穹清道夫', desc: '累计净化 50 个迷雾错词', icon: '✨' },
  { id: 'spelling_ace', title: '默写神笔', desc: '全手动拼写累计答对 30 词', icon: '✍️' },
  { id: 'evolve_stage2', title: '初一进阶觉醒', desc: '词灵首次进化至进阶态', icon: '🌠' },
  { id: 'evolve_stage3', title: '初二星环觉醒', desc: '词灵进化至觉醒态', icon: '🌌' },
  { id: 'evolve_stage4', title: '传说神兽降临', desc: '词灵进化至最高传说态', icon: '👑' },
  { id: 'trio_collected', title: '三灵齐聚', desc: '集齐炎曜狐、澜灵鲸、翠叶鹿三位伙伴', icon: '💫' },
  { id: 'boss_champion', title: '登峰大满贯', desc: '击败登峰终极殿 Boss', icon: '🎖️' },
];

export function getRealmForGym(gymId: GymId): RealmDef {
  const gym = GYMS[gymId];
  return REALMS.find((r) => r.id === gym.realmId) || REALMS[0];
}

/**
 * Evaluates companion evolution stages, starter unlocks, and achievement badges.
 * Returns any newly triggered evolution, starter unlock, and newly earned badges!
 */
export function evaluateCompanionAndBadges(save: SaveData): {
  evolvedTo?: { starter: StarterId; from: EvolutionStage; to: EvolutionStage };
  unlockedStarter?: StarterId;
  newBadges: string[];
} {
  const cards = Object.values(save.cards);
  const learnedCount = cards.filter((c) => c.status !== 'new').length;
  const masteredCount = cards.filter((c) => isCardMastered(c)).length;
  // Credit progress smoothly: mastered counts 1.0, active learning/review counts 0.55
  const effectiveScore = Math.round(masteredCount + (learnedCount - masteredCount) * 0.55);

  const g7Cleared = ['gym-03', 'gym-04', 'gym-05'].every((id) => save.gyms[id]?.bossCleared);
  const g8Cleared = ['gym-06', 'gym-07', 'gym-08', 'gym-09'].every(
    (id) => save.gyms[id]?.bossCleared,
  );
  const g9BossCleared = Boolean(save.gyms['gym-12']?.bossCleared);

  let targetStage: EvolutionStage = 1;
  if (effectiveScore >= GAME_CONFIG.evolutionThresholds[4] || g9BossCleared) targetStage = 4;
  else if (effectiveScore >= GAME_CONFIG.evolutionThresholds[3] || g8Cleared) targetStage = 3;
  else if (effectiveScore >= GAME_CONFIG.evolutionThresholds[2] || g7Cleared) targetStage = 2;

  const active = save.companion.activeStarter;
  const prevStage = save.companion.starterStage[active] || 1;
  let evolvedTo: { starter: StarterId; from: EvolutionStage; to: EvolutionStage } | undefined;

  if (targetStage > prevStage) {
    save.companion.starterStage[active] = targetStage;
    const key = `${active}:${targetStage}`;
    if (!save.companion.seenEvolutions.includes(key)) {
      save.companion.seenEvolutions.push(key);
      evolvedTo = { starter: active, from: prevStage, to: targetStage };
    }
  }
  // Keep unlocked companions synced to at least unlocked evolution tier
  for (const s of save.companion.unlockedStarters) {
    if ((save.companion.starterStage[s] || 1) < targetStage) {
      save.companion.starterStage[s] = targetStage;
    }
  }

  // Unlock 2nd starter at Stage 2, 3rd starter at Stage 3
  let unlockedStarter: StarterId | undefined;
  const order: StarterId[] = ['pyrofox', 'aquawhale', 'verdantstag'];
  if (targetStage >= 2 && save.companion.unlockedStarters.length < 2) {
    const next = order.find((s) => !save.companion.unlockedStarters.includes(s));
    if (next) {
      save.companion.unlockedStarters.push(next);
      save.companion.starterStage[next] = targetStage;
      unlockedStarter = next;
    }
  }
  if (targetStage >= 3 && save.companion.unlockedStarters.length < 3) {
    const next = order.find((s) => !save.companion.unlockedStarters.includes(s));
    if (next) {
      save.companion.unlockedStarters.push(next);
      save.companion.starterStage[next] = targetStage;
      unlockedStarter = next;
    }
  }

  // Evaluate badges
  const totalSpellingCorrect = Object.values(save.dailyLogs).reduce(
    (acc, d) => acc + (d.spellingCorrect || 0),
    0,
  );
  const totalBattles = Object.values(save.gyms).reduce((acc, g) => acc + (g.battlesCleared || 0), 0);
  const unlockedSet = new Set(save.profile.unlockedBadges);
  const newBadges: string[] = [];

  const grant = (id: string, cond: boolean) => {
    if (cond && !unlockedSet.has(id)) {
      unlockedSet.add(id);
      newBadges.push(id);
    }
  };

  grant('first_hatch', true);
  grant('diag_done', save.profile.diagnosticDone);
  grant('first_victory', totalBattles >= 1);
  grant('streak_3', save.profile.streakDays >= 3);
  grant('streak_7', save.profile.streakDays >= 7);
  grant('streak_21', save.profile.streakDays >= 21);
  grant('words_100', learnedCount >= 100);
  grant('words_500', learnedCount >= 500);
  grant('words_1200', learnedCount >= 1200);
  grant('words_2100', learnedCount >= 2100);
  grant('mist_purifier_10', save.companion.mistPurifiedTotal >= 10);
  grant('mist_purifier_50', save.companion.mistPurifiedTotal >= 50);
  grant('spelling_ace', totalSpellingCorrect >= 30);
  grant('evolve_stage2', targetStage >= 2);
  grant('evolve_stage3', targetStage >= 3);
  grant('evolve_stage4', targetStage >= 4);
  grant('trio_collected', save.companion.unlockedStarters.length >= 3);
  grant('boss_champion', g9BossCleared);

  save.profile.unlockedBadges = Array.from(unlockedSet);
  return { evolvedTo, unlockedStarter, newBadges };
}
