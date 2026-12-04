import { selectDistractorItems, shuffleWithSeed } from '../engine/distractor';
import type {
  BattlePrompt,
  GameDataBundle,
  MasteryStage,
  PromptChoice,
  PromptFormat,
  VocabItem,
  WordFormPromptMeta,
} from '../types';

function makeSeed(str: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function splitSyllablesForBlocks(item: VocabItem): string[] | null {
  if (item.item_type === 'phrase') return null;
  const rawParts = item.syllables
    .split(/[·\-.\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (rawParts.length >= 2 && rawParts.join('').toLowerCase() === item.headword.toLowerCase()) {
    return rawParts;
  }
  // Clean 2-3 chunk fallback for spelling blocks on >=5-letter words
  const hw = item.headword;
  if (hw.length >= 5 && /^[a-zA-Z]+$/.test(hw)) {
    const mid = Math.ceil(hw.length / 2);
    if (hw.length >= 8) {
      const a = Math.floor(hw.length / 3);
      const b = Math.floor((hw.length * 2) / 3);
      return [hw.slice(0, a), hw.slice(a, b), hw.slice(b)];
    }
    return [hw.slice(0, mid), hw.slice(mid)];
  }
  return null;
}

function pickWordFormTarget(item: VocabItem, salt: number): WordFormPromptMeta | null {
  const wf = item.word_forms;
  if (!wf) return null;
  const options: WordFormPromptMeta[] = [];
  if (wf.past && wf.past.toLowerCase() !== item.headword.toLowerCase()) {
    options.push({ baseWord: item.headword, targetLabel: '动词过去式', expectedForm: wf.past });
  }
  if (wf.pp && wf.pp.toLowerCase() !== item.headword.toLowerCase()) {
    options.push({ baseWord: item.headword, targetLabel: '动词过去分词', expectedForm: wf.pp });
  }
  if (wf.plural && wf.plural.toLowerCase() !== item.headword.toLowerCase()) {
    options.push({ baseWord: item.headword, targetLabel: '名词复数形式', expectedForm: wf.plural });
  }
  if (wf.comparative) {
    options.push({
      baseWord: item.headword,
      targetLabel: '形容词/副词比较级',
      expectedForm: wf.comparative,
    });
  }
  if (wf.superlative) {
    options.push({
      baseWord: item.headword,
      targetLabel: '形容词/副词最高级',
      expectedForm: wf.superlative,
    });
  }
  if (wf.derivatives && wf.derivatives.length > 0) {
    for (const d of wf.derivatives) {
      const m = /^([a-zA-Z-]+)\s*\(([^)]+)\)/.exec(d.trim());
      if (m && m[1].toLowerCase() !== item.headword.toLowerCase()) {
        const posLabel =
          m[2].includes('adj')
            ? '派生形容词'
            : m[2].includes('adv')
              ? '派生副词'
              : m[2].includes('n')
                ? '派生名词'
                : m[2].includes('v')
                  ? '派生动词'
                  : '派生词形';
        options.push({ baseWord: item.headword, targetLabel: posLabel, expectedForm: m[1] });
      }
    }
  }
  if (options.length === 0) return null;
  return options[salt % options.length];
}

function buildWrongFormDistractors(meta: WordFormPromptMeta): string[] {
  const base = meta.baseWord.toLowerCase();
  const target = meta.expectedForm.toLowerCase();
  const cands = new Set<string>();
  const add = (w: string) => {
    const clean = w.trim().toLowerCase();
    if (clean && clean !== target) cands.add(clean);
  };
  if (meta.targetLabel.includes('过去')) {
    add(`${base}ed`);
    add(`${base}d`);
    add(`${base}ing`);
    add(`${base}en`);
    add(`${base}s`);
  } else if (meta.targetLabel.includes('复数')) {
    add(`${base}s`);
    add(`${base}es`);
    add(base.endsWith('y') ? `${base.slice(0, -1)}ys` : `${base}ies`);
    add(base);
  } else if (meta.targetLabel.includes('比较级')) {
    add(`${base}er`);
    add(`more ${base}`);
    add(`${base}est`);
    add(base);
  } else if (meta.targetLabel.includes('最高级')) {
    add(`${base}est`);
    add(`most ${base}`);
    add(`${base}er`);
    add(base);
  } else {
    add(base);
    add(`${base}ly`);
    add(`${base}ful`);
    add(`${base}ment`);
    add(`${base}tion`);
    add(`${base}ness`);
  }
  return Array.from(cands).slice(0, 3);
}

/**
 * Chooses the ideal staged prompt format based on card mastery stage (1/2/3),
 * item richness (word_forms / confusables / syllables), and Boss wave flag.
 */
export function choosePromptFormat(
  item: VocabItem,
  stage: MasteryStage,
  isBossWave: boolean,
  salt: number,
  forcedFormat?: PromptFormat,
): PromptFormat {
  if (forcedFormat) {
    if (forcedFormat === 'word_form_forge' && !pickWordFormTarget(item, salt)) {
      return 'cloze_choice';
    }
    if (forcedFormat === 'syllable_spell' && !splitSyllablesForBlocks(item)) {
      return 'full_spelling';
    }
    if (forcedFormat === 'confusable_duel' && item.confusables.length === 0) {
      return 'cloze_choice';
    }
    return forcedFormat;
  }

  // Stage 1: Fast recognition (auditory + contextual reading)
  if (stage === 1 && !isBossWave) {
    return salt % 2 === 0 ? 'audio_to_cn' : 'en_to_cn_context';
  }

  // Stage 2: Zhongkao consolidation (context cloze + word forms + syllable blocks)
  if (stage === 2 && !isBossWave) {
    const hasWf = Boolean(pickWordFormTarget(item, salt));
    const hasSyl = Boolean(splitSyllablesForBlocks(item));
    const roll = salt % 3;
    if (roll === 0) return 'cloze_choice';
    if (roll === 1 && hasWf) return 'word_form_forge';
    if (roll === 2 && hasSyl) return 'syllable_spell';
    return 'cloze_choice';
  }

  // Stage 3 or Boss wave: Zhongkao exam mastery (first-letter cloze, full spelling, confusable duel, word form)
  const isPhrase = item.item_type === 'phrase';
  if (isPhrase) {
    return salt % 2 === 0 ? 'cloze_choice' : 'full_spelling';
  }
  const hasConf = item.confusables.length > 0;
  const roll = salt % 4;
  if (roll === 0) return 'first_letter_cloze';
  if (roll === 1) return 'full_spelling';
  if (roll === 2 && hasConf) return 'confusable_duel';
  if (pickWordFormTarget(item, salt)) return 'word_form_forge';
  return 'first_letter_cloze';
}

export function buildBattlePrompt(
  item: VocabItem,
  bundle: GameDataBundle,
  stage: MasteryStage,
  isBossWave: boolean,
  isRequeueMist: boolean,
  salt: number,
  forcedFormat?: PromptFormat,
): BattlePrompt {
  const format = choosePromptFormat(item, stage, isBossWave, salt, forcedFormat);
  const seed = makeSeed(`${item.id}:${format}`, salt);
  const distractors = selectDistractorItems(item, bundle, 3, salt);

  const baseAccepted = Array.from(
    new Set([item.headword, item.cloze.answer, ...(item.cloze.accepted_forms || [])]),
  );

  if (format === 'audio_to_cn') {
    const choices: PromptChoice[] = shuffleWithSeed(
      [
        { id: item.id, label: item.cn_gloss, sublabel: item.pos, isCorrect: true },
        ...distractors.map((d) => ({
          id: d.id,
          label: d.cn_gloss,
          sublabel: d.pos,
          isCorrect: false,
        })),
      ],
      seed,
    );
    return {
      id: `${item.id}-p-${salt}`,
      wordId: item.id,
      item,
      format,
      stage,
      isBossWave,
      isRequeueMist,
      promptHeading: '🎧 听音识词 · 一阶初识',
      stem: item.headword,
      stemHint: `${item.us_ipa}  ·  ${item.syllables}`,
      choices,
      correctAnswer: item.cn_gloss,
      acceptedAnswers: [item.cn_gloss],
    };
  }

  if (format === 'en_to_cn_context') {
    const choices: PromptChoice[] = shuffleWithSeed(
      [
        { id: item.id, label: item.cn_gloss, sublabel: item.pos, isCorrect: true },
        ...distractors.map((d) => ({
          id: d.id,
          label: d.cn_gloss,
          sublabel: d.pos,
          isCorrect: false,
        })),
      ],
      seed,
    );
    const fullExample = item.cloze.sentence.replace('_____', `【${item.cloze.answer}】`);
    return {
      id: `${item.id}-p-${salt}`,
      wordId: item.id,
      item,
      format,
      stage,
      isBossWave,
      isRequeueMist,
      promptHeading: '📖 语境认读 · 一阶初识',
      stem: item.headword,
      stemHint: `${item.us_ipa}  ·  ${item.syllables}`,
      sentence: fullExample,
      choices,
      correctAnswer: item.cn_gloss,
      acceptedAnswers: [item.cn_gloss],
    };
  }

  if (format === 'cloze_choice') {
    const choices: PromptChoice[] = shuffleWithSeed(
      [
        { id: item.id, label: item.cloze.answer, isCorrect: true },
        ...distractors.map((d) => ({
          id: d.id,
          label: d.headword,
          isCorrect: false,
        })),
      ],
      seed,
    );
    return {
      id: `${item.id}-p-${salt}`,
      wordId: item.id,
      item,
      format,
      stage,
      isBossWave,
      isRequeueMist,
      promptHeading: item.item_type === 'phrase' ? '🧩 中考必考短语填空' : '📝 中考语境完形 · 二阶巩固',
      stem: '选出最恰当的词/短语补全句子：',
      sentence: item.cloze.sentence,
      sentenceCn: item.cloze.cn_translation,
      choices,
      correctAnswer: item.cloze.answer,
      acceptedAnswers: item.cloze.accepted_forms,
    };
  }

  if (format === 'word_form_forge') {
    const meta = pickWordFormTarget(item, salt);
    if (meta) {
      const wrongForms = buildWrongFormDistractors(meta);
      const choices: PromptChoice[] = shuffleWithSeed(
        [
          { id: 'wf-ok', label: meta.expectedForm, isCorrect: true },
          ...wrongForms.map((w, idx) => ({ id: `wf-no-${idx}`, label: w, isCorrect: false })),
        ],
        seed,
      );
      return {
        id: `${item.id}-p-${salt}`,
        wordId: item.id,
        item,
        format,
        stage,
        isBossWave,
        isRequeueMist,
        promptHeading: '⚒️ 中考词形变化工坊',
        stem: `写出 "${meta.baseWord}" (${item.cn_gloss}) 的【${meta.targetLabel}】`,
        stemHint: `词性：${item.pos}  ·  提示：注意拼写规则与不规则变化`,
        choices,
        wordFormMeta: meta,
        correctAnswer: meta.expectedForm,
        acceptedAnswers: [meta.expectedForm],
      };
    }
  }

  if (format === 'syllable_spell') {
    const blocks = splitSyllablesForBlocks(item);
    if (blocks) {
      return {
        id: `${item.id}-p-${salt}`,
        wordId: item.id,
        item,
        format,
        stage,
        isBossWave,
        isRequeueMist,
        promptHeading: '🔤 音节拼块 · 自然拼读拼写',
        stem: item.cn_gloss,
        stemHint: `${item.pos}  ·  ${item.us_ipa}（按正确顺序点选音节拼出单词）`,
        syllableBlocks: shuffleWithSeed(blocks, seed),
        correctAnswer: item.headword,
        acceptedAnswers: baseAccepted,
      };
    }
  }

  if (format === 'confusable_duel') {
    const confList = item.confusables.slice(0, 2);
    const extraDistractors = distractors.slice(0, Math.max(1, 3 - confList.length));
    const choices: PromptChoice[] = shuffleWithSeed(
      [
        { id: item.id, label: item.cloze.answer, isCorrect: true },
        ...confList.map((c, idx) => ({
          id: `conf-${idx}`,
          label: c.word,
          isCorrect: false,
          trapNote: `${c.word}（${c.cn}）：${c.diff_note}`,
        })),
        ...extraDistractors.map((d) => ({
          id: d.id,
          label: d.headword,
          isCorrect: false,
        })),
      ],
      seed,
    );
    return {
      id: `${item.id}-p-${salt}`,
      wordId: item.id,
      item,
      format,
      stage,
      isBossWave,
      isRequeueMist,
      promptHeading: '⚔️ 中考易混词对决 · 三阶精炼',
      stem: '看清句意与搭配陷阱，选出正确词项：',
      sentence: item.cloze.sentence,
      sentenceCn: item.cloze.cn_translation,
      choices,
      correctAnswer: item.cloze.answer,
      acceptedAnswers: item.cloze.accepted_forms,
    };
  }

  if (format === 'first_letter_cloze') {
    const ans = item.cloze.answer.trim();
    const first = ans[0] || item.headword[0];
    const maskedSentence = item.cloze.sentence.replace('_____', `${first}_____`);
    return {
      id: `${item.id}-p-${salt}`,
      wordId: item.id,
      item,
      format,
      stage,
      isBossWave,
      isRequeueMist,
      promptHeading: '🎯 中考首字母填空 · 考场实战',
      stem: `根据句意与首字母 "${first}" 拼出完整单词（注意词形变化）：`,
      stemHint: `词义提示：${item.cn_gloss}`,
      sentence: maskedSentence,
      sentenceCn: item.cloze.cn_translation,
      firstLetterHint: first,
      correctAnswer: ans,
      acceptedAnswers: item.cloze.accepted_forms,
    };
  }

  // Default: full_spelling (100% blank manual spelling dictation)
  return {
    id: `${item.id}-p-${salt}`,
    wordId: item.id,
    item,
    format: 'full_spelling',
    stage,
    isBossWave,
    isRequeueMist,
    promptHeading: '✍️ 全手动空白拼写 · 四会验收',
    stem: item.cn_gloss,
    stemHint: `${item.pos}  ·  ${item.us_ipa}（可点击播音或“提示 +1 字母”）`,
    sentence: item.cloze.sentence,
    sentenceCn: item.cloze.cn_translation,
    correctAnswer: item.headword,
    acceptedAnswers: baseAccepted,
  };
}
