import { renderGymBadgeSvg } from '../art/badges-svg';
import { GAME_CONFIG } from '../config';
import { audioEngine } from '../engine/audio';
import { computeProjectedDaysToFinish, toIsoDate } from '../engine/fsrs';
import { scheduleSave } from '../engine/storage';
import { getGymStats } from '../game/battle-controller';
import { computeReviewHealth } from '../game/review-controller';
import { GYMS, REALMS, STARTERS } from '../game/world';
import {
  isPixelMode,
  isPixelStaticOverride,
  setPixelStaticOverride,
  setUiMode,
} from '../pixel/pixel-mode';
import { pixelStage } from '../pixel/pixel-stage';
import type { DailyGoalTier, GameDataBundle, GymId, SaveData, StarterId } from '../types';
import { bindBgmPopoverEvents, escHtml, renderBgmButton } from './helpers';

export interface HubCallbacks {
  onStartGym: (gymId: GymId, isBoss: boolean) => void;
  onOpenReview: () => void;
  onOpenCodex: (initialTab?: 'pets' | 'verbs' | 'badges') => void;
  onOpenParent: () => void;
  onOpenDiagnostic: () => void;
  onRefresh: () => void;
}

export function renderStarMapHub(
  root: HTMLElement,
  save: SaveData,
  bundle: GameDataBundle,
  cb: HubCallbacks,
): void {
  const starter = STARTERS[save.companion.activeStarter];
  const curStage = save.companion.starterStage[starter.id] || 1;
  const evo = starter.evolutions[curStage];
  const health = computeReviewHealth(save, bundle);
  const proj = computeProjectedDaysToFinish(save, bundle.items.length);
  const todayLog = save.dailyLogs[toIsoDate()];
  const todayNew = todayLog?.newWords || 0;
  const dailyGoal = save.profile.dailyGoal || 25;
  const dailyPct = Math.min(100, Math.round((todayNew / dailyGoal) * 100));

  const nextStage = (curStage < 4 ? curStage + 1 : 4) as 1 | 2 | 3 | 4;
  const nextThreshold = GAME_CONFIG.evolutionThresholds[nextStage];
  const effectiveScore = Math.round(
    health.mastered + (health.totalLearned - health.mastered) * 0.55,
  );
  const evoPct =
    curStage >= 4
      ? 100
      : Math.min(100, Math.round((effectiveScore / Math.max(1, nextThreshold)) * 100));

  const pixelOn = isPixelMode();
  const staticOn = isPixelStaticOverride();
  const unlocks = pixelOn ? pixelStage.getUnlockSummary(save) : [];
  const unlockedCount = unlocks.filter((u) => u.unlocked).length;
  const pixelPortraitUrl = pixelOn ? pixelStage.getSpiritStaticUrl(starter.id, curStage) : null;
  const pixelMeta = pixelOn ? pixelStage.getSpiritMeta(starter.id, curStage) : null;
  // Only render multi-frame pixel sprite strip once manifest frame metadata is ready (prevents 8-frame squash on hot-switch!)
  const portraitHtml =
    pixelOn && pixelPortraitUrl && pixelMeta
      ? `<div class="pixel-portrait-canvas-wrap" title="${escHtml(evo.name)}">
          <div class="pixel-portrait-sprite" style="background-image:url('${pixelPortraitUrl}');background-size:${pixelMeta.frames * 128}px 128px;background-position:-${pixelMeta.stillFrame * 128}px 0;" role="img" aria-label="${escHtml(evo.name)}"></div>
        </div>`
      : `<img src="${evo.art}" alt="${escHtml(evo.name)}" width="168" height="168" />`;

  root.innerHTML = `
    <div class="hub-shell">
      <header class="top-nav card-glass">
        <div class="brand-group">
          <span class="brand-mark">✦</span>
          <div>
            <div class="brand-name">词灵星穹 <small>初中三年速通</small></div>
            <div class="brand-sub">${escHtml(save.profile.nickname)} · 连胜打卡 <b>${save.profile.streakDays}</b> 天</div>
          </div>
        </div>
        <div class="top-actions">
          ${renderBgmButton(save)}
          <button class="top-pill" data-action="toggle-ui-mode" title="${pixelOn ? '一键切换经典深空界面' : '切换至像素星穹精灵岛界面'}">${pixelOn ? '🎨 <span class="hide-xs">经典界面</span>' : '🏝️ <span class="hide-xs">像素星岛</span>'}</button>
          ${pixelOn ? `<button class="top-pill" data-action="toggle-pixel-static" title="切换星岛静态省电模式">${staticOn ? '🔋 <span class="hide-xs">已静帧</span>' : '✨ <span class="hide-xs">动态中</span>'}</button>` : ''}
          <button class="top-pill" data-action="open-codex" title="词灵图鉴与不规则动词">📖 <span class="hide-xs">图鉴/动词</span></button>
          <button class="top-pill" data-action="open-parent" title="家长进度看板与A4默写单">📊 <span class="hide-xs">家长看板</span></button>
        </div>
      </header>

      ${
        pixelOn
          ? `<section class="sanctuary-vista-bar" id="sanctuary-vista-bar" aria-label="星穹精灵岛成长基地">
              <div class="sanctuary-vista-chips">
                <span class="sanctuary-badge-pill">🏝️ 星穹精灵岛 · 成长装饰 ${unlockedCount}/${unlocks.length}</span>
                <button type="button" class="sanctuary-toggle-btn" data-action="toggle-vista">🔭 展开赏景</button>
              </div>
              <div class="sanctuary-unlock-row">
                ${unlocks
                  .map(
                    (u) =>
                      `<span class="sanctuary-prop-chip ${u.unlocked ? 'is-unlocked' : ''}" title="${escHtml(u.unlockHint)}">${u.unlocked ? '✦' : '🔒'} ${escHtml(u.label)}</span>`,
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <section class="hero-companion card-glass" style="--accent:${starter.accentColor};--glow:${starter.glowColor}">
        <div class="hero-pet-col">
          <div class="pet-portrait-frame">
            ${portraitHtml}
            <span class="stage-chip">Lv.${curStage} ${escHtml(evo.tierLabel)}</span>
          </div>
          ${
            save.companion.unlockedStarters.length > 1
              ? `<div class="pet-switch-row">
                  ${save.companion.unlockedStarters
                    .map(
                      (sid) => `
                    <button class="mini-pet-btn ${sid === starter.id ? 'active' : ''}" data-switch-pet="${sid}">
                      ${escHtml(STARTERS[sid].name)}
                    </button>`,
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>

        <div class="hero-info-col">
          <div class="hero-title-row">
            <h2>${escHtml(evo.name)} <span class="el-tag">${escHtml(starter.element)}</span></h2>
            <span class="energy-badge">⚡ 星能 ${save.companion.totalStarEnergy}</span>
          </div>
          <p class="pet-quote">“${escHtml(evo.quote)}”</p>

          <div class="meter-block">
            <div class="meter-head">
              <span>${curStage < 4 ? `距进化至【${escHtml(starter.evolutions[nextStage].name)}】` : '👑 已进化至最高传说形态！'}</span>
              <strong>${curStage < 4 ? `${effectiveScore} / ${nextThreshold} 词力` : `${health.totalLearned} / ${bundle.items.length} 词`}</strong>
            </div>
            <div class="progress-track"><div class="progress-fill gold" style="width:${evoPct}%"></div></div>
          </div>

          <div class="sprint-plan-bar">
            <div class="sprint-head">
              <span>📅 今日新词：<b>${todayNew} / ${dailyGoal}</b></span>
              <span class="countdown-tag">
                ${
                  proj.projectedDays === 0
                    ? '🎉 初中全词库已全部点亮！'
                    : `🚀 按当前计划约 <b>${proj.projectedDays} 天</b> 通关初中全词`
                }
              </span>
            </div>
            <div class="progress-track"><div class="progress-fill cyan" style="width:${dailyPct}%"></div></div>
            <div class="goal-pills">
              ${GAME_CONFIG.dailyGoals
                .map(
                  (g) => `
                <button class="goal-pill ${g.value === dailyGoal ? 'active' : ''}" data-goal="${g.value}" title="${escHtml(g.desc)}">
                  ${escHtml(g.label)} (${g.value}词/天)
                </button>`,
                )
                .join('')}
            </div>
          </div>
        </div>
      </section>

      <section class="quick-strip">
        <button class="quick-card accent-purify" data-action="open-review">
          <div class="qc-icon">🧪</div>
          <div class="qc-body">
            <div class="qc-title">词灵净化中心 <small>5 合 1 独立复习</small></div>
            <div class="qc-sub">翻牌 · 全拼听写 · 专项刷题 · 磨耳朵连播</div>
          </div>
          <div class="qc-badges">
            ${health.mistCount > 0 ? `<span class="badge-danger">迷雾 ${health.mistCount}</span>` : ''}
            ${health.dueToday > 0 ? `<span class="badge-warn">到期 ${health.dueToday}</span>` : '<span class="badge-ok">状态稳固</span>'}
          </div>
        </button>

        <button class="quick-card accent-verbs" data-action="open-verbs">
          <div class="qc-icon">📜</div>
          <div class="qc-body">
            <div class="qc-title">不规则动词三态表</div>
            <div class="qc-sub">80 组中考必背 · AAA/ABB/ABC 分类发声</div>
          </div>
        </button>

        <button class="quick-card accent-diag" data-action="open-diag">
          <div class="qc-icon">🧭</div>
          <div class="qc-body">
            <div class="qc-title">${save.profile.diagnosticDone ? '重新定星摸底' : '5 分钟入学摸底跳级'}</div>
            <div class="qc-sub">${save.profile.skippedCount > 0 ? `已跳过 ${save.profile.skippedCount} 个小学熟词` : '测出小学已会词，直奔初一盲区'}</div>
          </div>
        </button>
      </section>

      <section class="realms-section">
        <div class="section-heading">
          <h3>🗺️ 星穹远征地图（4 大星域 · 12 座中考话题道馆）</h3>
          <span class="muted-note">已学 ${health.totalLearned} / ${bundle.items.length} 词条 · 已稳固 ${health.mastered} · 全程无倒计时</span>
        </div>

        <div class="realms-stack">
          ${REALMS.map((realm) => {
            const realmGyms = realm.gyms.map((gid) => ({
              def: GYMS[gid],
              stats: getGymStats(gid, save, bundle),
              prog: save.gyms[gid],
            }));
            const rTotal = realmGyms.reduce((a, g) => a + g.stats.total, 0);
            const rLearned = realmGyms.reduce((a, g) => a + g.stats.learned, 0);
            const rPct = rTotal ? Math.round((rLearned / rTotal) * 100) : 0;

            return `
              <div class="realm-panel card-glass" style="--realm-color:${realm.accentColor}">
                <div class="realm-banner" style="background-image:linear-gradient(90deg, rgba(11,18,38,0.88) 0%, rgba(11,18,38,0.55) 55%, rgba(11,18,38,0.82) 100%), url('${realm.backdrop}')">
                  <div>
                    <span class="realm-grade-tag">${escHtml(realm.gradeLabel)}</span>
                    <h4>${escHtml(realm.name)}</h4>
                    <p>${escHtml(realm.subtitle)}</p>
                  </div>
                  <div class="realm-progress-box">
                    <span>星域探索度 ${rPct}%</span>
                    <strong>${rLearned} / ${rTotal}</strong>
                  </div>
                </div>

                <div class="gym-grid">
                  ${realmGyms
                    .map(
                      ({ def, stats, prog }) => `
                    <div class="gym-card">
                      <div class="gym-card-top">
                        ${renderGymBadgeSvg(def.id, Boolean(prog?.bossCleared))}
                        <div class="gym-meta">
                          <div class="gym-name">${escHtml(def.name)}</div>
                          <div class="gym-topic">${escHtml(def.topic)}</div>
                        </div>
                      </div>
                      <div class="gym-stats-row">
                        <span>已学 ${stats.learned}/${stats.total}</span>
                        <span>稳固 ${stats.mastered}</span>
                        ${stats.mist > 0 ? `<span class="txt-danger">迷雾 ${stats.mist}</span>` : ''}
                      </div>
                      <div class="progress-track sm"><div class="progress-fill" style="width:${stats.total ? Math.round((stats.learned / stats.total) * 100) : 0}%;background:${def.color}"></div></div>
                      <div class="gym-btn-row">
                        <button class="btn btn-primary btn-sm" data-play-gym="${def.id}" data-boss="0">⚔️ 探索刷词</button>
                        <button class="btn btn-secondary btn-sm" data-play-gym="${def.id}" data-boss="1">
                          ${prog?.bossCleared ? '👑 再战道馆王' : '🔥 挑战道馆王'}
                        </button>
                      </div>
                    </div>`,
                    )
                    .join('')}
                </div>
              </div>`;
          }).join('')}
        </div>
      </section>
    </div>
  `;

  bindBgmPopoverEvents(root, save, cb.onRefresh);

  root.querySelector('[data-action="toggle-ui-mode"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    setUiMode(isPixelMode() ? 'classic' : 'pixel');
  });
  root.querySelector('[data-action="toggle-pixel-static"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    setPixelStaticOverride(!isPixelStaticOverride());
    cb.onRefresh();
  });
  root.querySelector('[data-action="toggle-vista"]')?.addEventListener('click', (ev) => {
    const bar = root.querySelector('#sanctuary-vista-bar');
    const btn = ev.currentTarget as HTMLButtonElement | null;
    if (!bar || !btn) return;
    const expanded = bar.classList.toggle('is-expanded');
    btn.textContent = expanded ? '🔼 收起赏景' : '🔭 展开赏景';
  });

  root.querySelector('[data-action="open-review"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    cb.onOpenReview();
  });
  root.querySelector('[data-action="open-codex"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    cb.onOpenCodex('pets');
  });
  root.querySelector('[data-action="open-verbs"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    cb.onOpenCodex('verbs');
  });
  root.querySelector('[data-action="open-parent"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    cb.onOpenParent();
  });
  root.querySelector('[data-action="open-diag"]')?.addEventListener('click', () => {
    audioEngine.unlockAudioGesture();
    audioEngine.playSfx('click');
    cb.onOpenDiagnostic();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.unlockAudioGesture();
      audioEngine.playSfx('click');
      save.profile.dailyGoal = Number(btn.dataset.goal) as DailyGoalTier;
      scheduleSave(save);
      cb.onRefresh();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-switch-pet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.unlockAudioGesture();
      audioEngine.playSfx('correct');
      save.companion.activeStarter = btn.dataset.switchPet as StarterId;
      scheduleSave(save);
      cb.onRefresh();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-play-gym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.unlockAudioGesture();
      audioEngine.playSfx('click');
      const gymId = btn.dataset.playGym as GymId;
      const isBoss = btn.dataset.boss === '1';
      cb.onStartGym(gymId, isBoss);
    });
  });
}
