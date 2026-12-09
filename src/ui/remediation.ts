import { audioEngine } from '../engine/audio';
import { gradeManualSpelling } from '../engine/spelling-diff';
import type {
  BattlePrompt,
  ManualSpellingGrade,
  PromptFormat,
  UsUkVariantsData,
  VocabItem,
} from '../types';
import { escHtml } from './helpers';

const SENTENCE_STEM_FORMATS = new Set<PromptFormat>([
  'cloze_choice',
  'first_letter_cloze',
  'full_spelling',
  'confusable_duel',
  'en_to_cn_context',
]);

export function hasSentenceStemFormat(format: PromptFormat): boolean {
  return SENTENCE_STEM_FORMATS.has(format);
}

export interface RemediationState {
  active: boolean;
  passed: boolean;
  passedAtMs: number;
  masked: boolean;
  attempts: number;
  lastInput: string;
  lastGrade: ManualSpellingGrade | null;
}

export function createRemediationState(active = false): RemediationState {
  return {
    active,
    passed: false,
    passedAtMs: 0,
    masked: false,
    attempts: 0,
    lastInput: '',
    lastGrade: null,
  };
}

export function getRemediationTarget(opts: {
  prompt?: BattlePrompt;
  item: VocabItem;
  usUkVariants?: UsUkVariantsData;
}): { expectedTarget: string; acceptedForms: string[]; maskWords: string[]; targetHint: string } {
  const { prompt, item, usUkVariants } = opts;
  const addVariants = (words: string[]): string[] => {
    const out = new Set<string>();
    for (const w of words) {
      const clean = String(w || '').trim();
      if (!clean) continue;
      out.add(clean);
      const low = clean.toLowerCase();
      if (usUkVariants?.usToUk[low]) out.add(usUkVariants.usToUk[low]);
      if (usUkVariants?.ukToUs[low]) out.add(usUkVariants.ukToUs[low]);
    }
    return Array.from(out);
  };

  if (prompt && prompt.format === 'word_form_forge' && prompt.wordFormMeta) {
    const expected = prompt.wordFormMeta.expectedForm;
    return {
      expectedTarget: expected,
      acceptedForms: [expected],
      maskWords: addVariants([expected]),
      targetHint: `${prompt.wordFormMeta.targetLabel} · ${item.cn_gloss}`,
    };
  }
  const acceptedForms = Array.from(
    new Set([item.headword, item.cloze.answer, ...(item.cloze.accepted_forms || [])]),
  );
  return {
    expectedTarget: item.headword,
    acceptedForms,
    maskWords: addVariants(acceptedForms),
    targetHint: `${item.pos} · ${item.cn_gloss}`,
  };
}

export function formatMaskedProseHtml(text: string | undefined | null, targetWords: string[]): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const uniq = Array.from(
    new Set(
      targetWords
        .map((w) => String(w || '').trim())
        .filter((w) => w.length >= 2),
    ),
  ).sort((a, b) => b.length - a.length);

  if (uniq.length === 0) return escHtml(raw);
  const escaped = uniq.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(?<![a-zA-Z])(${escaped.join('|')})(?![a-zA-Z])`, 'gi');

  let out = '';
  let lastIdx = 0;
  for (const m of raw.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      out += escHtml(raw.slice(lastIdx, idx));
    }
    out += `<span data-remediation-mask="word">${escHtml(m[0])}</span>`;
    lastIdx = idx + m[0].length;
  }
  if (lastIdx < raw.length) {
    out += escHtml(raw.slice(lastIdx));
  }
  return out;
}

export function formatFilledClozeSentenceHtml(
  sentence: string,
  answer: string,
  maskWord: boolean,
  wrapBrackets = false,
): string {
  const maskAttr = maskWord ? ' data-remediation-mask="word"' : '';
  const inner = `<span class="cloze-blank-filled"${maskAttr}>${escHtml(answer)}</span>`;
  const token = wrapBrackets ? `【${inner}】` : inner;
  const parts = String(sentence || '').split(/_{3,}/);
  if (parts.length <= 1) {
    return `${escHtml(sentence)} ${token}`;
  }
  return parts.map((p) => escHtml(p)).join(token);
}

export function renderRemediationExampleBoxHtml(item: VocabItem): string {
  return `
    <div class="remediation-example-box" data-remediation="example-box">
      <div class="remediation-example-en">${formatFilledClozeSentenceHtml(item.cloze.sentence, item.cloze.answer, true)}</div>
      <div class="remediation-sentence-cn" data-remediation="sentence-cn">${escHtml(item.cloze.cn_translation)}</div>
    </div>
  `;
}

export function renderRemediationFeedbackHtml(state: RemediationState): string {
  if (state.passed && state.lastGrade) {
    return `
      <div class="rem-pass-box" data-remediation="pass-msg">
        <strong>✅ 拼写纠错通过！</strong>
        ${
          state.lastGrade.variantNote
            ? `<div class="variant-ok-badge">🌍 ${escHtml(state.lastGrade.variantNote)}</div>`
            : ''
        }
      </div>
    `;
  }

  if (state.lastGrade && !state.lastGrade.exactMatch) {
    return `
      <div class="rem-error-box" data-remediation="error-diff">
        <div class="rem-error-title">❌ 拼写还有差异，请对照红/黄提示修改后重试（开始输入将自动进入迷雾遮罩）：</div>
        <div class="lcs-diff-box">
          <span class="lcs-label">纠错对比：</span>
          <span class="lcs-segs" data-remediation-mask="word">
            ${state.lastGrade.segments
              .map((s) => `<span class="lcs-${s.status}">${escHtml(s.text)}</span>`)
              .join('')}
          </span>
        </div>
      </div>
    `;
  }

  return `<div class="rem-hint-line">💡 打字前先看一眼读音与词形；输入第 1 个字母后，答案将自动进入迷雾遮罩（禁粘贴）。</div>`;
}

export function renderRemediationSpellBoxHtml(
  state: RemediationState,
  targetHint: string,
  prefix: string,
): string {
  return `
    <div class="remediation-spell-box" data-remediation="spell-box">
      <div class="rem-header">
        <span class="rem-title">✍️ 即时拼写纠错（必须手动拼对 1 次才可继续）</span>
        <span class="rem-target-hint" data-remediation="target-hint">${escHtml(targetHint)}</span>
      </div>
      <form class="rem-form" id="${prefix}-rem-form" autocomplete="off">
        <div class="rem-input-row">
          <input
            type="text"
            id="${prefix}-rem-input"
            data-remediation="input"
            class="spell-input rem-input"
            value="${escHtml(state.lastInput)}"
            placeholder="手动输入目标英文拼写（按 Enter 验证）…"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            inputmode="latin"
            ${state.passed ? 'disabled' : ''}
          />
          <button
            type="button"
            class="btn btn-ghost rem-peek-btn"
            data-remediation="peek-btn"
            aria-pressed="${state.masked ? 'false' : 'true'}"
            ${state.passed ? 'disabled' : ''}
          >👀 看一眼</button>
          <button
            type="submit"
            class="btn btn-primary rem-submit-btn"
            data-remediation="submit-btn"
            ${state.passed ? 'disabled' : ''}
          >⚡ 验证</button>
        </div>
        <div class="rem-feedback" data-remediation="feedback">
          ${renderRemediationFeedbackHtml(state)}
        </div>
      </form>
    </div>
  `;
}

export interface BindRemediationOpts {
  root: HTMLElement;
  cardSelector: string;
  nextBtnSelector: string;
  nextReadyLabel: string;
  prefix: string;
  state: RemediationState;
  item: VocabItem;
  expectedTarget: string;
  acceptedForms: string[];
  usUkVariants: UsUkVariantsData;
  speechRate: number;
}

export function bindRemediationEvents(opts: BindRemediationOpts): void {
  const {
    root,
    cardSelector,
    nextBtnSelector,
    nextReadyLabel,
    prefix,
    state,
    item,
    expectedTarget,
    acceptedForms,
    usUkVariants,
    speechRate,
  } = opts;

  const cardEl = root.querySelector<HTMLElement>(cardSelector);
  const nextBtn = root.querySelector<HTMLButtonElement>(nextBtnSelector);
  const form = root.querySelector<HTMLFormElement>(`#${prefix}-rem-form`);
  const input = root.querySelector<HTMLInputElement>(`#${prefix}-rem-input`);
  const peekBtn = root.querySelector<HTMLButtonElement>('[data-remediation="peek-btn"]');
  const submitBtn = root.querySelector<HTMLButtonElement>('[data-remediation="submit-btn"]');
  const feedbackEl = root.querySelector<HTMLElement>('[data-remediation="feedback"]');

  const syncDom = () => {
    const shouldMask = state.active && !state.passed && state.masked;
    cardEl?.classList.toggle('is-remediation-masked', shouldMask);
    if (peekBtn) {
      peekBtn.setAttribute('aria-pressed', shouldMask ? 'false' : 'true');
      peekBtn.disabled = state.passed;
    }
    if (submitBtn) submitBtn.disabled = state.passed;
    if (input) input.disabled = state.passed;
    if (nextBtn) {
      const locked = state.active && !state.passed;
      nextBtn.disabled = locked;
      if (locked) {
        nextBtn.setAttribute('aria-disabled', 'true');
        nextBtn.textContent = '🔒 请先完成上方拼写纠错才能继续';
      } else {
        nextBtn.removeAttribute('aria-disabled');
        nextBtn.textContent = nextReadyLabel;
      }
    }
  };

  syncDom();
  if (!state.active || !form || !input) return;

  if (!state.passed) {
    input.focus();
  }

  input.addEventListener('paste', (e) => {
    e.preventDefault();
  });
  input.addEventListener('drop', (e) => {
    e.preventDefault();
  });

  input.addEventListener('input', () => {
    state.lastInput = input.value;
    if (!state.passed && input.value.length > 0 && !state.masked) {
      state.masked = true;
      syncDom();
    }
  });

  peekBtn?.addEventListener('click', () => {
    if (state.passed) return;
    state.masked = !state.masked;
    syncDom();
    input.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.passed) return;
    const raw = input.value;
    if (!raw.trim()) {
      input.focus();
      return;
    }

    const grade = gradeManualSpelling(raw, expectedTarget, acceptedForms, usUkVariants);
    state.lastInput = raw;
    state.lastGrade = grade;

    if (grade.exactMatch) {
      state.passed = true;
      state.passedAtMs = Date.now();
      state.masked = false;
      syncDom();
      if (feedbackEl) {
        feedbackEl.innerHTML = renderRemediationFeedbackHtml(state);
      }
      audioEngine.playSfx('purify');
      window.setTimeout(() => {
        void audioEngine.playWordUs(item.id, item.headword, speechRate || 1);
      }, 140);
    } else {
      state.attempts += 1;
      state.masked = false;
      syncDom();
      if (feedbackEl) {
        feedbackEl.innerHTML = renderRemediationFeedbackHtml(state);
      }
      audioEngine.playSfx('wrong');
      input.focus();
    }
  });
}

export function canAdvanceAfterRemediation(state: RemediationState | null): boolean {
  if (!state || !state.active) return true;
  if (!state.passed) return false;
  return Date.now() - state.passedAtMs >= 220;
}
