/**
 * Lightweight 60fps Canvas VFX engine for elemental word-energy bursts,
 * Mist purification sparkles, and companion evolution starlight showers.
 */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
}

class FxCanvasEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private rafId: number | null = null;

  public mount(): void {
    this.canvas = document.getElementById('fx-canvas') as HTMLCanvasElement | null;
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    const resize = () => {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);
  }

  public burst(color: string, count: number = 28, originYRatio: number = 0.42): void {
    if (!this.canvas || !this.ctx) this.mount();
    if (!this.canvas) return;
    const cx = this.canvas.width * 0.5;
    const cy = this.canvas.height * originYRatio;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 2.2 + Math.random() * 5.2;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.4,
        size: 3 + Math.random() * 4.5,
        alpha: 1,
        decay: 0.018 + Math.random() * 0.018,
        color,
      });
    }
    this.startLoop();
  }

  public evolutionShower(): void {
    const palette = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#ffffff'];
    palette.forEach((c, idx) => {
      window.setTimeout(() => this.burst(c, 34, 0.35 + idx * 0.05), idx * 140);
    });
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (!this.ctx || !this.canvas) {
        this.rafId = null;
        return;
      }
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      const next: Particle[] = [];
      for (const p of this.particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.alpha -= p.decay;
        if (p.alpha > 0.02) {
          this.ctx.save();
          this.ctx.globalAlpha = Math.max(0, p.alpha);
          this.ctx.fillStyle = p.color;
          this.ctx.beginPath();
          this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          this.ctx.fill();
          this.ctx.restore();
          next.push(p);
        }
      }
      this.particles = next;
      if (this.particles.length > 0) {
        this.rafId = window.requestAnimationFrame(tick);
      } else {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.rafId = null;
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }
}

export const fxCanvas = new FxCanvasEngine();
