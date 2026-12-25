import Phaser from 'phaser';
import { ATLAS_META } from '../data/atlasManifest';
import { BossEntity } from '../engine/BossRig';
import { PHYSICS } from '../config/physicsConfig';
import { createContactShadow, DEPTHS, updateContactShadow } from './RoadRenderer';
import { solveTwoBoneIK } from '../engine/SkeletonRig';

// Synchronized boss sprite scale matching BossRig.ts hitboxes
const SC = 1.15;

export class PhaserBoss {
  public readonly entity: BossEntity;
  public readonly container: Phaser.GameObjects.Container;
  public readonly shadow: Phaser.GameObjects.Image;

  private readonly scene: Phaser.Scene;
  private readonly useLighting: boolean;
  private hull: Phaser.GameObjects.Image;
  private turret: Phaser.GameObjects.Image | null = null;
  private cannon: Phaser.GameObjects.Image | null = null;
  private secondary: Phaser.GameObjects.Image | null = null; // mg_pod / rocket_pod / mortar
  private rotorHub: Phaser.GameObjects.Image | null = null;
  private rotorBlur: Phaser.GameObjects.Image | null = null;
  private tailRotor: Phaser.GameObjects.Image | null = null;
  private coreBayGfx: Phaser.GameObjects.Graphics | null = null;
  private coreImg: Phaser.GameObjects.Image | null = null;
  private coreDoorLeft: Phaser.GameObjects.Rectangle | null = null;
  private coreDoorRight: Phaser.GameObjects.Rectangle | null = null;
  private wheels: Phaser.GameObjects.Image[] = [];
  private treadGfx: Phaser.GameObjects.Graphics | null = null;
  private mechLegBackU: Phaser.GameObjects.Image | null = null;
  private mechLegBackL: Phaser.GameObjects.Image | null = null;
  private mechLegFrontU: Phaser.GameObjects.Image | null = null;
  private mechLegFrontL: Phaser.GameObjects.Image | null = null;
  private telegraphGfx: Phaser.GameObjects.Graphics;
  private allSprites: Phaser.GameObjects.Image[] = [];
  private rotorScroll = 0;

  constructor(
    scene: Phaser.Scene,
    entity: BossEntity,
    useLighting: boolean,
  ) {
    this.scene = scene;
    this.entity = entity;
    this.useLighting = useLighting && scene.renderer.type === Phaser.WEBGL;
    this.container = scene.add.container(entity.x, entity.y).setDepth(DEPTHS.BOSSES);
    this.telegraphGfx = scene.add.graphics().setDepth(DEPTHS.VFX - 2);
    this.shadow = createContactShadow(
      scene,
      entity.x,
      PHYSICS.GROUND_Y + 2,
      entity.type === 'dreadnought' ? 390 : entity.type === 'tank' ? 330 : entity.type === 'gunship' ? 280 : 210,
      36,
    );

    const mk = (frame: string, ox = 0.5, oy = 0.5): Phaser.GameObjects.Image => {
      const im = scene.add.image(0, 0, ATLAS_META.key, frame);
      im.setOrigin(ox, oy);
      if (this.useLighting) im.setLighting(true);
      this.allSprites.push(im);
      return im;
    };

    if (entity.type === 'tank') {
      this.treadGfx = scene.add.graphics();
      this.hull = mk('boss1_hull', 0.5, 0.88).setDisplaySize(320 * SC, 148 * SC);
      this.turret = mk('boss1_turret', 0.52, 0.68).setDisplaySize(210 * SC, 108 * SC);
      this.cannon = mk('boss1_cannon', 0.94, 0.45).setDisplaySize(218 * SC, 42 * SC);
      this.secondary = mk('boss1_mg_pod', 0.72, 0.35).setDisplaySize(96 * SC, 42 * SC);
      for (let i = 0; i < 5; i++) {
        const w = mk('boss1_wheel', 0.5, 0.5).setDisplaySize(44 * SC, 44 * SC);
        this.wheels.push(w);
      }
      this.container.add([this.treadGfx, this.hull, ...this.wheels, this.cannon, this.turret, this.secondary]);
    } else if (entity.type === 'gunship') {
      this.hull = mk('boss2_hull', 0.5, 0.5).setDisplaySize(325 * SC, 98 * SC);
      this.secondary = mk('boss2_rocket_pod', 0.52, 0.5).setDisplaySize(102 * SC, 66 * SC);
      this.turret = mk('boss2_turret', 0.65, 0.25).setDisplaySize(92 * SC, 42 * SC);
      this.tailRotor = mk('boss2_tail_rotor', 0.5, 0.5).setDisplaySize(54 * SC, 54 * SC);
      // Child-transform mast & spinning blur disc anchored flush to fuselage roof!
      this.rotorHub = mk('boss2_rotor_hub', 0.5, 0.88).setDisplaySize(48 * SC, 56 * SC);
      this.rotorBlur = mk('boss2_rotor_blur', 0.5, 0.5).setDisplaySize(296 * SC, 28 * SC).setAlpha(0.84);
      this.rotorBlur.setLighting(false);
      this.container.add([this.tailRotor, this.rotorHub, this.rotorBlur, this.hull, this.secondary, this.turret]);
    } else if (entity.type === 'mech') {
      this.mechLegBackU = mk('boss3_leg_upper', 0.5, 0.14).setDisplaySize(48 * SC, 128 * SC).setTint(0x9a9894);
      this.mechLegBackL = mk('boss3_leg_lower', 0.34, 0.16).setDisplaySize(94 * SC, 132 * SC).setTint(0x9a9894);
      this.mechLegFrontU = mk('boss3_leg_upper', 0.5, 0.14).setDisplaySize(50 * SC, 130 * SC);
      this.mechLegFrontL = mk('boss3_leg_lower', 0.34, 0.16).setDisplaySize(98 * SC, 136 * SC);
      this.hull = mk('boss3_hull', 0.5, 0.78).setDisplaySize(222 * SC, 174 * SC);
      this.secondary = mk('boss3_mortar', 0.45, 0.82).setDisplaySize(102 * SC, 78 * SC);
      this.cannon = mk('boss3_cannon', 0.28, 0.52).setDisplaySize(172 * SC, 46 * SC);
      this.container.add([
        this.mechLegBackU,
        this.mechLegBackL,
        this.secondary,
        this.hull,
        this.mechLegFrontU,
        this.mechLegFrontL,
        this.cannon,
      ]);
    } else {
      // OP-04 Obsidian Dreadnought with recessed armored core bay + sliding blast doors!
      this.treadGfx = scene.add.graphics();
      this.hull = mk('boss4_hull', 0.5, 0.88).setDisplaySize(392 * SC, 122 * SC);
      this.turret = mk('boss4_turret', 0.48, 0.72).setDisplaySize(196 * SC, 98 * SC);
      this.cannon = mk('boss4_cannon', 0.94, 0.5).setDisplaySize(236 * SC, 40 * SC);
      for (let i = 0; i < 6; i++) {
        this.wheels.push(mk('boss4_wheel', 0.5, 0.5).setDisplaySize(44 * SC, 44 * SC));
      }
      // Recessed dark steel bay housing + animated core + sliding blast doors
      this.coreBayGfx = scene.add.graphics();
      this.coreImg = mk('boss4_core', 0.5, 0.5).setDisplaySize(64 * SC, 58 * SC);
      this.coreImg.setLighting(false);
      // Phaser 4.3 internal Glow filter on exposed cooling core with setPaddingOverride(null)!
      if (scene.renderer.type === Phaser.WEBGL) {
        this.coreImg.enableFilters();
        const glow = this.coreImg.filters?.internal.addGlow(0xd96234, 3, 0, 1, false, 6, 8);
        glow?.setPaddingOverride(null);
      }
      this.coreDoorLeft = scene.add.rectangle(0, 0, 34 * SC, 62 * SC, 0x262930).setStrokeStyle(1.5, 0x565b64);
      this.coreDoorRight = scene.add.rectangle(0, 0, 34 * SC, 62 * SC, 0x262930).setStrokeStyle(1.5, 0x565b64);
      this.container.add([
        this.treadGfx,
        this.hull,
        ...this.wheels,
        this.coreBayGfx,
        this.coreImg,
        this.coreDoorLeft,
        this.coreDoorRight,
        this.cannon,
        this.turret,
      ]);
    }
  }

  public sync(dt: number): void {
    const e = this.entity;
    this.container.setPosition(e.x, e.y);
    this.rotorScroll += e.vx * dt * 0.9;

    // Grounded contact shadow straight beneath boss onto midLaneY (gunship casts road-center shadow!)
    const shadowW = e.type === 'dreadnought' ? 390 : e.type === 'tank' ? 335 : e.type === 'gunship' ? 285 : 210;
    updateContactShadow(this.shadow, e.x, e.y, PHYSICS.GROUND_Y + 2, shadowW, e.type === 'gunship' ? 28 : 38);

    const burnt = e.wreckage || e.dying;
    const flash = e.hitFlash > 0.05;

    if (this.scene.renderer.type === Phaser.WEBGL) {
      for (const s of this.allSprites) {
        if (s === this.coreImg || s === this.rotorBlur) continue;
        if (burnt && e.wreckage) {
          s.setTint(0x464240);
          s.setTintMode(Phaser.TintModes.MULTIPLY);
        } else if (flash) {
          s.setTint(0xe08a34);
          s.setTintMode(Phaser.TintModes.MULTIPLY_ADD);
        } else {
          s.setTint(0xffffff);
          s.setTintMode(Phaser.TintModes.MULTIPLY);
        }
      }
    }

    if (e.type === 'tank') {
      const hr = e.hullRecoil;
      this.hull.setPosition(hr, 4);
      this.turret?.setPosition(hr + 6, -98 * SC + hr * 0.2);
      this.turret?.setVisible(!e.wreckage); // Detached turret flies off on death!
      this.cannon?.setPosition(hr - 22 * SC + e.cannonRecoil, -112 * SC);
      this.cannon?.setRotation(e.turretAngle * 0.25);
      this.cannon?.setVisible(!e.wreckage);
      this.secondary?.setPosition(hr - 64 * SC + e.mgRecoil, -98 * SC);
      this.secondary?.setVisible(!e.wreckage);
      this.wheels.forEach((w, idx) => {
        w.setPosition(hr + (-104 + idx * 52) * SC, -22 * SC);
        w.setRotation(e.wheelRot);
      });
      if (this.treadGfx) {
        this.drawArticulatedTreads(this.treadGfx, hr - 134 * SC, -4 * SC, 268 * SC, 30 * SC, e.wheelRot);
      }
    } else if (e.type === 'gunship') {
      const pitch = e.dying ? Math.min(0.62, e.deathTimer * 0.42) : Math.max(-0.18, Math.min(0.18, e.vx * -0.0012));
      this.container.setRotation(pitch);
      this.hull.setPosition(0, 0);
      this.secondary?.setPosition(-12 * SC, 20 * SC);
      this.turret?.setPosition(-92 * SC, 34 * SC);
      this.turret?.setRotation(Math.max(-0.35, Math.min(0.55, e.turretAngle)));
      this.tailRotor?.setPosition(142 * SC, -26 * SC);
      this.tailRotor?.setRotation(e.rotorPhase * 2.2);
      // Child-transform mast sits flush on fuselage roof socket (NEVER detached gap!)
      this.rotorHub?.setPosition(-12 * SC, -34 * SC);
      this.rotorBlur?.setPosition(-12 * SC, -78 * SC);
      this.rotorBlur?.setScale(Math.abs(Math.cos(e.rotorPhase * 1.4)) * 0.25 + 0.85, 1);
      this.rotorBlur?.setVisible(!e.wreckage && !(e.dying && e.deathTimer > 0.35));
    } else if (e.type === 'mech') {
      const stagger = e.dying ? Math.min(0.42, e.deathTimer * 0.28) : 0;
      const bodyDrop = e.dying ? Math.min(48, e.deathTimer * 24) : 0;
      const bodyY = -114 * SC + Math.sin(e.walkPhase * 2) * 5 + bodyDrop;
      this.hull.setPosition(0, bodyY).setRotation(stagger);
      this.secondary?.setPosition(-28 * SC, bodyY - 58 * SC).setRotation(stagger - 0.12);
      this.cannon?.setPosition(-60 * SC + e.cannonRecoil, bodyY + 6 * SC).setRotation(e.turretAngle * 0.2 + stagger);
      // 2-Bone IK foot planting locked onto groundY (0 in container local space)!
      const stride = 36 * SC;
      const lift = (ph: number) => (Math.sin(ph) > 0 ? Math.sin(ph) * 22 : 0);
      const footLX = -Math.cos(e.walkPhase) * stride;
      const footRX = Math.cos(e.walkPhase) * stride;
      const ikB = solveTwoBoneIK(-16 * SC, bodyY + 12, footLX, -lift(e.walkPhase), 68 * SC, 74 * SC, -1);
      const ikF = solveTwoBoneIK(16 * SC, bodyY + 12, footRX, -lift(e.walkPhase + Math.PI), 68 * SC, 74 * SC, -1);
      this.mechLegBackU?.setPosition(-16 * SC, bodyY + 12).setRotation(Math.atan2(ikB.elbowY - (bodyY + 12), ikB.elbowX - -16 * SC) - Math.PI * 0.5);
      this.mechLegBackL?.setPosition(ikB.elbowX, ikB.elbowY).setRotation(Math.atan2(ikB.handY - ikB.elbowY, ikB.handX - ikB.elbowX) - Math.PI * 0.5);
      this.mechLegFrontU?.setPosition(16 * SC, bodyY + 12).setRotation(Math.atan2(ikF.elbowY - (bodyY + 12), ikF.elbowX - 16 * SC) - Math.PI * 0.5);
      this.mechLegFrontL?.setPosition(ikF.elbowX, ikF.elbowY).setRotation(Math.atan2(ikF.handY - ikF.elbowY, ikF.handX - ikF.elbowX) - Math.PI * 0.5);
    } else {
      // OP-04 Dreadnought
      const hr = e.hullRecoil;
      this.hull.setPosition(hr, 4);
      this.turret?.setPosition(hr + 10, -104 * SC).setVisible(!e.wreckage);
      this.cannon?.setPosition(hr - 36 * SC + e.cannonRecoil, -122 * SC).setVisible(!e.wreckage);
      this.wheels.forEach((w, idx) => {
        w.setPosition(hr + (-132 + idx * 52) * SC, -22 * SC);
        w.setRotation(e.wheelRot);
      });
      if (this.treadGfx) {
        this.drawArticulatedTreads(this.treadGfx, hr - 168 * SC, -4 * SC, 336 * SC, 30 * SC, e.wheelRot);
      }
      // Recessed armored core bay + sliding blast doors gated strictly by e.coreDoorOpen!
      const cx = hr - 8 * SC;
      const cy = -64 * SC;
      if (this.coreBayGfx && this.coreImg && this.coreDoorLeft && this.coreDoorRight) {
        this.coreBayGfx.clear();
        this.coreBayGfx.fillStyle(0x101216, 1);
        this.coreBayGfx.fillRect(cx - 34 * SC, cy - 32 * SC, 68 * SC, 64 * SC);
        this.coreBayGfx.lineStyle(3, 0x3b4048, 1);
        this.coreBayGfx.strokeRect(cx - 35 * SC, cy - 33 * SC, 70 * SC, 66 * SC);
        this.coreImg.setPosition(cx, cy);
        const pulse = 0.72 + Math.sin(performance.now() * 0.012) * 0.25;
        this.coreImg.setAlpha(e.coreDoorOpen > 0.1 ? Math.min(1, e.coreDoorOpen * pulse + 0.2) : 0.05);
        this.coreImg.setTint(e.isCoreOpen() ? 0xff9a52 : 0x554238);
        const slide = e.coreDoorOpen * 30 * SC;
        this.coreDoorLeft.setPosition(cx - 17 * SC - slide, cy);
        this.coreDoorRight.setPosition(cx + 17 * SC + slide, cy);
      }
    }

    // Draw mortar ground warnings & attack telegraphs cleanly in world space
    this.telegraphGfx.clear();
    if (e.telegraphTimer > 0 && !burnt) {
      const a = Math.min(0.85, e.telegraphTimer * 1.4);
      this.telegraphGfx.lineStyle(2.5, 0xe05838, a);
      this.telegraphGfx.strokeCircle(e.x - 108 * SC, e.y - 108 * SC, 14 + Math.sin(performance.now() * 0.03) * 5);
    }
    for (const m of e.mortarTargets) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.028);
      this.telegraphGfx.fillStyle(0xd94e2b, 0.16 + pulse * 0.18);
      this.telegraphGfx.fillEllipse(m.x, PHYSICS.GROUND_Y + 2, 118, 28);
      this.telegraphGfx.lineStyle(2, 0xf2a048, 0.75);
      this.telegraphGfx.strokeEllipse(m.x, PHYSICS.GROUND_Y + 2, 118, 28);
    }
  }

  private drawArticulatedTreads(
    g: Phaser.GameObjects.Graphics,
    x: number,
    bottomY: number,
    w: number,
    h: number,
    wheelRot: number,
  ): void {
    g.clear();
    const topY = bottomY - h;
    // Matte gunmetal armored track housing
    g.fillStyle(0x16181a, 0.96);
    g.fillRoundedRect(x, topY, w, h, h * 0.45);
    g.lineStyle(2, 0x3f4142, 0.9);
    g.strokeRoundedRect(x, topY, w, h, h * 0.45);
    // Animated articulated tread cleats driven by wheel rotation / velocity!
    const spacing = 18;
    const offset = ((wheelRot * 24) % spacing + spacing) % spacing;
    g.fillStyle(0x4b4842, 0.95);
    for (let tx = x + 10 + offset; tx < x + w - 12; tx += spacing) {
      g.fillRect(tx, bottomY - 5, 9, 4);
      g.fillRect(tx, topY + 1, 9, 3);
    }
  }

  public destroy(): void {
    this.container.destroy(true);
    this.shadow.destroy();
    this.telegraphGfx.destroy();
  }
}
