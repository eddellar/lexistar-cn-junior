import { audioEngine } from '../engine/audio';
import { BADGES, STARTERS } from '../game/world';
import type {
  EvolutionStage,
  GameDataBundle,
  IrregularVerbPattern,
  SaveData,
  StarterId,
} from '../types';
import { escHtml } from './helpers';

export function renderCodexView(
  root: HTMLElement,
  save: SaveData,
  bundle: GameDataBundle,
  initialTab: 'pets' | 'verbs' | 'badges',
  onBack: () => void,
): void {
  let tab: 'pets' | 'verbs' | 'badges' = initialTab;
  let verbPattern: 'ALL' | IrregularVerbPattern = 'ALL';
  let verbSearch = '';

  const draw = () => {
    let body = '';

    if (tab === 'pets') {
      const starters: StarterId[] = ['pyrofox', 'aquawhale', 'verdantstag'];
      body = `
        <div class="codex-pets-stack">
          ${starters
            .map((sid) => {
              const s = STARTERS[sid];
              const unlocked = save.companion.unlockedStarters.includes(sid);
              const curStage = save.companion.starterStage[sid] || 1;
              return `
                <div class="card-glass codex-starter-panel" style="--accent:${s.accentColor}">
                  <div class="codex-st-head">
                    <div>
                      <h3>${escHtml(s.name)} <small>${escHtml(s.element)}</small></h3>
                      <p class="muted-note">✨ ${escHtml(s.skillName)}：${escHtml(s.skillDesc)}</p>
                    </div>
                    <span class="${unlocked ? 'badge-ok' : 'badge-warn'}">${unlocked ? `已结缘 · Lv.${curStage}` : escHtml(s.unlockHint)}</span>
                  </div>
                  <div class="evo-stage-grid">
                    ${([1, 2, 3, 4] as EvolutionStage[])
                      .map((st) => {
                        const evo = s.evolutions[st];
                        const seen = unlocked && curStage >= st;
                        return `
                          <div class="evo-card ${seen ? 'unlocked' : 'locked'}">
                            <div class="evo-img-box">
                              <img src="${evo.art}" alt="${escHtml(evo.name)}" width="150" height="150" />
                              ${!seen ? '<div class="evo-lock-veil">🔒 待进化解锁</div>' : ''}
                            </div>
                            <strong>Lv.${st} ${escHtml(evo.name)}</strong>
                            <small>${escHtml(evo.tierLabel)}</small>
                          </div>`;
                      })
                      .join('')}
                  </div>
                </div>`;
            })
            .join('')}
        </div>`;
    } else if (tab === 'verbs') {
      const q = verbSearch.trim().toLowerCase();
      const list = bundle.irregularVerbs.filter((v) => {
        if (verbPattern !== 'ALL' && v.pattern !== verbPattern) return false;
        if (!q) return true;
        return (
          v.base.toLowerCase().includes(q) ||
          v.past.toLowerCase().includes(q) ||
          v.pp.toLowerCase().includes(q) ||
          v.cn.includes(q)
        );
      });

      const patternDesc: Record<string, string> = {
        ALL: '全部 80 组初中高频不规则动词（点击 🔊 可听三态美音连读）',
        AAA: 'AAA 型：原形 = 过去式 = 过去分词（如 cost - cost - cost）',
        ABA: 'ABA 型：原形 = 过去分词，仅过去式变化（如 come - came - come）',
        ABB: 'ABB 型：过去式与过去分词相同（中考占比最高！如 bring - brought - brought）',
        ABC: 'ABC 型：三态各不相同（如 begin - began - begun）',
      };

      body = `
        <div class="card-glass verbs-panel">
          <div class="filter-row">
            ${(['ALL', 'AAA', 'ABA', 'ABB', 'ABC'] as const)
              .map(
                (p) =>
                  `<button class="filter-pill ${verbPattern === p ? 'active' : ''}" data-vpat="${p}">${p === 'ALL' ? '全部 (80)' : `${p} 型`}</button>`,
              )
              .join('')}
          </div>
          <p class="muted-note">${patternDesc[verbPattern]}</p>
          <input type="search" id="verb-search-input" class="spell-input sm" value="${escHtml(verbSearch)}" placeholder="搜索动词原形、过去式或中文…" />

          <div class="verbs-table-wrap">
            <table class="verbs-table">
              <thead>
                <tr>
                  <th>规律</th>
                  <th>原形</th>
                  <th>过去式</th>
                  <th>过去分词</th>
                  <th>中文释义</th>
                  <th>发音</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    (v) => `
                  <tr>
                    <td><span class="pat-tag pat-${v.pattern}">${v.pattern}</span></td>
                    <td><strong>${escHtml(v.base)}</strong></td>
                    <td>${escHtml(v.past)}</td>
                    <td>${escHtml(v.pp)}</td>
                    <td>
                      <div>${escHtml(v.cn)}</div>
                      <small class="verb-ex">${escHtml(v.example)}</small>
                    </td>
                    <td><button class="btn btn-ghost btn-sm" data-play-verb="${v.id}" title="听三态连读">🔊</button></td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    } else {
      const owned = new Set(save.profile.unlockedBadges);
      body = `
        <div class="badge-wall-grid">
          ${BADGES.map((b) => {
            const ok = owned.has(b.id);
            return `
              <div class="card-glass badge-tile ${ok ? 'earned' : 'locked'}">
                <div class="bt-icon">${b.icon}</div>
                <div class="bt-body">
                  <strong>${escHtml(b.title)}</strong>
                  <p>${escHtml(b.desc)}</p>
                  <span class="${ok ? 'badge-ok' : 'badge-muted'}">${ok ? '✓ 已点亮' : '未解锁'}</span>
                </div>
              </div>`;
          }).join('')}
        </div>`;
    }

    root.innerHTML = `
      <div class="codex-shell">
        <header class="top-nav card-glass">
          <div class="brand-group">
            <button class="btn btn-ghost btn-sm" id="btn-codex-back">← 返回星穹地图</button>
            <div>
              <div class="brand-name">📖 星穹图鉴与中考秘籍</div>
              <div class="brand-sub">词灵 12 形态进化墙 · 80 组不规则动词三态发声 · 18 枚成长徽章</div>
            </div>
          </div>
        </header>

        <nav class="review-tabs">
          <button class="tab-btn ${tab === 'pets' ? 'active' : ''}" data-ctab="pets">🐾 词灵进化图鉴 (12)</button>
          <button class="tab-btn ${tab === 'verbs' ? 'active' : ''}" data-ctab="verbs">📜 不规则动词表 (80)</button>
          <button class="tab-btn ${tab === 'badges' ? 'active' : ''}" data-ctab="badges">🏆 荣誉徽章墙 (${save.profile.unlockedBadges.length}/${BADGES.length})</button>
        </nav>

        <main>${body}</main>
      </div>
    `;

    root.querySelector('#btn-codex-back')?.addEventListener('click', onBack);
    root.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = b.dataset.ctab as 'pets' | 'verbs' | 'badges';
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-vpat]').forEach((b) =>
      b.addEventListener('click', () => {
        verbPattern = b.dataset.vpat as 'ALL' | IrregularVerbPattern;
        draw();
      }),
    );
    const vSearch = root.querySelector<HTMLInputElement>('#verb-search-input');
    vSearch?.addEventListener('input', () => {
      verbSearch = vSearch.value;
      const pos = vSearch.selectionStart || verbSearch.length;
      draw();
      const next = root.querySelector<HTMLInputElement>('#verb-search-input');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-play-verb]').forEach((b) =>
      b.addEventListener('click', () => {
        const v = bundle.irregularVerbs.find((x) => x.id === b.dataset.playVerb);
        if (v) void audioEngine.playVerb(v.id, `${v.base}, ${v.past}, ${v.pp}`, 0.95);
      }),
    );
  };

  draw();
}
