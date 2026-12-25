import Phaser from 'phaser';
import { ATLAS_META, ROAD_METRICS } from '../data/atlasManifest';
import { CHAPTER_GRADING, type QualityProfile } from './QualityConfig';
import { DEPTHS } from './RoadRenderer';
import type { AudioEngine } from '../audio/AudioEngine';

interface SkyAircraft {
  g: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  vx: number;
  contrailTimer: number;
}

interface SearchlightRig {
  coneLight: Phaser.GameObjects.Light | null;
  beam: Phaser.GameObjects.Triangle;
  anchorX: number;
  phase: number;
  speed: number;
  baseAngle: number;
}

export interface World3dProbeStatus {
  attempted: boolean;
  active: boolean;
  reason: string;
}

export class BackgroundEvents {
  private scene: Phaser.Scene;
  private chapterId: number;
  private profile: QualityProfile;
  private audio: AudioEngine;

  private skyTile!: Phaser.GameObjects.TileSprite;
  private farTile!: Phaser.GameObjects.TileSprite;
  private nearTile!: Phaser.GameObjects.TileSprite;
  private farHaze!: Phaser.GameObjects.Rectangle;
  private nearHaze!: Phaser.GameObjects.Rectangle;
  private mistTile!: Phaser.GameObjects.TileSprite;
  private stormOverlay: Phaser.GameObjects.TileSprite | null = null;
  private skyFlashGfx!: Phaser.GameObjects.Graphics;
  private wireGfx!: Phaser.GameObjects.Graphics;
  private flareGlow: Phaser.GameObjects.Image | null = null;
  private world3dObj: Phaser.GameObjects.GameObject | null = null;
  private world3dProbe: World3dProbeStatus = { attempted: false, active: false, reason: 'not-enabled' };
  private gpuDust: Phaser.GameObjects.GameObject | null = null;
  private dustEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private dustMode: 'gpu-layer' | 'emitter' = 'emitter';

  private artilleryTimer = 2.6;
  private flashAlpha = 0;
  private flashX = 480;
  private aircraft: SkyAircraft[] = [];
  private craftTimer = 4.5;
  private searchlights: SearchlightRig[] = [];
  private wirePhase = 0;
  private sparkTimer = 1.6;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private smokeTimer = 0.5;
  private smokeEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private viewW = 960;
  private viewH = 540;

  constructor(scene: Phaser.Scene, chapterId: number, profile: QualityProfile, audio: AudioEngine) {
    this.scene = scene;
    this.chapterId = chapterId;
    this.profile = profile;
    this.audio = audio;
  }

  public build(viewW: number, viewH: number): void {
    this.viewW = viewW;
    this.viewH = viewH;
    const prefix = `ch${this.chapterId}` as 'ch1' | 'ch2' | 'ch3' | 'ch4';
    const grade = CHAPTER_GRADING[this.chapterId] ?? CHAPTER_GRADING[1];
    const spanW = Math.max(1400, viewW * 1.5);
    const isWebGL = this.scene.renderer.type === Phaser.WEBGL;

    // 1. Sky backdrop (scrollFactor 0.04)
    this.skyTile = this.scene.add.tileSprite(0, 0, spanW, ROAD_METRICS.farEdgeY + 20, `${prefix}_sky`);
    this.skyTile.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.SKY).setTint(grade.skyTint);

    // 2. Subtle atmospheric storm/cloud noise drift strip (0.09x)
    this.stormOverlay = this.scene.add.tileSprite(0, 0, spanW, 200, ATLAS_META.key, 'fx_smoke_puff');
    this.stormOverlay.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.SKY + 2);
    this.stormOverlay.setAlpha(this.chapterId === 2 ? 0.14 : 0.09).setTint(grade.fogColor);

    // 3. Empirical World3D diorama probe (OP-04 Ultra ONLY, WebGL ONLY, matte brutalist distant monoliths!)
    if (this.chapterId === 4 && this.profile.useWorld3d && isWebGL) {
      this.tryBuildWorld3dBackdrop(viewW, viewH);
    } else {
      this.world3dProbe = {
        attempted: false,
        active: false,
        reason: this.chapterId !== 4 ? 'only-op04-ultra' : !isWebGL ? 'canvas-fallback' : 'quality-tier',
      };
    }

    // 4. Horizon artillery flash graphics
    this.skyFlashGfx = this.scene.add.graphics().setScrollFactor(0, 1).setDepth(DEPTHS.LIVING_SKY_EVENTS);

    // 5. Far parallax silhouettes (0.28x) + atmospheric depth haze
    this.farTile = this.scene.add.tileSprite(0, 26, spanW, ROAD_METRICS.farEdgeY - 8, `${prefix}_far`);
    this.farTile.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.FAR_PARALLAX);
    this.farTile.setAlpha(0.92);

    this.farHaze = this.scene.add
      .rectangle(0, 0, spanW, ROAD_METRICS.farEdgeY + 40, grade.fogColor, grade.fogAlpha)
      .setOrigin(0, 0)
      .setScrollFactor(0, 1)
      .setDepth(DEPTHS.FAR_HAZE);

    // 6. Near parallax ruins/refinery/citadel walls (0.58x) + subtle separating haze
    this.nearTile = this.scene.add.tileSprite(0, 52, spanW, ROAD_METRICS.farEdgeY - 26, `${prefix}_near`);
    this.nearTile.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.NEAR_PARALLAX);

    // Low rolling road mist band hugging far shoulder
    this.mistTile = this.scene.add.tileSprite(0, ROAD_METRICS.farEdgeY - 34, spanW, 56, ATLAS_META.key, 'fx_smoke_puff');
    this.mistTile.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.ROAD_MIST);
    this.mistTile.setAlpha(this.chapterId === 2 ? 0.24 : 0.13).setTint(grade.fogColor);

    this.nearHaze = this.scene.add
      .rectangle(0, 0, spanW, ROAD_METRICS.farEdgeY + 40, grade.fogColor, grade.fogAlpha * 0.42)
      .setOrigin(0, 0)
      .setScrollFactor(0, 1)
      .setDepth(DEPTHS.NEAR_HAZE);

    // 7. Living warzone fixtures: severed swaying cables, OP-03 flare stack glow, OP-04 sweeping searchlights
    this.wireGfx = this.scene.add.graphics().setScrollFactor(0, 1).setDepth(DEPTHS.NEAR_HAZE + 1);

    this.sparkEmitter = this.scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_tracer',
      emitting: false,
      speed: { min: 70, max: 210 },
      angle: { min: 45, max: 135 },
      gravityY: 520,
      scaleX: { start: 0.35, end: 0.08 },
      scaleY: { start: 0.35, end: 0.1 },
      alpha: { start: 0.95, end: 0 },
      lifespan: { min: 220, max: 480 },
      color: [0xfff2cc, 0xffaa44, 0xd96020],
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 40,
    }).setScrollFactor(0, 1).setDepth(DEPTHS.NEAR_HAZE + 2);

    this.smokeEmitter = this.scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_smoke_puff',
      emitting: false,
      speedX: { min: -28, max: -8 },
      speedY: { min: -44, max: -18 },
      scale: { start: 0.4, end: 1.55 },
      alpha: { start: 0.28, end: 0 },
      lifespan: { min: 2200, max: 3600 },
      tint: this.chapterId === 3 ? 0x26201c : 0x3b3835,
      maxAliveParticles: 24,
    }).setScrollFactor(0, 1).setDepth(DEPTHS.LIVING_SKY_EVENTS + 1);

    if (this.chapterId === 3) {
      this.flareGlow = this.scene.add.image(spanW * 0.42, 165, ATLAS_META.key, 'fx_glow_soft');
      this.flareGlow.setScrollFactor(0, 1).setDepth(DEPTHS.FAR_PARALLAX + 2);
      this.flareGlow.setDisplaySize(290, 220).setTint(0xff842c).setAlpha(0.32);
      this.flareGlow.setBlendMode(Phaser.BlendModes.ADD);
    }

    if (this.chapterId === 4 || this.chapterId === 2) {
      const count = this.chapterId === 4 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const ax = i === 0 ? 280 : 760;
        const beam = this.scene.add.triangle(ax, 320, 0, 0, -90, -340, 90, -340, 0xd8dce6, 0.065);
        beam.setOrigin(0.5, 1).setScrollFactor(0, 1).setDepth(DEPTHS.FAR_HAZE + 1);
        beam.setBlendMode(Phaser.BlendModes.ADD);
        let coneLight: Phaser.GameObjects.Light | null = null;
        if (this.profile.useConeLights && this.profile.useLighting && isWebGL) {
          try {
            // Optional Phaser 4.3 cone light sweeping across the fortress/bridge backdrop
            coneLight = this.scene.lights.addConeLight(ax, 120, 420, 0xd8dce0, 0.55, -Math.PI * 0.5, 0.25, 0.55, 80);
          } catch {
            coneLight = null;
          }
        }
        this.searchlights.push({
          coneLight,
          beam,
          anchorX: ax,
          phase: i * 2.1,
          speed: i === 0 ? 0.42 : 0.34,
          baseAngle: i === 0 ? -0.25 : 0.22,
        });
      }
    }

    // 8. High-count ambient dust / ash / ember fallout — try SpriteGPULayer first in WebGL!
    this.setupAmbientDust(spanW, viewH);
  }

  private tryBuildWorld3dBackdrop(viewW: number, viewH: number): void {
    try {
      // Type-guarded runtime probe for Phaser 4.3 World3D (built-in diorama)
      const factory = this.scene.add as unknown as {
        world3D?: (x: number, y: number, w: number, h: number) => {
          setAmbientColor: (c: number) => void;
          setDirectionalLight: (x: number, y: number, z: number, c: number, i: number) => void;
          setFog: (c: number, near: number, far: number) => void;
          setBackgroundColor: (c: number) => void;
          addBox: (x: number, y: number, z: number, w: number, h: number, d: number) => { setTint: (c: number) => unknown };
          camera: { setPosition: (x: number, y: number, z: number) => { lookAt: (x: number, y: number, z: number) => void } };
          setScrollFactor: (x: number, y?: number) => unknown;
          setDepth: (d: number) => unknown;
          setAlpha: (a: number) => unknown;
          destroy: () => void;
        };
      };
      if (typeof factory.world3D !== 'function') {
        this.world3dProbe = { attempted: true, active: false, reason: 'add.world3D missing (no-3d build)' };
        return;
      }
      const w3d = factory.world3D(viewW * 0.5, ROAD_METRICS.farEdgeY * 0.48, Math.min(640, viewW), 260);
      w3d.setAmbientColor(0x28242e);
      w3d.setDirectionalLight(-0.4, -0.8, -0.5, 0xb88482, 0.85);
      w3d.setFog(0x1f1d24, 14, 52);
      w3d.setBackgroundColor(0x000000);
      // Brutalist obsidian distant citadel spires (purely matte architectural silhouettes!)
      w3d.addBox(-12, 5, -24, 5, 14, 5).setTint(0x2c2b33);
      w3d.addBox(0, 7, -30, 8, 20, 6).setTint(0x26252c);
      w3d.addBox(14, 4, -22, 4.5, 12, 4.5).setTint(0x312f38);
      w3d.camera.setPosition(0, 6, 10).lookAt(0, 5, -26);
      w3d.setScrollFactor(0, 1);
      w3d.setDepth(DEPTHS.WORLD3D);
      w3d.setAlpha(0.28);
      this.world3dObj = w3d as unknown as Phaser.GameObjects.GameObject;
      this.world3dProbe = { attempted: true, active: true, reason: 'rendered-matte-monoliths' };
    } catch (err) {
      this.world3dProbe = {
        attempted: true,
        active: false,
        reason: `fallback-2d: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  private setupAmbientDust(spanW: number, viewH: number): void {
    const grade = CHAPTER_GRADING[this.chapterId] ?? CHAPTER_GRADING[1];
    // Safe fallback ParticleEmitter (reliable across WebGL & Canvas, zero runtime surprises)
    this.dustMode = 'emitter';
    this.dustEmitter = this.scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_glow_soft',
      emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, 0, spanW, viewH) },
      speedX: { min: -75, max: -24 },
      speedY: { min: 6, max: 32 },
      scale: { start: 0.05, end: 0.015 },
      alpha: { start: 0.58, end: 0 },
      lifespan: { min: 3200, max: 6200 },
      frequency: Math.max(40, Math.round(4200 / Math.max(12, this.profile.ambientDustCount))),
      tint: grade.emberColor,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: this.profile.ambientDustCount,
      advance: 2800,
    }).setScrollFactor(0, 1).setDepth(DEPTHS.AMBIENT_DUST);
  }

  public update(dt: number, cameraScrollX: number, timeSec: number): void {
    // 5-layer depth parallax scroll
    this.skyTile.tilePositionX = cameraScrollX * 0.04;
    if (this.stormOverlay) this.stormOverlay.tilePositionX = cameraScrollX * 0.09 + timeSec * 12;
    this.farTile.tilePositionX = cameraScrollX * 0.28;
    this.nearTile.tilePositionX = cameraScrollX * 0.58;
    this.mistTile.tilePositionX = cameraScrollX * 0.72 + timeSec * 22;

    // 1. Distant horizon artillery flashes + delayed rumble
    this.artilleryTimer -= dt;
    if (this.artilleryTimer <= 0) {
      this.artilleryTimer = 4.2 + Math.random() * 5.8;
      this.flashAlpha = 0.34 + Math.random() * 0.24;
      this.flashX = 120 + Math.random() * Math.max(600, this.viewW - 240);
      const pan = Math.max(-0.85, Math.min(0.85, (this.flashX / Math.max(1, this.viewW)) * 2 - 1));
      this.scene.time.delayedCall(650 + Math.random() * 450, () => {
        this.audio.playDistantRumble(pan);
      });
    }
    this.skyFlashGfx.clear();
    if (this.flashAlpha > 0.01) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
      const col = this.chapterId === 2 ? 0xd2dce8 : this.chapterId === 4 ? 0xd88878 : 0xffb868;
      this.skyFlashGfx.fillStyle(col, this.flashAlpha * 0.35);
      this.skyFlashGfx.fillCircle(this.flashX, 240, 210);
      this.skyFlashGfx.fillStyle(0xffffff, this.flashAlpha * 0.22);
      this.skyFlashGfx.fillCircle(this.flashX, 255, 65);
    }

    // 2. Distant jet/chopper silhouettes + thin contrails
    this.craftTimer -= dt;
    if (this.craftTimer <= 0 && this.aircraft.length < 2) {
      this.craftTimer = 10 + Math.random() * 12;
      const fromRight = Math.random() < 0.6;
      const g = this.scene.add.graphics().setScrollFactor(0, 1).setDepth(DEPTHS.LIVING_SKY_EVENTS);
      const y = 46 + Math.random() * 88;
      const isJet = this.chapterId !== 2;
      g.fillStyle(0x1b1f24, 0.72);
      if (isJet) {
        g.fillTriangle(-12, 0, 10, -3, 14, 0);
        g.fillRect(-10, -1, 18, 2.5);
        g.fillTriangle(-6, 0, -2, -7, 2, 0);
      } else {
        g.fillEllipse(0, 0, 22, 7);
        g.fillRect(-20, -2, 14, 2);
        g.fillRect(-14, -5, 28, 1.5);
      }
      g.scaleX = fromRight ? -1 : 1;
      g.setPosition(fromRight ? this.viewW + 140 : -140, y);
      this.aircraft.push({ g, x: g.x, y, vx: fromRight ? -92 - Math.random() * 42 : 92 + Math.random() * 42, contrailTimer: 0 });
    }
    for (let i = this.aircraft.length - 1; i >= 0; i--) {
      const a = this.aircraft[i];
      a.x += a.vx * dt;
      a.g.x = a.x;
      a.contrailTimer -= dt;
      if (a.contrailTimer <= 0) {
        a.contrailTimer = 0.22;
        this.smokeEmitter.emitParticleAt(a.x - Math.sign(a.vx) * 14, a.y + 1, 1);
      }
      if (a.x < -220 || a.x > this.viewW + 220) {
        a.g.destroy();
        this.aircraft.splice(i, 1);
      }
    }

    // 3. Sweeping searchlights (OP-02 / OP-04)
    for (const s of this.searchlights) {
      const ang = s.baseAngle + Math.sin(timeSec * s.speed + s.phase) * 0.42;
      s.beam.setRotation(ang);
      if (s.coneLight) {
        s.coneLight.x = cameraScrollX + s.anchorX + Math.sin(ang) * 120;
      }
    }

    // 4. Flickering refinery flare glow (OP-03)
    if (this.flareGlow) {
      const flick = 0.25 + Math.sin(timeSec * 8.4) * 0.06 + Math.sin(timeSec * 19.2) * 0.04;
      this.flareGlow.setAlpha(Math.max(0.14, flick));
      this.flareGlow.setScale(2.1 + Math.sin(timeSec * 6.5) * 0.14);
    }

    // 5. Swaying severed power cables + periodic sparks (OP-02 / OP-03 / OP-04)
    this.wirePhase += dt * 1.9;
    this.wireGfx.clear();
    if (this.chapterId >= 2) {
      const sway = Math.sin(this.wirePhase) * 8;
      this.wireGfx.lineStyle(2, 0x16181c, 0.85);
      const ax = (340 - (cameraScrollX * 0.58) % 640 + 640) % 640;
      this.wireGfx.beginPath();
      this.wireGfx.moveTo(ax, 0);
      this.wireGfx.lineTo(ax + sway * 0.5, 48);
      this.wireGfx.lineTo(ax + sway, 98);
      this.wireGfx.strokePath();

      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = 2.4 + Math.random() * 3.8;
        this.sparkEmitter.explode(6, ax + sway, 98);
      }
    }

    // 6. Distant drifting smoke column on horizon
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.42;
      const sx = (260 + this.chapterId * 180) % Math.max(480, this.viewW - 80);
      this.smokeEmitter.emitParticleAt(sx, 265, 1);
    }
  }

  public getWorld3dStatus(): World3dProbeStatus {
    return this.world3dProbe;
  }

  public getDustMode(): string {
    return this.dustMode;
  }

  public resize(width: number, height: number): void {
    this.viewW = width;
    this.viewH = height;
    const spanW = Math.max(1400, width * 1.5);
    this.skyTile?.setSize(spanW, ROAD_METRICS.farEdgeY + 20);
    this.stormOverlay?.setSize(spanW, 200);
    this.farTile?.setSize(spanW, ROAD_METRICS.farEdgeY - 8);
    this.farHaze?.setSize(spanW, ROAD_METRICS.farEdgeY + 40);
    this.nearTile?.setSize(spanW, ROAD_METRICS.farEdgeY - 26);
    this.mistTile?.setSize(spanW, 56);
    this.nearHaze?.setSize(spanW, ROAD_METRICS.farEdgeY + 40);
  }

  public destroy(): void {
    this.skyTile?.destroy();
    this.stormOverlay?.destroy();
    this.farTile?.destroy();
    this.farHaze?.destroy();
    this.nearTile?.destroy();
    this.mistTile?.destroy();
    this.nearHaze?.destroy();
    this.skyFlashGfx?.destroy();
    this.wireGfx?.destroy();
    this.flareGlow?.destroy();
    this.sparkEmitter?.destroy();
    this.smokeEmitter?.destroy();
    this.dustEmitter?.destroy();
    if (this.world3dObj && 'destroy' in this.world3dObj) {
      (this.world3dObj as { destroy: () => void }).destroy();
    }
    this.gpuDust = null;
    this.aircraft.forEach((a) => a.g.destroy());
    this.aircraft = [];
    this.searchlights.forEach((s) => s.beam.destroy());
    this.searchlights = [];
  }
}
