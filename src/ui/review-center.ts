import { fxCanvas } from '../art/fx-canvas';
import { GAME_CONFIG } from '../config';
import { audioEngine } from '../engine/audio';
import {
  buildProgressiveSpellingMask,
  countRevealableLetters,
} from '../engine/spelling-diff';
import {
  buildReviewDrillPrompts,
  computeReviewHealth,
  gradeFlashcardRating,
  gradeReviewManualSpelling,
  recordReviewDrillAnswer,
  selectReviewPool,
} from '../game/review-controller';
import type {
  BattlePrompt,
  DrillFocusMode,
  FsrsRatingNum,
  GameDataBundle,
  GradeTier,
  ManualSpellingGrade,
  ReviewGradeFilter,
  ReviewScopeFilter,
  ReviewTabId,
  SaveData,
  VocabItem,
} from '../types';
import {
  bindBgmPopoverEvents,
  escHtml,
  formatWordFormsHtml,
  renderBgmButton,
  renderSyllableBadge,
} from './helpers';

export function renderReviewCenter(
  root: HTMLElement,
  save: SaveData,
  bundle: GameDataBundle,
  onBack: () => void,
  onOpenVerbs: () => void,
): void {
  let activeTab: ReviewTabId = 'flashcard';
  let scope: ReviewScopeFilter = 'all_learned';
  let grade: ReviewGradeFilter = 'all';

  // Pick smart default scope based on current Mist/Due/Today counts
  const initHealth = computeReviewHealth(save, bundle);
  if (initHealth.mistCount > 0) scope = 'mist';
  else if (initHealth.dueToday > 0) scope = 'due';
  else if (initHealth.todayLearned > 0) scope = 'today';

  // Flashcard state
  let fcQueue: VocabItem[] = [];
  let fcIdx = 0;
  let fcFlipped = false;
  let fcAudioOnly = false;
  let fcDoneCount = 0;

  // Full manual spelling state
  let spQueue: VocabItem[] = [];
  let spIdx = 0;
  let spAudioOnly = false;
  let spReveal = 0;
  let spUsedHint = false;
  let spLastGrade: ManualSpellingGrade | null = null;
  let spLastPurified = false;
  let spCorrectCount = 0;

  // Story-free drill state
  let drFocus: DrillFocusMode = 'mixed';
  let drSize = 15;
  let drPrompts: BattlePrompt[] = [];
  let drIdx = 0;
  let drAnswered = false;
  let drLastOk = false;
  let drCorrect = 0;
  let drActive = false;

  // Audio immersion state
  let lsItems: VocabItem[] = [];
  let lsIdx = 0;
  let lsPlaying = false;
  let lsShowReveal = false;
  let lsRate: 1 | 0.85 = 1;
  let lsRepeat: 1 | 2 = 2;
  let lsTimer: number | null = null;

  // Wordbook search state
  let wbQuery = '';

  const stopListenLoop = () => {
    lsPlaying = false;
    if (lsTimer !== null) {
      window.clearTimeout(lsTimer);
      lsTimer = null;
    }
    audioEngine.stopVoice();
  };

  const rebuildQueues = () => {
    stopListenLoop();
    const pool = selectReviewPool(save, bundle, scope, grade, 60);
    fcQueue = [...pool];
    fcIdx = 0;
    fcFlipped = false;
    fcDoneCount = 0;

    spQueue = [...pool];
    spIdx = 0;
    spReveal = 0;
    spUsedHint = false;
    spLastGrade = null;
    spCorrectCount = 0;

    lsItems = [...pool];
    lsIdx = 0;
    lsShowReveal = false;

    drActive = false;
    drPrompts = [];
  };

  rebuildQueues();

  const runListenStep = async () => {
    if (!lsPlaying) return;
    const item = lsItems[lsIdx];
    if (!item) {
      stopListenLoop();
      draw();
      return;
    }
    lsShowReveal = false;
    draw();

    const dur1 = await audioEngine.playWordUs(item.id, item.headword, lsRate);
    if (!lsPlaying) return;

    const afterPlay = () => {
      if (!lsPlaying) return;
      lsShowReveal = true;
      draw();
      lsTimer = window.setTimeout(() => {
        if (!lsPlaying) return;
        lsIdx = (lsIdx + 1) % lsItems.length;
        void runListenStep();
      }, 2800);
    };

    if (lsRepeat === 2) {
      lsTimer = window.setTimeout(async () => {
        if (!lsPlaying) return;
        const dur2 = await audioEngine.playWordUs(item.id, item.headword, lsRate);
        lsTimer = window.setTimeout(afterPlay, Math.max(1500, dur2 + 900));
      }, Math.max(900, dur1 + 550));
    } else {
      lsTimer = window.setTimeout(afterPlay, Math.max(1600, dur1 + 1000));
    }
  };

  const draw = () => {
    const health = computeReviewHealth(save, bundle);
    const grades: GradeTier[] = ['G6_Bridge', 'G7', 'G8', 'G9_Zhongkao', 'Phrases'];

    let tabBody = '';

    if (activeTab === 'flashcard') {
      const item = fcQueue[fcIdx];
      if (!item) {
        tabBody = `
          <div class="empty-review-box">
            <h4>${fcDoneCount > 0 ? `🎉 太棒了！本轮已复习 ${fcDoneCount} 词！` : '当前筛选范围内暂无已学词条'}</h4>
            <p>${fcDoneCount > 0 ? '所有本轮标记“忘了”的词都已攻克完毕！' : '切换上方筛选为「全部已学」，或先去星穹地图挑战一座道馆收集词灵吧！'}</p>
            <button class="btn btn-primary" id="btn-fc-reload">🔄 重新加载本范围词卡</button>
          </div>`;
      } else {
        const hasUk = audioEngine.hasUkDiffClip(item.id);
        tabBody = `
          <div class="fc-toolbar">
            <span>进度：<b>${fcIdx + 1} / ${fcQueue.length}</b> · 本轮完成 ${fcDoneCount}</span>
            <label class="toggle-chip">
              <input type="checkbox" id="chk-fc-blind" ${fcAudioOnly ? 'checked' : ''} />
              <span>🎧 纯听音盲测（隐藏拼写）</span>
            </label>
          </div>

          <div class="flashcard-stage card-glass ${fcFlipped ? 'flipped' : ''}">
            <div class="fc-front">
              ${
                fcAudioOnly && !fcFlipped
                  ? `<div class="blind-audio-hero">🎧 听音想意思</div>`
                  : `<div class="fc-headword">${escHtml(item.headword)}</div>
                     <div class="fc-phonetics">${renderSyllableBadge(item)} <span>${escHtml(item.us_ipa)}</span></div>`
              }
              <div class="fb-audio-btns center">
                <button class="btn btn-secondary btn-sm" data-play-us="${item.id}">🔊 播放美音</button>
                <button class="btn btn-ghost btn-sm" data-play-slow="${item.id}">🐢 0.85x 慢速</button>
                ${hasUk ? `<button class="btn btn-ghost btn-sm" data-play-uk="${item.id}">🇬🇧 英音对比</button>` : ''}
              </div>
              ${
                !fcFlipped
                  ? `<button class="btn btn-primary btn-lg fc-flip-btn" id="btn-fc-flip">👁️ 翻牌核对释义</button>`
                  : `
                    <div class="fc-reveal-body">
                      <div class="fc-cn"><b>${escHtml(item.pos)}</b> · ${escHtml(item.cn_gloss)}</div>
                      <div class="fc-en">${escHtml(item.en_gloss)}</div>
                      <div class="fb-memory-tip">💡 ${escHtml(item.memory_tip)}</div>
                      ${formatWordFormsHtml(item)}
                      <div class="fb-example">
                        <div>${escHtml(item.cloze.sentence.replace('_____', item.cloze.answer))}</div>
                        <div class="fb-example-cn">${escHtml(item.cloze.cn_translation)}</div>
                      </div>
                    </div>
                    <div class="fc-rate-row">
                      <button class="btn btn-danger" data-fc-rate="1">😵 忘了（本轮重考）</button>
                      <button class="btn btn-warn" data-fc-rate="2">🤔 模糊</button>
                      <button class="btn btn-ok" data-fc-rate="4">💪 稳了！</button>
                    </div>
                  `
              }
            </div>
          </div>`;
      }
    } else if (activeTab === 'spelling') {
      const item = spQueue[spIdx];
      if (!item) {
        tabBody = `
          <div class="empty-review-box">
            <h4>${spCorrectCount > 0 ? `✍️ 默写大满贯！本轮精准拼对 ${spCorrectCount} 词！` : '当前筛选范围内暂无可听写词条'}</h4>
            <p>支持完全空白手动输入，英美拼写均判正确，错词自动回炉重默。</p>
            <button class="btn btn-primary" id="btn-sp-reload">🔄 开启新一轮听写</button>
          </div>`;
      } else {
        const revealMax = countRevealableLetters(item.headword);
        const mask = spReveal > 0 ? buildProgressiveSpellingMask(item.headword, spReveal) : '';
        tabBody = `
          <div class="fc-toolbar">
            <span>听写进度：<b>${spIdx + 1} / ${spQueue.length}</b> · 已拼对 ${spCorrectCount}</span>
            <label class="toggle-chip">
              <input type="checkbox" id="chk-sp-blind" ${spAudioOnly ? 'checked' : ''} />
              <span>🎧 纯听音盲写（隐藏中文）</span>
            </label>
          </div>

          <div class="card-glass spell-card">
            ${
              spAudioOnly && !spLastGrade
                ? `<div class="blind-audio-hero">🎧 纯听音盲写模式（点击播音直接手打单词）</div>`
                : `<div class="spell-cn-prompt">${escHtml(item.cn_gloss)} <small>${escHtml(item.pos)}</small></div>
                   <div class="spell-ipa-prompt">${escHtml(item.us_ipa)}</div>`
            }
            <div class="fb-audio-btns center">
              <button class="btn btn-secondary btn-sm" data-play-us="${item.id}">🔊 播美音</button>
              <button class="btn btn-ghost btn-sm" data-play-slow="${item.id}">🐢 0.85x 慢速</button>
            </div>

            ${
              !spLastGrade
                ? `
                  <form id="rev-spell-form" class="manual-spell-form" autocomplete="off">
                    ${mask ? `<div class="spell-mask-preview">字母提示：<code>${escHtml(mask)}</code></div>` : ''}
                    <input
                      type="text"
                      id="rev-spell-input"
                      class="spell-input"
                      placeholder="完全空白手打英文单词/短语（Enter 提交）…"
                      autocomplete="off"
                      autocorrect="off"
                      autocapitalize="off"
                      spellcheck="false"
                      inputmode="latin"
                    />
                    <div class="spell-tool-row">
                      <button type="button" class="btn btn-ghost btn-sm" id="btn-sp-hint" ${spReveal >= revealMax ? 'disabled' : ''}>💡 提示 +1 字母</button>
                      <button type="button" class="btn btn-ghost btn-sm" id="btn-sp-show">👀 不会，看答案</button>
                      <button type="submit" class="btn btn-primary">✍️ 提交核对</button>
                    </div>
                  </form>`
                : `
                  <div class="feedback-panel ${spLastGrade.exactMatch ? 'is-ok' : 'is-wrong'}">
                    <div class="fb-banner">
                      <strong>${spLastGrade.exactMatch ? (spLastPurified ? '✨ 完美拼出并净化迷雾词灵！' : '✅ 拼写完全正确！') : '📌 已标出字母差异，本轮稍后自动安排重默！'}</strong>
                    </div>
                    <div class="lcs-diff-box">
                      <span class="lcs-label">逐字母核对：</span>
                      <span class="lcs-segs">
                        ${spLastGrade.segments.map((s) => `<span class="lcs-${s.status}">${escHtml(s.text)}</span>`).join('')}
                      </span>
                      ${spLastGrade.variantNote ? `<div class="variant-ok-badge">🌍 ${escHtml(spLastGrade.variantNote)}</div>` : ''}
                    </div>
                    <div class="fb-word-header">
                      <div>
                        <div class="fb-headword">${escHtml(item.headword)}</div>
                        <div class="fb-syl-row">${renderSyllableBadge(item)} <span class="fb-ipa">${escHtml(item.us_ipa)}</span></div>
                      </div>
                    </div>
                    <div class="fb-meaning"><b>中文：</b>${escHtml(item.cn_gloss)}</div>
                    <div class="fb-memory-tip">💡 ${escHtml(item.memory_tip)}</div>
                    <button class="btn btn-primary btn-lg btn-full continue-cta" id="btn-sp-next">下一题 · 继续 →</button>
                  </div>`
            }
          </div>`;
      }
    } else if (activeTab === 'drill') {
      if (!drActive) {
        const poolCount = selectReviewPool(save, bundle, scope, grade, 60).length;
        tabBody = `
          <div class="card-glass drill-setup-box">
            <h4>⚡ 无剧情专项刷题（0 新词 · 全程无倒计时）</h4>
            <p class="muted-note">当前筛选范围内共有 <b>${poolCount}</b> 个已学词条，自由挑选专攻题型与题量：</p>
            <div class="drill-config-row">
              <span>题型专攻：</span>
              ${(
                [
                  ['mixed', '🎯 综合混合'],
                  ['audio', '🎧 听音辨义'],
                  ['cloze_phrase', '📝 语境与短语'],
                  ['word_form', '⚒️ 词形变形'],
                  ['first_letter', '🔤 中考首字母'],
                ] as const
              )
                .map(
                  ([k, lbl]) =>
                    `<button class="filter-pill ${drFocus === k ? 'active' : ''}" data-dr-focus="${k}">${lbl}</button>`,
                )
                .join('')}
            </div>
            <div class="drill-config-row">
              <span>刷题题量：</span>
              ${[10, 15, 25]
                .map(
                  (n) =>
                    `<button class="filter-pill ${drSize === n ? 'active' : ''}" data-dr-size="${n}">${n} 题</button>`,
                )
                .join('')}
            </div>
            <button class="btn btn-primary btn-lg" id="btn-dr-start" ${poolCount === 0 ? 'disabled' : ''}>🚀 开始专项刷题</button>
          </div>`;
      } else {
        const prompt = drPrompts[drIdx];
        if (!prompt) {
          tabBody = `
            <div class="empty-review-box">
              <h4>🏆 专项刷题完成！正确 ${drCorrect} / ${drPrompts.length} 题</h4>
              <p>所有记录已实时同步至 FSRS-5 记忆曲线。</p>
              <button class="btn btn-primary" id="btn-dr-reset">🔄 再练一组</button>
            </div>`;
        } else {
          const item = prompt.item;
          const isSpell = prompt.format === 'first_letter_cloze' || prompt.format === 'full_spelling';
          tabBody = `
            <div class="card-glass prompt-card">
              <div class="prompt-header-row">
                <span class="format-tag">${escHtml(prompt.promptHeading)} (${drIdx + 1}/${drPrompts.length})</span>
                <button class="btn btn-secondary btn-sm" data-play-us="${item.id}">🔊 美音</button>
              </div>
              <div class="prompt-stem">
                <div class="prompt-instruction">${escHtml(prompt.stem)}</div>
                ${prompt.sentence ? `<div class="prompt-sentence">${escHtml(prompt.sentence)}</div>` : ''}
                ${prompt.sentenceCn ? `<div class="prompt-sentence-cn">${escHtml(prompt.sentenceCn)}</div>` : ''}
              </div>
              ${
                !drAnswered
                  ? prompt.choices
                    ? `<div class="choice-grid">
                        ${prompt.choices
                          .map(
                            (c, i) =>
                              `<button class="choice-btn" data-dr-choice="${c.isCorrect ? '1' : '0'}"><span class="choice-key">${i + 1}</span><span>${escHtml(c.label)}</span></button>`,
                          )
                          .join('')}
                      </div>`
                    : `<form id="dr-spell-form" class="manual-spell-form" autocomplete="off">
                        <input type="text" id="dr-spell-input" class="spell-input" placeholder="输入完整单词…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
                        <button type="submit" class="btn btn-primary">⚡ 提交答案</button>
                      </form>`
                  : `
                    <div class="feedback-panel ${drLastOk ? 'is-ok' : 'is-wrong'}">
                      <div class="fb-banner"><strong>${drLastOk ? '✅ 回答正确！' : `📌 正确答案：${escHtml(prompt.correctAnswer)}`}</strong></div>
                      <div class="fb-headword">${escHtml(item.headword)} <span class="fb-ipa">${escHtml(item.us_ipa)}</span></div>
                      <div class="fb-meaning">${escHtml(item.cn_gloss)} · 💡 ${escHtml(item.memory_tip)}</div>
                      <button class="btn btn-primary btn-lg btn-full continue-cta" id="btn-dr-next">下一题 · 继续 →</button>
                    </div>`
              }
            </div>`;
        }
      }
    } else if (activeTab === 'listen') {
      const cur = lsItems[lsIdx];
      tabBody = `
        <div class="card-glass listen-player-box">
          <div class="listen-controls-top">
            <span>🎧 美音磨耳朵离线连播（共 ${lsItems.length} 词）</span>
            <div class="listen-toggles">
              <button class="filter-pill ${lsRate === 1 ? 'active' : ''}" data-ls-rate="1">1.0x 原速</button>
              <button class="filter-pill ${lsRate === 0.85 ? 'active' : ''}" data-ls-rate="0.85">0.85x 慢速</button>
              <button class="filter-pill ${lsRepeat === 1 ? 'active' : ''}" data-ls-rep="1">读 1 遍</button>
              <button class="filter-pill ${lsRepeat === 2 ? 'active' : ''}" data-ls-rep="2">读 2 遍</button>
            </div>
          </div>

          ${
            !cur
              ? `<div class="empty-review-box"><p>当前筛选范围内暂无已学词条可连播。</p></div>`
              : `
                <div class="listen-stage">
                  <div class="listen-idx">第 ${lsIdx + 1} / ${lsItems.length} 词</div>
                  <div class="listen-word">${escHtml(cur.headword)}</div>
                  <div class="fc-phonetics">${renderSyllableBadge(cur)} <span>${escHtml(cur.us_ipa)}</span></div>
                  <div class="listen-reveal ${lsShowReveal ? 'shown' : ''}">
                    <div class="listen-cn">${escHtml(cur.cn_gloss)}</div>
                    <div class="listen-ex">${escHtml(cur.cloze.sentence.replace('_____', cur.cloze.answer))}</div>
                  </div>
                </div>
                <div class="listen-btn-row">
                  <button class="btn btn-ghost" id="btn-ls-prev">⏮ 上一词</button>
                  <button class="btn btn-primary btn-lg" id="btn-ls-toggle">${lsPlaying ? '⏸ 暂停连播' : '▶️ 开始自动连播'}</button>
                  <button class="btn btn-ghost" id="btn-ls-next">下一词 ⏭</button>
                </div>`
          }
        </div>`;
    } else {
      // Wordbook searchable list
      const q = wbQuery.trim().toLowerCase();
      const basePool = selectReviewPool(save, bundle, scope, grade, 2400);
      const filtered = q
        ? basePool.filter(
            (i) =>
              i.headword.toLowerCase().includes(q) ||
              i.cn_gloss.includes(q) ||
              i.syllables.toLowerCase().includes(q),
          )
        : basePool;
      const shown = filtered.slice(0, 80);

      tabBody = `
        <div class="card-glass wordbook-box">
          <div class="wb-search-row">
            <input type="search" id="wb-search-input" class="spell-input sm" value="${escHtml(wbQuery)}" placeholder="搜索英文单词、中文释义…" />
            <button class="btn btn-secondary btn-sm" id="btn-wb-verbs">📜 查看 80 组不规则动词表</button>
          </div>
          <div class="muted-note">共匹配 ${filtered.length} 个词条${filtered.length > 80 ? '（仅展示前 80 条，请输入关键词精确筛选）' : ''}</div>
          <div class="wb-list">
            ${shown
              .map((item) => {
                const c = save.cards[item.id];
                return `
                  <div class="wb-row ${c?.isMist ? 'is-mist' : ''}">
                    <div class="wb-left">
                      <div class="wb-word">
                        <strong>${escHtml(item.headword)}</strong>
                        <span class="wb-syl">${escHtml(item.syllables)}</span>
                        <span class="wb-ipa">${escHtml(item.us_ipa)}</span>
                        ${c?.isMist ? '<span class="badge-danger">迷雾</span>' : ''}
                      </div>
                      <div class="wb-cn">${escHtml(item.pos)} · ${escHtml(item.cn_gloss)} — <small>${escHtml(item.memory_tip)}</small></div>
                    </div>
                    <button class="btn btn-ghost btn-sm" data-play-us="${item.id}">🔊</button>
                  </div>`;
              })
              .join('')}
            ${shown.length === 0 ? '<div class="empty-review-box"><p>未找到匹配词条。</p></div>' : ''}
          </div>
        </div>`;
    }

    root.innerHTML = `
      <div class="review-shell">
        <header class="top-nav card-glass">
          <div class="brand-group">
            <button class="btn btn-ghost btn-sm" id="btn-rev-back">← 返回星穹地图</button>
            <div>
              <div class="brand-name">🧪 词灵净化中心 <small>5 合 1 独立复习</small></div>
              <div class="brand-sub">0 新词 · 全程无倒计时 · 与主线 FSRS-5 记忆曲线实时互通</div>
            </div>
          </div>
          <div class="top-actions">
            ${renderBgmButton(save)}
          </div>
        </header>

        <section class="health-board card-glass">
          <div class="health-kpis">
            <div class="kpi-pill ok"><span>已稳固</span><strong>${health.mastered}</strong></div>
            <div class="kpi-pill cyan"><span>巩固中</span><strong>${health.consolidating}</strong></div>
            <div class="kpi-pill warn"><span>今日到期</span><strong>${health.dueToday}</strong></div>
            <div class="kpi-pill danger"><span>待净化迷雾</span><strong>${health.mistCount}</strong></div>
          </div>
          <div class="grade-bars">
            ${grades
              .map((g) => {
                const meta = GAME_CONFIG.gradeMeta[g];
                const row = health.byGrade[g];
                const pct = row.total ? Math.round((row.learned / row.total) * 100) : 0;
                return `
                  <div class="grade-bar-item">
                    <div class="gb-head"><span>${meta.short}</span><small>${row.learned}/${row.total}</small></div>
                    <div class="progress-track sm"><div class="progress-fill" style="width:${pct}%;background:${meta.color}"></div></div>
                  </div>`;
              })
              .join('')}
          </div>
        </section>

        <section class="filter-bar card-glass">
          <div class="filter-row">
            <span class="filter-lbl">范围：</span>
            ${(
              [
                ['mist', `🌀 待净化错词 (${health.mistCount})`],
                ['due', `⏰ 到期快忘 (${health.dueToday})`],
                ['today', `📅 今日学过 (${health.todayLearned})`],
                ['all_learned', `📚 全部已学 (${health.totalLearned})`],
              ] as const
            )
              .map(
                ([k, lbl]) =>
                  `<button class="filter-pill ${scope === k ? 'active' : ''}" data-scope="${k}">${lbl}</button>`,
              )
              .join('')}
          </div>
          <div class="filter-row">
            <span class="filter-lbl">年级：</span>
            ${(
              [
                ['all', '全部年级'],
                ['G6_Bridge', '小学衔接'],
                ['G7', '初一'],
                ['G8', '初二'],
                ['G9_Zhongkao', '初三'],
                ['Phrases', '中考短语'],
              ] as const
            )
              .map(
                ([k, lbl]) =>
                  `<button class="filter-pill ${grade === k ? 'active' : ''}" data-grade="${k}">${lbl}</button>`,
              )
              .join('')}
          </div>
        </section>

        <nav class="review-tabs">
          ${(
            [
              ['flashcard', '🃏 翻牌回忆'],
              ['spelling', '✍️ 全拼听写'],
              ['drill', '⚡ 专项刷题'],
              ['listen', '🎧 磨耳朵连播'],
              ['wordbook', '🗂️ 词表查询'],
            ] as const
          )
            .map(
              ([id, lbl]) =>
                `<button class="tab-btn ${activeTab === id ? 'active' : ''}" data-tab="${id}">${lbl}</button>`,
            )
            .join('')}
        </nav>

        <main class="review-main">${tabBody}</main>
      </div>
    `;

    bindBgmPopoverEvents(root, save);

    root.querySelector('#btn-rev-back')?.addEventListener('click', () => {
      stopListenLoop();
      onBack();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach((b) =>
      b.addEventListener('click', () => {
        scope = b.dataset.scope as ReviewScopeFilter;
        rebuildQueues();
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-grade]').forEach((b) =>
      b.addEventListener('click', () => {
        grade = b.dataset.grade as ReviewGradeFilter;
        rebuildQueues();
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        stopListenLoop();
        activeTab = b.dataset.tab as ReviewTabId;
        draw();
      }),
    );

    // Universal audio buttons
    root.querySelectorAll<HTMLButtonElement>('[data-play-us]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = bundle.byId.get(b.dataset.playUs || '');
        if (it) void audioEngine.playWordUs(it.id, it.headword, 1);
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-play-slow]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = bundle.byId.get(b.dataset.playSlow || '');
        if (it) void audioEngine.playWordUs(it.id, it.headword, 0.82);
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-play-uk]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = bundle.byId.get(b.dataset.playUk || '');
        if (it) void audioEngine.playWordUkDiff(it.id, it.headword, 1);
      }),
    );

    // Flashcard events
    root.querySelector('#chk-fc-blind')?.addEventListener('change', (e) => {
      fcAudioOnly = (e.target as HTMLInputElement).checked;
      draw();
    });
    root.querySelector('#btn-fc-flip')?.addEventListener('click', () => {
      fcFlipped = true;
      audioEngine.playSfx('click');
      draw();
    });
    root.querySelector('#btn-fc-reload')?.addEventListener('click', () => {
      rebuildQueues();
      draw();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-fc-rate]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = fcQueue[fcIdx];
        if (!item) return;
        const r = Number(b.dataset.fcRate) as FsrsRatingNum;
        const { purifiedMist } = gradeFlashcardRating(item.id, r, save);
        if (r === 1) {
          audioEngine.playSfx('wrong');
          // Re-insert 3–4 cards later in current deck
          const insertAt = Math.min(fcQueue.length, fcIdx + 4);
          fcQueue.splice(insertAt, 0, item);
        } else {
          fcDoneCount += 1;
          audioEngine.playSfx(purifiedMist ? 'purify' : 'correct');
          if (purifiedMist) fxCanvas.burst('#34d399', 24, 0.35);
        }
        fcIdx += 1;
        fcFlipped = false;
        draw();
        const nextItem = fcQueue[fcIdx];
        if (nextItem && save.profile.autoPlayAudio) {
          void audioEngine.playWordUs(nextItem.id, nextItem.headword, 1);
        }
      }),
    );

    // Spelling events
    const spInput = root.querySelector<HTMLInputElement>('#rev-spell-input');
    if (spInput) spInput.focus();
    root.querySelector('#chk-sp-blind')?.addEventListener('change', (e) => {
      spAudioOnly = (e.target as HTMLInputElement).checked;
      draw();
    });
    root.querySelector('#btn-sp-reload')?.addEventListener('click', () => {
      rebuildQueues();
      draw();
    });
    root.querySelector('#btn-sp-hint')?.addEventListener('click', () => {
      spReveal += 1;
      spUsedHint = true;
      draw();
    });
    root.querySelector('#btn-sp-show')?.addEventListener('click', () => {
      const item = spQueue[spIdx];
      if (!item) return;
      const res = gradeReviewManualSpelling(item, '', true, save, bundle);
      spLastGrade = res.grade;
      spLastPurified = res.purifiedMist;
      const insertAt = Math.min(spQueue.length, spIdx + 4);
      spQueue.splice(insertAt, 0, item);
      audioEngine.playSfx('wrong');
      draw();
    });
    root.querySelector('#rev-spell-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const item = spQueue[spIdx];
      const val = spInput?.value || '';
      if (!item || !val.trim()) return;
      const res = gradeReviewManualSpelling(item, val, spUsedHint, save, bundle);
      spLastGrade = res.grade;
      spLastPurified = res.purifiedMist;
      if (res.grade.exactMatch) {
        spCorrectCount += 1;
        audioEngine.playSfx(res.purifiedMist ? 'purify' : 'correct');
        if (res.purifiedMist) fxCanvas.burst('#34d399', 26, 0.35);
      } else {
        const insertAt = Math.min(spQueue.length, spIdx + 4);
        spQueue.splice(insertAt, 0, item);
        audioEngine.playSfx('wrong');
      }
      draw();
    });
    root.querySelector('#btn-sp-next')?.addEventListener('click', () => {
      spIdx += 1;
      spReveal = 0;
      spUsedHint = false;
      spLastGrade = null;
      draw();
      const next = spQueue[spIdx];
      if (next && save.profile.autoPlayAudio) {
        void audioEngine.playWordUs(next.id, next.headword, 1);
      }
    });

    // Drill events
    root.querySelectorAll<HTMLButtonElement>('[data-dr-focus]').forEach((b) =>
      b.addEventListener('click', () => {
        drFocus = b.dataset.drFocus as DrillFocusMode;
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-dr-size]').forEach((b) =>
      b.addEventListener('click', () => {
        drSize = Number(b.dataset.drSize);
        draw();
      }),
    );
    root.querySelector('#btn-dr-start')?.addEventListener('click', () => {
      const pool = selectReviewPool(save, bundle, scope, grade, drSize);
      drPrompts = buildReviewDrillPrompts(pool, bundle, drFocus, drSize);
      drIdx = 0;
      drCorrect = 0;
      drAnswered = false;
      drActive = true;
      draw();
    });
    root.querySelector('#btn-dr-reset')?.addEventListener('click', () => {
      drActive = false;
      draw();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-dr-choice]').forEach((b) =>
      b.addEventListener('click', () => {
        const p = drPrompts[drIdx];
        if (!p || drAnswered) return;
        const ok = b.dataset.drChoice === '1';
        drAnswered = true;
        drLastOk = ok;
        if (ok) drCorrect += 1;
        recordReviewDrillAnswer(p, ok, false, save, false);
        audioEngine.playSfx(ok ? 'correct' : 'wrong');
        draw();
      }),
    );
    const drSpellInput = root.querySelector<HTMLInputElement>('#dr-spell-input');
    if (drSpellInput) drSpellInput.focus();
    root.querySelector('#dr-spell-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const p = drPrompts[drIdx];
      if (!p || drAnswered) return;
      const val = (drSpellInput?.value || '').trim().toLowerCase();
      const ok = p.acceptedAnswers.some((a) => a.trim().toLowerCase() === val);
      drAnswered = true;
      drLastOk = ok;
      if (ok) drCorrect += 1;
      recordReviewDrillAnswer(p, ok, false, save, true);
      audioEngine.playSfx(ok ? 'correct' : 'wrong');
      draw();
    });
    root.querySelector('#btn-dr-next')?.addEventListener('click', () => {
      drIdx += 1;
      drAnswered = false;
      draw();
    });

    // Listen loop events
    root.querySelectorAll<HTMLButtonElement>('[data-ls-rate]').forEach((b) =>
      b.addEventListener('click', () => {
        lsRate = Number(b.dataset.lsRate) as 1 | 0.85;
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-ls-rep]').forEach((b) =>
      b.addEventListener('click', () => {
        lsRepeat = Number(b.dataset.lsRep) as 1 | 2;
        draw();
      }),
    );
    root.querySelector('#btn-ls-toggle')?.addEventListener('click', () => {
      if (lsPlaying) {
        stopListenLoop();
        draw();
      } else if (lsItems.length > 0) {
        lsPlaying = true;
        void runListenStep();
      }
    });
    root.querySelector('#btn-ls-prev')?.addEventListener('click', () => {
      if (lsItems.length === 0) return;
      lsIdx = (lsIdx - 1 + lsItems.length) % lsItems.length;
      lsShowReveal = false;
      if (lsPlaying) {
        if (lsTimer !== null) window.clearTimeout(lsTimer);
        void runListenStep();
      } else {
        draw();
      }
    });
    root.querySelector('#btn-ls-next')?.addEventListener('click', () => {
      if (lsItems.length === 0) return;
      lsIdx = (lsIdx + 1) % lsItems.length;
      lsShowReveal = false;
      if (lsPlaying) {
        if (lsTimer !== null) window.clearTimeout(lsTimer);
        void runListenStep();
      } else {
        draw();
      }
    });

    // Wordbook events
    const wbInput = root.querySelector<HTMLInputElement>('#wb-search-input');
    wbInput?.addEventListener('input', () => {
      wbQuery = wbInput.value;
      const pos = wbInput.selectionStart || wbQuery.length;
      draw();
      const nextEl = root.querySelector<HTMLInputElement>('#wb-search-input');
      if (nextEl) {
        nextEl.focus();
        nextEl.setSelectionRange(pos, pos);
      }
    });
    root.querySelector('#btn-wb-verbs')?.addEventListener('click', () => {
      stopListenLoop();
      onOpenVerbs();
    });
  };

  draw();
}
