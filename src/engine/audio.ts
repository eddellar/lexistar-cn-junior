import { GAME_CONFIG } from '../config';
import type { AudioClipRef, AudioManifest, BgmTrackId } from '../types';

export class AudioEngine {
  private manifest: AudioManifest | null = null;
  private ctx: AudioContext | null = null;
  private spriteCache = new Map<string, AudioBuffer>();
  private loadingSprites = new Map<string, Promise<AudioBuffer | null>>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;

  // Lazy-loaded stereo memory-aid BGM player
  private bgmAudio: HTMLAudioElement | null = null;
  private currentTrack: BgmTrackId = 'baroque';
  private bgmBaseVolume = 0.24;
  private bgmDuckTimer: number | null = null;
  private bgmUnlocked = false;
  private sfxEnabled = true;

  public setManifest(manifest: AudioManifest): void {
    this.manifest = manifest;
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  public getTrack(): BgmTrackId {
    return this.currentTrack;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlockAudioGesture(): void {
    this.ensureContext();
    this.bgmUnlocked = true;
    if (this.currentTrack !== 'off') {
      void this.applyBgmTrack(this.currentTrack, true);
    }
  }

  public async setBgmTrack(track: BgmTrackId): Promise<void> {
    this.currentTrack = track;
    if (track === 'off') {
      this.stopBgm();
      return;
    }
    if (!this.bgmUnlocked) return;
    await this.applyBgmTrack(track, false);
  }

  private stopBgm(): void {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.currentTime = 0;
    }
  }

  private async applyBgmTrack(track: BgmTrackId, fromGesture: boolean): Promise<void> {
    const def = GAME_CONFIG.bgmTracks.find((t) => t.id === track);
    if (!def || !def.file) {
      this.stopBgm();
      return;
    }
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio();
      this.bgmAudio.loop = true;
      this.bgmAudio.preload = 'none';
    }
    const targetSrc = new URL(def.file, window.location.href).href;
    if (this.bgmAudio.src !== targetSrc) {
      this.bgmAudio.src = def.file;
    }
    this.bgmAudio.volume = this.bgmBaseVolume;
    if (this.bgmAudio.paused || fromGesture) {
      try {
        await this.bgmAudio.play();
      } catch {
        // Autoplay policy will resume on next user gesture
      }
    }
  }

  private duckBgm(durationMs: number): void {
    if (!this.bgmAudio || this.bgmAudio.paused) return;
    if (this.bgmDuckTimer !== null) window.clearTimeout(this.bgmDuckTimer);
    this.bgmAudio.volume = Math.max(0.05, this.bgmBaseVolume * 0.28);
    this.bgmDuckTimer = window.setTimeout(() => {
      if (this.bgmAudio) this.bgmAudio.volume = this.bgmBaseVolume;
      this.bgmDuckTimer = null;
    }, Math.max(600, durationMs + 220));
  }

  private async loadSprite(spriteId: string): Promise<AudioBuffer | null> {
    if (this.spriteCache.has(spriteId)) return this.spriteCache.get(spriteId) || null;
    if (this.loadingSprites.has(spriteId)) return this.loadingSprites.get(spriteId) || null;
    const relPath = this.manifest?.sprites?.[spriteId];
    if (!relPath) return null;

    const task = (async () => {
      try {
        const ctx = this.ensureContext();
        if (!ctx) return null;
        const res = await fetch(relPath);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        this.spriteCache.set(spriteId, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingSprites.delete(spriteId);
      }
    })();

    this.loadingSprites.set(spriteId, task);
    return task;
  }

  private async playClipRef(
    clip: AudioClipRef | undefined,
    fallbackText: string,
    fallbackLang: 'en-US' | 'en-GB',
    rate: number = 1,
  ): Promise<number> {
    this.stopVoice();
    const safeRate = Math.max(0.7, Math.min(1.25, rate));

    if (clip) {
      const ctx = this.ensureContext();
      const buffer = await this.loadSprite(clip.sprite);
      if (ctx && buffer) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = safeRate;
        const gain = ctx.createGain();
        gain.gain.value = 1.05;
        src.connect(gain);
        gain.connect(ctx.destination);
        const start = Math.max(0, Math.min(clip.start, Math.max(0, buffer.duration - 0.05)));
        const dur = Math.min(clip.dur, Math.max(0.08, buffer.duration - start));
        const durMs = Math.round((dur / safeRate) * 1000);
        this.duckBgm(durMs);
        this.activeVoiceSource = src;
        src.onended = () => {
          if (this.activeVoiceSource === src) this.activeVoiceSource = null;
        };
        src.start(0, start, dur);
        return durMs;
      }
    }

    // Gentle offline fallback to browser Web Speech if a sprite failed to decode
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(fallbackText);
        utter.lang = fallbackLang;
        utter.rate = safeRate;
        this.duckBgm(1100);
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore
      }
    }
    return 950;
  }

  public stopVoice(): void {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // already stopped
      }
      this.activeVoiceSource = null;
    }
  }

  public async playWordUs(wordId: string, fallbackHeadword: string, rate = 1): Promise<number> {
    return this.playClipRef(this.manifest?.clips?.[wordId], fallbackHeadword, 'en-US', rate);
  }

  public async playWordUkDiff(wordId: string, fallbackHeadword: string, rate = 1): Promise<number> {
    return this.playClipRef(this.manifest?.ukDiffClips?.[wordId], fallbackHeadword, 'en-GB', rate);
  }

  public hasUkDiffClip(wordId: string): boolean {
    return Boolean(this.manifest?.ukDiffClips?.[wordId]);
  }

  public async playVerb(verbId: string, fallbackText: string, rate = 1): Promise<number> {
    return this.playClipRef(this.manifest?.verbClips?.[verbId], fallbackText, 'en-US', rate);
  }

  public playSfx(kind: 'correct' | 'wrong' | 'attack' | 'purify' | 'evolve' | 'click'): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playTone = (
      freq: number,
      startOffset: number,
      dur: number,
      type: OscillatorType,
      peak: number,
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (kind === 'click') {
      playTone(620, 0, 0.06, 'sine', 0.06);
    } else if (kind === 'correct') {
      playTone(523.25, 0, 0.12, 'triangle', 0.11);
      playTone(659.25, 0.07, 0.14, 'triangle', 0.12);
      playTone(783.99, 0.14, 0.22, 'sine', 0.11);
    } else if (kind === 'attack') {
      playTone(440, 0, 0.09, 'triangle', 0.1);
      playTone(660, 0.05, 0.11, 'sine', 0.11);
      playTone(880, 0.11, 0.18, 'sine', 0.09);
    } else if (kind === 'wrong') {
      playTone(260, 0, 0.14, 'sine', 0.09);
      playTone(215, 0.1, 0.2, 'sine', 0.08);
    } else if (kind === 'purify') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        playTone(f, i * 0.07, 0.22, 'sine', 0.1),
      );
    } else if (kind === 'evolve') {
      [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) =>
        playTone(f, i * 0.09, 0.32, 'triangle', 0.13),
      );
    }
  }
}

export const audioEngine = new AudioEngine();
