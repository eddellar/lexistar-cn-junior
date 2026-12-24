import { fxCanvas } from './art/fx-canvas';
import { audioEngine } from './engine/audio';
import { onUiModeChange, resolveInitialUiMode } from './pixel/pixel-mode';
import { pixelStage } from './pixel/pixel-stage';
import {
  fetchEddeAuthMe,
  getAuthAccountUrl,
  getAuthLoginUrl,
  logoutEddeAuth,
  promptSyncConflictChoice,
  pullEddeCloudSave,
  type EddeAuthUser,
} from './engine/edde-auth-sdk';
import {
  createDefaultSave,
  getLexistarCloudVersion,
  isPortableMode,
  loadSaveData,
  normalizeSave,
  persistSaveData,
  pushLexistarCloudSave,
  setLexistarCloudSync,
  setLexistarCloudVersion,
} from './engine/storage';
import { evaluateCompanionAndBadges } from './game/world';
import type {
  AudioManifest,
  DataManifest,
  DiagnosticDataset,
  DistractorIndex,
  GameDataBundle,
  GradeTier,
  GymId,
  IrregularVerbItem,
  SaveData,
  StarterId,
  UsUkVariantsData,
  VocabItem,
} from './types';
import { renderBattleArena } from './ui/battle-arena';
import { renderCodexView } from './ui/codex-modal';
import { renderDiagnosticView, renderStarterPickerView } from './ui/onboarding';
import { renderParentDashboard } from './ui/parent-dashboard';
import { renderReviewCenter } from './ui/review-center';
import { renderStarMapHub } from './ui/star-map-hub';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function loadGameBundle(): Promise<GameDataBundle> {
  const manifest = await fetchJson<DataManifest>('./data/manifest.json');
  const [packArrays, irregularVerbs, diagnostic, distractorIndex, usUkVariants, audioManifest] =
    await Promise.all([
      Promise.all(manifest.packs.map((p) => fetchJson<VocabItem[]>(p.file))),
      fetchJson<IrregularVerbItem[]>(manifest.irregularVerbs),
      fetchJson<DiagnosticDataset>(manifest.diagnostic),
      fetchJson<DistractorIndex>(manifest.distractorIndex),
      fetchJson<UsUkVariantsData>(manifest.usUkVariants),
      fetchJson<AudioManifest>(manifest.audioManifest),
    ]);

  const items: VocabItem[] = packArrays.flat();
  const byId = new Map<string, VocabItem>();
  const byGym = new Map<GymId, VocabItem[]>();
  const byGrade = new Map<GradeTier, VocabItem[]>();

  for (const item of items) {
    byId.set(item.id, item);
    if (!byGym.has(item.gym_id)) byGym.set(item.gym_id, []);
    byGym.get(item.gym_id)!.push(item);
    if (!byGrade.has(item.grade)) byGrade.set(item.grade, []);
    byGrade.get(item.grade)!.push(item);
  }

  return {
    manifest,
    items,
    byId,
    byGym,
    byGrade,
    irregularVerbs,
    diagnostic,
    distractorIndex,
    usUkVariants,
    audioManifest,
  };
}

async function bootstrap(): Promise<void> {
  const appEl = document.getElementById('app');
  if (!appEl) return;

  resolveInitialUiMode();
  pixelStage.init();

  try {
    const [bundle, loaded] = await Promise.all([loadGameBundle(), loadSaveData()]);
    audioEngine.setManifest(bundle.audioManifest);
    fxCanvas.mount();

    let save: SaveData | null = loaded.save;

    const escAuth = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const authBarEl = document.createElement('div');
    authBarEl.className = 'edde-auth-bar';
    authBarEl.id = 'edde-auth-bar';
    authBarEl.hidden = true;
    appEl.parentElement?.insertBefore(authBarEl, appEl);

    let authUser: EddeAuthUser | null = null;
    let syncBadgeText = '☁️ 已同步';

    const renderAuthBar = () => {
      if (isPortableMode()) {
        authBarEl.hidden = true;
        return;
      }
      authBarEl.hidden = false;
      if (authUser) {
        const accountUrl = getAuthAccountUrl();
        authBarEl.innerHTML = `
          <div class="edde-auth-pill is-authed">
            <span>${escAuth(authUser.avatar || '🎋')} <strong>${escAuth(authUser.displayName)}</strong></span>
            <span class="edde-auth-chip" id="edde-sync-status">${escAuth(syncBadgeText)}</span>
            <a class="edde-auth-link" href="${escAuth(accountUrl)}">账号中心</a>
            <button type="button" class="edde-auth-btn" id="edde-btn-logout">退出</button>
          </div>
        `;
        authBarEl.querySelector('#edde-btn-logout')?.addEventListener('click', async () => {
          await logoutEddeAuth();
          authUser = null;
          setLexistarCloudSync(null);
          renderAuthBar();
        });
      } else {
        const loginUrl = getAuthLoginUrl();
        authBarEl.innerHTML = `
          <div class="edde-auth-pill">
            <span class="edde-auth-guest">本地离线进度</span>
            <a class="edde-auth-login-btn" href="${escAuth(loginUrl)}">🔐 登录云端保存进度</a>
          </div>
        `;
      }
    };

    const initCloudAuth = async () => {
      if (isPortableMode()) return;
      const me = await fetchEddeAuthMe();
      if (me.offline) return;
      authUser = me.authenticated ? me.user : null;
      renderAuthBar();
      if (!authUser) {
        setLexistarCloudSync(null);
        return;
      }

      const uid = authUser.id;
      const statusCb = (status: string) => {
        syncBadgeText = status;
        const el = authBarEl.querySelector('#edde-sync-status');
        if (el) el.textContent = status;
      };

      const cloud = await pullEddeCloudSave<SaveData>('lexistar-cn-junior');
      if (!cloud.ok) {
        setLexistarCloudSync(uid, statusCb);
        return;
      }
      const cloudSave = cloud.exists ? normalizeSave(cloud.data) : null;
      const storedVer = getLexistarCloudVersion(uid);

      if (cloudSave && !save) {
        save = cloudSave;
        setLexistarCloudVersion(cloud.version, uid);
        await persistSaveData(save, { skipCloudPush: true });
        setLexistarCloudSync(uid, statusCb);
        showHub();
      } else if (save && !cloudSave) {
        setLexistarCloudSync(uid, statusCb);
        await pushLexistarCloudSave(save, true);
      } else if (save && cloudSave && storedVer !== cloud.version) {
        const localCards = Object.keys(save.cards || {}).length;
        const cloudCards = Object.keys(cloudSave.cards || {}).length;
        const choice = await promptSyncConflictChoice({
          appName: '词灵星穹',
          localSummary: `已学 ${localCards} 词 · 星能 ${save.companion.totalStarEnergy} · 连学 ${save.profile.streakDays} 天`,
          cloudSummary: `已学 ${cloudCards} 词 · 星能 ${cloudSave.companion.totalStarEnergy} · 连学 ${cloudSave.profile.streakDays} 天`,
        });
        if (choice === 'cloud') {
          save = cloudSave;
          setLexistarCloudVersion(cloud.version, uid);
          await persistSaveData(save, { skipCloudPush: true });
          setLexistarCloudSync(uid, statusCb);
          showHub();
        } else {
          setLexistarCloudVersion(cloud.version, uid);
          setLexistarCloudSync(uid, statusCb);
          await pushLexistarCloudSave(save, true);
        }
      } else {
        if (cloud.exists) {
          setLexistarCloudVersion(cloud.version, uid);
        }
        setLexistarCloudSync(uid, statusCb);
      }
    };

    void initCloudAuth();

    const applyAudioSettings = (s: SaveData) => {
      audioEngine.setSfxEnabled(s.profile.sfxEnabled);
      void audioEngine.setBgmTrack(s.profile.bgmTrack);
    };

    let rerenderCurrent: () => void = () => {};
    let currentViewId: string = 'onboarding';

    const showHub = () => {
      if (!save) {
        showOnboarding();
        return;
      }
      currentViewId = 'hub';
      rerenderCurrent = showHub;
      pixelStage.updateState(save, 'hub');
      applyAudioSettings(save);
      renderStarMapHub(appEl, save, bundle, {
        onStartGym: (gymId, isBoss) => showBattle(gymId, isBoss),
        onOpenReview: () => showReview(),
        onOpenCodex: (tab = 'pets') => showCodex(tab),
        onOpenParent: () => showParent(),
        onOpenDiagnostic: () => showDiagnostic(),
        onRefresh: () => showHub(),
      });
    };

    const showBattle = (gymId: GymId, isBoss: boolean) => {
      if (!save) return;
      currentViewId = 'battle';
      rerenderCurrent = () => showBattle(gymId, isBoss);
      pixelStage.updateState(save, 'battle');
      renderBattleArena(appEl, gymId, isBoss, save, bundle, showHub, showReview);
    };

    const showReview = () => {
      if (!save) return;
      currentViewId = 'review';
      rerenderCurrent = showReview;
      pixelStage.updateState(save, 'review');
      renderReviewCenter(appEl, save, bundle, showHub, () => showCodex('verbs'));
    };

    const showCodex = (tab: 'pets' | 'verbs' | 'badges') => {
      if (!save) return;
      currentViewId = 'codex';
      rerenderCurrent = () => showCodex(tab);
      pixelStage.updateState(save, 'codex');
      renderCodexView(appEl, save, bundle, tab, showHub);
    };

    const showParent = () => {
      if (!save) return;
      currentViewId = 'parent';
      rerenderCurrent = showParent;
      pixelStage.updateState(save, 'parent');
      renderParentDashboard(appEl, save, bundle, showHub, (newSave) => {
        save = newSave;
        showHub();
      });
    };

    const showDiagnostic = () => {
      if (!save) return;
      currentViewId = 'diagnostic';
      rerenderCurrent = showDiagnostic;
      pixelStage.updateState(save, 'diagnostic');
      renderDiagnosticView(appEl, save, bundle, showHub);
    };

    const showOnboarding = () => {
      currentViewId = 'onboarding';
      rerenderCurrent = showOnboarding;
      pixelStage.updateState(save, 'onboarding');
      renderStarterPickerView(appEl, (starter: StarterId, nickname: string, runDiagNow: boolean) => {
        const fresh = createDefaultSave(starter);
        fresh.profile.nickname = nickname;
        evaluateCompanionAndBadges(fresh);
        save = fresh;
        applyAudioSettings(fresh);
        void persistSaveData(fresh);
        if (runDiagNow) showDiagnostic();
        else showHub();
      });
    };

    onUiModeChange(() => {
      if (!authBarEl.hidden) renderAuthBar();
      // Parent Dashboard preserves local print selection & import draft in-place; other views re-render cleanly.
      if (currentViewId !== 'parent') {
        rerenderCurrent();
      }
    });

    pixelStage.onManifestReady(() => {
      // Refresh Hub portrait cleanly once async pixel-manifest resolves (fixes classic->pixel hot-switch!)
      if (currentViewId === 'hub') {
        showHub();
      }
    });

    if (!save) showOnboarding();
    else showHub();
  } catch (err) {
    appEl.innerHTML = `
      <div class="boot-screen">
        <div class="boot-card">
          <h1 class="boot-title">资源加载遇到问题</h1>
          <p class="boot-subtitle">${err instanceof Error ? err.message : String(err)}</p>
          <button class="btn btn-primary" onclick="location.reload()">🔄 重新加载</button>
        </div>
      </div>`;
  }
}

void bootstrap();
