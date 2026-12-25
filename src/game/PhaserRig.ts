import Phaser from 'phaser';
import { ATLAS_META, WEAPON_RIG_CONFIGS, type WeaponRigConfig } from '../data/atlasManifest';
import { ARASH_RIG, ENEMY_RIGS, solveTwoBoneIK, type RigPartSet, type SkeletonPoseState } from '../engine/SkeletonRig';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { PHYSICS } from '../config/physicsConfig';
import type { EnemyType } from '../config/campaign';
import { ASSET_MANIFEST } from '../data/assetManifest';

export interface RigDebugInfo {
  shoulder: { x: number; y: number };
  elbowFront: { x: number; y: number };
  handFront: { x: number; y: number };
  elbowBack: { x: number; y: number };
  handBack: { x: number; y: number };
  muzzle: { x: number; y: number };
  eject: { x: number; y: number };
  magWell: { x: number; y: number };
  aimLocalAngle: number;
  facing: 1 | -1;
}

interface JointCap {
  x: number;
  y: number;
  r: number;
  col: number;
}

/**
 * Flip-safe, normal-mapped, analytical 2-Bone IK humanoid character rig for Phaser v4.3.0.
 * Zero duplicate shadow drawing (GameScene renders the sole un-lit MULTIPLY contact shadow!).
 */
export class PhaserRig {
  public readonly container: Phaser.GameObjects.Container;
  private readonly parts: RigPartSet;
  private readonly isPlayer: boolean;
  private readonly useLighting: boolean;
  private readonly useSelfShadow: boolean;
  private readonly scene: Phaser.Scene;

  private backThigh: Phaser.GameObjects.Image;
  private backShin: Phaser.GameObjects.Image;
  private frontThigh: Phaser.GameObjects.Image;
  private frontShin: Phaser.GameObjects.Image;
  private torso: Phaser.GameObjects.Image;
  private head: Phaser.GameObjects.Image;
  private armBackUpper: Phaser.GameObjects.Image;
  private armBackLower: Phaser.GameObjects.Image;
  private armFrontUpper: Phaser.GameObjects.Image;
  private armFrontLower: Phaser.GameObjects.Image;
  private weapon: Phaser.GameObjects.Image;
  private jointGfx: Phaser.GameObjects.Graphics;

  private activeWeaponKey: string;
  private activeWeaponLen: number;
  private activeWeaponRig: WeaponRigConfig;
  private allSprites: Phaser.GameObjects.Image[] = [];
  private lastDebug: RigDebugInfo = {
    shoulder: { x: 0, y: 0 },
    elbowFront: { x: 0, y: 0 },
    handFront: { x: 0, y: 0 },
    elbowBack: { x: 0, y: 0 },
    handBack: { x: 0, y: 0 },
    muzzle: { x: 0, y: 0 },
    eject: { x: 0, y: 0 },
    magWell: { x: 0, y: 0 },
    aimLocalAngle: 0,
    facing: 1,
  };
  private secondaryBob = 0;
  private secondaryVel = 0;

  constructor(
    scene: Phaser.Scene,
    kind: 'arash' | EnemyType,
    depth: number,
    useLighting: boolean,
    useSelfShadow: boolean,
  ) {
    this.scene = scene;
    this.isPlayer = kind === 'arash';
    this.useLighting = useLighting && scene.renderer.type === Phaser.WEBGL;
    this.useSelfShadow = useSelfShadow && this.useLighting;

    if (kind === 'arash') {
      this.parts = ARASH_RIG;
      this.activeWeaponKey = WEAPONS.rifle.assetKey;
      this.activeWeaponLen = WEAPONS.rifle.drawLength * 1.05;
    } else {
      const def = ENEMY_RIGS[kind];
      this.parts = def.parts;
      this.activeWeaponKey = def.weaponKey;
      this.activeWeaponLen = def.weaponLen * 1.04;
    }
    this.activeWeaponRig = WEAPON_RIG_CONFIGS[this.activeWeaponKey] ?? WEAPON_RIG_CONFIGS.weapon_rifle;

    this.container = scene.add.container(0, 0).setDepth(depth);
    this.jointGfx = scene.add.graphics();

    const mk = (frame: string, ox = 0.5, oy = 0.5): Phaser.GameObjects.Image => {
      const im = scene.add.image(0, 0, ATLAS_META.key, frame);
      im.setOrigin(ox, oy);
      if (this.useLighting) {
        im.setLighting(true);
        if (this.useSelfShadow) {
          im.setSelfShadow(true, 0.25, 0.45);
        }
      }
      this.allSprites.push(im);
      return im;
    };

    const m = (k: keyof typeof ASSET_MANIFEST) => ASSET_MANIFEST[k];

    // Order from back -> front (weapon z-order seats far/support arm behind weapon, near/trigger arm in front!)
    this.armBackUpper = mk(this.parts.armBackUpper, m(this.parts.armBackUpper).pivotX, m(this.parts.armBackUpper).pivotY);
    this.armBackLower = mk(this.parts.armBackLower, m(this.parts.armBackLower).pivotX, m(this.parts.armBackLower).pivotY);
    this.backThigh = mk(this.parts.thigh, m(this.parts.thigh).pivotX, m(this.parts.thigh).pivotY);
    this.backShin = mk(this.parts.shin, m(this.parts.shin).pivotX, m(this.parts.shin).pivotY);
    this.frontThigh = mk(this.parts.thigh, m(this.parts.thigh).pivotX, m(this.parts.thigh).pivotY);
    this.frontShin = mk(this.parts.shin, m(this.parts.shin).pivotX, m(this.parts.shin).pivotY);
    this.torso = mk(this.parts.torso, m(this.parts.torso).pivotX, m(this.parts.torso).pivotY);
    this.head = mk(this.parts.head, m(this.parts.head).pivotX, m(this.parts.head).pivotY);
    this.weapon = mk(this.activeWeaponKey, this.activeWeaponRig.shoulderAnchor.x, this.activeWeaponRig.shoulderAnchor.y);
    this.armFrontUpper = mk(this.parts.armFrontUpper, m(this.parts.armFrontUpper).pivotX, m(this.parts.armFrontUpper).pivotY);
    this.armFrontLower = mk(this.parts.armFrontLower, m(this.parts.armFrontLower).pivotX, m(this.parts.armFrontLower).pivotY);

    // Depth-darken back limbs slightly for instant silhouette separation
    this.backThigh.setTint(0xa8a6a2);
    this.backShin.setTint(0xa8a6a2);
    this.armBackUpper.setTint(0x9e9c98);
    this.armBackLower.setTint(0x9e9c98);

    this.container.add([
      this.backThigh,
      this.backShin,
      this.armBackUpper,
      this.armBackLower,
      this.frontThigh,
      this.frontShin,
      this.torso,
      this.head,
      this.weapon,
      this.armFrontUpper,
      this.armFrontLower,
      this.jointGfx,
    ]);
  }

  public setWeapon(weaponId: WeaponId): void {
    const w = WEAPONS[weaponId];
    if (this.activeWeaponKey === w.assetKey) return;
    this.activeWeaponKey = w.assetKey;
    this.activeWeaponLen = w.drawLength * 1.05;
    this.activeWeaponRig = WEAPON_RIG_CONFIGS[w.assetKey] ?? WEAPON_RIG_CONFIGS.weapon_rifle;
    this.weapon.setFrame(w.assetKey);
    this.weapon.setOrigin(this.activeWeaponRig.shoulderAnchor.x, this.activeWeaponRig.shoulderAnchor.y);
  }

  public setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
  }

  public setVisible(v: boolean): void {
    this.container.setVisible(v);
  }

  public setAlpha(a: number): void {
    this.container.setAlpha(a);
  }

  public update(worldX: number, worldY: number, pose: SkeletonPoseState, dt: number): RigDebugInfo {
    this.container.setPosition(worldX, worldY);
    const sc = this.parts.scale * (PHYSICS.CHARACTER_SCALE / 1.24);
    const facing = pose.facing;
    const isCrouch = pose.crouchBlend;
    const isAir = pose.airBlend;
    const isBackpedal = pose.vx * facing < -18;

    // Velocity-matched subtle secondary follow-through bob on vest/torso/head
    const targetBob = isAir ? Math.max(-4, Math.min(4, pose.vy * 0.008)) : Math.sin(pose.gaitPhase * 2) * pose.gaitBlend * 2.4;
    const springF = (targetBob - this.secondaryBob) * 65 - this.secondaryVel * 11;
    this.secondaryVel += springF * dt;
    this.secondaryBob += this.secondaryVel * dt;

    // Flip container horizontally cleanly (weapons flip via container scaleX so NEVER upside-down when aiming left!)
    this.container.setScale(facing, 1);

    // Local aim angle relative to facing (+right inside flipped container space!)
    let aimCos = Math.cos(pose.aimAngleWorld) * facing;
    let aimSin = Math.sin(pose.aimAngleWorld);
    if (aimCos < 0.08) aimCos = 0.08; // safety against vertical flip flicker
    let aimLocal = Math.atan2(aimSin, aimCos);
    aimLocal = Math.max(-1.28, Math.min(1.18, aimLocal));

    // Pelvic & leg heights (hips stand slightly lower when crouched, dip on land compression)
    const standingPelvisY = -(this.parts.thighLen + this.parts.shinLen - 4) * (sc / 1.14);
    const pelvisY = standingPelvisY + isCrouch * 22 + pose.landDip + this.secondaryBob * 0.7;

    // Stride gait angles driven by velocity-matched gaitPhase (zero moonwalking!)
    const strideAmp = (isBackpedal ? 0.56 : 0.72) * (1 - isCrouch * 0.35) * pose.gaitBlend * (1 - isAir);
    const phaseDir = isBackpedal ? -pose.gaitPhase : pose.gaitPhase;

    const drawLeg = (thigh: Phaser.GameObjects.Image, shin: Phaser.GameObjects.Image, phaseOffset: number, hipX: number): { knee: { x: number; y: number } } => {
      let thAng = Math.sin(phaseDir + phaseOffset) * strideAmp;
      let knAng = Math.max(0.08, -Math.sin(phaseDir + phaseOffset - 0.85) * strideAmp * 1.15);
      if (isCrouch > 0.05) {
        thAng = thAng * (1 - isCrouch) + (phaseOffset === 0 ? -0.62 : -0.18) * isCrouch;
        knAng = knAng * (1 - isCrouch) + (phaseOffset === 0 ? 1.18 : 0.92) * isCrouch;
      }
      if (isAir > 0.05) {
        const up = pose.vy < 0 ? 1 : -1;
        thAng = thAng * (1 - isAir) + (phaseOffset === 0 ? -0.58 * up : 0.28 * up) * isAir;
        knAng = knAng * (1 - isAir) + (phaseOffset === 0 ? 0.95 : 0.45) * isAir;
      }
      const thighLen = this.parts.thighLen * (sc / 1.12);
      const shinLen = this.parts.shinLen * (sc / 1.12);
      thigh.setPosition(hipX, pelvisY);
      thigh.setDisplaySize(thighLen * 0.62, thighLen * 1.18);
      // Local angle where 0 = straight down!
      thigh.setRotation(-thAng);
      const kx = hipX + Math.sin(thAng) * thighLen;
      const ky = pelvisY + Math.cos(thAng) * thighLen;
      shin.setPosition(kx, ky);
      shin.setDisplaySize(shinLen * 0.72, shinLen * 1.14);
      shin.setRotation(-(thAng - knAng));
      return { knee: { x: kx, y: ky } };
    };

    const backLeg = drawLeg(this.backThigh, this.backShin, Math.PI, -4);
    const frontLeg = drawLeg(this.frontThigh, this.frontShin, 0, 4);

    // Torso lean tracks aim within human spine limits (-0.31..+0.38 rad) + flinch + breath
    const breath = Math.sin(pose.breathTime * 2.5) * 1.25;
    const spineLean = Math.max(-0.26, Math.min(0.32, aimLocal * 0.28)) + isCrouch * 0.16 + pose.flinchAngle * facing - (pose.peekLift ?? 0) * 0.12;
    const torsoH = this.parts.torsoH * (sc / 1.12);
    const torsoW = torsoH * 0.86;
    this.torso.setPosition(0, pelvisY + 3 + breath * 0.5);
    this.torso.setDisplaySize(torsoW, torsoH * 1.18);
    this.torso.setRotation(spineLean);

    // Head tracks aim within natural neck limits (-0.52..+0.55 rad)
    const neckLocalX = Math.sin(spineLean) * torsoH * 0.90;
    const neckLocalY = pelvisY + 3 + breath * 0.5 - Math.cos(spineLean) * torsoH * 0.88;
    const headPitch = Math.max(-0.48, Math.min(0.52, aimLocal * 0.58 - spineLean * 0.5));
    this.head.setPosition(neckLocalX, neckLocalY + 2);
    this.head.setDisplaySize(torsoW * 0.72, torsoW * 0.82);
    this.head.setRotation(spineLean * 0.45 + headPitch);

    // Shoulder socket positions (buttstock seats firmly in shoulder pocket!)
    const shoulderFrontX = neckLocalX + Math.sin(spineLean + 0.12) * -6 + 4;
    const shoulderFrontY = neckLocalY + Math.cos(spineLean) * 8;
    const shoulderBackX = shoulderFrontX + 8;
    const shoulderBackY = shoulderFrontY - 2;

    // Weapon transform: anchored at shoulder pocket + recoil impulse + reload dip!
    const reloadDip = pose.reloadBlend * 0.52;
    const weaponAngle = aimLocal - pose.recoilLift + reloadDip;
    const wAsset = ASSET_MANIFEST[this.activeWeaponKey as keyof typeof ASSET_MANIFEST];
    const wDrawW = this.activeWeaponLen * (PHYSICS.CHARACTER_SCALE / 1.24);
    const wDrawH = wDrawW * (wAsset ? wAsset.h / wAsset.w : 0.34);

    // Seat buttstock into shoulder pocket and pull back on recoil
    const recoilX = -Math.cos(weaponAngle) * pose.recoilOffset;
    const recoilY = -Math.sin(weaponAngle) * pose.recoilOffset;
    const wx = shoulderFrontX + recoilX + (pose.throwBlend > 0.1 ? -4 : 0);
    const wy = shoulderFrontY + 2 + recoilY + pose.reloadBlend * 7;
    this.weapon.setPosition(wx, wy);
    this.weapon.setDisplaySize(wDrawW, wDrawH);
    this.weapon.setRotation(weaponAngle);

    // Transform calibrated weapon rig anchors into rig-local space!
    const rig = this.activeWeaponRig;
    const toRig = (nx: number, ny: number): { x: number; y: number } => {
      const lx = (nx - rig.shoulderAnchor.x) * wDrawW;
      const ly = (ny - rig.shoulderAnchor.y) * wDrawH;
      const c = Math.cos(weaponAngle);
      const s = Math.sin(weaponAngle);
      return { x: wx + lx * c - ly * s, y: wy + lx * s + ly * c };
    };

    const gripPos = toRig(rig.rearGrip.x, rig.rearGrip.y);
    // During reload, support hand drops slightly downward toward mag well!
    const foreTarget =
      pose.reloadBlend > 0.15
        ? toRig(rig.magWell.x, rig.magWell.y + pose.reloadBlend * 0.38)
        : toRig(rig.foreGrip.x, rig.foreGrip.y);

    // Analytical 2-Bone IK with downward anatomical elbow pole vector (bendDir = +1 in Y-down local space!)
    const uScale = this.parts.armDrawScale * (PHYSICS.CHARACTER_SCALE / 1.24);
    const upperFrontMeta = ASSET_MANIFEST[this.parts.armFrontUpper] as { w: number; h: number; pivotX: number; boneEndX?: number };
    const lowerFrontMeta = ASSET_MANIFEST[this.parts.armFrontLower] as { w: number; h: number; pivotX: number; boneEndX?: number };
    const upperBackMeta = ASSET_MANIFEST[this.parts.armBackUpper] as { w: number; h: number; pivotX: number; boneEndX?: number };
    const lowerBackMeta = ASSET_MANIFEST[this.parts.armBackLower] as { w: number; h: number; pivotX: number; boneEndX?: number };

    const l1F = upperFrontMeta.w * ((upperFrontMeta.boneEndX ?? 0.7) - upperFrontMeta.pivotX) * uScale * 1.15;
    const l2F = lowerFrontMeta.w * ((lowerFrontMeta.boneEndX ?? 0.8) - lowerFrontMeta.pivotX) * uScale * 1.15;
    const l1B = upperBackMeta.w * ((upperBackMeta.boneEndX ?? 0.7) - upperBackMeta.pivotX) * uScale * 1.15;
    const l2B = lowerBackMeta.w * ((lowerBackMeta.boneEndX ?? 0.8) - lowerBackMeta.pivotX) * uScale * 1.15;

    // bendDir = +1 enforces downward-bending anatomical elbows on BOTH left & right facings (inside flipped container!)
    const ikFront = solveTwoBoneIK(shoulderFrontX, shoulderFrontY, gripPos.x, gripPos.y, l1F, l2F, 1);
    const ikBack = solveTwoBoneIK(shoulderBackX, shoulderBackY, foreTarget.x, foreTarget.y, l1B, l2B, 1);

    const placeLimb = (
      img: Phaser.GameObjects.Image,
      meta: { w: number; h: number },
      sx: number,
      sy: number,
      ex: number,
      ey: number,
    ) => {
      const ang = Math.atan2(ey - sy, ex - sx);
      img.setPosition(sx, sy);
      img.setDisplaySize(meta.w * uScale, meta.h * uScale);
      img.setRotation(ang);
    };

    placeLimb(this.armFrontUpper, upperFrontMeta, shoulderFrontX, shoulderFrontY, ikFront.elbowX, ikFront.elbowY);
    placeLimb(this.armFrontLower, lowerFrontMeta, ikFront.elbowX, ikFront.elbowY, ikFront.handX, ikFront.handY);
    placeLimb(this.armBackUpper, upperBackMeta, shoulderBackX, shoulderBackY, ikBack.elbowX, ikBack.elbowY);
    placeLimb(this.armBackLower, lowerBackMeta, ikBack.elbowX, ikBack.elbowY, ikBack.handX, ikBack.handY);

    // Subtle shaded rounded joint caps at shoulders, elbows, and knees to hide seams on extreme poses
    this.jointGfx.clear();
    const jc = parseInt(this.parts.jointColor.replace('#', ''), 16);
    const caps: JointCap[] = [
      { x: backLeg.knee.x, y: backLeg.knee.y, r: 4.5, col: jc },
      { x: frontLeg.knee.x, y: frontLeg.knee.y, r: 5.0, col: jc },
      { x: shoulderBackX, y: shoulderBackY, r: 4.6, col: jc },
      { x: ikBack.elbowX, y: ikBack.elbowY, r: 4.0, col: jc },
      { x: shoulderFrontX, y: shoulderFrontY, r: 5.2, col: jc },
      { x: ikFront.elbowX, y: ikFront.elbowY, r: 4.2, col: jc },
    ];
    for (const c of caps) {
      this.jointGfx.fillStyle(c.col, 0.92);
      this.jointGfx.fillCircle(c.x, c.y, c.r);
    }

    // Warm amber/crimson hit rim-flash (Phaser 4.3 MULTIPLY_ADD / TINT — never white rectangle!)
    if (this.scene.renderer.type === Phaser.WEBGL) {
      if (pose.hitFlash > 0.04) {
        const flashCol = this.isPlayer ? 0xcc3828 : 0xe89038;
        for (const s of this.allSprites) {
          s.setTint(flashCol);
          s.setTintMode(Phaser.TintModes.MULTIPLY_ADD);
        }
      } else {
        for (const s of this.allSprites) {
          const isBack = s === this.backThigh || s === this.backShin || s === this.armBackUpper || s === this.armBackLower;
          s.setTint(isBack ? 0xa2a09c : 0xffffff);
          s.setTintMode(Phaser.TintModes.MULTIPLY);
        }
      }
    }

    // World sockets + MUZZLE-TO-ASPHALT CLAMP so crouched steep downward shots NEVER spawn underground!
    const rawMuzzle = toRig(rig.muzzleTip.x, rig.muzzleTip.y);
    const rawEject = toRig(rig.ejectionPort.x, rig.ejectionPort.y);
    const rawMag = toRig(rig.magWell.x, rig.magWell.y);
    const toWorld = (pt: { x: number; y: number }) => ({
      x: worldX + pt.x * facing,
      y: Math.min(PHYSICS.GROUND_Y - rig.muzzleHeightClamp, worldY + pt.y),
    });

    this.lastDebug = {
      shoulder: { x: worldX + shoulderFrontX * facing, y: worldY + shoulderFrontY },
      elbowFront: { x: worldX + ikFront.elbowX * facing, y: worldY + ikFront.elbowY },
      handFront: { x: worldX + ikFront.handX * facing, y: worldY + ikFront.handY },
      elbowBack: { x: worldX + ikBack.elbowX * facing, y: worldY + ikBack.elbowY },
      handBack: { x: worldX + ikBack.handX * facing, y: worldY + ikBack.handY },
      muzzle: toWorld(rawMuzzle),
      eject: { x: worldX + rawEject.x * facing, y: worldY + rawEject.y },
      magWell: { x: worldX + rawMag.x * facing, y: worldY + rawMag.y },
      aimLocalAngle: aimLocal,
      facing,
    };
    return this.lastDebug;
  }

  public getLastDebug(): RigDebugInfo {
    return this.lastDebug;
  }

  public destroy(): void {
    this.container.destroy(true);
  }
}
