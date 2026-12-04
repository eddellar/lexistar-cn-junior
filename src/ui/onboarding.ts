import { audioEngine } from '../engine/audio';
import {
  applyDiagnosticToSave,
  buildDiagnosticChoices,
  evaluateDiagnostic,
  type DiagnosticResponse,
  type DiagnosticSummary,
} from '../engine/diagnostic';
import { persistSaveData } from '../engine/storage';
import { evaluateCompanionAndBadges, STARTERS } from '../game/world';
import type { GameDataBundle, SaveData, StarterId } from '../types';
import { escHtml } from './helpers';

export function renderStarterPickerView(
  root: HTMLElement,
  onPickStarter: (starter: StarterId, nickname: string, runDiagNow: boolean) => void,
): void {
  let selected: StarterId = 'pyrofox';

  const draw = () => {
    const starterList: StarterId[] = ['pyrofox', 'aquawhale', 'verdantstag'];
    root.innerHTML = `
      <div class="onboard-shell">
        <div class="onboard-hero">
          <div class="pill-badge">✦ 中国小升初 → 中考三年词库大冒险</div>
          <h1>欢迎来到 <span class="grad-text">词灵星穹</span>！</h1>
          <p class="lead">选择你的第一位初始词灵伙伴，一起从小学衔接出发，进化至传说形态，轻松掌握 <b>2,100 核心词汇 + 250 中考必考短语</b>！（另外两位伙伴也会随年级通关自动结缘哦）</p>
        </div>

        <div class="starter-grid">
          ${starterList
            .map((id) => {
              const s = STARTERS[id];
              const evo1 = s.evolutions[1];
              const active = selected === id;
              return `
                <button class="starter-card ${active ? 'selected' : ''}" data-starter="${id}" style="--accent:${s.accentColor};--glow:${s.glowColor}">
                  <div class="starter-img-wrap">
                    <img src="${evo1.art}" alt="${escHtml(s.name)}" width="220" height="220" />
                    <span class="starter-el">${escHtml(s.element)}</span>
                  </div>
                  <div class="starter-body">
                    <div class="starter-title">${escHtml(s.name)} <small>${escHtml(evo1.name)}</small></div>
                    <div class="starter-skill">✨ 专属技能：<b>${escHtml(s.skillName)}</b></div>
                    <p class="starter-desc">${escHtml(s.skillDesc)}</p>
                  </div>
                </button>`;
            })
            .join('')}
        </div>

        <div class="onboard-footer card-glass">
          <label class="nick-field">
            <span>你的驯灵师昵称：</span>
            <input type="text" id="nick-input" maxlength="16" value="星穹驯灵师" placeholder="输入昵称（如：小明）" />
          </label>
          <div class="onboard-actions">
            <button class="btn btn-primary btn-lg" id="btn-start-diag">🧭 孵化伙伴并做 5 分钟摸底跳级（推荐）</button>
            <button class="btn btn-ghost" id="btn-start-direct">🚀 跳过摸底，直接进入星穹地图</button>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll<HTMLButtonElement>('.starter-card').forEach((card) => {
      card.addEventListener('click', () => {
        audioEngine.unlockAudioGesture();
        audioEngine.playSfx('click');
        selected = card.dataset.starter as StarterId;
        draw();
      });
    });

    const nickEl = root.querySelector<HTMLInputElement>('#nick-input');
    root.querySelector('#btn-start-diag')?.addEventListener('click', () => {
      audioEngine.unlockAudioGesture();
      audioEngine.playSfx('evolve');
      onPickStarter(selected, nickEl?.value.trim() || '星穹驯灵师', true);
    });
    root.querySelector('#btn-start-direct')?.addEventListener('click', () => {
      audioEngine.unlockAudioGesture();
      audioEngine.playSfx('correct');
      onPickStarter(selected, nickEl?.value.trim() || '星穹驯灵师', false);
    });
  };

  draw();
}

export function renderDiagnosticView(
  root: HTMLElement,
  save: SaveData,
  bundle: GameDataBundle,
  onDone: () => void,
): void {
  const items = bundle.diagnostic.items;
  let idx = 0;
  let answered = false;
  let lastPickedOk = false;
  let lastChoseUnknown = false;
  const responses: DiagnosticResponse[] = [];
  let finishedSummary: DiagnosticSummary | null = null;

  const draw = () => {
    if (finishedSummary) {
      const s = finishedSummary;
      root.innerHTML = `
        <div class="diag-shell">
          <div class="card-glass diag-result-card">
            <div class="pill-badge">🧭 摸底定星报告</div>
            <h2>${escHtml(s.recommendedLabel)}</h2>
            <p class="diag-summary-text">${escHtml(s.summaryNote)}</p>
            <div class="diag-band-grid">
              ${([0, 1, 2, 3] as const)
                .map((b) => {
                  const labels = ['小学衔接', '初一核心', '初二跃迁', '初三中考'];
                  const row = s.bandAccuracy[b];
                  const pct = row.total ? Math.round((row.correct / row.total) * 100) : 0;
                  return `
                    <div class="diag-band-pill">
                      <span>${labels[b]}</span>
                      <strong>${row.correct}/${row.total} (${pct}%)</strong>
                    </div>`;
                })
                .join('')}
            </div>
            ${
              s.skippedBridgeWords > 0
                ? `<div class="diag-skip-banner">⚡ 已为你智能跳过 <b>${s.skippedBridgeWords}</b> 个已稳会的小学基础词，大幅加速初中冲刺进度！</div>`
                : `<div class="diag-skip-banner">🌱 已为你保留完整小学稳固词库，打好底座后再一路飞冲初一！</div>`
            }
            <div class="diag-footer-actions">
              <button class="btn btn-primary btn-lg" id="btn-diag-enter">✨ 开启星穹冒险 →</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-diag-enter')?.addEventListener('click', () => {
        audioEngine.playSfx('correct');
        onDone();
      });
      return;
    }

    const item = items[idx];
    const choices = buildDiagnosticChoices(item);
    const pct = Math.round((idx / items.length) * 100);
    const bandNames = ['小学衔接', '初一核心', '初二跃迁', '初三冲刺'];

    root.innerHTML = `
      <div class="diag-shell">
        <div class="diag-top">
          <button class="btn btn-ghost btn-sm" id="btn-diag-exit">← 暂退出摸底</button>
          <span class="calm-pill">无倒计时 · 第 ${idx + 1} / ${items.length} 题</span>
          <span class="pill-badge">${bandNames[item.band]}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>

        <div class="card-glass diag-card">
          <div class="diag-hint-tip">遇到不认识的词请直接点下方「还不认识 / 跳过」，里面混有少量虚拟干扰词哦～</div>
          <div class="diag-word">${escHtml(item.headword)}</div>
          <div class="diag-phonetic">${escHtml(item.us_ipa)} &middot; <span class="diag-syl">${escHtml(item.syllables)}</span> &middot; <em>${escHtml(item.pos)}</em></div>

          <div class="choice-grid">
            ${choices
              .map((label, cIdx) => {
                let cls = 'choice-btn';
                if (answered) {
                  if (label === item.correct_cn && !item.is_pseudoword) cls += ' is-correct';
                  else cls += ' is-muted';
                }
                return `<button class="${cls}" data-choice="${escHtml(label)}" ${answered ? 'disabled' : ''}>
                  <span class="choice-key">${cIdx + 1}</span>
                  <span>${escHtml(label)}</span>
                </button>`;
              })
              .join('')}
          </div>

          <div class="diag-bottom-row">
            ${
              !answered
                ? `<button class="btn btn-secondary btn-full" id="btn-diag-unknown">🤔 这个词还不认识 / 跳过（诚实作答不扣分）</button>`
                : `
                  <div class="diag-feedback ${lastPickedOk ? 'ok' : 'info'}">
                    ${
                      item.is_pseudoword
                        ? lastChoseUnknown
                          ? '✅ 火眼金睛！这是一个测试用的虚拟干扰词，你没有瞎蒙！'
                          : '💡 哈哈，被小彩蛋晃点啦！这是一个测试用的虚拟干扰词，不认识的词直接点跳过最精准。'
                        : lastPickedOk
                          ? `✅ 认识得稳稳的！${escHtml(item.headword)} = ${escHtml(item.correct_cn)}`
                          : `📌 没关系，已记下这是待学词：${escHtml(item.headword)} = ${escHtml(item.correct_cn)}`
                    }
                  </div>
                  <button class="btn btn-primary btn-lg btn-full" id="btn-diag-next">下一题 · 继续 →</button>
                `
            }
          </div>
        </div>
      </div>
    `;

    root.querySelector('#btn-diag-exit')?.addEventListener('click', () => onDone());

    if (!answered) {
      root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.dataset.choice || '';
          const isOk = !item.is_pseudoword && picked === item.correct_cn;
          answered = true;
          lastPickedOk = isOk;
          lastChoseUnknown = false;
          audioEngine.playSfx(isOk ? 'correct' : 'wrong');
          responses.push({
            itemId: item.id,
            band: item.band,
            isPseudoword: item.is_pseudoword,
            choseUnknown: false,
            correct: isOk,
          });
          draw();
        });
      });
      root.querySelector('#btn-diag-unknown')?.addEventListener('click', () => {
        answered = true;
        lastChoseUnknown = true;
        lastPickedOk = item.is_pseudoword;
        audioEngine.playSfx(item.is_pseudoword ? 'correct' : 'click');
        responses.push({
          itemId: item.id,
          band: item.band,
          isPseudoword: item.is_pseudoword,
          choseUnknown: true,
          correct: item.is_pseudoword,
        });
        draw();
      });
    } else {
      root.querySelector('#btn-diag-next')?.addEventListener('click', () => {
        idx += 1;
        answered = false;
        if (idx >= items.length) {
          const summary = evaluateDiagnostic(bundle.diagnostic, responses);
          applyDiagnosticToSave(save, bundle, summary);
          evaluateCompanionAndBadges(save);
          void persistSaveData(save);
          finishedSummary = summary;
          audioEngine.playSfx('evolve');
        }
        draw();
      });
    }
  };

  draw();
}
