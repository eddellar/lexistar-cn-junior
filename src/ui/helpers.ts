import { GAME_CONFIG } from '../config';
import { audioEngine } from '../engine/audio';
import { scheduleSave } from '../engine/storage';
import type { BgmTrackId, SaveData, VocabItem } from '../types';

export function escHtml(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderSyllableBadge(item: VocabItem): string {
  const parts = item.syllables.split('·').filter(Boolean);
  if (parts.length <= 1) {
    return `<span class="syl-chip single">${escHtml(item.syllables)}</span>`;
  }
  return parts
    .map((part, idx) => `<span class="syl-chip c${idx % 4}">${escHtml(part)}</span>`)
    .join('<span class="syl-dot">·</span>');
}

export function renderBgmButton(save: SaveData): string {
  const cur = GAME_CONFIG.bgmTracks.find((t) => t.id === save.profile.bgmTrack) || GAME_CONFIG.bgmTracks[0];
  return `
    <div class="bgm-wrap">
      <button class="top-pill bgm-trigger" data-action="toggle-bgm-menu" title="切换助记轻音乐">
        <span>${cur.icon}</span>
        <span class="hide-xs">${escHtml(cur.label)}</span>
      </button>
      <div class="bgm-popover hidden" id="bgm-popover" role="menu">
        <div class="bgm-pop-title">🎵 助记轻音乐（播词自动柔和闪避）</div>
        ${GAME_CONFIG.bgmTracks
          .map(
            (t) => `
          <button class="bgm-option ${t.id === save.profile.bgmTrack ? 'active' : ''}" data-action="pick-bgm" data-track="${t.id}">
            <span>${t.icon} ${escHtml(t.label)}</span>
            <small>${escHtml(t.bpm)}</small>
          </button>`,
          )
          .join('')}
      </div>
    </div>
  `;
}

export function bindBgmPopoverEvents(root: HTMLElement, save: SaveData, onChanged?: () => void): void {
  const trigger = root.querySelector<HTMLButtonElement>('[data-action="toggle-bgm-menu"]');
  const pop = root.querySelector<HTMLElement>('#bgm-popover');
  if (!trigger || !pop) return;

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    audioEngine.unlockAudioGesture();
    pop.classList.toggle('hidden');
  });

  root.querySelectorAll<HTMLButtonElement>('[data-action="pick-bgm"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const track = btn.dataset.track as BgmTrackId;
      save.profile.bgmTrack = track;
      audioEngine.unlockAudioGesture();
      void audioEngine.setBgmTrack(track);
      scheduleSave(save);
      pop.classList.add('hidden');
      onChanged?.();
    });
  });

  const closeOnce = (ev: MouseEvent) => {
    if (!pop.contains(ev.target as Node) && ev.target !== trigger) {
      pop.classList.add('hidden');
    }
  };
  document.addEventListener('click', closeOnce, { once: true });
}

export function formatWordFormsHtml(item: VocabItem, maskWords = false): string {
  const wf = item.word_forms;
  if (!wf) return '';
  const maskAttr = maskWords ? ' data-remediation-mask="word"' : '';
  const chips: string[] = [];
  if (wf.plural) chips.push(`复数: <b${maskAttr}>${escHtml(wf.plural)}</b>`);
  if (wf.past) chips.push(`过去式: <b${maskAttr}>${escHtml(wf.past)}</b>`);
  if (wf.pp) chips.push(`过去分词: <b${maskAttr}>${escHtml(wf.pp)}</b>`);
  if (wf.ing) chips.push(`现在分词: <b${maskAttr}>${escHtml(wf.ing)}</b>`);
  if (wf.comparative) chips.push(`比较级: <b${maskAttr}>${escHtml(wf.comparative)}</b>`);
  if (wf.superlative) chips.push(`最高级: <b${maskAttr}>${escHtml(wf.superlative)}</b>`);
  if (wf.derivatives && wf.derivatives.length > 0) {
    chips.push(`派生词: <b${maskAttr}>${wf.derivatives.map(escHtml).join(' / ')}</b>`);
  }
  if (chips.length === 0) return '';
  return `<div class="forms-strip">${chips.map((c) => `<span class="form-pill">${c}</span>`).join('')}</div>`;
}
