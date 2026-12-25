import type { AssetKey } from '../data/assetManifest';
import type { AssetStore } from './AssetLoader';
import { PHYSICS } from '../config/physicsConfig';
import { WEAPONS, getWeaponAnchors, type WeaponId } from '../config/weapons';
import type { EnemyType } from '../config/campaign';

export interface RigPartSet {
  head: AssetKey;
  torso: AssetKey;
  armBackUpper: AssetKey;
  armBackLower: AssetKey;
  armFrontUpper: AssetKey;
  armFrontLower: AssetKey;
  thigh: AssetKey;
  shin: AssetKey;
  scale: number;
  torsoH: number;
  thighLen: number;
  shinLen: number;
  jointColor: string;
  armDrawScale: number;
}

const CS = PHYSICS.CHARACTER_SCALE; // 1.24 -> ~100px standing hitbox (~19-21% of 915x412 viewport height!)

export const ARASH_RIG: RigPartSet = {
  head: 'arash_head',
  torso: 'arash_torso',
  armBackUpper: 'arash_arm_back_upper',
  armBackLower: 'arash_arm_back_lower',
  armFrontUpper: 'arash_arm_front_upper',
  armFrontLower: 'arash_arm_front_lower',
  thigh: 'arash_leg_thigh',
  shin: 'arash_leg_shin',
  scale: 0.92 * CS,
  torsoH: 37,
  thighLen: 24,
  shinLen: 27,
  jointColor: '#2c3029',
  armDrawScale: 0.25,
};

export const ENEMY_RIGS: Record<EnemyType, { parts: RigPartSet; weaponKey: AssetKey; weaponLen: number }> = {
  rifleman: {
    parts: {
      head: 'rifleman_head',
      torso: 'rifleman_torso',
      armBackUpper: 'tan_arm_back_upper',
      armBackLower: 'tan_arm_back_lower',
      armFrontUpper: 'tan_arm_front_upper',
      armFrontLower: 'tan_arm_front_lower',
      thigh: 'tan_leg_thigh',
      shin: 'tan_leg_shin',
      scale: 0.90 * CS,
      torsoH: 36,
      thighLen: 23,
      shinLen: 26,
      jointColor: '#564c3d',
      armDrawScale: 0.25,
    },
    weaponKey: 'weapon_enemy_ak',
    weaponLen: 66,
  },
  grenadier: {
    parts: {
      head: 'grenadier_head',
      torso: 'grenadier_torso',
      armBackUpper: 'tan_arm_back_upper',
      armBackLower: 'tan_arm_back_lower',
      armFrontUpper: 'tan_arm_front_upper',
      armFrontLower: 'tan_arm_front_lower',
      thigh: 'tan_leg_thigh',
      shin: 'tan_leg_shin',
      scale: 0.92 * CS,
      torsoH: 37,
      thighLen: 23,
      shinLen: 26,
      jointColor: '#564c3d',
      armDrawScale: 0.25,
    },
    weaponKey: 'weapon_enemy_ak',
    weaponLen: 62,
  },
  rocket: {
    parts: {
      head: 'rocket_head',
      torso: 'rocket_torso',
      armBackUpper: 'tan_arm_back_upper',
      armBackLower: 'tan_arm_back_lower',
      armFrontUpper: 'tan_arm_front_upper',
      armFrontLower: 'tan_arm_front_lower',
      thigh: 'tan_leg_thigh',
      shin: 'tan_leg_shin',
      scale: 0.94 * CS,
      torsoH: 37,
      thighLen: 24,
      shinLen: 26,
      jointColor: '#544a3c',
      armDrawScale: 0.26,
    },
    weaponKey: 'weapon_rpg',
    weaponLen: 78,
  },
  heavy: {
    parts: {
      head: 'heavy_head',
      torso: 'heavy_torso',
      armBackUpper: 'heavy_arm_back_upper',
      armBackLower: 'heavy_arm_back_lower',
      armFrontUpper: 'heavy_arm_front_upper',
      armFrontLower: 'heavy_arm_front_lower',
      thigh: 'heavy_leg_thigh',
      shin: 'heavy_leg_shin',
      scale: 1.04 * CS,
      torsoH: 41,
      thighLen: 25,
      shinLen: 28,
      jointColor: '#2c3035',
      armDrawScale: 0.27,
    },
    weaponKey: 'weapon_enemy_minigun',
    weaponLen: 78,
  },
  elite: {
    parts: {
      head: 'elite_head',
      torso: 'elite_torso',
      armBackUpper: 'heavy_arm_back_upper',
      armBackLower: 'heavy_arm_back_lower',
      armFrontUpper: 'heavy_arm_front_upper',
      armFrontLower: 'heavy_arm_front_lower',
      thigh: 'heavy_leg_thigh',
      shin: 'heavy_leg_shin',
      scale: 0.98 * CS,
      torsoH: 39,
      thighLen: 25,
      shinLen: 27,
      jointColor: '#2b2d32',
      armDrawScale: 0.26,
    },
    weaponKey: 'weapon_hmg',
    weaponLen: 72,
  },
};

export interface SkeletonPoseState {
  facing: 1 | -1;
  gaitPhase: number;
  gaitBlend: number; // 0 idle, 1 running
  crouchBlend: number; // 0 standing, 1 crouched
  airBlend: number; // 0 ground, 1 airborne
  vy: number;
  vx: number;
  aimAngleWorld: number; // radians
  recoilOffset: number; // px along -aim
  recoilLift: number; // rad upward kick
  landDip: number; // px pelvis compression spring
  breathTime: number;
  hitFlash: number; // 0..1 warm amber/crimson rim tint
  flinchAngle: number; // rad knockback tilt
  reloadBlend: number; // 0..1 weapon dip
  throwBlend: number; // 0..1 grenade windup/release
  telegraphBlend: number; // 0..1 enemy aim lock cue
  peekLift?: number; // 0..1 lean-up while snapping over cover
  rimColor?: string; // optional chapter rim-light tint (e.g. OP-03 furnace glow)
  rimAlpha?: number;
}

export interface WeaponWorldPoints {
  muzzleX: number;
  muzzleY: number;
  ejectX: number;
  ejectY: number;
  shoulderX: number;
  shoulderY: number;
  aimLocalAngle: number;
  gripHandX: number;
  gripHandY: number;
  foregripHandX: number;
  foregripHandY: number;
  ikAttached: boolean;
}

export interface IKSolution {
  shoulderAngle: number;
  elbowAngle: number;
  elbowX: number;
  elbowY: number;
  handX: number;
  handY: number;
  error: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Analytical 2-Bone Law-of-Cosines IK solver in Y-down local space.
 * bendDir = +1 bends elbow downward/back (natural right-facing rifle stance).
 */
export function solveTwoBoneIK(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  L1: number,
  L2: number,
  bendDir: 1 | -1 = 1,
): IKSolution {
  const dx = tx - sx;
  const dy = ty - sy;
  const rawDist = Math.hypot(dx, dy);
  const minR = Math.abs(L1 - L2) + 0.05;
  const maxR = (L1 + L2) * 0.996;
  const d = clamp(rawDist, minR, maxR);
  const baseAngle = Math.atan2(dy, dx);

  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const a1 = baseAngle + bendDir * Math.acos(cosA);

  const elbowX = sx + Math.cos(a1) * L1;
  const elbowY = sy + Math.sin(a1) * L1;

  const a2 = Math.atan2(ty - elbowY, tx - elbowX);
  const handX = elbowX + Math.cos(a2) * L2;
  const handY = elbowY + Math.sin(a2) * L2;
  const error = Math.hypot(handX - tx, handY - ty);

  return { shoulderAngle: a1, elbowAngle: a2, elbowX, elbowY, handX, handY, error };
}

export function updateFacingWithHysteresis(current: 1 | -1, aimWorldRad: number): 1 | -1 {
  const cos = Math.cos(aimWorldRad);
  const deadband = 0.12;
  if (current === 1 && cos < -deadband) return -1;
  if (current === -1 && cos > deadband) return 1;
  return current;
}

// Reusable offscreen scratch canvas for crisp silhouette-masked `source-atop` warm hit-rim flashes (zero additive blowouts)
let hitMaskCanvas: HTMLCanvasElement | null = null;
let hitMaskCtx: CanvasRenderingContext2D | null = null;

function ensureHitMaskCanvas(minW: number, minH: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!hitMaskCanvas) {
    hitMaskCanvas = document.createElement('canvas');
    hitMaskCanvas.width = 256;
    hitMaskCanvas.height = 256;
    hitMaskCtx = hitMaskCanvas.getContext('2d');
  }
  const needW = Math.ceil(minW + 8);
  const needH = Math.ceil(minH + 8);
  if (hitMaskCanvas.width < needW) hitMaskCanvas.width = needW;
  if (hitMaskCanvas.height < needH) hitMaskCanvas.height = needH;
  return hitMaskCtx;
}

function drawPart(
  ctx: CanvasRenderingContext2D,
  assets: AssetStore,
  key: AssetKey,
  drawW: number,
  drawH: number,
  tintAlpha = 0,
  tintColor = '#e87d32',
  darkTint = 0,
  rimColor?: string,
  rimAlpha = 0,
): void {
  const img = assets.get(key);
  const meta = assets.meta(key);
  const px = -drawW * meta.pivotX;
  const py = -drawH * meta.pivotY;

  const needMask = tintAlpha > 0.03 || (rimAlpha > 0.04 && !!rimColor);
  if (!needMask) {
    if (darkTint > 0) {
      ctx.save();
      ctx.filter = `brightness(${(1 - darkTint).toFixed(2)})`;
      ctx.drawImage(img, px, py, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(img, px, py, drawW, drawH);
    }
    return;
  }

  const mctx = ensureHitMaskCanvas(drawW, drawH);
  if (!mctx || !hitMaskCanvas) {
    ctx.drawImage(img, px, py, drawW, drawH);
    return;
  }
  const cw = Math.ceil(drawW + 4);
  const ch = Math.ceil(drawH + 4);
  mctx.globalCompositeOperation = 'source-over';
  mctx.clearRect(0, 0, cw, ch);
  if (darkTint > 0) {
    mctx.save();
    mctx.filter = `brightness(${(1 - darkTint).toFixed(2)})`;
    mctx.drawImage(img, 2, 2, drawW, drawH);
    mctx.restore();
  } else {
    mctx.drawImage(img, 2, 2, drawW, drawH);
  }

  // Warm amber/crimson silhouette-masked tint (`source-atop`, strictly non-white rectangle!)
  if (rimAlpha > 0.04 && rimColor) {
    mctx.save();
    mctx.globalCompositeOperation = 'source-atop';
    mctx.globalAlpha = Math.min(0.45, rimAlpha);
    mctx.fillStyle = rimColor;
    mctx.fillRect(2, 2, drawW, drawH);
    mctx.restore();
  }
  if (tintAlpha > 0.03) {
    mctx.save();
    mctx.globalCompositeOperation = 'source-atop';
    mctx.globalAlpha = Math.min(0.68, tintAlpha * 0.62);
    mctx.fillStyle = tintColor;
    mctx.fillRect(2, 2, drawW, drawH);
    mctx.restore();
  }

  ctx.drawImage(hitMaskCanvas, 0, 0, cw, ch, px - 2, py - 2, cw, ch);
}

function drawJointCap(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 11, 14, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawArmSegment(
  ctx: CanvasRenderingContext2D,
  assets: AssetStore,
  key: AssetKey,
  scale: number,
  hitFlash: number,
  darkTint: number,
  rimColor?: string,
  rimAlpha = 0,
): number {
  const m = assets.meta(key);
  const drawW = m.w * scale;
  const drawH = m.h * scale;
  drawPart(ctx, assets, key, drawW, drawH, hitFlash, '#e87d32', darkTint, rimColor, rimAlpha);
  const endX = m.boneEndX ?? 0.8;
  return (endX - m.pivotX) * drawW;
}

export function renderHumanoidRig(
  ctx: CanvasRenderingContext2D,
  assets: AssetStore,
  rootX: number,
  rootY: number,
  rig: RigPartSet,
  state: SkeletonPoseState,
  weaponKey: AssetKey,
  weaponDrawLen: number,
  holdOffsetX = 0,
  holdOffsetY = 2,
): WeaponWorldPoints {
  const s = rig.scale;
  const moveDir = state.vx * state.facing;
  const isBackpedal = moveDir < -12;
  const strideSign = isBackpedal ? -1 : 1;
  const phase = state.gaitPhase;
  const peekLift = state.peekLift ?? 0;

  const pelvisLift =
    (rig.thighLen + rig.shinLen - 7) * s -
    state.crouchBlend * (17 - peekLift * 8) * s -
    state.landDip * s +
    Math.abs(Math.sin(phase)) * 3.8 * state.gaitBlend * (1 - state.airBlend) * s;

  const breath = Math.sin(state.breathTime * 2.2) * 1.4 * (1 - state.gaitBlend * 0.5);

  const rawCos = Math.cos(state.aimAngleWorld) * state.facing;
  const rawSin = Math.sin(state.aimAngleWorld);
  const aimLocal = clamp(Math.atan2(rawSin, Math.max(0.08, rawCos)), -1.42, 1.32);

  const forwardRunLean =
    (moveDir > 12 ? 0.14 : isBackpedal ? -0.09 : 0) * state.gaitBlend * (1 - state.airBlend);
  const torsoLean =
    clamp(aimLocal * 0.24, (-18 * Math.PI) / 180, (22 * Math.PI) / 180) +
    forwardRunLean +
    state.crouchBlend * (0.20 - peekLift * 0.08) +
    state.flinchAngle;

  const headTrack = clamp(aimLocal * 0.52 - torsoLean * 0.55, (-30 * Math.PI) / 180, (35 * Math.PI) / 180);

  // Leg kinematics (Run / Backpedal / Crouch / Jump / Apex / Fall)
  const calcLeg = (offset: number) => {
    const p = phase + offset;
    const swing = Math.sin(p) * (isBackpedal ? 0.48 : 0.68) * state.gaitBlend;
    const lift = Math.max(0, Math.cos(p)) * (isBackpedal ? 0.62 : 0.92) * state.gaitBlend;
    let thighA = (offset === 0 ? -0.14 : 0.12) * (1 - state.gaitBlend) - swing * strideSign;
    let kneeA = (offset === 0 ? 0.18 : 0.12) * (1 - state.gaitBlend) + lift * 0.95;

    const crouchThigh = offset === 0 ? -0.82 : -0.45;
    const crouchKnee = offset === 0 ? 1.15 : 1.05;
    thighA = thighA * (1 - state.crouchBlend) + crouchThigh * state.crouchBlend;
    kneeA = kneeA * (1 - state.crouchBlend) + crouchKnee * state.crouchBlend;

    if (state.airBlend > 0.01) {
      const airT = clamp(state.vy / 480, -1, 1);
      const airThigh = offset === 0 ? (airT < 0 ? -0.68 : -0.35) : (airT < 0 ? 0.36 : 0.18);
      const airKnee = offset === 0 ? 0.95 : 0.52;
      thighA = thighA * (1 - state.airBlend) + airThigh * state.airBlend;
      kneeA = kneeA * (1 - state.airBlend) + airKnee * state.airBlend;
    }

    thighA -= state.landDip * 0.032;
    kneeA += state.landDip * 0.055;
    return { thighA, kneeA };
  };

  const backLeg = calcLeg(Math.PI);
  const frontLeg = calcLeg(0);

  const thighMeta = assets.meta(rig.thigh);
  const thighH = (rig.thighLen + 6) * s;
  const thighW = thighH * (thighMeta.w / thighMeta.h);
  const shinMeta = assets.meta(rig.shin);
  const shinH = (rig.shinLen + 8) * s;
  const shinW = shinH * (shinMeta.w / shinMeta.h);
  const torsoMeta = assets.meta(rig.torso);
  const torsoH = rig.torsoH * s;
  const torsoW = torsoH * (torsoMeta.w / torsoMeta.h);
  const headMeta = assets.meta(rig.head);
  const headH = 26 * s;
  const headW = headH * (headMeta.w / headMeta.h);

  const wAnchors = getWeaponAnchors(weaponKey);
  const wDrawW = weaponDrawLen * (s / CS);
  const wDrawH = wDrawW * wAnchors.aspect;

  // Arm segment bone lengths from split-arm manifest metadata
  const armS = rig.armDrawScale * s;
  const getBoneLen = (k: AssetKey) => {
    const m = assets.meta(k);
    return ((m.boneEndX ?? 0.8) - m.pivotX) * m.w * armS;
  };
  const bL1 = getBoneLen(rig.armBackUpper);
  const bL2 = getBoneLen(rig.armBackLower);
  const fL1 = getBoneLen(rig.armFrontUpper);
  const fL2 = getBoneLen(rig.armFrontLower);

  // Shoulders inside torso frame
  const bShX = 5 * s;
  const bShY = -(rig.torsoH * 0.65) * s + breath;
  const fShX = -2.5 * s;
  const fShY = -(rig.torsoH * 0.66) * s + breath;

  // Weapon grip & foregrip anchor points in torso-local space
  const wAngle = aimLocal - torsoLean - state.recoilLift + state.reloadBlend * 0.54;
  const cosW = Math.cos(wAngle);
  const sinW = Math.sin(wAngle);

  // Keep trigger grip tucked comfortably near shoulder so both 2-bone IK arms stay cleanly bent
  const gripOriginX = (11 + holdOffsetX - state.recoilOffset * 0.85) * (s / CS);
  const gripOriginY = (4.5 + holdOffsetY + state.reloadBlend * 6.5) * (s / CS);
  const wCenterX = fShX + gripOriginX * cosW - gripOriginY * sinW;
  const wCenterY = fShY + gripOriginX * sinW + gripOriginY * cosW;

  const weaponToTorso = (normX: number, normY: number) => {
    const lx = (normX - wAnchors.pivotX) * wDrawW;
    const ly = (normY - wAnchors.pivotY) * wDrawH;
    return {
      x: wCenterX + lx * cosW - ly * sinW,
      y: wCenterY + lx * sinW + ly * cosW,
    };
  };

  const triggerGripT = weaponToTorso(wAnchors.gripX, wAnchors.gripY);
  const foreGripT = weaponToTorso(wAnchors.foregripX, wAnchors.foregripY);

  // Back hand swings cleanly back during grenade throw animation, otherwise locks to weapon foregrip!
  const throwBlend = state.throwBlend;
  const backTargetT =
    throwBlend > 0.05
      ? {
          x: bShX + Math.cos(-1.6 + throwBlend * 2.1) * (bL1 + bL2) * 0.78,
          y: bShY + Math.sin(-1.6 + throwBlend * 2.1) * (bL1 + bL2) * 0.78,
        }
      : foreGripT;

  const backIK = solveTwoBoneIK(bShX, bShY, backTargetT.x, backTargetT.y, bL1, bL2, 1);
  const frontIK = solveTwoBoneIK(fShX, fShY, triggerGripT.x, triggerGripT.y, fL1, fL2, 1);

  const ikAttached = throwBlend > 0.05 ? frontIK.error < 4.5 : frontIK.error < 4.5 && backIK.error < 6.5;

  const drawLeg = (hipX: number, leg: { thighA: number; kneeA: number }, dark: number) => {
    ctx.save();
    ctx.translate(hipX, 0);
    ctx.rotate(leg.thighA);
    drawPart(ctx, assets, rig.thigh, thighW, thighH, state.hitFlash, '#e87d32', dark, state.rimColor, state.rimAlpha);
    ctx.translate(0, rig.thighLen * s * 0.88);
    drawJointCap(ctx, 0, 0, 4.4 * s, rig.jointColor);
    ctx.rotate(leg.kneeA);
    drawPart(ctx, assets, rig.shin, shinW, shinH, state.hitFlash, '#e87d32', dark, state.rimColor, state.rimAlpha);
    ctx.restore();
  };

  // NOTE: Ground contact shadows are rendered exclusively by GameEngine.ts (single shadow renderer!)
  ctx.save();
  ctx.translate(rootX, rootY);
  ctx.scale(state.facing, 1);
  ctx.translate(0, -pelvisLift);

  // 1. Back leg (slightly darker for atmospheric depth)
  drawLeg(-3 * s, backLeg, 0.24);

  // 2. Front leg
  drawLeg(3 * s, frontLeg, 0.0);

  // 3. Torso + upper IK hierarchy
  ctx.save();
  ctx.rotate(torsoLean);

  // 3a. Back Support Arm (2-Bone IK locked onto weapon foregrip)
  ctx.save();
  ctx.translate(bShX, bShY);
  ctx.rotate(backIK.shoulderAngle);
  drawArmSegment(ctx, assets, rig.armBackUpper, armS, state.hitFlash, 0.20, state.rimColor, state.rimAlpha);
  ctx.translate(bL1, 0);
  drawJointCap(ctx, 0, 0, 3.8 * s, rig.jointColor);
  ctx.rotate(backIK.elbowAngle - backIK.shoulderAngle);
  drawArmSegment(ctx, assets, rig.armBackLower, armS, state.hitFlash, 0.20, state.rimColor, state.rimAlpha);
  ctx.restore();

  // 3b. Torso plate carrier
  ctx.save();
  ctx.translate(0, breath * 0.5);
  drawPart(ctx, assets, rig.torso, torsoW, torsoH, state.hitFlash, '#e87d32', 0, state.rimColor, state.rimAlpha);
  ctx.restore();

  // 3c. Head tracking aim within neck limits
  ctx.save();
  ctx.translate(1 * s, -(rig.torsoH * 0.85) * s + breath);
  ctx.rotate(headTrack);
  drawPart(ctx, assets, rig.head, headW, headH, state.hitFlash, '#e87d32', 0, state.rimColor, state.rimAlpha);
  ctx.restore();

  // 3d. Weapon sprite (NOTE: enemy laser sightline is rendered exclusively once in GameEngine.ts!)
  ctx.save();
  ctx.translate(wCenterX, wCenterY);
  ctx.rotate(wAngle);
  drawPart(ctx, assets, weaponKey, wDrawW, wDrawH, state.hitFlash * 0.45, '#f0a24c', 0, state.rimColor, (state.rimAlpha ?? 0) * 0.6);
  ctx.restore();

  // 3e. Front Trigger Arm (2-Bone IK locked onto weapon trigger grip)
  drawJointCap(ctx, fShX, fShY, 4.4 * s, rig.jointColor);
  ctx.save();
  ctx.translate(fShX, fShY);
  ctx.rotate(frontIK.shoulderAngle);
  drawArmSegment(ctx, assets, rig.armFrontUpper, armS, state.hitFlash, 0, state.rimColor, state.rimAlpha);
  ctx.translate(fL1, 0);
  drawJointCap(ctx, 0, 0, 4.0 * s, rig.jointColor);
  ctx.rotate(frontIK.elbowAngle - frontIK.shoulderAngle);
  drawArmSegment(ctx, assets, rig.armFrontLower, armS, state.hitFlash, 0, state.rimColor, state.rimAlpha);
  ctx.restore();

  ctx.restore(); // end torso
  ctx.restore(); // end root

  // Convert key torso-space weapon points to world-space coordinates
  const cosT = Math.cos(torsoLean);
  const sinT = Math.sin(torsoLean);
  const torsoToWorld = (tx: number, ty: number) => ({
    x: rootX + (tx * cosT - ty * sinT) * state.facing,
    y: rootY - pelvisLift + (tx * sinT + ty * cosT),
  });

  const muzzleT = weaponToTorso(wAnchors.muzzleX, wAnchors.muzzleY);
  const ejectT = weaponToTorso(wAnchors.ejectX, wAnchors.ejectY);
  const muzzleW = torsoToWorld(muzzleT.x, muzzleT.y);
  const ejectW = torsoToWorld(ejectT.x, ejectT.y);
  const shoulderW = torsoToWorld(fShX, fShY);
  const gripHandW = torsoToWorld(frontIK.handX, frontIK.handY);
  const foregripHandW = torsoToWorld(backIK.handX, backIK.handY);

  return {
    muzzleX: muzzleW.x,
    muzzleY: muzzleW.y,
    ejectX: ejectW.x,
    ejectY: ejectW.y,
    shoulderX: shoulderW.x,
    shoulderY: shoulderW.y,
    aimLocalAngle: aimLocal,
    gripHandX: gripHandW.x,
    gripHandY: gripHandW.y,
    foregripHandX: foregripHandW.x,
    foregripHandY: foregripHandW.y,
    ikAttached,
  };
}

export function renderPlayerWeaponHelper(
  ctx: CanvasRenderingContext2D,
  assets: AssetStore,
  x: number,
  y: number,
  state: SkeletonPoseState,
  weaponId: WeaponId,
): WeaponWorldPoints {
  const def = WEAPONS[weaponId];
  return renderHumanoidRig(ctx, assets, x, y, ARASH_RIG, state, def.assetKey, def.drawLength, def.holdOffsetX, def.holdOffsetY);
}
