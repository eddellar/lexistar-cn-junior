import { GAME_CONFIG } from '../config';
import type { DailyStudyRecord, SaveData, StarterId } from '../types';
import { pushEddeCloudSave } from './edde-auth-sdk';
import { toIsoDate } from './fsrs';

const CLOUD_VER_PREFIX = 'lexistar_cn_junior_cloud_ver_v1:';
let cloudSyncUserId: string | null = null;
let cloudPushTimer: number | null = null;
let onCloudStatusChange: ((status: string) => void) | null = null;

export function setLexistarCloudSync(
  userId: string | null,
  onStatus?: (status: string) => void,
): void {
  cloudSyncUserId = userId;
  if (onStatus) onCloudStatusChange = onStatus;
  if (!userId && cloudPushTimer !== null) {
    window.clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
  }
}

export function getLexistarCloudVersion(userId: string | null = cloudSyncUserId): number {
  if (!userId) return 0;
  try {
    return Number(localStorage.getItem(`${CLOUD_VER_PREFIX}${userId}`) || '0') || 0;
  } catch {
    return 0;
  }
}

export function setLexistarCloudVersion(ver: number, userId: string | null = cloudSyncUserId): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${CLOUD_VER_PREFIX}${userId}`, String(ver));
  } catch {
    // ignore
  }
}

export async function pushLexistarCloudSave(
  save: SaveData,
  force = false,
): Promise<'ok' | 'conflict' | 'error'> {
  if (!cloudSyncUserId || isPortableMode()) return 'error';
  onCloudStatusChange?.('☁️ 同步中…');
  const expectedVersion = force ? undefined : getLexistarCloudVersion(cloudSyncUserId);
  const res = await pushEddeCloudSave('lexistar-cn-junior', save, expectedVersion, force);
  if (res.ok) {
    setLexistarCloudVersion(res.version, cloudSyncUserId);
    onCloudStatusChange?.('☁️ 已同步');
    return 'ok';
  }
  if (res.conflict) {
    onCloudStatusChange?.('⚠️ 云端有更新（刷新合并）');
    return 'conflict';
  }
  onCloudStatusChange?.('☁️ 待重试');
  return 'error';
}

function scheduleCloudPush(save: SaveData): void {
  if (!cloudSyncUserId || isPortableMode()) return;
  if (cloudPushTimer !== null) window.clearTimeout(cloudPushTimer);
  cloudPushTimer = window.setTimeout(() => {
    cloudPushTimer = null;
    void pushLexistarCloudSave(save);
  }, 1500);
}

export function createDefaultSave(activeStarter: StarterId = 'pyrofox'): SaveData {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    app: 'lexistar-cn-junior',
    profile: {
      nickname: '星穹驯灵师',
      dailyGoal: 25,
      createdAt: nowIso,
      updatedAt: nowIso,
      streakDays: 0,
      lastStudyDate: null,
      diagnosticDone: false,
      diagnosticBand: 0,
      skippedCount: 0,
      bgmTrack: 'baroque',
      sfxEnabled: true,
      autoPlayAudio: true,
      speechRate: 1,
      showSyllablesInBattle: true,
      unlockedBadges: [],
    },
    companion: {
      activeStarter,
      unlockedStarters: [activeStarter],
      starterXp: { pyrofox: 0, aquawhale: 0, verdantstag: 0 },
      starterStage: { pyrofox: 1, aquawhale: 1, verdantstag: 1 },
      totalStarEnergy: 0,
      mistPurifiedTotal: 0,
      seenEvolutions: [],
    },
    cards: {},
    gyms: {},
    dailyLogs: {},
    quarantineQueue: [],
  };
}

export function ensureTodayLog(save: SaveData, dateStr: string = toIsoDate()): DailyStudyRecord {
  if (!save.dailyLogs[dateStr]) {
    save.dailyLogs[dateStr] = {
      date: dateStr,
      newWords: 0,
      reviewedWords: 0,
      purifiedMist: 0,
      spellingAttempts: 0,
      spellingCorrect: 0,
      studySeconds: 0,
      battlesCleared: 0,
    };
  }
  return save.dailyLogs[dateStr];
}

export function touchStudyStreak(save: SaveData, now: Date = new Date()): void {
  const today = toIsoDate(now);
  if (save.profile.lastStudyDate === today) return;

  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  const yesterdayStr = toIsoDate(yest);

  if (save.profile.lastStudyDate === yesterdayStr) {
    save.profile.streakDays = (save.profile.streakDays || 0) + 1;
  } else {
    save.profile.streakDays = 1;
  }
  save.profile.lastStudyDate = today;
}

export function normalizeSave(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SaveData>;
  if (obj.app !== 'lexistar-cn-junior' || !obj.profile || !obj.companion) return null;
  const base = createDefaultSave(obj.companion.activeStarter || 'pyrofox');
  return {
    version: 1,
    app: 'lexistar-cn-junior',
    profile: { ...base.profile, ...obj.profile },
    companion: {
      ...base.companion,
      ...obj.companion,
      starterXp: { ...base.companion.starterXp, ...(obj.companion.starterXp || {}) },
      starterStage: { ...base.companion.starterStage, ...(obj.companion.starterStage || {}) },
    },
    cards: obj.cards && typeof obj.cards === 'object' ? obj.cards : {},
    gyms: obj.gyms && typeof obj.gyms === 'object' ? obj.gyms : {},
    dailyLogs: obj.dailyLogs && typeof obj.dailyLogs === 'object' ? obj.dailyLogs : {},
    quarantineQueue: Array.isArray(obj.quarantineQueue) ? obj.quarantineQueue : [],
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(GAME_CONFIG.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GAME_CONFIG.dbStore)) {
          db.createObjectStore(GAME_CONFIG.dbStore);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(): Promise<SaveData | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GAME_CONFIG.dbStore, 'readonly');
      const req = tx.objectStore(GAME_CONFIG.dbStore).get('main');
      req.onsuccess = () => resolve(normalizeSave(req.result));
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(data: SaveData): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GAME_CONFIG.dbStore, 'readwrite');
      tx.objectStore(GAME_CONFIG.dbStore).put(data, 'main');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

let portableBackendAvailable: boolean | null = null;

async function fetchPortableSave(): Promise<SaveData | null> {
  try {
    const res = await fetch('./api/save', { cache: 'no-store' });
    if (!res.ok) {
      portableBackendAvailable = false;
      return null;
    }
    portableBackendAvailable = true;
    const text = await res.text();
    if (!text.trim()) return null;
    return normalizeSave(JSON.parse(text));
  } catch {
    portableBackendAvailable = false;
    return null;
  }
}

async function pushPortableSave(save: SaveData): Promise<void> {
  if (portableBackendAvailable === false) return;
  try {
    const res = await fetch('./api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(save),
    });
    if (res.ok) portableBackendAvailable = true;
    else portableBackendAvailable = false;
  } catch {
    portableBackendAvailable = false;
  }
}

export function isPortableMode(): boolean {
  return portableBackendAvailable === true;
}

export async function loadSaveData(): Promise<{ save: SaveData | null; source: string }> {
  const portable = await fetchPortableSave();
  let local: SaveData | null = null;
  try {
    const raw = localStorage.getItem(GAME_CONFIG.storageKey);
    if (raw) local = normalizeSave(JSON.parse(raw));
  } catch {
    local = null;
  }
  const idb = await idbGet();

  const candidates: Array<{ data: SaveData; source: string }> = [];
  if (portable) candidates.push({ data: portable, source: 'portable' });
  if (idb) candidates.push({ data: idb, source: 'indexeddb' });
  if (local) candidates.push({ data: local, source: 'localstorage' });

  if (candidates.length === 0) return { save: null, source: 'fresh' };

  candidates.sort((a, b) => {
    const ta = new Date(a.data.profile.updatedAt || 0).getTime();
    const tb = new Date(b.data.profile.updatedAt || 0).getTime();
    return tb - ta;
  });

  const best = candidates[0];
  // Sync newest back across available stores
  await persistSaveData(best.data);
  return { save: best.data, source: best.source };
}

let saveTimer: number | null = null;

export async function persistSaveData(
  save: SaveData,
  options?: { skipCloudPush?: boolean },
): Promise<void> {
  if (!options?.skipCloudPush) {
    save.profile.updatedAt = new Date().toISOString();
  }
  try {
    localStorage.setItem(GAME_CONFIG.storageKey, JSON.stringify(save));
  } catch {
    // ignore quota fallback
  }
  await idbSet(save);
  await pushPortableSave(save);
  if (!options?.skipCloudPush) {
    scheduleCloudPush(save);
  }
}

export function scheduleSave(save: SaveData): void {
  save.profile.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(GAME_CONFIG.storageKey, JSON.stringify(save));
  } catch {
    // ignore
  }
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void idbSet(save);
    void pushPortableSave(save);
  }, 220);
  scheduleCloudPush(save);
}

export function encodeBackupCode(save: SaveData): string {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `${GAME_CONFIG.backupPrefix}${btoa(bin)}`;
}

export function decodeBackupCode(rawInput: string): SaveData | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('{')) {
      return normalizeSave(JSON.parse(trimmed));
    }
    if (!trimmed.startsWith(GAME_CONFIG.backupPrefix)) return null;
    const b64 = trimmed.slice(GAME_CONFIG.backupPrefix.length).trim();
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return normalizeSave(JSON.parse(json));
  } catch {
    return null;
  }
}
