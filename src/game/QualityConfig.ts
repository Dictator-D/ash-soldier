import type { QualityTier } from '../data/progression';

export interface QualityProfile {
  tier: QualityTier;
  maxDpr: number;
  maxLights: number;
  useLighting: boolean;
  useSelfShadow: boolean;
  useConeLights: boolean;
  useBloom: boolean;
  useShockwaveFilter: boolean;
  useMatter: boolean;
  useGpuDust: boolean;
  ambientDustCount: number;
  useWorld3d: boolean;
  maxCorpses: number;
  maxDroppedGear: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  ultra: {
    tier: 'ultra',
    maxDpr: 2.0,
    maxLights: 20,
    useLighting: true,
    useSelfShadow: true,
    useConeLights: true,
    useBloom: true,
    useShockwaveFilter: true,
    useMatter: true,
    useGpuDust: true,
    ambientDustCount: 160,
    useWorld3d: true, // Empirically probed in OP-04 Ultra; auto-disables on fallback
    maxCorpses: 12,
    maxDroppedGear: 12,
  },
  high: {
    tier: 'high',
    maxDpr: 2.0,
    maxLights: 14,
    useLighting: true,
    useSelfShadow: true,
    useConeLights: true,
    useBloom: false, // Keep matte clarity crisp & fast on mid-range phones
    useShockwaveFilter: true,
    useMatter: true,
    useGpuDust: true,
    ambientDustCount: 95,
    useWorld3d: false,
    maxCorpses: 10,
    maxDroppedGear: 10,
  },
  balanced: {
    tier: 'balanced',
    maxDpr: 1.5,
    maxLights: 8,
    useLighting: false, // Skip normal-map multi-pass on battery saver/older GPUs
    useSelfShadow: false,
    useConeLights: false,
    useBloom: false,
    useShockwaveFilter: false,
    useMatter: false, // Arcade fallback for debris
    useGpuDust: false,
    ambientDustCount: 42,
    useWorld3d: false,
    maxCorpses: 7,
    maxDroppedGear: 8,
  },
};

export interface ChapterGrading {
  ambientColor: number;
  keyLightColor: number;
  keyLightIntensity: number;
  skyTint: number;
  fogColor: number;
  fogAlpha: number;
  emberColor: number;
  saturation: number;
  contrast: number;
  tintRGB: [number, number, number]; // subtle matte grading multiplier
  vignetteStrength: number;
  vignetteColor: number;
  heatHaze: boolean;
}

export const CHAPTER_GRADING: Record<number, ChapterGrading> = {
  1: {
    // OP-01: Scorched Border — dusty amber matte desert haze
    ambientColor: 0xbda98e,
    keyLightColor: 0xffd092,
    keyLightIntensity: 1.15,
    skyTint: 0xffffff,
    fogColor: 0x5c4937,
    fogAlpha: 0.20,
    emberColor: 0xd98332,
    saturation: -0.08,
    contrast: 0.08,
    tintRGB: [1.03, 0.99, 0.92],
    vignetteStrength: 0.34,
    vignetteColor: 0x16120e,
    heatHaze: false,
  },
  2: {
    // OP-02: Broken Bridge — desaturated steel-blue gorge mist
    ambientColor: 0x9aa9b8,
    keyLightColor: 0xdce6f2,
    keyLightIntensity: 1.05,
    skyTint: 0xe6edf5,
    fogColor: 0x3b4956,
    fogAlpha: 0.26,
    emberColor: 0x9fb8cc,
    saturation: -0.14,
    contrast: 0.07,
    tintRGB: [0.95, 0.99, 1.04],
    vignetteStrength: 0.36,
    vignetteColor: 0x0e1318,
    heatHaze: false,
  },
  3: {
    // OP-03: Burning Refinery — soot, industrial copper & furnace glare
    ambientColor: 0xa68973,
    keyLightColor: 0xff9e52,
    keyLightIntensity: 1.30,
    skyTint: 0xf4dfd0,
    fogColor: 0x423026,
    fogAlpha: 0.25,
    emberColor: 0xe87b30,
    saturation: -0.06,
    contrast: 0.12,
    tintRGB: [1.05, 0.96, 0.90],
    vignetteStrength: 0.40,
    vignetteColor: 0x18100b,
    heatHaze: true,
  },
  4: {
    // OP-04: Obsidian Fortress — slate-charcoal & muted crimson bastion
    ambientColor: 0x8d8e98,
    keyLightColor: 0xd8b8b2,
    keyLightIntensity: 1.05,
    skyTint: 0xdedde2,
    fogColor: 0x26242a,
    fogAlpha: 0.24,
    emberColor: 0xc95242,
    saturation: -0.16,
    contrast: 0.14,
    tintRGB: [0.97, 0.94, 0.98],
    vignetteStrength: 0.44,
    vignetteColor: 0x120d10,
    heatHaze: false,
  },
};

export function getQualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES[tier] ?? QUALITY_PROFILES.high;
}
