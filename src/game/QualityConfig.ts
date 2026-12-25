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
    useWorld3d: false, // Empirically probed in OP-04 Ultra (compiled & ran), disabled for visual cohesion (opaque FBO border vs painted clouds)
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
    useBloom: false,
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
    useLighting: false,
    useSelfShadow: false,
    useConeLights: false,
    useBloom: false,
    useShockwaveFilter: false,
    useMatter: false,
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
  tintRGB: [number, number, number];
  vignetteStrength: number;
  vignetteColor: number;
  heatHaze: boolean;
}

// Balanced desaturated matte ambient values (high enough so normal-mapped uniforms & road markings stay crisp!)
export const CHAPTER_GRADING: Record<number, ChapterGrading> = {
  1: {
    ambientColor: 0xebe0ce,
    keyLightColor: 0xffe0ad,
    keyLightIntensity: 1.45,
    skyTint: 0xffffff,
    fogColor: 0x6b5642,
    fogAlpha: 0.14,
    emberColor: 0xd98332,
    saturation: -0.05,
    contrast: 0.05,
    tintRGB: [1.02, 0.99, 0.94],
    vignetteStrength: 0.16,
    vignetteColor: 0x16120e,
    heatHaze: false,
  },
  2: {
    ambientColor: 0xd2dde8,
    keyLightColor: 0xeaf1f8,
    keyLightIntensity: 1.38,
    skyTint: 0xeef3f8,
    fogColor: 0x465564,
    fogAlpha: 0.20,
    emberColor: 0x9fb8cc,
    saturation: -0.10,
    contrast: 0.05,
    tintRGB: [0.96, 0.99, 1.03],
    vignetteStrength: 0.18,
    vignetteColor: 0x0e1318,
    heatHaze: false,
  },
  3: {
    ambientColor: 0xdfc7b2,
    keyLightColor: 0xffb26b,
    keyLightIntensity: 1.55,
    skyTint: 0xf8e6d8,
    fogColor: 0x543c2e,
    fogAlpha: 0.18,
    emberColor: 0xe87b30,
    saturation: -0.04,
    contrast: 0.08,
    tintRGB: [1.04, 0.97, 0.91],
    vignetteStrength: 0.20,
    vignetteColor: 0x18100b,
    heatHaze: true,
  },
  4: {
    ambientColor: 0xc8cbd6,
    keyLightColor: 0xe8cbc6,
    keyLightIntensity: 1.35,
    skyTint: 0xe6e4ea,
    fogColor: 0x2e2c34,
    fogAlpha: 0.18,
    emberColor: 0xc95242,
    saturation: -0.12,
    contrast: 0.09,
    tintRGB: [0.98, 0.95, 0.99],
    vignetteStrength: 0.22,
    vignetteColor: 0x120d10,
    heatHaze: false,
  },
};

export function getQualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES[tier] ?? QUALITY_PROFILES.high;
}
