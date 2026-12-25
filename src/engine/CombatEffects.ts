import { PHYSICS } from '../config/physicsConfig';
import type { PlatformDef } from '../config/campaign';
import type { SurfaceMaterial } from '../types/game';
import type { AssetStore } from './AssetLoader';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  sizeEnd: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  additive?: boolean;
  rot?: number;
  vrot?: number;
  kind: 'dot' | 'smoke' | 'debris' | 'ring' | 'spark' | 'steam';
}

export interface ShellCasing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  caliber: string;
  settled: boolean;
}

export interface MagDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  settled: boolean;
}

export interface ZoneDecal {
  x: number;
  y: number;
  radius: number;
  kind: 'crater' | 'scorch' | 'bullet';
  alpha: number;
}

export interface HitMarker {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  crit: boolean;
}

export class CombatEffects {
  public particles: Particle[] = [];
  public shells: ShellCasing[] = [];
  public mags: MagDrop[] = [];
  public decals: ZoneDecal[] = [];
  public hitMarkers: HitMarker[] = [];
  public hitstopTimer = 0;

  public muzzleFlash = {
    timer: 0,
    x: 0,
    y: 0,
    angle: 0,
    scale: 1,
    groundIllum: 0,
  };

  public clear(): void {
    this.particles = [];
    this.shells = [];
    this.mags = [];
    this.decals = [];
    this.hitMarkers = [];
    this.hitstopTimer = 0;
    this.muzzleFlash.timer = 0;
    this.muzzleFlash.groundIllum = 0;
  }

  public triggerHitstop(duration: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  public triggerMuzzleFlash(x: number, y: number, angle: number, scale: number): void {
    this.muzzleFlash.timer = scale > 1.4 ? 0.092 : 0.062;
    this.muzzleFlash.x = x;
    this.muzzleFlash.y = y;
    this.muzzleFlash.angle = angle;
    this.muzzleFlash.scale = scale;
    this.muzzleFlash.groundIllum = 0.40;
  }

  public addDecal(x: number, y: number, kind: ZoneDecal['kind'], radius: number): void {
    this.decals.push({
      x,
      y,
      radius,
      kind,
      alpha: kind === 'crater' ? 0.65 : kind === 'scorch' ? 0.5 : 0.42,
    });
    if (this.decals.length > 60) this.decals.shift();
  }

  public spawnShell(x: number, y: number, vx: number, vy: number, caliber: string): void {
    this.shells.push({
      x,
      y,
      vx,
      vy,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 28,
      life: PHYSICS.SHELL_LIFE,
      caliber,
      settled: false,
    });
    if (this.shells.length > 64) this.shells.splice(0, this.shells.length - 64);
  }

  public spawnMag(x: number, y: number, vx: number, vy: number): void {
    this.mags.push({
      x,
      y,
      vx,
      vy,
      rot: (Math.random() - 0.5) * 0.4,
      vrot: (vx >= 0 ? 1 : -1) * (8 + Math.random() * 6),
      life: 4.8,
      maxLife: 4.8,
      settled: false,
    });
    if (this.mags.length > 14) this.mags.shift();
  }

  public addHitMarker(wx: number, wy: number, crit: boolean): void {
    this.hitMarkers.push({
      x: wx,
      y: wy,
      life: crit ? 0.30 : 0.20,
      maxLife: crit ? 0.30 : 0.20,
      crit,
    });
    if (this.hitMarkers.length > 10) this.hitMarkers.shift();
  }

  /**
   * Angle-based reflection sparks: R = V - 2(V·N)N
   */
  public spawnRicochet(x: number, y: number, vx: number, vy: number, nx: number, ny: number): void {
    const dot = vx * nx + vy * ny;
    const rx = vx - 2 * dot * nx;
    const ry = vy - 2 * dot * ny;
    const baseAngle = Math.atan2(ry, rx);
    for (let i = 0; i < 9; i++) {
      const a = baseAngle + (Math.random() - 0.5) * 0.65;
      const spd = 160 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        size: 3.4,
        sizeEnd: 0.6,
        color: i % 2 === 0 ? '#ffd078' : '#e8953a',
        alpha: 0.96,
        life: 0.16 + Math.random() * 0.14,
        maxLife: 0.30,
        gravity: 480,
        additive: true,
        kind: 'spark',
      });
    }
  }

  public spawnDustPuff(x: number, y: number, count: number, tint = '#8d7f6a'): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y - 3,
        vx: (Math.random() - 0.5) * 95,
        vy: -24 - Math.random() * 58,
        size: 6 + Math.random() * 5,
        sizeEnd: 22 + Math.random() * 11,
        color: tint,
        alpha: 0.44,
        life: 0.36 + Math.random() * 0.24,
        maxLife: 0.60,
        gravity: -14,
        kind: 'smoke',
      });
    }
  }

  public spawnRotorWash(x: number, groundY: number): void {
    for (let i = 0; i < 2; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particles.push({
        x: x + side * (16 + Math.random() * 76),
        y: groundY - 4,
        vx: side * (120 + Math.random() * 150),
        vy: -14 - Math.random() * 30,
        size: 11 + Math.random() * 8,
        sizeEnd: 36 + Math.random() * 16,
        color: '#887f70',
        alpha: 0.26,
        life: 0.42 + Math.random() * 0.24,
        maxLife: 0.66,
        gravity: -10,
        kind: 'smoke',
      });
    }
  }

  public spawnSteam(x: number, y: number, dirY = -1): void {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 10,
      vx: -24 + (Math.random() - 0.5) * 40,
      vy: dirY * (45 + Math.random() * 55),
      size: 7,
      sizeEnd: 26,
      color: '#c8c4bc',
      alpha: 0.45,
      life: 0.54,
      maxLife: 0.54,
      gravity: -28,
      kind: 'steam',
    });
  }

  public spawnImpact(x: number, y: number, material: 'metal' | 'dirt' | 'flesh' | 'crit'): void {
    const isMetal = material === 'metal';
    const isCrit = material === 'crit';
    const color = isCrit ? '#ffbe4a' : isMetal ? '#f2ae4e' : material === 'flesh' ? '#ad382f' : '#a99575';
    const count = isCrit ? 12 : isMetal ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const a = isMetal ? Math.PI + (Math.random() - 0.5) * 2.2 : Math.random() * Math.PI * 2;
      const spd = isCrit ? 140 + Math.random() * 215 : isMetal ? 115 + Math.random() * 225 : 68 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (isMetal ? 65 : 35),
        size: isCrit ? 4.6 : isMetal ? 3.5 : 4.2,
        sizeEnd: 0.6,
        color,
        alpha: 0.94,
        life: isCrit ? 0.30 : 0.16 + Math.random() * 0.14,
        maxLife: 0.30,
        gravity: isMetal || isCrit ? 520 : 380,
        additive: isMetal || isCrit,
        kind: isMetal || isCrit ? 'spark' : 'dot',
      });
    }
    if (isCrit) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 6,
        sizeEnd: 36,
        color: '#f2a442',
        alpha: 0.72,
        life: 0.18,
        maxLife: 0.18,
        gravity: 0,
        additive: true,
        kind: 'ring',
      });
    }
  }

  public spawnDebris(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 280,
        vy: -150 - Math.random() * 205,
        size: 6 + Math.random() * 7,
        sizeEnd: 4,
        color,
        alpha: 1,
        life: 0.85 + Math.random() * 0.45,
        maxLife: 1.3,
        gravity: 860,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 16,
        kind: 'debris',
      });
    }
  }

  public spawnExplosion(x: number, y: number, radius: number): void {
    const s = radius / 120;
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16 * s,
      sizeEnd: radius * 1.18,
      color: '#e8a258',
      alpha: 0.78,
      life: 0.34,
      maxLife: 0.34,
      gravity: 0,
      additive: true,
      kind: 'ring',
    });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (32 + Math.random() * 195) * s;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        size: (14 + Math.random() * 16) * s,
        sizeEnd: (40 + Math.random() * 24) * s,
        color: i % 2 === 0 ? '#ea8d32' : '#3a3430',
        alpha: i % 2 === 0 ? 0.92 : 0.78,
        life: 0.36 + Math.random() * 0.46,
        maxLife: 0.82,
        gravity: -62,
        additive: i % 2 === 0,
        kind: 'smoke',
      });
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (150 + Math.random() * 265) * s;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 95,
        size: 3.6,
        sizeEnd: 0.9,
        color: '#f5b85c',
        alpha: 1,
        life: 0.38 + Math.random() * 0.32,
        maxLife: 0.70,
        gravity: 560,
        additive: true,
        kind: 'spark',
      });
    }
    if (y > PHYSICS.GROUND_Y - radius * 0.95) {
      this.addDecal(x, PHYSICS.GROUND_Y + 2, radius > 110 ? 'crater' : 'scorch', Math.min(72, radius * 0.45));
    }
  }

  public update(
    dt: number,
    platforms: PlatformDef[],
    groundSurface: SurfaceMaterial,
    onShellBounce: (surface: SurfaceMaterial) => void,
    onMagBounce?: (surface: SurfaceMaterial) => void,
  ): void {
    this.muzzleFlash.timer = Math.max(0, this.muzzleFlash.timer - dt);
    this.muzzleFlash.groundIllum = Math.max(0, this.muzzleFlash.groundIllum - dt * 3.8);

    for (let i = this.hitMarkers.length - 1; i >= 0; i--) {
      this.hitMarkers[i].life -= dt;
      if (this.hitMarkers[i].life <= 0) this.hitMarkers.splice(i, 1);
    }

    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shells.splice(i, 1);
        continue;
      }
      if (!s.settled) {
        const py = s.y;
        s.vy += PHYSICS.SHELL_GRAVITY * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;

        let floorY: number = PHYSICS.GROUND_Y - 2;
        let hitSurf: SurfaceMaterial = groundSurface;
        for (const pl of platforms) {
          if (s.x >= pl.x && s.x <= pl.x + pl.w && py <= pl.y + 4 && s.y >= pl.y - 2) {
            floorY = pl.y - 2;
            hitSurf = 'steel';
            break;
          }
        }
        if (s.y >= floorY) {
          s.y = floorY;
          if (Math.abs(s.vy) > 52) {
            s.vy = -Math.abs(s.vy) * PHYSICS.SHELL_RESTITUTION;
            s.vx *= 0.65;
            s.vrot *= 0.6;
            onShellBounce(hitSurf);
          } else {
            s.vy = 0;
            s.vx = 0;
            s.vrot = 0;
            s.settled = true;
          }
        }
      }
    }

    for (let i = this.mags.length - 1; i >= 0; i--) {
      const m = this.mags[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.mags.splice(i, 1);
        continue;
      }
      if (!m.settled) {
        const py = m.y;
        m.vy += PHYSICS.SHELL_GRAVITY * 0.96 * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.rot += m.vrot * dt;

        let floorY: number = PHYSICS.GROUND_Y - 3;
        let hitSurf: SurfaceMaterial = groundSurface;
        for (const pl of platforms) {
          if (m.x >= pl.x && m.x <= pl.x + pl.w && py <= pl.y + 5 && m.y >= pl.y - 3) {
            floorY = pl.y - 3;
            hitSurf = 'steel';
            break;
          }
        }
        if (m.y >= floorY) {
          m.y = floorY;
          if (Math.abs(m.vy) > 65) {
            m.vy = -Math.abs(m.vy) * 0.34;
            m.vx *= 0.56;
            m.vrot *= 0.55;
            onMagBounce?.(hitSurf);
          } else {
            m.vy = 0;
            m.vx = 0;
            m.vrot = 0;
            m.rot = Math.PI * 0.48;
            m.settled = true;
          }
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.rot !== undefined && pt.vrot !== undefined) pt.rot += pt.vrot * dt;
      if (pt.kind === 'debris' && pt.y >= PHYSICS.GROUND_Y - 3) {
        pt.y = PHYSICS.GROUND_Y - 3;
        pt.vy = -Math.abs(pt.vy) * 0.35;
        pt.vx *= 0.65;
      }
    }
    if (this.particles.length > 310) {
      this.particles.splice(0, this.particles.length - 310);
    }
  }

  public renderDecals(ctx: CanvasRenderingContext2D): void {
    for (const d of this.decals) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      if (d.kind === 'crater') {
        ctx.fillStyle = '#09090c';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y + 1, d.radius, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(72, 62, 50, 0.48)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (d.kind === 'scorch') {
        const g = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, d.radius);
        g.addColorStop(0, 'rgba(10, 9, 8, 0.85)');
        g.addColorStop(1, 'rgba(10, 9, 8, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y + 1, d.radius, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.radius, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  public renderWorldEffects(ctx: CanvasRenderingContext2D, assets?: AssetStore): void {
    // Ground muzzle illumination pool
    if (this.muzzleFlash.groundIllum > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(
        this.muzzleFlash.x,
        this.muzzleFlash.y + 44,
        4,
        this.muzzleFlash.x,
        this.muzzleFlash.y + 44,
        140,
      );
      gr.addColorStop(0, `rgba(242, 168, 72, ${(this.muzzleFlash.groundIllum * 0.65).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(242, 140, 42, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(this.muzzleFlash.x, this.muzzleFlash.y + 44, 145, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Muzzle flash star
    if (this.muzzleFlash.timer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(this.muzzleFlash.x, this.muzzleFlash.y);
      ctx.rotate(this.muzzleFlash.angle);
      const r = 26 * this.muzzleFlash.scale;
      const gr = ctx.createRadialGradient(r * 0.3, 0, 2, r * 0.3, 0, r * 1.5);
      gr.addColorStop(0, 'rgba(255, 236, 182, 0.96)');
      gr.addColorStop(0.45, 'rgba(232, 138, 44, 0.6)');
      gr.addColorStop(1, 'rgba(225, 92, 22, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(r * 0.45, 0, r * 1.7, r * 0.74, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tumbling ejected empty magazines
    if (assets) {
      const magImg = assets.get('prop_mag');
      for (const m of this.mags) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, m.life / 1.0);
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.drawImage(magImg, -6, -8, 12, 16);
        ctx.restore();
      }
    }

    // Shell casings
    for (const s of this.shells) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, s.life / 0.8);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = s.caliber === '12g' ? '#a6342a' : '#d6b05c';
      ctx.fillRect(-3.6, -1.5, 7.2, 3.0);
      ctx.restore();
    }

    // Particles
    for (const pt of this.particles) {
      const k = 1 - pt.life / pt.maxLife;
      const sz = pt.size + (pt.sizeEnd - pt.size) * k;
      ctx.save();
      if (pt.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pt.alpha * (1 - k);
      if (pt.kind === 'ring') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1, 5.2 * (1 - k));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'debris') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot ?? 0);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-sz * 0.5, -sz * 0.35, sz, sz * 0.7);
      } else if (pt.kind === 'spark') {
        const ang = Math.atan2(pt.vy, pt.vx);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1, sz * 0.72);
        ctx.beginPath();
        ctx.moveTo(pt.x - Math.cos(ang) * 9.5, pt.y - Math.sin(ang) * 9.5);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(0.5, sz * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Animated world-space hit-markers (crisp diagonal tactical ticks)
    for (const hm of this.hitMarkers) {
      const k = 1 - hm.life / hm.maxLife;
      const alpha = Math.max(0, 1 - k);
      const rIn = 4.5 + k * 4.5;
      const rOut = rIn + (hm.crit ? 8.5 : 5.8);
      ctx.save();
      ctx.translate(hm.x, hm.y);
      ctx.strokeStyle = hm.crit ? `rgba(255, 192, 68, ${alpha})` : `rgba(238, 234, 220, ${alpha})`;
      ctx.lineWidth = hm.crit ? 2.5 : 1.9;
      for (const a of [0.785, 2.356, -0.785, -2.356]) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
