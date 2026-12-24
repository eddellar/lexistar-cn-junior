export type UiMode = 'pixel' | 'classic';
export type PixelViewId =
  | 'onboarding'
  | 'diagnostic'
  | 'hub'
  | 'battle'
  | 'review'
  | 'codex'
  | 'parent';

const UI_MODE_KEY = 'lexistar_ui_mode';
const STATIC_MODE_KEY = 'lexistar_pixel_static';

let currentUiMode: UiMode = 'pixel';
let currentStaticOverride = false;
const modeListeners = new Set<(mode: UiMode) => void>();
const staticListeners = new Set<(isStatic: boolean) => void>();

export function resolveInitialUiMode(): UiMode {
  let urlParam: string | null = null;
  try {
    urlParam = new URLSearchParams(window.location.search).get('ui');
  } catch {
    urlParam = null;
  }

  let mode: UiMode = 'pixel';
  if (urlParam === 'classic' || urlParam === 'pixel') {
    mode = urlParam;
    try {
      localStorage.setItem(UI_MODE_KEY, mode);
    } catch {
      // ignore blocked/full storage — URL param MUST still win!
    }
  } else {
    try {
      const saved = localStorage.getItem(UI_MODE_KEY);
      if (saved === 'classic' || saved === 'pixel') {
        mode = saved;
      }
    } catch {
      // ignore storage read errors
    }
  }

  try {
    currentStaticOverride = localStorage.getItem(STATIC_MODE_KEY) === '1';
  } catch {
    currentStaticOverride = false;
  }

  currentUiMode = mode;
  document.documentElement.dataset.ui = mode;
  document.documentElement.dataset.pixelStatic = currentStaticOverride ? '1' : '0';
  return mode;
}

export function getUiMode(): UiMode {
  return currentUiMode;
}

export function isPixelMode(): boolean {
  return currentUiMode === 'pixel';
}

export function setUiMode(mode: UiMode): void {
  if (currentUiMode === mode) return;
  currentUiMode = mode;
  document.documentElement.dataset.ui = mode;
  try {
    localStorage.setItem(UI_MODE_KEY, mode);
  } catch {
    // ignore storage errors independently of History URL sync
  }
  try {
    const url = new URL(window.location.href);
    if (mode === 'classic') url.searchParams.set('ui', 'classic');
    else url.searchParams.delete('ui');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors in restricted contexts
  }
  for (const fn of modeListeners) fn(mode);
}

export function onUiModeChange(fn: (mode: UiMode) => void): () => void {
  modeListeners.add(fn);
  return () => modeListeners.delete(fn);
}

export function isPixelStaticOverride(): boolean {
  return currentStaticOverride;
}

export function setPixelStaticOverride(val: boolean): void {
  if (currentStaticOverride === val) return;
  currentStaticOverride = val;
  document.documentElement.dataset.pixelStatic = val ? '1' : '0';
  try {
    localStorage.setItem(STATIC_MODE_KEY, val ? '1' : '0');
  } catch {
    // ignore
  }
  for (const fn of staticListeners) fn(val);
}

export function onPixelStaticChange(fn: (isStatic: boolean) => void): () => void {
  staticListeners.add(fn);
  return () => staticListeners.delete(fn);
}

export function setPixelView(view: PixelViewId): void {
  document.documentElement.dataset.pixelView = view;
}
