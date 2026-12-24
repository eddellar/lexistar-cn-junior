import { GAME_CONFIG } from '../config';
import { computeProjectedDaysToFinish, toIsoDate } from '../engine/fsrs';
import { getTopStubbornWords } from '../engine/quarantine';
import {
  decodeBackupCode,
  encodeBackupCode,
  isPortableMode,
  persistSaveData,
} from '../engine/storage';
import { computeReviewHealth } from '../game/review-controller';
import {
  isPixelMode,
  isPixelStaticOverride,
  setPixelStaticOverride,
  setUiMode,
} from '../pixel/pixel-mode';
import type { GameDataBundle, GradeTier, SaveData } from '../types';
import { escHtml } from './helpers';
import {
  buildPrintWordSelection,
  renderAndPrintA4Sheet,
  type PrintSheetSource,
} from './print-sheet';

export function renderParentDashboard(
  root: HTMLElement,
  save: SaveData,
  bundle: GameDataBundle,
  onBack: () => void,
  onImportedSave: (newSave: SaveData) => void,
): void {
  let printSource: PrintSheetSource = 'mist';
  let printLimit = 30;
  let previewHtml = '';
  let statusMsg = '';
  let importDraft = '';

  const draw = () => {
    const health = computeReviewHealth(save, bundle);
    const proj = computeProjectedDaysToFinish(save, bundle.items.length);
    const stubborn = getTopStubbornWords(save, bundle, 30);

    // 14-day study calendar
    const days: Array<{ date: string; label: string; newW: number; revW: number; mins: number }> = [];
    const now = new Date();
    for (let offset = 13; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(d.getDate() - offset);
      const iso = toIsoDate(d);
      const log = save.dailyLogs[iso];
      days.push({
        date: iso,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        newW: log?.newWords || 0,
        revW: log?.reviewedWords || 0,
        mins: Math.round((log?.studySeconds || 0) / 60),
      });
    }

    const totalSpellAtt = Object.values(save.dailyLogs).reduce(
      (a, l) => a + (l.spellingAttempts || 0),
      0,
    );
    const totalSpellOk = Object.values(save.dailyLogs).reduce(
      (a, l) => a + (l.spellingCorrect || 0),
      0,
    );
    const spellAcc = totalSpellAtt ? Math.round((totalSpellOk / totalSpellAtt) * 100) : 0;
    const totalMins = Math.round(
      Object.values(save.dailyLogs).reduce((a, l) => a + (l.studySeconds || 0), 0) / 60,
    );

    const grades: GradeTier[] = ['G6_Bridge', 'G7', 'G8', 'G9_Zhongkao', 'Phrases'];
    const printSelection = buildPrintWordSelection(printSource, save, bundle, printLimit);

    root.innerHTML = `
      <div class="parent-shell">
        <header class="top-nav card-glass">
          <div class="brand-group">
            <button class="btn btn-ghost btn-sm" id="btn-parent-back">← 返回星穹地图</button>
            <div>
              <div class="brand-name">📊 家长进度看板与 A4 默写单</div>
              <div class="brand-sub">纯本地统计 · ${isPortableMode() ? '绿色便携存档模式 (userdata\\save.json)' : '浏览器本地持久存档'}</div>
            </div>
          </div>
        </header>

        <section class="parent-kpi-grid">
          <div class="card-glass pkpi"><span>已学 / 总初中词库</span><strong>${health.totalLearned} / ${bundle.items.length}</strong><small>已稳固 ${health.mastered} 词</small></div>
          <div class="card-glass pkpi"><span>预计通关天数</span><strong>${proj.projectedDays === 0 ? '已通关!' : `${proj.projectedDays} 天`}</strong><small>按每日 ${save.profile.dailyGoal} 新词计</small></div>
          <div class="card-glass pkpi"><span>手打拼写准确率</span><strong>${totalSpellAtt ? `${spellAcc}%` : '暂无'}</strong><small>共作答 ${totalSpellAtt} 次</small></div>
          <div class="card-glass pkpi"><span>累计专注时长</span><strong>${totalMins} 分钟</strong><small>连续打卡 ${save.profile.streakDays} 天</small></div>
        </section>

        <section class="card-glass parent-section">
          <h3>📅 近 14 天每日打卡与刷词记录</h3>
          <div class="cal-14-grid">
            ${days
              .map((d) => {
                const total = d.newW + d.revW;
                const level = total >= 35 ? 'lv3' : total >= 15 ? 'lv2' : total > 0 ? 'lv1' : 'lv0';
                return `
                  <div class="cal-cell ${level}" title="${d.date}：新词 ${d.newW}，复习 ${d.revW}，约 ${d.mins} 分钟">
                    <span class="cal-date">${d.label}</span>
                    <strong>${total}</strong>
                    <small>${d.newW > 0 ? `+${d.newW}新` : '—'}</small>
                  </div>`;
              })
              .join('')}
          </div>
        </section>

        <section class="card-glass parent-section">
          <h3>📈 初中各年级词汇掌握度分布</h3>
          <div class="parent-grade-list">
            ${grades
              .map((g) => {
                const meta = GAME_CONFIG.gradeMeta[g];
                const row = health.byGrade[g];
                const learnPct = row.total ? Math.round((row.learned / row.total) * 100) : 0;
                const mastPct = row.total ? Math.round((row.mastered / row.total) * 100) : 0;
                return `
                  <div class="pgrade-row">
                    <div class="pgrade-head">
                      <strong>${meta.label}</strong>
                      <span>已学 ${row.learned}/${row.total} (${learnPct}%) · 已稳固 ${row.mastered} (${mastPct}%) · 待净化迷雾 ${row.mist}</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill" style="width:${learnPct}%;background:${meta.color}"></div></div>
                  </div>`;
              })
              .join('')}
          </div>
        </section>

        <section class="card-glass parent-section">
          <h3>🖨️ 一键生成 A4 纸质默写单（学生卷 + 家长答案页）</h3>
          <p class="muted-note">免联网、直接调用浏览器打印或「另存为 PDF」，方便周末让孩子用纸笔扎实过关！</p>
          <div class="filter-row">
            ${(
              [
                ['mist', '🌀 顽固迷雾错词'],
                ['today', '📅 今日学过词'],
                ['G6_Bridge', '小学衔接'],
                ['G7', '初一核心'],
                ['G8', '初二跃迁'],
                ['G9_Zhongkao', '初三中考'],
                ['Phrases', '中考短语'],
              ] as const
            )
              .map(
                ([k, lbl]) =>
                  `<button class="filter-pill ${printSource === k ? 'active' : ''}" data-psrc="${k}">${lbl}</button>`,
              )
              .join('')}
          </div>
          <div class="print-action-row">
            <span>当前可选词数：<b>${printSelection.items.length}</b> 题</span>
            <button class="btn btn-secondary" id="btn-print-preview" ${printSelection.items.length === 0 ? 'disabled' : ''}>👁️ 预览默写单</button>
            <button class="btn btn-primary" id="btn-print-go" ${printSelection.items.length === 0 ? 'disabled' : ''}>🖨️ 立即打印 / 导出 A4 PDF</button>
          </div>
          ${previewHtml ? `<div class="a4-preview-frame">${previewHtml}</div>` : ''}
        </section>

        <section class="card-glass parent-section">
          <h3>🌀 顽固迷雾错词 Top ${stubborn.length} 榜</h3>
          ${
            stubborn.length === 0
              ? '<p class="muted-note">目前还没有顽固错词记录，继续保持！</p>'
              : `<div class="stubborn-grid">
                  ${stubborn
                    .map(
                      (s) => `
                    <div class="stubborn-chip ${s.isMist ? 'active-mist' : ''}">
                      <strong>${escHtml(s.headword)}</strong>
                      <span>${escHtml(s.cn)}</span>
                      <small>错 ${s.misses} 次</small>
                    </div>`,
                    )
                    .join('')}
                </div>`
          }
        </section>

        <section class="card-glass parent-section">
          <h3>🎨 界面显示与省电偏好（支持一键回退经典模式）</h3>
          <p class="muted-note">像素星穹精灵岛仅作为首页陪伴背景，背词复习、家长统计与 A4 纸质默写单均保持高对比零干扰。</p>
          <div class="backup-btn-row" id="parent-ui-pref-row">
            <button class="btn ${isPixelMode() ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btn-ui-pixel">🏝️ 像素星穹岛模式</button>
            <button class="btn ${!isPixelMode() ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btn-ui-classic">🌌 经典深空模式 (?ui=classic)</button>
            <button class="btn btn-ghost btn-sm" id="btn-ui-static" ${isPixelMode() ? '' : 'hidden'}>${isPixelStaticOverride() ? '🔋 静态省电：已开启' : '✨ 静态省电：关闭'}</button>
          </div>
        </section>

        <section class="card-glass parent-section">
          <h3>💾 跨设备存档备份与迁移（LXS1 转移码 / JSON）</h3>
          <p class="muted-note">在手机和电脑之间同步学习记录，或将进度导出备份。</p>
          <div class="backup-btn-row">
            <button class="btn btn-secondary" id="btn-copy-code">📋 复制 LXS1 备份码</button>
            <button class="btn btn-ghost" id="btn-dl-json">⬇️ 下载 save.json 文件</button>
          </div>
          <div class="import-box">
            <textarea id="import-code-area" rows="3" placeholder="粘贴 LXS1:... 备份码或 save.json 内容，点击下方按钮恢复进度">${escHtml(importDraft)}</textarea>
            <button class="btn btn-primary btn-sm" id="btn-import-code">📥 导入并覆盖当前进度</button>
          </div>
          ${statusMsg ? `<div class="status-toast">${escHtml(statusMsg)}</div>` : ''}
        </section>
      </div>
    `;

    root.querySelector('#btn-parent-back')?.addEventListener('click', onBack);
    root.querySelectorAll<HTMLButtonElement>('[data-psrc]').forEach((b) =>
      b.addEventListener('click', () => {
        printSource = b.dataset.psrc as PrintSheetSource;
        previewHtml = '';
        draw();
      }),
    );

    root.querySelector('#btn-print-preview')?.addEventListener('click', () => {
      const sel = buildPrintWordSelection(printSource, save, bundle, printLimit);
      previewHtml = renderAndPrintA4Sheet(sel.title, sel.items, save.profile.nickname, false);
      draw();
    });
    root.querySelector('#btn-print-go')?.addEventListener('click', () => {
      const sel = buildPrintWordSelection(printSource, save, bundle, printLimit);
      previewHtml = renderAndPrintA4Sheet(sel.title, sel.items, save.profile.nickname, true);
      draw();
    });

    const syncUiPrefButtons = () => {
      const px = isPixelMode();
      const st = isPixelStaticOverride();
      const btnPx = root.querySelector<HTMLButtonElement>('#btn-ui-pixel');
      const btnCl = root.querySelector<HTMLButtonElement>('#btn-ui-classic');
      const btnSt = root.querySelector<HTMLButtonElement>('#btn-ui-static');
      if (btnPx) btnPx.className = `btn ${px ? 'btn-primary' : 'btn-secondary'} btn-sm`;
      if (btnCl) btnCl.className = `btn ${!px ? 'btn-primary' : 'btn-secondary'} btn-sm`;
      if (btnSt) {
        btnSt.hidden = !px;
        btnSt.textContent = st ? '🔋 静态省电：已开启' : '✨ 静态省电：关闭';
      }
    };

    root.querySelector('#btn-ui-pixel')?.addEventListener('click', () => {
      setUiMode('pixel');
      syncUiPrefButtons();
    });
    root.querySelector('#btn-ui-classic')?.addEventListener('click', () => {
      setUiMode('classic');
      syncUiPrefButtons();
    });
    root.querySelector('#btn-ui-static')?.addEventListener('click', () => {
      setPixelStaticOverride(!isPixelStaticOverride());
      syncUiPrefButtons();
    });
    root.querySelector<HTMLTextAreaElement>('#import-code-area')?.addEventListener('input', (ev) => {
      importDraft = (ev.currentTarget as HTMLTextAreaElement).value;
    });

    root.querySelector('#btn-copy-code')?.addEventListener('click', async () => {
      const code = encodeBackupCode(save);
      try {
        await navigator.clipboard.writeText(code);
        statusMsg = `✅ 已复制 LXS1 备份码（共 ${code.length} 字符）！可直接发到手机或另一台电脑导入。`;
      } catch {
        const ta = root.querySelector<HTMLTextAreaElement>('#import-code-area');
        if (ta) {
          ta.value = code;
          ta.select();
        }
        statusMsg = '已将 LXS1 备份码填入下方输入框，请手动复制。';
      }
      draw();
    });

    root.querySelector('#btn-dl-json')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lexistar-save-${toIsoDate()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      statusMsg = '✅ 已导出 save.json 备份文件！';
      draw();
    });

    root.querySelector('#btn-import-code')?.addEventListener('click', async () => {
      const ta = root.querySelector<HTMLTextAreaElement>('#import-code-area');
      const parsed = decodeBackupCode(ta?.value || '');
      if (!parsed) {
        statusMsg = '❌ 备份码或 JSON 格式无效，请确认完整复制了 LXS1:... 或 save.json 内容。';
        draw();
        return;
      }
      await persistSaveData(parsed);
      onImportedSave(parsed);
    });
  };

  draw();
}
