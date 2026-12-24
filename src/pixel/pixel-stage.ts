/**
 * Persistent non-invasive Pixel Sanctuary Stage (#pixel-stage) for LexiStar CN Junior.
 *
 * Strictly obeys the 5 Pixel Craft Iron Laws:
 *  - Mounted outside #app so innerHTML view switches never destroy/flash the canvas.
 *  - Zero pixel WebP network requests in `?ui=classic` mode (full teardown on pixel -> classic).
 *  - Read-only SaveData mapping for Mode C unlockable island props (0 schema mutations).
 *  - Hard-edged NW->SE directional #241d22 Multiply pixel shadows (zero blurry ovals).
 *  - `prefers-reduced-motion: reduce` & manual static power-save mode render 1 crisp frame & halt rAF.
 *  - Auto-pauses rAF in Battle / Review / Diagnostic / Codex / Parent for zero study distraction.
 */
import type { EvolutionStage, SaveData, StarterId } from '../types';
import {
  getUiMode,
  isPixelStaticOverride,
  onPixelStaticChange,
  onUiModeChange,
  type PixelViewId,
} from './pixel-mode';

export interface PixelPropAnchor {
  propId: string;
  x: number;
  y: number;
  rxScale: number;
}

export interface PixelPropDef {
  id: string;
  file: string;
  label: string;
  unlockHint: string;
  anchors: PixelPropAnchor[];
}

export interface PixelSpiritEntry {
  file: string;
  frames: number;
  cellW: number;
  cellH: number;
  frameMs: number;
  isFloating?: boolean;
  stillFrame: number;
}

export interface PixelManifest {
  version: number;
  logicalWidth: number;
  logicalHeight: number;
  baseScene: string;
  daisAnchor: [number, number];
  props: PixelPropDef[];
  spirits: Record<string, PixelSpiritEntry>;
}

export interface ModeCUnlockStatus {
  id: string;
  label: string;
  unlockHint: string;
  unlocked: boolean;
}

const MANIFEST_URL = './assets/pixel/pixel-manifest_v1.json';
const MAX_IMAGE_RETRIES = 2;

function computeUnlockedProps(save: SaveData | null): Record<string, boolean> {
  if (!save) {
    return {
      prop_tree_starlight: false,
      prop_lantern_nw: false,
      prop_bookshelf_cabin: false,
      prop_spring_flowers: false,
      prop_telescope_e: false,
      prop_astral_halo: false,
    };
  }
  const learnedCount = Object.values(save.cards || {}).filter((c) => c.status !== 'new').length;
  const totalBattles = Object.values(save.gyms || {}).reduce(
    (sum, g) => sum + (g.battlesCleared || 0),
    0,
  );
  const realm1BossCleared = Boolean(
    save.gyms?.['gym-01']?.bossCleared && save.gyms?.['gym-02']?.bossCleared,
  );
  const finalBossCleared = Boolean(save.gyms?.['gym-12']?.bossCleared);
  const maxStage = Math.max(
    1,
    ...Object.values(save.companion?.starterStage || { pyrofox: 1 }),
  );
  const mistPurified = save.companion?.mistPurifiedTotal || 0;

  return {
    prop_tree_starlight: learnedCount >= 50 || totalBattles >= 1,
    prop_lantern_nw: realm1BossCleared || learnedCount >= 120,
    prop_bookshelf_cabin: maxStage >= 2,
    prop_spring_flowers: mistPurified >= 10,
    prop_telescope_e: maxStage >= 3,
    prop_astral_halo: finalBossCleared || maxStage >= 4,
  };
}

class PixelStageEngine {
  private stageEl: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private manifest: PixelManifest | null = null;
  private manifestPromise: Promise<PixelManifest | null> | null = null;
  private images = new Map<string, HTMLImageElement>();
  private loadingUrls = new Set<string>();
  private failedImages = new Map<string, { attempts: number; nextRetryAt: number }>();
  private manifestReadyListeners = new Set<() => void>();
  private currentSave: SaveData | null = null;
  private currentView: PixelViewId = 'hub';
  private rafId: number | null = null;
  private lastTickMs = 0;
  private animElapsedMs = 0;
  private reducedMotionQuery: MediaQueryList | null = null;
  private reducedMotionHandler: (() => void) | null = null;
  private initialized = false;
  private unmounted = true;

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.stageEl = document.getElementById('pixel-stage');
    this.canvas = document.getElementById('pixel-scene-canvas') as HTMLCanvasElement | null;
    if (this.canvas) {
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      if (this.ctx) this.ctx.imageSmoothingEnabled = false;
    }

    onUiModeChange((mode) => {
      if (mode === 'pixel') this.mount();
      else this.unmount();
    });
    onPixelStaticChange(() => {
      if (getUiMode() === 'pixel') {
        this.syncLoopState();
        this.drawFrame(true);
      }
    });

    if (getUiMode() === 'pixel') {
      this.mount();
    } else {
      this.unmount();
    }
  }

  public mount(): void {
    if (!this.stageEl || !this.canvas) return;
    this.unmounted = false;
    this.stageEl.hidden = false;
    this.stageEl.style.display = '';

    if (!this.reducedMotionQuery && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotionHandler = () => {
        this.syncLoopState();
        this.drawFrame(true);
      };
      this.reducedMotionQuery.addEventListener?.('change', this.reducedMotionHandler);
    }

    void this.ensureManifestLoaded().then((loaded) => {
      if (this.unmounted || getUiMode() !== 'pixel') return;
      if (!loaded) {
        this.stopLoop();
        return;
      }
      this.preloadActiveAssets();
      this.drawFrame(true);
      this.syncLoopState();
      for (const fn of this.manifestReadyListeners) fn();
    });
  }

  public onManifestReady(fn: () => void): () => void {
    this.manifestReadyListeners.add(fn);
    return () => this.manifestReadyListeners.delete(fn);
  }

  public unmount(): void {
    this.unmounted = true;
    this.stopLoop();
    if (this.reducedMotionQuery && this.reducedMotionHandler) {
      this.reducedMotionQuery.removeEventListener?.('change', this.reducedMotionHandler);
    }
    this.reducedMotionQuery = null;
    this.reducedMotionHandler = null;
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    this.images.clear();
    this.loadingUrls.clear();
    this.failedImages.clear();
    if (!this.manifest) {
      this.manifestPromise = null;
    }
    if (this.stageEl) {
      this.stageEl.hidden = true;
      this.stageEl.style.display = 'none';
    }
    document.documentElement.dataset.pixelAnimating = '0';
  }

  public updateState(save: SaveData | null, view: PixelViewId): void {
    this.currentSave = save;
    this.currentView = view;
    document.documentElement.dataset.pixelView = view;
    if (getUiMode() !== 'pixel' || this.unmounted) return;
    this.preloadActiveAssets();
    this.drawFrame(true);
    this.syncLoopState();
  }

  public getUnlockSummary(save: SaveData | null): ModeCUnlockStatus[] {
    const flags = computeUnlockedProps(save);
    const defs: Array<{ id: string; label: string; unlockHint: string }> =
      this.manifest?.props || [
        { id: 'prop_tree_starlight', label: '星光青翠树', unlockHint: '已学≥50词或首胜' },
        { id: 'prop_lantern_nw', label: '星火石灯笼', unlockHint: '通关星域一或≥120词' },
        { id: 'prop_bookshelf_cabin', label: '词灵藏书亭', unlockHint: '词灵进化至 Lv.2' },
        { id: 'prop_spring_flowers', label: '净露星辉花', unlockHint: '净化≥10个迷雾词' },
        { id: 'prop_telescope_e', label: '星穹望远镜', unlockHint: '词灵进化至 Lv.3' },
        { id: 'prop_astral_halo', label: '苍穹星辉环', unlockHint: '通关终极殿或 Lv.4' },
      ];
    return defs.map((d) => ({
      id: d.id,
      label: d.label,
      unlockHint: d.unlockHint,
      unlocked: Boolean(flags[d.id]),
    }));
  }

  public getSpiritStaticUrl(starter: StarterId, stage: EvolutionStage): string | null {
    if (getUiMode() !== 'pixel') return null;
    const key = `${starter}_${stage}`;
    const entry = this.manifest?.spirits?.[key];
    if (entry) return `./assets/pixel/${entry.file}`;
    // Deterministic fallback matching versioned v1 filenames before manifest resolves
    return `./assets/pixel/${starter}_lv${stage}_v1.webp`;
  }

  public getSpiritMeta(starter: StarterId, stage: EvolutionStage): PixelSpiritEntry | null {
    const key = `${starter}_${stage}`;
    return this.manifest?.spirits?.[key] || null;
  }

  private isReducedMotion(): boolean {
    return Boolean(this.reducedMotionQuery?.matches || isPixelStaticOverride());
  }

  private shouldAnimate(): boolean {
    if (this.unmounted || getUiMode() !== 'pixel') return false;
    if (!this.manifest) return false;
    if (this.isReducedMotion()) return false;
    // Zero-distraction guardrail: animate ONLY on Hub and Onboarding views!
    return this.currentView === 'hub' || this.currentView === 'onboarding';
  }

  private syncLoopState(): void {
    if (this.shouldAnimate()) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    document.documentElement.dataset.pixelAnimating = '1';
    this.lastTickMs = performance.now();
    const tick = (now: number) => {
      if (!this.shouldAnimate()) {
        this.rafId = null;
        document.documentElement.dataset.pixelAnimating = '0';
        return;
      }
      const dt = Math.min(100, Math.max(0, now - this.lastTickMs));
      this.lastTickMs = now;
      this.animElapsedMs += dt;
      this.drawFrame(false);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    document.documentElement.dataset.pixelAnimating = '0';
  }

  private async ensureManifestLoaded(): Promise<PixelManifest | null> {
    if (this.manifest) return this.manifest;
    if (this.manifestPromise) return this.manifestPromise;
    this.manifestPromise = fetch(MANIFEST_URL)
      .then((res) => (res.ok ? (res.json() as Promise<PixelManifest>) : null))
      .then((data) => {
        if (data && typeof data.baseScene === 'string' && data.spirits && Array.isArray(data.props)) {
          this.manifest = data;
          return this.manifest;
        }
        this.manifestPromise = null;
        return null;
      })
      .catch(() => {
        this.manifestPromise = null;
        return null;
      });
    return this.manifestPromise;
  }

  private loadImage(relFile: string): HTMLImageElement | null {
    const url = `./assets/pixel/${relFile}`;
    const cached = this.images.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) return cached;
    const fail = this.failedImages.get(url);
    if (fail && (fail.attempts >= MAX_IMAGE_RETRIES || Date.now() < fail.nextRetryAt)) {
      return null;
    }
    if (!this.loadingUrls.has(url) && !this.unmounted && getUiMode() === 'pixel') {
      this.loadingUrls.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.loadingUrls.delete(url);
        this.failedImages.delete(url);
        if (!this.unmounted && getUiMode() === 'pixel') {
          this.images.set(url, img);
          this.drawFrame(true);
        }
      };
      img.onerror = () => {
        this.loadingUrls.delete(url);
        const prev = this.failedImages.get(url)?.attempts || 0;
        const attempts = prev + 1;
        this.failedImages.set(url, {
          attempts,
          nextRetryAt: Date.now() + attempts * 2500,
        });
      };
      img.src = url;
    }
    return null;
  }

  private preloadActiveAssets(): void {
    if (!this.manifest) return;
    this.loadImage(this.manifest.baseScene);
    const unlocked = computeUnlockedProps(this.currentSave);
    for (const prop of this.manifest.props) {
      if (unlocked[prop.id]) {
        this.loadImage(prop.file);
      }
    }
    const starter: StarterId = this.currentSave?.companion?.activeStarter || 'pyrofox';
    const stage: EvolutionStage = this.currentSave?.companion?.starterStage?.[starter] || 1;
    const sp = this.manifest.spirits[`${starter}_${stage}`];
    if (sp) this.loadImage(sp.file);
  }

  private drawHardMultiplyShadow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alpha: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgba(36, 29, 34, ${alpha})`;
    // Stepped crisp pixel rectangle-ellipse approximation (zero anti-aliased feather!)
    const iRx = Math.max(3, Math.round(rx));
    const iRy = Math.max(2, Math.round(ry));
    const iCx = Math.round(cx);
    const iCy = Math.round(cy);
    for (let dy = -iRy; dy <= iRy; dy += 1) {
      const span = Math.round(iRx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (iRy * iRy + 0.25))));
      if (span > 0) {
        ctx.fillRect(iCx - span, iCy + dy, span * 2, 1);
      }
    }
    ctx.restore();
  }

  private drawFrame(forceStaticFrame: boolean): void {
    if (!this.ctx || !this.canvas || !this.manifest) return;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    const baseImg = this.loadImage(this.manifest.baseScene);
    if (!baseImg) {
      ctx.fillStyle = '#9cd0e8';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      return;
    }

    ctx.drawImage(baseImg, 0, 0, 640, 360);

    // Collect Y-sorted renderables: unlocked Mode C props + active spirit on Astral Dais
    const unlocked = computeUnlockedProps(this.currentSave);
    type DrawItem = { y: number; draw: () => void };
    const queue: DrawItem[] = [];

    for (const prop of this.manifest.props) {
      if (!unlocked[prop.id]) continue;
      const img = this.loadImage(prop.file);
      if (!img) continue;
      for (const anchor of prop.anchors) {
        queue.push({
          y: anchor.y,
          draw: () => {
            const pw = img.naturalWidth;
            const ph = img.naturalHeight;
            const px = Math.round(anchor.x - pw * 0.5);
            const py = Math.round(anchor.y - ph + 2);
            const rx = Math.max(5, pw * 0.34 * anchor.rxScale);
            this.drawHardMultiplyShadow(ctx, anchor.x + 3, anchor.y + 1, rx, rx * 0.42, 0.3);
            ctx.drawImage(img, px, py);
          },
        });
      }
    }

    const starter: StarterId = this.currentSave?.companion?.activeStarter || 'pyrofox';
    const stage: EvolutionStage = this.currentSave?.companion?.starterStage?.[starter] || 1;
    const spMeta = this.manifest.spirits[`${starter}_${stage}`];
    if (spMeta) {
      const spImg = this.loadImage(spMeta.file);
      if (spImg) {
        const [daisX, daisY] = this.manifest.daisAnchor;
        const animate = !forceStaticFrame && this.shouldAnimate();
        const frameIdx = animate
          ? Math.floor(this.animElapsedMs / Math.max(80, spMeta.frameMs)) % spMeta.frames
          : spMeta.stillFrame;
        // Subtle 1px gentle floating bob for floating whale spirits (zero bob when reduced-motion)
        const floatDy =
          animate && spMeta.isFloating
            ? Math.round(Math.sin(this.animElapsedMs * 0.004) * 1.5)
            : 0;

        queue.push({
          y: daisY,
          draw: () => {
            // Hard-edged NW->SE directional Multiply contact shadow (zero blurry feather!)
            this.drawHardMultiplyShadow(ctx, daisX + 2, daisY + 1, 9, 3.5, 0.36);
            // Tight paw-contact anchor line directly beneath feet
            if (!spMeta.isFloating) {
              ctx.save();
              ctx.globalCompositeOperation = 'multiply';
              ctx.fillStyle = 'rgba(36, 29, 34, 0.44)';
              ctx.fillRect(daisX - 6, daisY, 12, 1);
              ctx.restore();
            }
            const sx = frameIdx * spMeta.cellW;
            const dx = Math.round(daisX - spMeta.cellW * 0.5);
            const dy = Math.round(daisY - 51 + floatDy);
            ctx.drawImage(
              spImg,
              sx,
              0,
              spMeta.cellW,
              spMeta.cellH,
              dx,
              dy,
              spMeta.cellW,
              spMeta.cellH,
            );
          },
        });
      }
    }

    queue.sort((a, b) => a.y - b.y);
    for (const item of queue) item.draw();
  }
}

export const pixelStage = new PixelStageEngine();
