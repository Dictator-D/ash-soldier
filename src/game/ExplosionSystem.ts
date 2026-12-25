import Phaser from 'phaser';
import { ATLAS_META } from '../data/atlasManifest';
import { PHYSICS } from '../config/physicsConfig';
import { DEPTHS, RoadRenderer, createContactShadow, updateContactShadow } from './RoadRenderer';
import type { AudioEngine } from '../audio/AudioEngine';
import type { CameraFxRig } from './PostFxNodes';

export type DeathVariant = 'ballistic' | 'headshot' | 'explosive' | 'heavy_armor';

interface DroppedProp {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  matterBody: unknown | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  settled: boolean;
  halfH: number;
}

/**
 * 7-Stage Cinematic Explosion & Multi-Variant Death Debris System for Phaser v4.3.0.
 * Features:
 *   1. Bright core flash + transient lighting spike
 *   2. Perspective-elliptical shockwave ring + custom shader refraction pulse
 *   3. Amber-crimson billowing fireball burst
 *   4. Bouncing metal shrapnel & sparks
 *   5. Wind-bent matte soot smoke column
 *   6. Permanent perspective-squashed crater decal baked into RoadRenderer DynamicTexture
 *   7. Voice-capped stereo-panned layered explosion audio
 */
export class ExplosionSystem {
  private readonly scene: Phaser.Scene;
  private readonly road: RoadRenderer;
  private readonly audio: AudioEngine;
  private readonly postFx: CameraFxRig;
  private readonly useLighting: boolean;
  private readonly useMatter: boolean;
  private readonly maxDropped: number;

  private flashEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private fireEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private smokeEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private shrapnelEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private droppedProps: DroppedProp[] = [];
  private activeRings: Array<{ img: Phaser.GameObjects.Image; t: number; maxScale: number }> = [];

  constructor(
    scene: Phaser.Scene,
    road: RoadRenderer,
    audio: AudioEngine,
    postFx: CameraFxRig,
    useLighting: boolean,
    useMatter: boolean,
    maxDropped = 12,
  ) {
    this.scene = scene;
    this.road = road;
    this.audio = audio;
    this.postFx = postFx;
    this.useLighting = useLighting && scene.renderer.type === Phaser.WEBGL;
    this.useMatter = useMatter;
    this.maxDropped = maxDropped;

    this.flashEmitter = scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_glow_soft',
      emitting: false,
      scale: { start: 2.2, end: 0.4 },
      alpha: { start: 0.95, end: 0 },
      lifespan: 140,
      tint: 0xffe4b8,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 16,
    }).setDepth(DEPTHS.VFX + 3);

    this.fireEmitter = scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_smoke_puff',
      emitting: false,
      speed: { min: 45, max: 210 },
      angle: { min: 195, max: 345 },
      gravityY: -120,
      scale: { start: 0.55, end: 1.45 },
      alpha: { start: 0.92, end: 0 },
      lifespan: { min: 320, max: 620 },
      color: [0xfff2c2, 0xf29f3d, 0xba4326, 0x3b2620],
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 110,
    }).setDepth(DEPTHS.VFX + 1);

    this.sparkEmitter = scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_tracer',
      emitting: false,
      speed: { min: 160, max: 460 },
      angle: { min: 185, max: 355 },
      gravityY: 680,
      rotate: { onEmit: (p) => (p && (p.velocityX !== 0 || p.velocityY !== 0) ? Phaser.Math.RadToDeg(Math.atan2(p.velocityY, p.velocityX)) : 0) },
      scaleX: { start: 0.55, end: 0.14 },
      scaleY: { start: 0.48, end: 0.14 },
      alpha: { start: 1.0, end: 0 },
      lifespan: { min: 260, max: 560 },
      color: [0xfff6d8, 0xffaa38, 0xd45824],
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 120,
    }).setDepth(DEPTHS.VFX + 2);

    this.smokeEmitter = scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_smoke_puff',
      emitting: false,
      speedX: { min: -65, max: 40 },
      speedY: { min: -135, max: -45 },
      scale: { start: 0.65, end: 2.2 },
      alpha: { start: 0.52, end: 0 },
      lifespan: { min: 1100, max: 2100 },
      tint: 0x2c2926,
      maxAliveParticles: 95,
    }).setDepth(DEPTHS.VFX);

    this.shrapnelEmitter = scene.add.particles(0, 0, ATLAS_META.key, {
      frame: 'fx_shrapnel',
      emitting: false,
      speed: { min: 140, max: 380 },
      angle: { min: 200, max: 340 },
      gravityY: 980,
      rotate: { min: -360, max: 360 },
      scale: { start: 0.75, end: 0.35 },
      alpha: { start: 1, end: 0 },
      lifespan: { min: 650, max: 1150 },
      maxAliveParticles: 60,
    }).setDepth(DEPTHS.VFX + 1);
  }

  public triggerExplosion(worldX: number, worldY: number, scale = 1.0, camCenterX = worldX, heavy = true): void {
    // Stage 1: Core flash + transient light spike
    this.flashEmitter.setParticleScale(1.8 * scale, 0.35 * scale);
    this.flashEmitter.explode(1, worldX, worldY);
    if (this.useLighting && this.scene.lights.active) {
      try {
        const lgt = this.scene.lights.addLight(worldX, worldY, 260 * scale, 0xffaa48, 3.6 * scale);
        this.scene.tweens.add({
          targets: lgt,
          intensity: 0,
          radius: 80,
          duration: 210,
          onComplete: () => this.scene.lights.removeLight(lgt),
        });
      } catch {
        // ignore if max lights reached
      }
    }

    // Stage 2: Perspective-elliptical shockwave ring + shader refraction pulse
    const ring = this.scene.add.image(worldX, Math.min(PHYSICS.GROUND_Y, worldY + 12), ATLAS_META.key, 'fx_shock_ring');
    ring.setDepth(DEPTHS.VFX + 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.88);
    ring.setScale(0.25 * scale, 0.25 * scale);
    this.activeRings.push({ img: ring, t: 0, maxScale: 2.35 * scale });

    const cam = this.scene.cameras.main;
    const screenX = (worldX - cam.worldView.x) / Math.max(1, cam.worldView.width);
    const screenY = (worldY - cam.worldView.y) / Math.max(1, cam.worldView.height);
    if (heavy && this.postFx.shockHeat && screenX > -0.1 && screenX < 1.1) {
      this.postFx.shockHeat.triggerShockwave(screenX, screenY, 0.015 * Math.min(1.5, scale));
      this.postFx.triggerConcussion(Math.round(68 * Math.min(1.4, scale)));
    }

    // Stage 3: Amber-crimson fireball
    this.fireEmitter.explode(Math.round(11 * scale), worldX, worldY);

    // Stage 4: Velocity-stretched sparks & flying shrapnel shards
    this.sparkEmitter.explode(Math.round(18 * scale), worldX, worldY);
    this.shrapnelEmitter.explode(Math.round(7 * scale), worldX, worldY);

    // Stage 5: Wind-bent soot smoke column
    this.smokeEmitter.explode(Math.round(8 * scale), worldX, worldY - 8);

    // Stage 6: Permanent perspective-squashed crater decal baked into RoadRenderer DynamicTexture
    if (Math.abs(worldY - PHYSICS.GROUND_Y) < 95) {
      this.road.stampDecal('fx_crater_decal', worldX, PHYSICS.GROUND_Y, 0.72 * scale, 0.82);
    }

    // Stage 7: Voice-capped spatial stereo-panned explosion audio
    const dx = worldX - camCenterX;
    this.audio.playExplosion(scale, {
      pan: Math.max(-0.9, Math.min(0.9, dx / 520)),
      distance: Math.abs(dx),
    });
  }

  public spawnMuzzleFlash(worldX: number, worldY: number, angleRad: number, heavy = false): void {
    const fl = this.scene.add.image(worldX, worldY, ATLAS_META.key, 'fx_muzzle_flash');
    fl.setOrigin(0.08, 0.5).setRotation(angleRad).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTHS.VFX + 2);
    const sc = heavy ? 0.65 : 0.42;
    fl.setScale(sc * (0.9 + Math.random() * 0.25), sc * (0.85 + Math.random() * 0.3));
    this.scene.tweens.add({
      targets: fl,
      alpha: 0,
      scaleX: sc * 1.25,
      duration: 55,
      onComplete: () => fl.destroy(),
    });
  }

  public spawnImpact(worldX: number, worldY: number, material: 'metal' | 'dirt' | 'flesh', normalAngle = -Math.PI * 0.5): void {
    if (material === 'metal') {
      this.sparkEmitter.explode(6, worldX, worldY);
    } else if (material === 'flesh') {
      const puffs = this.scene.add.particles(worldX, worldY, ATLAS_META.key, {
        frame: 'fx_smoke_puff',
        emitting: false,
        speed: { min: 45, max: 135 },
        angle: { min: Phaser.Math.RadToDeg(normalAngle) - 45, max: Phaser.Math.RadToDeg(normalAngle) + 45 },
        scale: { start: 0.14, end: 0.38 },
        alpha: { start: 0.72, end: 0 },
        lifespan: 260,
        tint: 0x7a1c1a,
        maxAliveParticles: 18,
      }).setDepth(DEPTHS.VFX + 1);
      puffs.explode(4);
      this.scene.time.delayedCall(340, () => puffs.destroy());
    } else {
      this.smokeEmitter.emitParticleAt(worldX, worldY, 2);
      if (Math.abs(worldY - PHYSICS.GROUND_Y) < 16) {
        this.road.stampDecal('fx_scorch_decal', worldX, PHYSICS.GROUND_Y, 0.22, 0.38);
      }
    }
  }

  public spawnShellCasing(worldX: number, worldY: number, facing: 1 | -1): void {
    this.spawnDroppedProp('fx_shell', worldX, worldY, -facing * (85 + Math.random() * 55), -190 - Math.random() * 65, 11, 0.75, 2.8);
  }

  public spawnMagDrop(worldX: number, worldY: number, facing: 1 | -1): void {
    this.spawnDroppedProp('prop_mag', worldX, worldY, -facing * (38 + Math.random() * 25), -120, 6.5, 0.34, 4.5);
  }

  public spawnSmokePuff(worldX: number, worldY: number, count = 1, fire = false): void {
    if (fire) this.fireEmitter.explode(count, worldX, worldY);
    else this.smokeEmitter.explode(count, worldX, worldY);
  }

  public spawnEnemyDeath(
    variant: DeathVariant,
    worldX: number,
    worldY: number,
    facing: 1 | -1,
    headFrame: string,
    torsoFrame: string,
    weaponFrame: string,
  ): void {
    const dir = -facing;
    if (variant === 'headshot') {
      // Snap-back helmet pop + bright crisp kill puff!
      this.spawnDroppedProp(headFrame, worldX, worldY - 76, dir * (135 + Math.random() * 60), -340, 12, 0.24, 5.5);
      this.spawnDroppedProp(torsoFrame, worldX, worldY - 40, dir * 55, -135, 3.8, 0.28, 5.5);
      this.spawnImpact(worldX, worldY - 74, 'flesh', -Math.PI * 0.5);
    } else if (variant === 'explosive') {
      // Dramatic parabolic launch across road
      this.spawnDroppedProp(torsoFrame, worldX, worldY - 42, dir * (220 + Math.random() * 140), -440 - Math.random() * 90, 9.5, 0.28, 5.5);
      this.spawnDroppedProp(headFrame, worldX, worldY - 72, dir * (160 + Math.random() * 120), -480, 13, 0.22, 5.5);
      this.sparkEmitter.explode(10, worldX, worldY - 40);
    } else if (variant === 'heavy_armor') {
      // Sparking armor breakdown + heavy thud
      this.sparkEmitter.explode(16, worldX, worldY - 45);
      this.smokeEmitter.explode(6, worldX, worldY - 45);
      this.spawnDroppedProp(torsoFrame, worldX, worldY - 46, dir * 32, -80, 2.2, 0.30, 6.0);
    } else {
      // Crisp ballistic drop
      this.spawnDroppedProp(torsoFrame, worldX, worldY - 40, dir * 48, -90, 3.1, 0.27, 5.0);
    }
    // Always drop weapon onto midLaneY (bounces & settles flush with MULTIPLY shadow!)
    this.spawnDroppedProp(weaponFrame, worldX, worldY - 42, dir * (65 + Math.random() * 55), -210, 7.2, 0.24, 5.5);
  }

  public spawnDroppedProp(
    frame: string,
    x: number,
    y: number,
    vx: number,
    vy: number,
    vrot: number,
    scale: number,
    maxLife: number,
  ): void {
    // Cap total dropped clutter for stable mobile FPS!
    while (this.droppedProps.length >= this.maxDropped) {
      const oldest = this.droppedProps.shift()!;
      oldest.img.destroy();
      oldest.shadow.destroy();
    }
    const img = this.scene.add.image(x, y, ATLAS_META.key, frame);
    img.setScale(scale).setDepth(DEPTHS.DROPPED_GEAR);
    if (this.useLighting && frame !== 'fx_shell') img.setLighting(true);
    const halfH = Math.max(3, (img.displayHeight || 16) * 0.44);
    const shadow = createContactShadow(this.scene, x, PHYSICS.GROUND_Y + 2, Math.max(12, img.displayWidth * 0.9), 9);

    this.droppedProps.push({
      img,
      shadow,
      matterBody: null,
      x,
      y,
      vx,
      vy,
      rot: 0,
      vrot,
      life: maxLife,
      maxLife,
      settled: false,
      halfH,
    });
  }

  public update(dt: number): void {
    // 1. Expanding elliptical shockwave rings
    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      r.t += dt * 3.1;
      if (r.t >= 1) {
        r.img.destroy();
        this.activeRings.splice(i, 1);
      } else {
        const s = 0.25 + r.maxScale * Phaser.Math.Easing.Quartic.Out(r.t);
        r.img.setScale(s, s * 0.92);
        r.img.setAlpha(Math.max(0, (1 - r.t) * 0.85));
      }
    }

    // 2. Dropped bouncing weapons/helmets/shells/mags settled flush on midLaneY
    for (let i = this.droppedProps.length - 1; i >= 0; i--) {
      const p = this.droppedProps[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.img.destroy();
        p.shadow.destroy();
        this.droppedProps.splice(i, 1);
        continue;
      }
      if (!p.settled) {
        p.vy += PHYSICS.SHELL_GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        const floorY = PHYSICS.GROUND_Y - p.halfH;
        if (p.y >= floorY) {
          p.y = floorY;
          if (Math.abs(p.vy) > 65) {
            p.vy = -p.vy * 0.42;
            p.vx *= 0.62;
            p.vrot *= 0.6;
          } else {
            p.vy = 0;
            p.vx = 0;
            p.vrot = 0;
            p.settled = true;
            // Flatten dropped items naturally on asphalt
            p.rot = Math.round(p.rot / Math.PI) * Math.PI + (Math.random() - 0.5) * 0.16;
            p.img.setDepth(DEPTHS.CORPSES);
          }
        }
      }
      p.img.setPosition(p.x, p.y).setRotation(p.rot);
      if (p.life < 1.1) {
        const a = Math.max(0, p.life / 1.1);
        p.img.setAlpha(a);
        p.shadow.setAlpha(a * 0.5);
      } else {
        updateContactShadow(p.shadow, p.x, p.y + p.halfH, PHYSICS.GROUND_Y + 2, Math.max(14, p.img.displayWidth * 0.85), 8);
      }
    }
  }

  public getStats(): { droppedProps: number; activeRings: number } {
    return { droppedProps: this.droppedProps.length, activeRings: this.activeRings.length };
  }

  public isMatterEnabled(): boolean {
    return this.useMatter;
  }

  public destroy(): void {
    this.flashEmitter.destroy();
    this.fireEmitter.destroy();
    this.sparkEmitter.destroy();
    this.smokeEmitter.destroy();
    this.shrapnelEmitter.destroy();
    this.activeRings.forEach((r) => r.img.destroy());
    this.activeRings = [];
    this.droppedProps.forEach((p) => {
      p.img.destroy();
      p.shadow.destroy();
    });
    this.droppedProps = [];
  }
}
