import { ASSET_MANIFEST, type AssetKey } from '../data/assetManifest';

export type WeaponId = 'rifle' | 'shotgun' | 'hmg' | 'rpg';

export interface WeaponDef {
  id: WeaponId;
  assetKey: AssetKey;
  damage: number;
  fireRate: number; // shots per second
  projectileSpeed: number;
  spreadRad: number;
  crouchSpreadMult: number;
  magSize: number;
  reloadTime: number;
  pellets: number;
  recoilKick: number;
  recoilLift: number;
  cameraShake: number;
  splashRadius: number;
  isRocket?: boolean;
  drawLength: number; // scaled +22% to match upgraded character rig size
  holdOffsetX: number;
  holdOffsetY: number;
  caliber: '5.56' | '7.62' | '12g' | 'rocket';
  unlockChapter: number; // natural campaign unlock curve
  fieldUnlockable?: boolean; // unlocked early via Zone 2 field crate cache
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: {
    id: 'rifle',
    assetKey: 'weapon_rifle',
    damage: 25,
    fireRate: 7.4,
    projectileSpeed: 1120,
    spreadRad: 0.04,
    crouchSpreadMult: 0.38,
    magSize: 30,
    reloadTime: 1.25,
    pellets: 1,
    recoilKick: 7.5,
    recoilLift: 0.052,
    cameraShake: 2.2,
    splashRadius: 0,
    drawLength: 78,
    holdOffsetX: 2,
    holdOffsetY: 3,
    caliber: '5.56',
    unlockChapter: 1,
  },
  shotgun: {
    id: 'shotgun',
    assetKey: 'weapon_shotgun',
    damage: 17,
    fireRate: 1.6,
    projectileSpeed: 930,
    spreadRad: 0.18,
    crouchSpreadMult: 0.62,
    magSize: 8,
    reloadTime: 1.5,
    pellets: 6,
    recoilKick: 14.5,
    recoilLift: 0.13,
    cameraShake: 6.2,
    splashRadius: 0,
    drawLength: 82,
    holdOffsetX: 1,
    holdOffsetY: 3,
    caliber: '12g',
    unlockChapter: 2,
    fieldUnlockable: true, // OP-01 Zone 2 cache pickup unlocks it early!
  },
  hmg: {
    id: 'hmg',
    assetKey: 'weapon_hmg',
    damage: 22,
    fireRate: 11.2,
    projectileSpeed: 1160,
    spreadRad: 0.082,
    crouchSpreadMult: 0.42,
    magSize: 60,
    reloadTime: 1.95,
    pellets: 1,
    recoilKick: 9.8,
    recoilLift: 0.072,
    cameraShake: 3.4,
    splashRadius: 0,
    drawLength: 90,
    holdOffsetX: -2,
    holdOffsetY: 4,
    caliber: '7.62',
    unlockChapter: 2,
    fieldUnlockable: true, // OP-02 Zone 2 cache pickup
  },
  rpg: {
    id: 'rpg',
    assetKey: 'weapon_rpg',
    damage: 195,
    fireRate: 0.72,
    projectileSpeed: 360,
    spreadRad: 0.015,
    crouchSpreadMult: 0.4,
    magSize: 1,
    reloadTime: 1.8,
    pellets: 1,
    recoilKick: 19.0,
    recoilLift: 0.16,
    cameraShake: 10.5,
    splashRadius: 142,
    isRocket: true,
    drawLength: 94,
    holdOffsetX: -10,
    holdOffsetY: 0,
    caliber: 'rocket',
    unlockChapter: 3, // Unlocked cleanly starting OP-03 (anti-armor progression curve)
  },
};

export const WEAPON_ORDER: WeaponId[] = ['rifle', 'shotgun', 'hmg', 'rpg'];

export function getWeaponAnchors(assetKey: AssetKey) {
  const entry = ASSET_MANIFEST[assetKey] as {
    w: number;
    h: number;
    pivotX: number;
    pivotY: number;
    muzzleX?: number;
    muzzleY?: number;
    ejectX?: number;
    ejectY?: number;
    gripX?: number;
    gripY?: number;
    foregripX?: number;
    foregripY?: number;
  };
  return {
    aspect: entry.h / entry.w,
    pivotX: entry.pivotX,
    pivotY: entry.pivotY,
    muzzleX: entry.muzzleX ?? 0.98,
    muzzleY: entry.muzzleY ?? 0.40,
    ejectX: entry.ejectX ?? 0.45,
    ejectY: entry.ejectY ?? 0.34,
    gripX: entry.gripX ?? entry.pivotX,
    gripY: entry.gripY ?? entry.pivotY,
    foregripX: entry.foregripX ?? 0.62,
    foregripY: entry.foregripY ?? 0.42,
  };
}
