// Versioned localStorage persistence for campaign progress, intel dossiers, armory upgrades, and settings.
// Resilient schema validation & quota protection ensure corrupted storage never crashes boot.

export type ChapterSaveId = 'op01' | 'op02' | 'op03' | 'op04';
export type QualityTier = 'ultra' | 'high' | 'balanced';

export interface ChapterProgress {
  completed: boolean;
  bestScore: number;
  stars: number; // 0..3
  briefingSeen: boolean;
}

export interface ArmoryLevels {
  extendedMags: number; // 0..3
  ceramicArmor: number; // 0..3
  highVelocity: number; // 0..3
  heavyFrag: number; // 0..3
}

export type ArmoryUpgradeKey = keyof ArmoryLevels;

export interface SaveSettings {
  lang: 'fa' | 'en';
  muted: boolean;
  sfxVolume: number; // 0..1
  smartAutoFire: boolean;
  floatingSticks: boolean;
  forceTouch: boolean;
  upJump: boolean;
  aimAssist: boolean;
  quality: QualityTier;
  fpsCap: 60 | 30;
  safeAreaOffset: number; // 0..36 px horizontal extra inset for notched phones
}

export interface SaveDataV2 {
  version: 2;
  chapters: Record<ChapterSaveId, ChapterProgress>;
  collectedIntel: string[]; // deduplicated dossier IDs (ch1_intel_1..ch4_intel_3)
  unlockedWeapons: string[]; // 'rifle' | 'shotgun' | 'hmg' | 'rpg'
  missionPoints: number;
  armory: ArmoryLevels;
  settings: SaveSettings;
}

export const SAVE_KEY = 'ash_soldier_save_v2';

export function chapterNumberToSaveId(chNum: number): ChapterSaveId {
  if (chNum === 2) return 'op02';
  if (chNum === 3) return 'op03';
  if (chNum === 4) return 'op04';
  return 'op01';
}

export function isTouchDeviceDefault(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    navigator.maxTouchPoints > 0
  );
}

export function createDefaultSave(): SaveDataV2 {
  return {
    version: 2,
    chapters: {
      op01: { completed: false, bestScore: 0, stars: 0, briefingSeen: false },
      op02: { completed: false, bestScore: 0, stars: 0, briefingSeen: false },
      op03: { completed: false, bestScore: 0, stars: 0, briefingSeen: false },
      op04: { completed: false, bestScore: 0, stars: 0, briefingSeen: false },
    },
    collectedIntel: [],
    unlockedWeapons: ['rifle'],
    missionPoints: 0,
    armory: {
      extendedMags: 0,
      ceramicArmor: 0,
      highVelocity: 0,
      heavyFrag: 0,
    },
    settings: {
      lang: 'fa',
      muted: false,
      sfxVolume: 0.85,
      smartAutoFire: false, // Pure manual combat default!
      floatingSticks: true,
      forceTouch: false,
      upJump: false,
      aimAssist: true,
      quality: 'high',
      fpsCap: 60,
      safeAreaOffset: 0,
    },
  };
}

function clampInt(val: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(val)));
}

function parseChapterProgress(raw: unknown): ChapterProgress {
  const def: ChapterProgress = { completed: false, bestScore: 0, stars: 0, briefingSeen: false };
  if (!raw || typeof raw !== 'object') return def;
  const o = raw as Record<string, unknown>;
  return {
    completed: Boolean(o.completed),
    bestScore: clampInt(o.bestScore, 0, 9999999, 0),
    stars: clampInt(o.stars, 0, 3, 0),
    briefingSeen: Boolean(o.briefingSeen),
  };
}

function parseQuality(raw: unknown): QualityTier {
  if (raw === 'ultra' || raw === 'high' || raw === 'balanced') return raw;
  return 'high';
}

export function loadSaveData(): SaveDataV2 {
  const def = createDefaultSave();
  if (typeof window === 'undefined' || !window.localStorage) return def;
  try {
    const rawStr = window.localStorage.getItem(SAVE_KEY);
    if (!rawStr) return def;
    const parsed = JSON.parse(rawStr);
    if (!parsed || typeof parsed !== 'object') return def;
    const o = parsed as Record<string, unknown>;

    const chRaw = (o.chapters && typeof o.chapters === 'object' ? o.chapters : {}) as Record<string, unknown>;
    const intelSet = new Set<string>();
    if (Array.isArray(o.collectedIntel)) {
      for (const id of o.collectedIntel) {
        if (typeof id === 'string' && /^ch[1-4]_intel_[1-3]$/.test(id)) {
          intelSet.add(id);
        }
      }
    }
    const weaponSet = new Set<string>(['rifle']);
    if (Array.isArray(o.unlockedWeapons)) {
      for (const w of o.unlockedWeapons) {
        if (w === 'rifle' || w === 'shotgun' || w === 'hmg' || w === 'rpg') weaponSet.add(w);
      }
    }

    const aRaw = (o.armory && typeof o.armory === 'object' ? o.armory : {}) as Record<string, unknown>;
    const sRaw = (o.settings && typeof o.settings === 'object' ? o.settings : {}) as Record<string, unknown>;

    return {
      version: 2,
      chapters: {
        op01: parseChapterProgress(chRaw.op01),
        op02: parseChapterProgress(chRaw.op02),
        op03: parseChapterProgress(chRaw.op03),
        op04: parseChapterProgress(chRaw.op04),
      },
      collectedIntel: Array.from(intelSet),
      unlockedWeapons: Array.from(weaponSet),
      missionPoints: clampInt(o.missionPoints, 0, 999999, 0),
      armory: {
        extendedMags: clampInt(aRaw.extendedMags, 0, 3, 0),
        ceramicArmor: clampInt(aRaw.ceramicArmor, 0, 3, 0),
        highVelocity: clampInt(aRaw.highVelocity, 0, 3, 0),
        heavyFrag: clampInt(aRaw.heavyFrag, 0, 3, 0),
      },
      settings: {
        lang: sRaw.lang === 'en' ? 'en' : 'fa',
        muted: Boolean(sRaw.muted),
        sfxVolume:
          typeof sRaw.sfxVolume === 'number' && Number.isFinite(sRaw.sfxVolume)
            ? Math.max(0, Math.min(1, sRaw.sfxVolume))
            : def.settings.sfxVolume,
        smartAutoFire: typeof sRaw.smartAutoFire === 'boolean' ? sRaw.smartAutoFire : false,
        floatingSticks: typeof sRaw.floatingSticks === 'boolean' ? sRaw.floatingSticks : true,
        forceTouch: Boolean(sRaw.forceTouch),
        upJump: Boolean(sRaw.upJump),
        aimAssist: typeof sRaw.aimAssist === 'boolean' ? sRaw.aimAssist : true,
        quality: parseQuality(sRaw.quality),
        fpsCap: sRaw.fpsCap === 30 ? 30 : 60,
        safeAreaOffset: clampInt(sRaw.safeAreaOffset, 0, 36, 0),
      },
    };
  } catch {
    // Self-heal corrupted payload cleanly without crashing boot
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(def));
    } catch {
      // ignore storage quota errors
    }
    return def;
  }
}

export function persistSaveData(data: SaveDataV2): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSaveData(preserveLang?: 'fa' | 'en'): SaveDataV2 {
  const fresh = createDefaultSave();
  if (preserveLang) fresh.settings.lang = preserveLang;
  persistSaveData(fresh);
  return fresh;
}

export interface ArmoryUpgradeSpec {
  key: ArmoryUpgradeKey;
  costs: readonly [number, number, number];
  title: { fa: string; en: string };
  statLabel: { fa: string; en: string };
  tierLabels: readonly [string, string, string, string];
}

export const ARMORY_UPGRADES: readonly ArmoryUpgradeSpec[] = [
  {
    key: 'extendedMags',
    costs: [140, 260, 420],
    title: { fa: 'خشاب توسعه‌یافته', en: 'EXTENDED MAGS' },
    statLabel: { fa: 'ظرفیت خشاب / سرعت تعویض', en: 'MAG CAPACITY / RELOAD' },
    tierLabels: ['100% / 100%', '+20% / -12%', '+40% / -22%', '+60% / -32%'],
  },
  {
    key: 'ceramicArmor',
    costs: [150, 280, 440],
    title: { fa: 'زره سرامیکی', en: 'CERAMIC ARMOR' },
    statLabel: { fa: 'ظرفیت صفحات زره / بازیابی', en: 'ARMOR PLATES / RECOVERY' },
    tierLabels: ['100% (3×20)', '+20% (3×24)', '+40% (3×28)', '+65% (3×33)'],
  },
  {
    key: 'highVelocity',
    costs: [160, 300, 480],
    title: { fa: 'مهمات تقویت‌شده', en: 'HIGH-VELOCITY ROUNDS' },
    statLabel: { fa: 'قدرت آتش / دقت در سنگر', en: 'BALLISTIC DMG / SPREAD' },
    tierLabels: ['100%', '+12% DMG', '+25% DMG', '+40% DMG'],
  },
  {
    key: 'heavyFrag',
    costs: [120, 240, 390],
    title: { fa: 'نارنجک سنگین', en: 'HEAVY FRAG KIT' },
    statLabel: { fa: 'ظرفیت نارنجک / شعاع انفجار', en: 'FRAG CAP / BLAST RADIUS' },
    tierLabels: ['5 / 100%', '6 / +15%', '7 / +30%', '8 / +45%'],
  },
];

export interface ArmoryModifiers {
  magMult: number;
  reloadMult: number;
  armorMax: number;
  armorPlateSize: number;
  armorRegenRate: number;
  damageMult: number;
  crouchSpreadMult: number;
  bonusGrenades: number;
  grenadeRadiusMult: number;
}

export function computeArmoryModifiers(armory: ArmoryLevels): ArmoryModifiers {
  const em = [0, 0.2, 0.4, 0.6][armory.extendedMags] ?? 0;
  const rl = [1, 0.88, 0.78, 0.68][armory.extendedMags] ?? 1;
  const ca = [1, 1.2, 1.4, 1.65][armory.ceramicArmor] ?? 1;
  const dm = [1, 1.12, 1.25, 1.4][armory.highVelocity] ?? 1;
  const cs = [1, 0.9, 0.8, 0.68][armory.highVelocity] ?? 1;
  const gr = [1, 1.15, 1.3, 1.45][armory.heavyFrag] ?? 1;
  const plateSize = Math.round(20 * ca);
  return {
    magMult: 1 + em,
    reloadMult: rl,
    armorMax: plateSize * 3,
    armorPlateSize: plateSize,
    armorRegenRate: [3.2, 4.2, 5.4, 6.8][armory.ceramicArmor] ?? 3.2,
    damageMult: dm,
    crouchSpreadMult: cs,
    bonusGrenades: armory.heavyFrag,
    grenadeRadiusMult: gr,
  };
}

export function getArmoryCost(key: ArmoryUpgradeKey, currentTier: number): number | null {
  if (currentTier >= 3) return null;
  const spec = ARMORY_UPGRADES.find((u) => u.key === key);
  return spec ? spec.costs[currentTier] : null;
}

export function purchaseArmoryUpgrade(save: SaveDataV2, key: ArmoryUpgradeKey): SaveDataV2 | null {
  const cur = save.armory[key];
  const cost = getArmoryCost(key, cur);
  if (cost === null || save.missionPoints < cost) return null;
  const next: SaveDataV2 = {
    ...save,
    missionPoints: save.missionPoints - cost,
    armory: {
      ...save.armory,
      [key]: cur + 1,
    },
  };
  persistSaveData(next);
  return next;
}
