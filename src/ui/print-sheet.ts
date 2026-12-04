import { GAME_CONFIG } from '../config';
import { toIsoDate } from '../engine/fsrs';
import type { GameDataBundle, GradeTier, SaveData, VocabItem } from '../types';
import { escHtml } from './helpers';

export type PrintSheetSource = 'today' | 'mist' | 'G6_Bridge' | 'G7' | 'G8' | 'G9_Zhongkao' | 'Phrases';

export function buildPrintWordSelection(
  source: PrintSheetSource,
  save: SaveData,
  bundle: GameDataBundle,
  limit: number = 30,
): { title: string; items: VocabItem[] } {
  const today = toIsoDate();
  if (source === 'today') {
    const items = bundle.items.filter((i) => {
      const c = save.cards[i.id];
      return c && (c.firstLearnedDate === today || c.lastSeenDate === today);
    });
    return { title: `今日新学与复习默写单（${today}）`, items: items.slice(0, limit) };
  }
  if (source === 'mist') {
    const items = bundle.items
      .filter((i) => {
        const c = save.cards[i.id];
        return c && (c.isMist || c.missCount > 0);
      })
      .sort((a, b) => (save.cards[b.id]?.missCount || 0) - (save.cards[a.id]?.missCount || 0));
    return { title: `顽固迷雾错词专项默写单（${today}）`, items: items.slice(0, limit) };
  }
  const grade = source as GradeTier;
  const pool = [...(bundle.byGrade.get(grade) || [])];
  // Prefer learned/unmastered words first, then sample cleanly
  pool.sort((a, b) => {
    const ca = save.cards[a.id];
    const cb = save.cards[b.id];
    const sa = ca?.isMist ? 0 : ca && ca.status !== 'new' ? 1 : 2;
    const sb = cb?.isMist ? 0 : cb && cb.status !== 'new' ? 1 : 2;
    return sa - sb;
  });
  return {
    title: `${GAME_CONFIG.gradeMeta[grade].label}精选默写单（${today}）`,
    items: pool.slice(0, limit),
  };
}

/**
 * Populates `#print-root` with a crisp A4 2-column Student Dictation Sheet + Page-2 Parent Answer Key,
 * and triggers `window.print()`. Zero external dependencies or popups!
 */
export function renderAndPrintA4Sheet(
  title: string,
  items: VocabItem[],
  nickname: string,
  triggerBrowserPrint: boolean = true,
): string {
  const printRoot = document.getElementById('print-root');
  const html = `
    <div class="a4-sheet">
      <div class="a4-header">
        <div>
          <h1>《词灵星穹》纸质默写单 · 学生卷</h1>
          <div class="a4-sub">${escHtml(title)} · 共 ${items.length} 题</div>
        </div>
        <div class="a4-meta">姓名：${escHtml(nickname)} &nbsp;&nbsp; 得分：_____ / ${items.length}</div>
      </div>
      <div class="a4-grid">
        ${items
          .map(
            (it, idx) => `
          <div class="a4-row">
            <span class="a4-num">${idx + 1}.</span>
            <div class="a4-cue">
              <div class="a4-cn">${escHtml(it.cn_gloss)} <small>(${escHtml(it.pos)})</small></div>
              <div class="a4-ipa">${escHtml(it.us_ipa)}</div>
            </div>
            <div class="a4-blank"></div>
          </div>`,
          )
          .join('')}
      </div>

      <div class="a4-page-break"></div>

      <div class="a4-header">
        <div>
          <h1>《词灵星穹》标准答案核对页 · 家长卷</h1>
          <div class="a4-sub">${escHtml(title)}（含音节拆分与速记提示）</div>
        </div>
        <div class="a4-meta">中考英/美拼写均判正确</div>
      </div>
      <div class="a4-answer-grid">
        ${items
          .map(
            (it, idx) => `
          <div class="a4-ans-row">
            <span class="a4-num">${idx + 1}.</span>
            <div>
              <strong>${escHtml(it.headword)}</strong>
              <span class="a4-ans-syl">(${escHtml(it.syllables)})</span>
              — ${escHtml(it.cn_gloss)}
              <div class="a4-ans-tip">💡 ${escHtml(it.memory_tip)}</div>
            </div>
          </div>`,
          )
          .join('')}
      </div>
    </div>
  `;

  if (printRoot) {
    printRoot.innerHTML = html;
  }
  if (triggerBrowserPrint && typeof window !== 'undefined' && typeof window.print === 'function') {
    window.setTimeout(() => window.print(), 80);
  }
  return html;
}
