import type { WeaponId } from '../config/weapons';
import type { LocalizedText } from '../config/i18n';
import type { BossType, SpeakerId } from '../config/campaign';

export type GameMode =
  | 'title'
  | 'briefing'
  | 'playing'
  | 'paused'
  | 'debrief'
  | 'ending'
  | 'gameover'
  | 'victory'
  | 'campaign_clear';

export type SurfaceMaterial = 'dirt' | 'steel' | 'tarmac' | 'basalt';

export interface ActiveRadio {
  id: string;
  speaker: SpeakerId;
  text: LocalizedText;
  remaining: number;
  duration: number;
}

export interface HudSnapshot {
  mode: GameMode;
  chapterId: number;
  chapterCode: string;
  chapterTitle: LocalizedText;
  hp: number;
  maxHp: number;
  damageTrailHp: number;
  armor: number;
  armorMax: number;
  armorPlateSize: number;
  lives: number;
  deathsInRun: number;
  score: number;
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  grenades: number;
  maxGrenades: number;
  intelFound: number;
  intelTotal: number;
  enemiesKilled: number;
  shotsFired: number;
  shotsHit: number;
  elapsedSec: number;
  crouching: boolean;
  inCover: boolean;
  crosshairSpread: number;
  zoneIndex: number; // 1..4
  zoneTotal: number; // 4
  zoneGoActive: boolean;
  extractReady: boolean;
  bossWreckageActive: boolean;
  toast: { text: LocalizedText; alpha: number } | null;
  radio: ActiveRadio | null;
  boss: {
    type: BossType;
    name: LocalizedText;
    subtitle: LocalizedText;
    hp: number;
    maxHp: number;
    phase: 1 | 2 | 3;
    trailHp: number;
    coreOpen?: boolean;
  } | null;
  checkpointReached: boolean;
  lastEarnedMp: number;
  lastEarnedStars: number;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (positive down)
  aimAngle: number; // radians in world space
  aimActive: boolean;
  aimMagnitude: number; // 0..1
  firing: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  crouchHeld: boolean;
  reloadJustPressed: boolean;
  grenadeJustPressed: boolean;
  grenadePreviewActive: boolean;
  grenadeAimAngle: number;
  grenadeAimPower: number; // 0.25..1
  weaponSwitchJustPressed: boolean;
  selectWeapon: WeaponId | null;
}

export interface ControlSettings {
  audioEnabled: boolean;
  volume: number;
  upJump: boolean;
  forceTouch: boolean;
  aimAssist: boolean;
  smartAutoFire: boolean;
  floatingSticks: boolean;
  quality: 'ultra' | 'high' | 'balanced';
  fpsCap: 60 | 30;
  safeAreaOffset: number;
}
