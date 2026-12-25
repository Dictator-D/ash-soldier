import Phaser from 'phaser';
import { CHAPTER_ROADS, ROAD_METRICS, ATLAS_META } from '../data/atlasManifest';
import { PHYSICS } from '../config/physicsConfig';

// Explicit unified depth stack — ensures road width is clearly visible both BEHIND and IN FRONT of actors!
export const DEPTHS = {
  SKY: 0,
  WORLD3D: 6,
  LIVING_SKY_EVENTS: 10,
  FAR_PARALLAX: 20,
  FAR_HAZE: 28,
  NEAR_PARALLAX: 35,
  ROAD_MIST: 42,
  NEAR_HAZE: 46,
  ROAD_DECK: 60,         // farShoulder + roadBackAsphalt + midLane + nearLaneAsphalt + curb
  BAKED_DECALS: 64,      // DynamicTexture scorch/craters/skids (perspective-squashed ellipses!)
  WALKWAY_PILLARS: 66,   // structural steel columns anchored visibly onto midLaneY!
  SHADOWS: 68,           // MULTIPLY ambient-occlusion contact shadows (setLighting(false)!)
  REAR_PROPS: 72,        // far-band decorative barrels/barricades (scale ~0.92)
  WALKWAYS: 78,
  MID_PROPS: 84,         // destructible cover/crates/barrels/pickups (midBand scale 1.00)
  CORPSES: 88,
  BOSSES: 92,
  ENEMIES: 96,
  PLAYER: 100,
  DROPPED_GEAR: 104,
  PROJECTILES: 108,
  VFX: 112,
  AMBIENT_DUST: 118,
  FOREGROUND_CURB: 128,  // scrollFactor 1.15 low steel stanchions / barbed-wire tips
  DEBUG: 200,
} as const;

interface DecalStamp {
  frame: string;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  tint: number;
}

export class RoadRenderer {
  private scene: Phaser.Scene;
  private levelWidth: number;
  private chapterKey: 'ch1' | 'ch2' | 'ch3' | 'ch4';
  private roadTile!: Phaser.GameObjects.TileSprite;
  private fgTile!: Phaser.GameObjects.TileSprite;
  private decalTexKey: string;
  private decalRT: Phaser.Textures.DynamicTexture | null = null;
  private decalImage: Phaser.GameObjects.Image | null = null;
  private decalHistory: DecalStamp[] = [];
  private decalOffsetX = 0;
  private readonly decalBandW = 2048; // chunked sliding texture centered around active area or capped for GPU limits
  private readonly decalBandH = 148;
  private decalY = ROAD_METRICS.farEdgeY;
  private useLighting: boolean;
  private restoreHandler: (() => void) | null = null;
  private pillars: Phaser.GameObjects.Image[] = [];
  private walkways: Phaser.GameObjects.Image[] = [];

  constructor(
    scene: Phaser.Scene,
    chapterKey: 'ch1' | 'ch2' | 'ch3' | 'ch4',
    levelWidth: number,
    useLighting: boolean,
  ) {
    this.scene = scene;
    this.chapterKey = chapterKey;
    this.levelWidth = levelWidth;
    this.useLighting = useLighting && scene.renderer.type === Phaser.WEBGL;
    this.decalTexKey = `road_decals_${chapterKey}`;
  }

  public build(platforms: Array<{ x: number; y: number; w: number }>): void {
    const roadTexKey = `${this.chapterKey}_road`;
    const fgTexKey = `${this.chapterKey}_fg`;
    const totalW = this.levelWidth + 1200;

    // 1. Centered 2.5D highway / road deck TileSprite spanning entire 4-zone chapter with wide zoom-out bleed
    this.roadTile = this.scene.add.tileSprite(-600, ROAD_METRICS.roadTopY, totalW, ROAD_METRICS.roadHeight, roadTexKey);
    this.roadTile.setOrigin(0, 0).setDepth(DEPTHS.ROAD_DECK);
    if (this.useLighting) {
      this.roadTile.setLighting(true);
    }

    // 2. DynamicTexture for baked elliptical craters, scorch rings, oil stains & tread skids
    // Reuse or cleanly remove previous key across Scene restarts!
    if (this.scene.textures.exists(this.decalTexKey)) {
      this.scene.textures.remove(this.decalTexKey);
    }
    const maxTex = this.scene.registry.get('maxTextureSize') as number | undefined;
    const bandW = Math.min(this.levelWidth, maxTex && maxTex < 4096 ? 2048 : 4096);
    if (this.scene.renderer.type === Phaser.WEBGL) {
      this.decalRT = this.scene.textures.addDynamicTexture(this.decalTexKey, bandW, this.decalBandH);
      if (this.decalRT) {
        this.decalRT.clear().render();
        this.decalImage = this.scene.add.image(0, this.decalY, this.decalTexKey).setOrigin(0, 0).setDepth(DEPTHS.BAKED_DECALS);
        // Scale horizontally slightly if levelWidth > bandW so decals map world coordinates 1:1
        if (this.levelWidth > bandW) {
          this.decalImage.setDisplaySize(this.levelWidth, this.decalBandH);
        }
        // Re-bake decals automatically after WebGL context loss & restoration!
        this.restoreHandler = () => this.rebuildDecalsFromHistory();
        this.scene.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.restoreHandler);
      }
    }

    // 3. Structural walkway vertical support pillars anchored from platform undersides straight into MID_LANE_Y (groundY)
    for (const p of platforms) {
      const deckH = 18;
      const pilTop = p.y + deckH - 4;
      const pilH = Math.max(12, PHYSICS.GROUND_Y - pilTop + 4);
      const positions = p.w >= 250 ? [p.x + 28, p.x + p.w * 0.5, p.x + p.w - 28] : [p.x + 28, p.x + p.w - 28];
      for (const px of positions) {
        const pil = this.scene.add.image(px, pilTop, ATLAS_META.key, 'prop_pillar');
        pil.setOrigin(0.5, 0);
        pil.setDisplaySize(32, pilH);
        pil.setTint(0xc8c6c0);
        pil.setDepth(DEPTHS.WALKWAY_PILLARS);
        if (this.useLighting) pil.setLighting(true);
        this.pillars.push(pil);
      }

      // Elevated steel walkway deck anchored precisely at top Y
      const plat = this.scene.add.image(p.x + p.w * 0.5, p.y - 3, ATLAS_META.key, 'platform_steel');
      plat.setOrigin(0.5, 0);
      plat.setDisplaySize(p.w, 46);
      plat.setDepth(DEPTHS.WALKWAYS);
      if (this.useLighting) plat.setLighting(true);
      this.walkways.push(plat);

      // Grounded base shadow beneath every structural pillar
      for (const px of positions) {
        const sh = this.scene.add.image(px, PHYSICS.GROUND_Y + 1, ATLAS_META.key, 'fx_shadow_ao');
        sh.setDisplaySize(44, 12).setAlpha(0.52).setBlendMode(Phaser.BlendModes.MULTIPLY).setDepth(DEPTHS.SHADOWS);
        sh.setLighting(false);
      }
    }

    // 4. Fast-scrolling foreground curb stanchions & low barbed-wire tips (1.15x depth!)
    const viewW = Math.max(2800, this.scene.scale.width * 2.6);
    this.fgTile = this.scene.add.tileSprite(-600, PHYSICS.VIRTUAL_HEIGHT - 56, viewW, 56, fgTexKey);
    this.fgTile.setOrigin(0, 0).setScrollFactor(0, 1).setDepth(DEPTHS.FOREGROUND_CURB).setAlpha(0.86);
    this.fgTile.setLighting(false);

    // Ensure CHAPTER_ROADS import is retained & referenced
    void CHAPTER_ROADS[this.chapterKey];
  }

  public updateForegroundParallax(cameraScrollX: number): void {
    if (this.fgTile) {
      this.fgTile.tilePositionX = cameraScrollX * 1.15;
    }
  }

  public stampDecal(
    frame: 'fx_crater_decal' | 'fx_scorch_decal',
    worldX: number,
    worldY: number = PHYSICS.GROUND_Y,
    scale = 1.0,
    alpha = 0.85,
    tint = 0xffffff,
  ): void {
    if (!this.decalRT) return;
    const clampedY = Math.max(this.decalY + 10, Math.min(this.decalY + this.decalBandH - 12, worldY));
    const entry: DecalStamp = {
      frame,
      x: worldX,
      y: clampedY,
      scaleX: scale * (0.9 + Math.random() * 0.25),
      scaleY: scale * (0.36 + Math.random() * 0.08), // Perspective-squashed ellipse matching road pitch!
      rotation: (Math.random() - 0.5) * 0.14,
      alpha,
      tint,
    };
    this.decalHistory.push(entry);
    if (this.decalHistory.length > 90) {
      this.decalHistory.shift();
    }
    this.paintStamp(entry);
    this.decalRT.render();
  }

  private paintStamp(s: DecalStamp): void {
    if (!this.decalRT) return;
    const mapX = this.levelWidth > this.decalRT.width
      ? (s.x / this.levelWidth) * this.decalRT.width
      : s.x;
    const localY = s.y - this.decalY;
    this.decalRT.stamp(ATLAS_META.key, s.frame, mapX - this.decalOffsetX, localY, {
      scaleX: s.scaleX,
      scaleY: s.scaleY * 2.2, // Compensate baked elliptical crater ratio so drawn ratio is ~0.36-0.44
      rotation: s.rotation,
      alpha: s.alpha,
      tint: s.tint,
    });
  }

  public rebuildDecalsFromHistory(): void {
    if (!this.decalRT) return;
    this.decalRT.clear();
    for (const s of this.decalHistory) {
      this.paintStamp(s);
    }
    this.decalRT.render();
  }

  public resize(width: number): void {
    if (this.fgTile) {
      this.fgTile.setSize(Math.max(1280, width * 1.4), 56);
    }
  }

  public getDecalCount(): number {
    return this.decalHistory.length;
  }

  public destroy(): void {
    if (this.restoreHandler) {
      this.scene.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.restoreHandler);
      this.restoreHandler = null;
    }
    this.roadTile?.destroy();
    this.fgTile?.destroy();
    this.decalImage?.destroy();
    this.pillars.forEach((p) => p.destroy());
    this.walkways.forEach((w) => w.destroy());
    this.pillars = [];
    this.walkways = [];
    this.decalHistory = [];
    if (this.scene.textures.exists(this.decalTexKey)) {
      this.scene.textures.remove(this.decalTexKey);
    }
  }
}

/**
 * Create an un-lit MULTIPLY ambient-occlusion elliptical contact shadow so explosions
 * or directional cone lights NEVER wash shadows out to milky grey/white!
 */
export function createContactShadow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
): Phaser.GameObjects.Image {
  const sh = scene.add.image(x, y, ATLAS_META.key, 'fx_shadow_ao');
  sh.setDisplaySize(width, height);
  sh.setBlendMode(Phaser.BlendModes.MULTIPLY);
  sh.setAlpha(0.72);
  sh.setDepth(DEPTHS.SHADOWS);
  sh.setLighting(false);
  return sh;
}

export function updateContactShadow(
  shadow: Phaser.GameObjects.Image,
  entityX: number,
  entityFootY: number,
  surfaceY: number,
  baseW: number,
  baseH: number,
): void {
  const hAbove = Math.max(0, surfaceY - entityFootY);
  const t = Math.min(1, hAbove / 220);
  shadow.setPosition(entityX, surfaceY + 2);
  shadow.setDisplaySize(baseW * (1 - t * 0.42), baseH * (1 - t * 0.35));
  shadow.setAlpha(Math.max(0.18, 0.72 * (1 - t * 0.68)));
}
