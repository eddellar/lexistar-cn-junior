/**
 * Character-Level LCS Spelling Grader with China Zhongkao Dual US/UK Compatibility
 * for 《词灵星穹：精灵进化远征》 (LexiStar CN Junior).
 */
import type {
  ManualSpellingGrade,
  SpellingDiffSegment,
  SpellingDiffStatus,
  UsUkVariantsData,
} from '../types';

export function normalizeSpellInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ');
}

interface RawEditOp {
  type: 'match' | 'extra' | 'missing';
  char: string;
}

function pushMergedSegment(
  out: SpellingDiffSegment[],
  text: string,
  status: SpellingDiffStatus,
): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.status === status) {
    last.text += text;
  } else {
    out.push({ text, status });
  }
}

export function computeSpellingDiff(
  enteredRaw: string,
  expectedRaw: string,
): SpellingDiffSegment[] {
  const a = normalizeSpellInput(enteredRaw);
  const b = normalizeSpellInput(expectedRaw);

  if (b.length === 0) return a.length > 0 ? [{ text: a, status: 'extra' }] : [];
  if (a.length === 0) return [{ text: b, status: 'missing' }];
  if (a === b) return [{ text: b, status: 'match' }];

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = 1; i <= m; i += 1) {
    const chA = a[i - 1];
    for (let j = 1; j <= n; j += 1) {
      if (chA === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
      }
    }
  }

  const rawOps: RawEditOp[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      rawOps.push({ type: 'match', char: b[j - 1] });
      i -= 1;
      j -= 1;
    } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
      rawOps.push({ type: 'extra', char: a[i - 1] });
      i -= 1;
    } else {
      rawOps.push({ type: 'missing', char: b[j - 1] });
      j -= 1;
    }
  }
  rawOps.reverse();

  const segments: SpellingDiffSegment[] = [];
  let idx = 0;
  while (idx < rawOps.length) {
    const op = rawOps[idx];
    if (op.type === 'match') {
      pushMergedSegment(segments, op.char, 'match');
      idx += 1;
      continue;
    }

    const extras: string[] = [];
    const missings: string[] = [];
    while (idx < rawOps.length && rawOps[idx].type !== 'match') {
      if (rawOps[idx].type === 'extra') extras.push(rawOps[idx].char);
      else missings.push(rawOps[idx].char);
      idx += 1;
    }

    const pairedCount = Math.min(extras.length, missings.length);
    for (let k = 0; k < pairedCount; k += 1) {
      pushMergedSegment(segments, extras[k], 'wrong');
    }
    for (let k = pairedCount; k < missings.length; k += 1) {
      pushMergedSegment(segments, missings[k], 'missing');
    }
    for (let k = pairedCount; k < extras.length; k += 1) {
      pushMergedSegment(segments, extras[k], 'extra');
    }
  }

  return segments;
}

export function countRevealableLetters(headword: string): number {
  let count = 0;
  for (const ch of headword.trim()) {
    if (/[a-zA-Z0-9]/.test(ch)) count += 1;
  }
  return count;
}

export function buildProgressiveSpellingMask(headword: string, revealCount: number): string {
  const safeReveal = Math.max(0, Math.floor(revealCount));
  let revealedSoFar = 0;
  return headword
    .trim()
    .split(/\s+/)
    .map((word) =>
      Array.from(word)
        .map((ch) => {
          if (!/[a-zA-Z0-9]/.test(ch)) return ch;
          if (revealedSoFar < safeReveal) {
            revealedSoFar += 1;
            return ch;
          }
          return '_';
        })
        .join(' '),
    )
    .join('   ');
}

function swapUsUkWord(word: string, variants: UsUkVariantsData): { alt: string; kind: 'uk' | 'us' } | null {
  const low = normalizeSpellInput(word);
  if (variants.usToUk[low]) return { alt: variants.usToUk[low], kind: 'uk' };
  if (variants.ukToUs[low]) return { alt: variants.ukToUs[low], kind: 'us' };

  // Handle common inflections (e.g. color -> colors/colours, organize -> organized/organised)
  for (const [us, uk] of Object.entries(variants.usToUk)) {
    if (low.startsWith(us) && low.length <= us.length + 3) {
      const tail = low.slice(us.length);
      if (['s', 'es', 'd', 'ed', 'ing'].includes(tail)) return { alt: uk + tail, kind: 'uk' };
    }
    if (low.startsWith(uk) && low.length <= uk.length + 3) {
      const tail = low.slice(uk.length);
      if (['s', 'es', 'd', 'ed', 'ing'].includes(tail)) return { alt: us + tail, kind: 'us' };
    }
  }
  return null;
}

/**
 * Grades a manual spelling attempt.
 * China Zhongkao rule: BOTH American and British legal spellings are accepted as CORRECT,
 * while displaying a gentle friendly badge noting the counterpart spelling.
 */
export function gradeManualSpelling(
  enteredRaw: string,
  expectedRaw: string,
  acceptedForms: string[],
  variants: UsUkVariantsData,
): ManualSpellingGrade {
  const entered = normalizeSpellInput(enteredRaw);
  const expected = normalizeSpellInput(expectedRaw);
  const acceptedSet = new Set(acceptedForms.map(normalizeSpellInput));
  acceptedSet.add(expected);

  // Expand accepted set with US/UK variants of every expected token
  const variantMatchMap = new Map<string, { kind: 'us' | 'uk'; note: string }>();
  for (const acc of Array.from(acceptedSet)) {
    const swapped = swapUsUkWord(acc, variants);
    if (swapped) {
      const note =
        swapped.kind === 'uk'
          ? `英式拼写 "${swapped.alt}" 与美式 "${acc}" 在国内中考均判正确！`
          : `美式拼写 "${swapped.alt}" 与英式 "${acc}" 在国内中考均判正确！`;
      variantMatchMap.set(swapped.alt, { kind: swapped.kind, note });
      acceptedSet.add(swapped.alt);
    }
  }

  if (entered === expected) {
    const alt = swapUsUkWord(expected, variants);
    return {
      exactMatch: true,
      variantMatched: null,
      variantNote: alt ? `提示：英/美变体 ${alt.alt} 同样正确` : null,
      entered,
      expected: expectedRaw.trim(),
      segments: [{ text: expectedRaw.trim(), status: 'match' }],
      accuracyRatio: 1,
    };
  }

  if (acceptedSet.has(entered)) {
    const vm = variantMatchMap.get(entered);
    return {
      exactMatch: true,
      variantMatched: vm?.kind ?? null,
      variantNote: vm?.note ?? null,
      entered,
      expected: expectedRaw.trim(),
      segments: [{ text: entered, status: 'match' }],
      accuracyRatio: 1,
    };
  }

  const segments = computeSpellingDiff(entered, expected);
  const matchChars = segments
    .filter((s) => s.status === 'match')
    .reduce((acc, s) => acc + s.text.length, 0);
  const denom = Math.max(expected.length, entered.length, 1);

  return {
    exactMatch: false,
    variantMatched: null,
    variantNote: null,
    entered,
    expected: expectedRaw.trim(),
    segments,
    accuracyRatio: Number((matchChars / denom).toFixed(2)),
  };
}
