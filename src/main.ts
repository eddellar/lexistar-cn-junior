import { fxCanvas } from './art/fx-canvas';
import { audioEngine } from './engine/audio';
import { createDefaultSave, loadSaveData, persistSaveData } from './engine/storage';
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

  try {
    const [bundle, loaded] = await Promise.all([loadGameBundle(), loadSaveData()]);
    audioEngine.setManifest(bundle.audioManifest);
    fxCanvas.mount();

    let save: SaveData | null = loaded.save;

    const applyAudioSettings = (s: SaveData) => {
      audioEngine.setSfxEnabled(s.profile.sfxEnabled);
      void audioEngine.setBgmTrack(s.profile.bgmTrack);
    };

    const showHub = () => {
      if (!save) {
        showOnboarding();
        return;
      }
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
      renderBattleArena(appEl, gymId, isBoss, save, bundle, showHub, showReview);
    };

    const showReview = () => {
      if (!save) return;
      renderReviewCenter(appEl, save, bundle, showHub, () => showCodex('verbs'));
    };

    const showCodex = (tab: 'pets' | 'verbs' | 'badges') => {
      if (!save) return;
      renderCodexView(appEl, save, bundle, tab, showHub);
    };

    const showParent = () => {
      if (!save) return;
      renderParentDashboard(appEl, save, bundle, showHub, (newSave) => {
        save = newSave;
        showHub();
      });
    };

    const showDiagnostic = () => {
      if (!save) return;
      renderDiagnosticView(appEl, save, bundle, showHub);
    };

    const showOnboarding = () => {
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
