import { AssetStore } from './AssetLoader';
import { AudioEngine } from '../audio/AudioEngine';
import { PHYSICS } from '../config/physicsConfig';
import { WEAPONS, WEAPON_ORDER, type WeaponId } from '../config/weapons';
import { CHAPTERS, type ChapterConfig, type EnemyType, type PropType } from '../config/campaign';
import { UI_TEXT, type LocalizedText } from '../config/i18n';
import {
  ARASH_RIG,
  ENEMY_RIGS,
  renderHumanoidRig,
  updateFacingWithHysteresis,
  type SkeletonPoseState,
} from './SkeletonRig';
import { BossEntity } from './BossRig';
import { CameraSystem } from './CameraSystem';
import { CombatEffects } from './CombatEffects';
import { stepEnemyAI, type EnemyActor } from './EnemyAI';
import type { ArmoryModifiers } from '../data/progression';
import type {
  ActiveRadio,
  ControlSettings,
  GameMode,
  HudSnapshot,
  InputState,
  SurfaceMaterial,
} from '../types/game';
import type { AssetKey } from '../data/assetManifest';

interface Projectile {
  fromPlayer: boolean;
  weaponId?: WeaponId;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  damage: number;
  life: number;
  radius: number;
  isRocket?: boolean;
  rocketAge?: number;
  heavy?: boolean;
  splashRadius: number;
}

interface Grenade {
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  fuse: number;
  maxFuse: number;
  nextBeep: number;
  damage: number;
  radius: number;
  bounces: number;
}

interface CorpsePart {
  key: AssetKey;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  w: number;
  h: number;
  life: number;
  maxLife: number;
  facing: 1 | -1;
}

interface PropEntity {
  id: number;
  type: PropType;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  ignited: boolean;
  igniteTimer: number;
  drop?: 'medkit' | 'ammo';
  dossierId?: string;
  weaponUnlock?: WeaponId;
  hitFlash: number;
  bobPhase: number;
}

interface FloatingEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onIntelCollected?: (dossierId: string) => boolean;
  onWeaponUnlocked?: (weaponId: WeaponId) => void;
  onChapterCleared?: (
    chapterId: number,
    info: { score: number; intelFound: number; intelTotal: number; deathsInRun: number },
  ) => { earnedMp: number; stars: number };
}

const DEFAULT_ARMORY_MODS: ArmoryModifiers = {
  magMult: 1,
  reloadMult: 1,
  armorMax: 60,
  armorPlateSize: 20,
  armorRegenRate: 3.2,
  damageMult: 1,
  crouchSpreadMult: 1,
  bonusGrenades: 0,
  grenadeRadiusMult: 1,
};

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public assets: AssetStore;
  public audio: AudioEngine;
  private cb: EngineCallbacks;

  private camera = new CameraSystem();
  private fx = new CombatEffects();

  private rafId: number | null = null;
  private lastTs = 0;
  private accumulator = 0;
  private hudEmitAccum = 0;
  private worldTime = 0;

  // Game mode & progression
  public mode: GameMode = 'title';
  private chapter: ChapterConfig = CHAPTERS[0];
  private currentZoneIdx = 0; // 0..3
  private zoneCleared = [false, false, false, false];
  private zoneGoActive = false;
  private zoneCheckpointX = 140;
  private checkpointReached = false;
  private persistentWeapons: WeaponId[] = ['rifle'];
  private score = 0;
  private lives = 3;
  private deathsInRun = 0;
  private intelFound = 0;
  private intelTotal = 0;
  private enemiesKilled = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private elapsedSec = 0;
  private bossTriggered = false;
  private bossWreckageActive = false;
  private extractReady = false;
  private extractTimer = 0;
  private triggeredRadios = new Set<string>();
  private lastEarnedMp = 0;
  private lastEarnedStars = 0;
  private armoryMods: ArmoryModifiers = { ...DEFAULT_ARMORY_MODS };
  private invulnCheat = false;
  private timeSinceHit = 10;
  private ikHandsAttached = true;
  private artilleryFlash = 0;
  private nextArtilleryT = 3.2;

  // Player state
  private player = {
    x: 140,
    y: PHYSICS.GROUND_Y as number,
    vx: 0,
    vy: 0,
    w: PHYSICS.PLAYER_WIDTH as number,
    h: PHYSICS.PLAYER_HEIGHT as number,
    hp: 100,
    maxHp: 100,
    damageTrailHp: 100,
    armor: 60,
    armorMax: 60,
    armorPlateSize: 20,
    invulnTimer: 0,
    facing: 1 as 1 | -1,
    onGround: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    dropThroughTimer: 0,
    gaitPhase: 0,
    gaitBlend: 0,
    crouchBlend: 0,
    peekLift: 0,
    inCover: false,
    airBlend: 0,
    landDip: 0,
    landDipVel: 0,
    aimAngle: 0,
    recoilOffset: 0,
    recoilVel: 0,
    recoilLift: 0,
    crosshairSpread: 0,
    breathTime: 0,
    hitFlash: 0,
    flinchAngle: 0,
    reloadBlend: 0,
    throwBlend: 0,
    weapon: 'rifle' as WeaponId,
    ammo: { rifle: 30, shotgun: 8, hmg: 60, rpg: 1 } as Record<WeaponId, number>,
    fireCd: 0,
    reloading: false,
    reloadTimer: 0,
    grenades: 5,
    maxGrenades: 5,
    grenadeCd: 0,
    muzzleWorldX: 200,
    muzzleWorldY: 400,
    ejectWorldX: 180,
    ejectWorldY: 400,
    wasJumpingHeld: false,
    prevGround: true,
  };

  // World entities
  private enemies: EnemyActor[] = [];
  private props: PropEntity[] = [];
  private projectiles: Projectile[] = [];
  private grenades: Grenade[] = [];
  private corpses: CorpsePart[] = [];
  private embers: FloatingEmber[] = [];
  private boss: BossEntity | null = null;
  private nextPropId = 1;
  private nextEnemyId = 1;

  // Radio & toast
  private radio: ActiveRadio | null = null;
  private radioQueue: ActiveRadio[] = [];
  private toast: { text: LocalizedText; remaining: number; duration: number } | null = null;

  // Input & settings (pure manual firing default!)
  public input: InputState = {
    moveX: 0,
    moveY: 0,
    aimAngle: 0,
    aimActive: false,
    aimMagnitude: 0,
    firing: false,
    jumpHeld: false,
    jumpJustPressed: false,
    crouchHeld: false,
    reloadJustPressed: false,
    grenadeJustPressed: false,
    grenadePreviewActive: false,
    grenadeAimAngle: -0.45,
    grenadeAimPower: 0.72,
    weaponSwitchJustPressed: false,
    selectWeapon: null,
  };

  public settings: ControlSettings = {
    audioEnabled: true,
    volume: 0.85,
    upJump: false,
    forceTouch: false,
    aimAssist: true,
    smartAutoFire: false,
    floatingSticks: true,
    quality: 'high',
    fpsCap: 60,
    safeAreaOffset: 0,
  };

  constructor(
    canvas: HTMLCanvasElement,
    assets: AssetStore,
    audio: AudioEngine,
    callbacks: EngineCallbacks,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');
    this.ctx = ctx;
    this.assets = assets;
    this.audio = audio;
    this.cb = callbacks;

    this.initEmbers();
    this.resize();
    this.exposeHooks();
  }

  public setUnlockedWeaponsExternal(weapons: WeaponId[]): void {
    const merged = new Set<WeaponId>(['rifle', ...weapons]);
    this.persistentWeapons = WEAPON_ORDER.filter((w) => merged.has(w));
  }

  private getEffectiveMagSize(wid: WeaponId): number {
    const base = WEAPONS[wid].magSize;
    if (wid === 'rpg') return base;
    return Math.max(base, Math.round(base * this.armoryMods.magMult));
  }

  private getEffectiveReloadTime(wid: WeaponId): number {
    return WEAPONS[wid].reloadTime * this.armoryMods.reloadMult;
  }

  public applyArmoryModifiers(mods: ArmoryModifiers): void {
    this.armoryMods = { ...mods };
    this.player.armorMax = mods.armorMax;
    this.player.armorPlateSize = mods.armorPlateSize;
    this.player.armor = Math.min(this.player.armor, mods.armorMax);
    this.player.maxGrenades = 5 + mods.bonusGrenades;
    this.player.grenades = Math.min(this.player.grenades, this.player.maxGrenades);
  }

  public flushInputState(): void {
    this.input.moveX = 0;
    this.input.moveY = 0;
    this.input.aimActive = false;
    this.input.aimMagnitude = 0;
    this.input.firing = false;
    this.input.jumpHeld = false;
    this.input.jumpJustPressed = false;
    this.input.crouchHeld = false;
    this.input.reloadJustPressed = false;
    this.input.grenadeJustPressed = false;
    this.input.grenadePreviewActive = false;
    this.input.weaponSwitchJustPressed = false;
    this.input.selectWeapon = null;
  }

  public setModeExternal(m: GameMode): void {
    this.mode = m;
    if (m !== 'playing') {
      this.flushInputState();
      this.audio.setPaused(m === 'paused' || m === 'briefing' || m === 'debrief' || m === 'ending');
    } else {
      this.audio.setPaused(false);
    }
    this.emitHud();
  }

  public getCurrentSurface(x: number, y: number): SurfaceMaterial {
    for (const pl of this.chapter.platforms) {
      if (x >= pl.x && x <= pl.x + pl.w && Math.abs(y - pl.y) <= 6) {
        return 'steel';
      }
    }
    const z = this.chapter.zones[Math.min(this.currentZoneIdx, this.chapter.zones.length - 1)];
    return z?.surface ?? this.chapter.surface;
  }

  private exposeHooks(): void {
    const win = window as unknown as Record<string, unknown>;

    win.__ASH_AUDIT__ = () => {
      const rect = this.canvas.getBoundingClientRect();
      const cw = rect.width || window.innerWidth;
      const ch = rect.height || window.innerHeight;
      const pScreenBot = this.camera.worldToScreen(this.player.x, this.player.y, cw, ch);
      const pScreenTop = this.camera.worldToScreen(this.player.x, this.player.y - this.player.h, cw, ch);
      const pW = this.player.w * (ch / this.camera.viewH) * this.camera.zoom;
      const playerScreenRect = {
        x: Math.round(pScreenBot.x - pW * 0.5),
        y: Math.round(pScreenTop.y),
        w: Math.round(pW),
        h: Math.round(pScreenBot.y - pScreenTop.y),
        centerPctX: Number(((pScreenBot.x / cw) * 100).toFixed(1)),
      };

      const domRect = (sel: string) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const rectsOverlap = (
        a: { x: number; y: number; w: number; h: number } | null,
        b: { x: number; y: number; w: number; h: number } | null,
      ) => !!(a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);

      const leftStickRect = domRect('.stick-anchor-left');
      const rightStickRect = domRect('.stick-anchor-right');
      const hudRects = {
        topLeft: domRect('.hud-top-left'),
        bossBar: domRect('.boss-bar-card'),
        topRight: domRect('.hud-top-right'),
        liveRadio: domRect('.live-radio-hud'),
        footer: domRect('.lobby-footer'),
      };

      const hudOverlaps: string[] = [];
      if (rectsOverlap(hudRects.liveRadio, hudRects.bossBar)) hudOverlaps.push('liveRadio<>bossBar');
      if (rectsOverlap(hudRects.liveRadio, hudRects.topRight)) hudOverlaps.push('liveRadio<>topRight');
      if (rectsOverlap(hudRects.bossBar, hudRects.topRight)) hudOverlaps.push('bossBar<>topRight');
      if (rectsOverlap(hudRects.topLeft, hudRects.bossBar)) hudOverlaps.push('topLeft<>bossBar');
      if (rectsOverlap(playerScreenRect, leftStickRect)) hudOverlaps.push('player<>leftStick');

      const bossBounds = this.boss && !this.boss.dead ? this.boss.getHullBounds() : null;
      let bossClipsPlatform = false;
      const platformChecks = this.chapter.platforms.map((pl) => {
        const hit = !!(
          bossBounds &&
          !this.boss?.wreckage &&
          bossBounds.x < pl.x + pl.w &&
          bossBounds.x + bossBounds.w > pl.x &&
          bossBounds.y < pl.y + 38 &&
          bossBounds.y + bossBounds.h > pl.y
        );
        if (hit) bossClipsPlatform = true;
        return { x: pl.x, y: pl.y, w: pl.w, clipsBoss: hit, underClearance: PHYSICS.GROUND_Y - pl.y };
      });

      const groundedEntities = this.props
        .filter((p) => p.alive && p.x >= this.camera.x - 100 && p.x <= this.camera.x + this.camera.getEffectiveViewW() + 100)
        .map((p) => {
          const floor = this.raycastFloorY(p.x, p.y - 4);
          return { type: p.type, x: Math.round(p.x), y: Math.round(p.y), floorY: Math.round(floor), groundDelta: Number((p.y - floor).toFixed(2)) };
        });

      const bodyText = document.body?.innerText ?? '';
      const aiMatches = bodyText.match(/ساخته‌شده با هوش مصنوعی|هوش مصنوعی|made with ai|built with ai|ai-generated/gi);
      const aiMentionCount = aiMatches ? aiMatches.length : 0;

      return {
        mode: this.mode,
        chapterId: this.chapter.id,
        chapterCode: this.chapter.code,
        currentZone: this.currentZoneIdx + 1,
        zoneGoActive: this.zoneGoActive,
        extractReady: this.extractReady,
        audioState: this.audio.getState(),
        bossWreckageActive: this.bossWreckageActive,
        ikHandsAttached: this.ikHandsAttached,
        aiMentionCount,
        groundKey: this.chapter.groundKey,
        farKey: this.chapter.farKey,
        nearKey: this.chapter.nearKey,
        viewport: { w: Math.round(cw), h: Math.round(ch) },
        camX: Math.round(this.camera.x),
        zoom: Number(this.camera.zoom.toFixed(3)),
        playerScreenRect,
        leftStickRect,
        rightStickRect,
        bossActive: !!this.boss && !this.boss.dead && !this.boss.wreckage,
        bossType: this.boss?.type ?? null,
        bossHullWorld: bossBounds,
        bossCoreOpen: this.boss?.isCoreOpen() ?? false,
        bossClipsPlatform,
        platformChecks,
        groundedEntities,
        maxGroundDelta: groundedEntities.reduce((m, g) => Math.max(m, Math.abs(g.groundDelta)), 0),
        hudRects,
        hudOverlaps,
      };
    };

    win.__ASH_DEBUG__ = {
      getState: () => ({
        mode: this.mode,
        chapter: this.chapter.id,
        zone: this.currentZoneIdx + 1,
        zoneGoActive: this.zoneGoActive,
        playerX: Math.round(this.player.x),
        playerY: Math.round(this.player.y),
        hp: Math.round(this.player.hp),
        armor: Math.round(this.player.armor),
        weapon: this.player.weapon,
        unlockedWeapons: this.getUnlockedWeapons(),
        enemiesAlive: this.enemies.filter((e) => e.alive).length,
        zoneEnemiesAlive: this.enemies.filter((e) => e.alive && e.zoneIdx === this.currentZoneIdx).length,
        bossActive: !!this.boss && !this.boss.dead && !this.boss.wreckage,
        bossDying: !!this.boss?.dying,
        bossWreckageActive: this.bossWreckageActive,
        bossHp: this.boss ? Math.round(this.boss.hp) : 0,
        bossPhase: this.boss?.phase ?? 0,
        radioVisible: !!this.radio,
        shells: this.fx.shells.length,
        mags: this.fx.mags.length,
        decals: this.fx.decals.length,
        camX: Math.round(this.camera.x),
      }),
      skipToChapter: (chId: number) => {
        this.startChapter(chId, false);
      },
      warpToZone: (zoneNum1to4: number) => {
        if (this.mode !== 'playing') return;
        const zi = Math.max(0, Math.min(3, zoneNum1to4 - 1));
        this.currentZoneIdx = zi;
        for (let i = 0; i < zi; i++) this.zoneCleared[i] = true;
        const z = this.chapter.zones[zi];
        this.zoneCheckpointX = z.minX + 120;
        this.player.x = z.minX + 180;
        this.player.y = PHYSICS.GROUND_Y;
        if (zi === 3) this.triggerBossArena();
        this.camera.snapTo(this.getCamCfg());
        this.emitHud();
      },
      clearZoneEnemies: () => {
        for (const e of this.enemies) {
          if (e.zoneIdx === this.currentZoneIdx) e.alive = false;
        }
        this.checkZoneClear();
        this.emitHud();
      },
      warpToCombat: () => {
        if (this.mode !== 'playing') return;
        this.player.x = 460;
        this.player.y = PHYSICS.GROUND_Y;
        this.player.aimAngle = -0.14;
        this.player.facing = 1;
        this.camera.snapTo(this.getCamCfg());
        this.emitHud();
      },
      warpToBoss: (forceRadio = true) => {
        if (this.mode !== 'playing') return;
        this.currentZoneIdx = 3;
        this.zoneCleared = [true, true, true, false];
        this.player.x = this.chapter.bossArenaX + 210;
        this.player.y = PHYSICS.GROUND_Y;
        this.player.aimAngle = -0.08;
        this.player.facing = 1;
        this.triggerBossArena();
        this.camera.snapTo(this.getCamCfg());
        if (forceRadio) {
          this.showRadio(
            'debug_boss_radio',
            'karran',
            this.chapter.radios.find((x) => x.onBoss)?.text ?? {
              fa: 'نبرد آغاز شد، آرش!',
              en: 'The battle begins, Arash!',
            },
            14,
            true,
          );
        }
        this.emitHud();
      },
      damageBoss: (amt: number) => {
        if (this.boss && !this.boss.dead && !this.boss.wreckage) {
          this.boss.takeDamage(amt, this.boss.x, this.boss.y - 80);
          if (this.boss.type === 'dreadnought' && this.boss.phase >= 2) {
            this.boss.coreIsVenting = true;
            this.boss.coreDoorOpen = 1;
          }
          this.emitHud();
        }
      },
      setAim: (rad: number) => {
        this.player.aimAngle = rad;
        this.input.aimActive = true;
      },
      setInvuln: (v: boolean) => {
        this.invulnCheat = v;
      },
      forceReload: () => {
        this.startReload();
      },
      forceTriggerRadio: (speaker: 'arash' | 'rafiei' | 'karran', text: LocalizedText) => {
        this.showRadio(`debug_${Date.now()}`, speaker, text, 14, true);
        this.emitHud();
      },
      triggerAudioUnlock: () => {
        this.audio.unlock();
      },
    };
  }

  public start(): void {
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const rawDt = Math.min(PHYSICS.MAX_FRAME_DT, Math.max(0, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.frame(rawDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.audio.dispose();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, rect.width || window.innerWidth);
    const cssH = Math.max(240, rect.height || window.innerHeight);
    this.canvas.width = Math.round(cssW * Math.min(2, window.devicePixelRatio || 1));
    this.canvas.height = Math.round(cssH * Math.min(2, window.devicePixelRatio || 1));
    this.camera.setViewport(cssW, cssH);
  }

  public applySettings(s: ControlSettings): void {
    this.settings = { ...s };
    this.audio.enabled = s.audioEnabled;
    this.audio.volume = s.volume;
    this.audio.syncVolume();
  }

  private getActiveZone() {
    return this.chapter.zones[Math.min(this.currentZoneIdx, this.chapter.zones.length - 1)];
  }

  private getCamCfg() {
    const z = this.getActiveZone();
    return {
      levelWidth: this.chapter.levelWidth,
      zoneMinX: z.minX,
      zoneMaxX: this.zoneGoActive && !this.bossTriggered ? this.chapter.levelWidth : z.maxX,
      bossArenaX: this.chapter.bossArenaX,
      bossActive: this.bossTriggered && !!this.boss && !this.boss.dead && !this.boss.wreckage,
      playerX: this.player.x,
      playerY: this.player.y,
      playerFacing: this.player.facing,
      aimAngle: this.player.aimAngle,
      aimActive: this.input.aimActive,
    };
  }

  public startChapter(chapterId: number, fromCheckpoint = false): void {
    const idx = Math.max(0, Math.min(CHAPTERS.length - 1, chapterId - 1));
    this.chapter = CHAPTERS[idx];
    this.mode = 'playing';
    this.audio.setPaused(false);
    this.audio.startAmbient(this.chapter.id);
    this.audio.setTension(0);
    this.flushInputState();
    this.bossTriggered = false;
    this.bossWreckageActive = false;
    this.extractReady = false;
    this.extractTimer = 0;
    this.boss = null;
    this.projectiles = [];
    this.grenades = [];
    this.corpses = [];
    this.fx.clear();
    this.radio = null;
    this.radioQueue = [];
    this.triggeredRadios.clear();
    this.timeSinceHit = 10;

    if (!fromCheckpoint) {
      this.currentZoneIdx = 0;
      this.zoneCleared = [false, false, false, false];
      this.zoneGoActive = false;
      this.zoneCheckpointX = 140;
      this.checkpointReached = false;
      this.enemiesKilled = 0;
      this.shotsFired = 0;
      this.shotsHit = 0;
      this.elapsedSec = 0;
      this.intelFound = 0;
      this.lives = 3;
      this.deathsInRun = 0;
      this.lastEarnedMp = 0;
      this.lastEarnedStars = 0;
      if (chapterId === 1) this.score = 0;
    } else {
      this.zoneGoActive = false;
    }

    // Build props strictly grounded on raycast surface
    this.props = [];
    this.intelTotal = 0;
    for (const p of this.chapter.props) {
      if (p.type === 'intel') this.intelTotal++;
      if (p.type === 'weapon_cache' && p.weaponUnlock && this.persistentWeapons.includes(p.weaponUnlock)) {
        // Still allow crate visually if not picked up, or skip already-owned weapon cache
        continue;
      }
      const dims = this.getPropDims(p.type);
      const y = p.y ?? PHYSICS.GROUND_Y;
      this.props.push({
        id: this.nextPropId++,
        type: p.type,
        x: p.x,
        y,
        w: dims.w,
        h: dims.h,
        hp: dims.hp,
        maxHp: dims.hp,
        alive: true,
        ignited: false,
        igniteTimer: 0,
        drop: p.drop,
        dossierId: p.dossierId,
        weaponUnlock: p.weaponUnlock,
        hitFlash: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }

    // Build enemies with zoneIdx
    this.enemies = [];
    for (const e of this.chapter.enemies) {
      if (fromCheckpoint && e.zoneIdx < this.currentZoneIdx) continue;
      this.enemies.push(this.createEnemy(e.type, e.x, e.y ?? PHYSICS.GROUND_Y, e.zoneIdx));
    }

    // Reset player with Armory modifiers
    const sx = fromCheckpoint ? this.zoneCheckpointX : 140;
    const p = this.player;
    p.x = sx;
    p.y = PHYSICS.GROUND_Y;
    p.vx = 0;
    p.vy = 0;
    p.hp = p.maxHp;
    p.damageTrailHp = p.maxHp;
    p.armorMax = this.armoryMods.armorMax;
    p.armorPlateSize = this.armoryMods.armorPlateSize;
    p.armor = this.armoryMods.armorMax;
    p.invulnTimer = 0.85;
    p.facing = 1;
    p.aimAngle = 0;
    p.onGround = true;
    p.weapon = 'rifle';
    p.ammo = {
      rifle: this.getEffectiveMagSize('rifle'),
      shotgun: this.getEffectiveMagSize('shotgun'),
      hmg: this.getEffectiveMagSize('hmg'),
      rpg: this.getEffectiveMagSize('rpg'),
    };
    p.reloading = false;
    p.reloadTimer = 0;
    p.maxGrenades = 5 + this.armoryMods.bonusGrenades;
    p.grenades = p.maxGrenades;
    p.recoilOffset = 0;
    p.recoilLift = 0;
    p.crosshairSpread = 0;
    p.crouchBlend = 0;
    p.peekLift = 0;
    p.inCover = false;
    p.airBlend = 0;
    p.landDip = 0;

    if (this.currentZoneIdx === 3) this.triggerBossArena();
    this.camera.snapTo(this.getCamCfg());

    if (fromCheckpoint) {
      this.showToast(UI_TEXT.checkpointSaved, 2.2);
    }

    this.emitHud();
  }

  public triggerExtractNow(): void {
    if (!this.extractReady || this.mode !== 'playing') return;
    this.finishChapter();
  }

  private finishChapter(): void {
    this.extractReady = false;
    this.score += 1500;
    this.audio.setTension(0);
    if (this.cb.onChapterCleared) {
      const res = this.cb.onChapterCleared(this.chapter.id, {
        score: Math.round(this.score),
        intelFound: this.intelFound,
        intelTotal: this.intelTotal,
        deathsInRun: this.deathsInRun,
      });
      this.lastEarnedMp = res.earnedMp;
      this.lastEarnedStars = res.stars;
    }
    this.flushInputState();
    this.mode = 'debrief';
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.mode === 'playing' && paused) {
      this.mode = 'paused';
      this.flushInputState();
      this.audio.setPaused(true);
      this.emitHud();
    } else if (this.mode === 'paused' && !paused) {
      this.mode = 'playing';
      this.audio.setPaused(false);
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.flushInputState();
    this.audio.setTension(0);
    this.audio.setPaused(false);
    this.radio = null;
    this.radioQueue = [];
    this.emitHud();
  }

  public dismissRadio(): void {
    this.radio = this.radioQueue.shift() ?? null;
    this.emitHud();
  }

  public getCurrentChapterId(): number {
    return this.chapter.id;
  }

  public getUnlockedWeapons(): WeaponId[] {
    const out = new Set<WeaponId>(['rifle']);
    for (const wid of WEAPON_ORDER) {
      if (WEAPONS[wid].unlockChapter <= this.chapter.id || this.persistentWeapons.includes(wid)) {
        out.add(wid);
      }
    }
    return WEAPON_ORDER.filter((w) => out.has(w));
  }

  private getPropDims(type: PropType): { w: number; h: number; hp: number } {
    switch (type) {
      case 'crate':
        return { w: 62, h: 48, hp: 48 };
      case 'sandbag':
        return { w: 102, h: 46, hp: 155 };
      case 'barrel':
        return { w: 42, h: 58, hp: 36 };
      case 'medkit':
        return { w: 38, h: 32, hp: 999 };
      case 'ammo':
        return { w: 40, h: 32, hp: 999 };
      case 'intel':
        return { w: 32, h: 36, hp: 999 };
      case 'weapon_cache':
        return { w: 54, h: 42, hp: 999 };
    }
  }

  private createEnemy(type: EnemyType, x: number, y: number, zoneIdx: number): EnemyActor {
    const stats: Record<EnemyType, { hp: number; w: number; h: number; ammo: number }> = {
      rifleman: { hp: 64, w: 40, h: 92, ammo: 18 },
      grenadier: { hp: 82, w: 40, h: 92, ammo: 8 },
      rocket: { hp: 88, w: 42, h: 95, ammo: 3 },
      heavy: { hp: 195, w: 54, h: 108, ammo: 40 },
      elite: { hp: 155, w: 46, h: 102, ammo: 24 },
    };
    const st = stats[type];
    return {
      id: this.nextEnemyId++,
      zoneIdx,
      type,
      x,
      y,
      vx: 0,
      vy: 0,
      w: st.w,
      h: st.h,
      hp: st.hp,
      maxHp: st.hp,
      facing: -1,
      onGround: true,
      gaitPhase: Math.random() * Math.PI * 2,
      gaitBlend: 0,
      crouchBlend: 0,
      airBlend: 0,
      aimAngle: Math.PI,
      recoilOffset: 0,
      recoilLift: 0,
      hitFlash: 0,
      flinchAngle: 0,
      reloadBlend: 0,
      throwBlend: 0,
      telegraphBlend: 0,
      breathTime: Math.random() * 6,
      aiState: 'PATROL',
      alerted: false,
      stateTimer: 1.0 + Math.random() * 1.4,
      fireCd: 0.7 + Math.random() * 0.8,
      ammo: st.ammo,
      maxAmmo: st.ammo,
      burstLeft: 0,
      telegraphTimer: 0,
      dashCd: 0,
      homeX: x,
      targetCoverX: null,
      alive: true,
    };
  }

  private initEmbers(): void {
    this.embers = [];
    for (let i = 0; i < 36; i++) {
      this.embers.push({
        x: Math.random() * 1600,
        y: Math.random() * PHYSICS.VIRTUAL_HEIGHT,
        vx: -14 - Math.random() * 24,
        vy: -12 - Math.random() * 20,
        size: 1.2 + Math.random() * 2.2,
        alpha: 0.22 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private raycastFloorY(x: number, y: number): number {
    let best: number = PHYSICS.GROUND_Y;
    for (const pl of this.chapter.platforms) {
      if (x >= pl.x && x <= pl.x + pl.w && y <= pl.y + 6 && pl.y < best) {
        best = pl.y;
      }
    }
    return best;
  }

  private frame(rawDt: number): void {
    this.worldTime += rawDt;

    if (this.mode === 'playing') {
      if (this.fx.hitstopTimer > 0) {
        this.fx.hitstopTimer -= rawDt;
      } else {
        this.accumulator += rawDt;
        let steps = 0;
        while (this.accumulator >= PHYSICS.FIXED_DT && steps < 4) {
          this.step(PHYSICS.FIXED_DT);
          this.accumulator -= PHYSICS.FIXED_DT;
          steps++;
        }
      }
    } else if (this.mode === 'title') {
      this.updateEmbers(rawDt);
    }

    this.render();

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private step(dt: number): void {
    this.elapsedSec += dt;
    this.timeSinceHit += dt;
    this.updateAmbientLighting(dt);
    this.updateEmbers(dt);
    this.updateRadioAndToast(dt);
    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateProjectiles(dt);
    this.updateGrenades(dt);
    this.updateProps(dt);
    const groundSurf = this.getActiveZone().surface;
    this.fx.update(
      dt,
      this.chapter.platforms,
      groundSurf,
      (surf) => this.audio.playShellBounce(surf),
      (surf) => this.audio.playMagDrop(surf),
    );
    this.updateCorpses(dt);
    this.camera.update(dt, this.getCamCfg());
    this.checkTriggers();

    // Clear one-shot input flags
    this.input.jumpJustPressed = false;
    this.input.reloadJustPressed = false;
    this.input.grenadeJustPressed = false;
    this.input.weaponSwitchJustPressed = false;
    this.input.selectWeapon = null;
  }

  private updateAmbientLighting(dt: number): void {
    if (this.chapter.id === 1) {
      this.artilleryFlash = Math.max(0, this.artilleryFlash - dt * 2.4);
      this.nextArtilleryT -= dt;
      if (this.nextArtilleryT <= 0) {
        this.artilleryFlash = 0.22 + Math.random() * 0.14;
        this.nextArtilleryT = 3.2 + Math.random() * 4.5;
      }
    } else {
      this.artilleryFlash = 0;
    }
  }

  private updateEmbers(dt: number): void {
    const w = this.camera.viewW + 200;
    for (const e of this.embers) {
      e.x += (e.vx + Math.sin(this.worldTime * 0.8 + e.phase) * 10) * dt;
      e.y += e.vy * dt;
      if (e.y < -12) {
        e.y = PHYSICS.GROUND_Y + Math.random() * 40;
        e.x = Math.random() * w;
      }
      if (e.x < -20) e.x = w;
    }
  }

  private updateRadioAndToast(dt: number): void {
    if (this.radio) {
      this.radio.remaining -= dt;
      if (this.radio.remaining <= 0) {
        this.radio = this.radioQueue.shift() ?? null;
      }
    }
    if (this.toast) {
      this.toast.remaining -= dt;
      if (this.toast.remaining <= 0) this.toast = null;
    }
  }

  private showRadio(
    id: string,
    speaker: 'arash' | 'rafiei' | 'karran',
    text: LocalizedText,
    duration = 4.5,
    immediate = false,
  ): void {
    const r: ActiveRadio = { id, speaker, text, remaining: duration, duration };
    if (immediate || !this.radio) {
      this.radio = r;
      this.audio.playRadioCue();
    } else {
      this.radioQueue.push(r);
    }
  }

  private showToast(text: LocalizedText, duration = 2.4): void {
    this.toast = { text, remaining: duration, duration };
  }

  private checkZoneClear(): void {
    if (this.currentZoneIdx >= 3 || this.zoneCleared[this.currentZoneIdx]) return;
    const remaining = this.enemies.some((e) => e.alive && e.zoneIdx === this.currentZoneIdx);
    if (!remaining) {
      this.zoneCleared[this.currentZoneIdx] = true;
      this.zoneGoActive = true;
      this.audio.playGoCue();
      this.showToast(UI_TEXT.goAdvance, 2.5);
    }
  }

  private checkTriggers(): void {
    this.checkZoneClear();

    // Advance seamlessly into next zone when crossing boundary after clearing
    const curZ = this.getActiveZone();
    if (this.zoneGoActive && this.currentZoneIdx < 3 && this.player.x >= curZ.maxX - 10) {
      this.currentZoneIdx++;
      this.zoneGoActive = false;
      const nz = this.getActiveZone();
      this.zoneCheckpointX = nz.minX + 120;
      this.checkpointReached = true;
      // Soft zone checkpoint restores 1 ceramic armor plate
      this.player.armor = Math.min(this.player.armorMax, this.player.armor + this.player.armorPlateSize);
      this.showToast(UI_TEXT.checkpointSaved, 2.2);
      this.audio.playPickup();
      this.audio.setTension(this.currentZoneIdx === 2 ? 1 : this.currentZoneIdx === 3 ? 2 : 0);
      if (this.currentZoneIdx === 3) {
        this.triggerBossArena();
      }
    }

    // Physical walk-past smoking boss wreckage triggers Post-Boss Debrief!
    if (this.bossWreckageActive && this.extractReady && this.boss) {
      if (this.player.x >= Math.min(this.chapter.levelWidth - 95, this.boss.x + 165)) {
        this.finishChapter();
        return;
      }
    }

    // Zone & position radio triggers
    for (const r of this.chapter.radios) {
      if (r.onBoss || r.onBossPhase) continue;
      if (!this.triggeredRadios.has(r.id) && this.player.x >= r.x) {
        this.triggeredRadios.add(r.id);
        this.showRadio(r.id, r.speaker, r.text, r.duration ?? 4.5);
      }
    }
  }

  private triggerBossArena(): void {
    if (this.bossTriggered) return;
    this.bossTriggered = true;
    this.zoneGoActive = false;
    this.audio.setTension(2);
    for (const e of this.enemies) {
      if (e.zoneIdx < 3) e.alive = false;
    }
    const bc = this.chapter.boss;
    this.boss = new BossEntity(bc.type, bc.spawnX, bc.maxHp, bc.patrolMinX, bc.patrolMaxX);
    this.boss.onPhaseChange = (phase) => {
      this.fx.triggerHitstop(PHYSICS.HITSTOP_BOSS_PHASE);
      this.camera.addTrauma(14);
      this.audio.playExplosion(1.1);
      this.fx.spawnExplosion(this.boss!.x, this.boss!.y - 80, 125);
      const r = this.chapter.radios.find((x) => x.onBossPhase === phase);
      if (r && !this.triggeredRadios.has(r.id)) {
        this.triggeredRadios.add(r.id);
        this.showRadio(r.id, r.speaker, r.text, r.duration ?? 4.5, true);
      }
    };
    this.audio.playBossWarning();
    const intro = this.chapter.radios.find((x) => x.onBoss);
    if (intro && !this.triggeredRadios.has(intro.id)) {
      this.triggeredRadios.add(intro.id);
      this.showRadio(intro.id, intro.speaker, intro.text, intro.duration ?? 4.5, true);
    }
  }

  private applyAimAssist(rawAngle: number): number {
    if (!this.settings.aimAssist) return rawAngle;
    const sx = this.player.x;
    const sy = this.player.y - (this.player.crouchBlend > 0.5 ? 42 : 66);
    let bestAngle = rawAngle;
    let bestDiff = PHYSICS.AIM_ASSIST_CONE_RAD;

    const consider = (tx: number, ty: number) => {
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy);
      if (dist > PHYSICS.AIM_ASSIST_RANGE || dist < 24) return;
      let diff = Math.atan2(dy, dx) - rawAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < bestDiff) {
        bestDiff = Math.abs(diff);
        bestAngle = Math.atan2(dy, dx);
      }
    };

    for (const e of this.enemies) {
      if (e.alive) consider(e.x, e.y - e.h * 0.58);
    }
    if (this.boss && !this.boss.dead && !this.boss.dying && !this.boss.wreckage) {
      for (const b of this.boss.getHitboxes()) {
        consider(b.x + b.w * 0.5, b.y + b.h * 0.5);
      }
    }
    return bestAngle;
  }

  private findSmartAutoFireTarget(): { angle: number } | null {
    if (
      !this.settings.smartAutoFire ||
      this.input.aimActive ||
      this.player.reloading ||
      this.player.weapon === 'rpg'
    ) {
      return null;
    }
    const p = this.player;
    const sx = p.x;
    const sy = p.y - (p.crouchBlend > 0.5 ? 42 : 64);
    const maxRange = 580;
    const effLeft = this.camera.x;
    const effRight = this.camera.x + this.camera.getEffectiveViewW();
    let best: { dist: number; angle: number } | null = null;

    const hasLOS = (tx: number, ty: number) => {
      for (const pr of this.props) {
        if (!pr.alive || (pr.type !== 'sandbag' && pr.type !== 'crate')) continue;
        const minX = Math.min(sx, tx) + 20;
        const maxX = Math.max(sx, tx) - 20;
        if (pr.x > minX && pr.x < maxX) {
          const t = (pr.x - sx) / (tx - sx || 1);
          const ly = sy + (ty - sy) * t;
          if (ly >= pr.y - pr.h * 0.92 && ly <= pr.y) return false;
        }
      }
      return true;
    };

    const consider = (tx: number, ty: number) => {
      if (tx < effLeft + 10 || tx > effRight - 10) return;
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange || dist < 18 || Math.abs(dy) > 260) return;
      if (!hasLOS(tx, ty)) return;
      if (!best || dist < best.dist) best = { dist, angle: Math.atan2(dy, dx) };
    };

    for (const e of this.enemies) {
      if (e.alive) consider(e.x, e.y - e.h * 0.56);
    }
    if (this.boss && !this.boss.dead && !this.boss.dying && !this.boss.wreckage) {
      const boxes = this.boss.getHitboxes();
      const weak = boxes.find((b) => b.weakPoint) ?? boxes[0];
      if (weak) consider(weak.x + weak.w * 0.5, weak.y + weak.h * 0.5);
    }
    return best ? { angle: (best as { dist: number; angle: number }).angle } : null;
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.breathTime += dt;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5.5);
    p.flinchAngle *= Math.pow(0.05, dt);
    p.damageTrailHp += (p.hp - p.damageTrailHp) * Math.min(1, dt * 4.0);
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.grenadeCd = Math.max(0, p.grenadeCd - dt);
    p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    p.throwBlend = Math.max(0, p.throwBlend - dt * 3.8);

    // Dynamic crosshair bloom decay (tightens sharply while crouched or idle)
    const bloomDecay = p.crouchBlend > 0.5 ? 2.6 : 1.75;
    p.crosshairSpread = Math.max(0, p.crosshairSpread - bloomDecay * dt);

    // Slow ceramic armor plate recharge out of combat
    if (this.timeSinceHit > 4.2 && p.armor < p.armorMax) {
      const plateIdx = Math.floor(p.armor / p.armorPlateSize);
      const partialMax = Math.min(p.armorMax, (plateIdx + 1) * p.armorPlateSize);
      if (p.armor < partialMax) {
        p.armor = Math.min(partialMax, p.armor + this.armoryMods.armorRegenRate * dt);
      }
    }

    // Damped spring recoil recovery
    p.recoilVel += (-240 * p.recoilOffset - 22 * p.recoilVel) * dt;
    p.recoilOffset = Math.max(0, p.recoilOffset + p.recoilVel * dt);
    p.recoilLift *= Math.pow(0.002, dt);

    // Landing dip spring recovery
    p.landDipVel += (-260 * p.landDip - 24 * p.landDipVel) * dt;
    p.landDip = Math.max(-4, Math.min(16, p.landDip + p.landDipVel * dt));

    // Weapon switch (strictly unlocked curve)
    const unlocked = this.getUnlockedWeapons();
    if (this.input.selectWeapon && unlocked.includes(this.input.selectWeapon) && this.input.selectWeapon !== p.weapon) {
      p.weapon = this.input.selectWeapon;
      p.reloading = false;
      p.reloadTimer = 0;
      p.fireCd = 0.12;
      this.audio.playReload();
    } else if (this.input.weaponSwitchJustPressed && unlocked.length > 1) {
      p.weapon = unlocked[(unlocked.indexOf(p.weapon) + 1) % unlocked.length];
      p.reloading = false;
      p.reloadTimer = 0;
      p.fireCd = 0.12;
      this.audio.playReload();
    }

    // Reloading
    const effMag = this.getEffectiveMagSize(p.weapon);
    if (this.input.reloadJustPressed && !p.reloading && p.ammo[p.weapon] < effMag) {
      this.startReload();
    }
    if (p.reloading) {
      p.reloadTimer -= dt;
      p.reloadBlend = Math.min(1, p.reloadBlend + dt * 6);
      if (p.reloadTimer <= 0) {
        p.reloading = false;
        p.ammo[p.weapon] = effMag;
      }
    } else {
      p.reloadBlend = Math.max(0, p.reloadBlend - dt * 8);
    }

    // Crouch & Snap-to-Cover (Peek & Fire!)
    const wantCrouch = this.input.crouchHeld || this.input.moveY > 0.55;
    p.crouchBlend += ((wantCrouch && p.onGround ? 1 : 0) - p.crouchBlend) * Math.min(1, dt * 13);

    const nearBag = this.props.find(
      (pr) => pr.alive && pr.type === 'sandbag' && Math.abs(pr.y - p.y) < 12 && Math.abs(pr.x - p.x) < 62,
    );
    p.inCover = !!(wantCrouch && p.onGround && nearBag);
    const wantPeek = p.inCover && (Math.sin(p.aimAngle) < -0.18 || this.input.firing);
    p.peekLift += ((wantPeek ? 1 : 0) - p.peekLift) * Math.min(1, dt * 10);

    p.h = PHYSICS.PLAYER_HEIGHT - (PHYSICS.PLAYER_HEIGHT - PHYSICS.PLAYER_CROUCH_HEIGHT) * p.crouchBlend * (1 - p.peekLift * 0.45);

    if (wantCrouch && this.input.jumpJustPressed && p.onGround && p.y < PHYSICS.GROUND_Y - 4) {
      p.dropThroughTimer = PHYSICS.DROP_THROUGH_TIME;
      p.onGround = false;
      p.vy = 115;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
    } else {
      if (this.input.jumpJustPressed) p.jumpBufferTimer = PHYSICS.JUMP_BUFFER;
      else p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    }

    // Horizontal movement
    const isBackpedal = p.vx * p.facing < -15;
    const maxSpd =
      PHYSICS.MAX_RUN_SPEED *
      (wantCrouch ? PHYSICS.CROUCH_SPEED_MULT : 1) *
      (isBackpedal ? PHYSICS.BACKPEDAL_MULT : 1);
    const targetVx = Math.abs(this.input.moveX) > 0.08 ? this.input.moveX * maxSpd : 0;
    const accel = p.onGround
      ? Math.abs(targetVx) > Math.abs(p.vx)
        ? PHYSICS.GROUND_ACCEL
        : PHYSICS.GROUND_DECEL
      : Math.abs(targetVx) > 0.1
      ? PHYSICS.AIR_ACCEL
      : PHYSICS.AIR_DRAG;
    if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
    else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);

    // Coyote time & jump buffer
    if (p.onGround) p.coyoteTimer = PHYSICS.COYOTE_TIME;
    else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
      p.vy = PHYSICS.JUMP_SPEED;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      this.fx.spawnDustPuff(p.x, p.y, 6);
    }

    if (!this.input.jumpHeld && p.wasJumpingHeld && p.vy < -150) {
      p.vy *= PHYSICS.JUMP_CUT_MULT;
    }
    p.wasJumpingHeld = this.input.jumpHeld;

    const prevY = p.y;
    p.vy = Math.min(PHYSICS.MAX_FALL_SPEED, p.vy + PHYSICS.GRAVITY * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Soft zone rear lock & right lock until zone cleared / boss wreckage settled
    const z = this.getActiveZone();
    const minX = this.bossTriggered ? this.chapter.bossArenaX + 28 : Math.max(28, z.minX + 24);
    const maxX =
      this.bossWreckageActive || (this.zoneGoActive && this.currentZoneIdx < 3)
        ? this.chapter.levelWidth - 36
        : Math.min(this.chapter.levelWidth - 36, z.maxX - 24);
    p.x = Math.max(minX, Math.min(maxX, p.x));

    p.prevGround = p.onGround;
    p.onGround = false;
    if (p.vy >= 0 && p.dropThroughTimer <= 0) {
      for (const plat of this.chapter.platforms) {
        if (p.x + 14 >= plat.x && p.x - 14 <= plat.x + plat.w) {
          if (prevY <= plat.y + 8 && p.y >= plat.y) {
            p.y = plat.y;
            p.vy = 0;
            p.onGround = true;
            break;
          }
        }
      }
    }
    if (p.y >= PHYSICS.GROUND_Y) {
      p.y = PHYSICS.GROUND_Y;
      if (!p.prevGround && p.vy > 190) {
        p.landDip = Math.min(11, (p.vy / 640) * 10);
        p.landDipVel = 40;
        this.fx.spawnDustPuff(p.x, p.y, 7);
        this.audio.playFootstep(this.getCurrentSurface(p.x, p.y));
      }
      p.vy = 0;
      p.onGround = true;
    } else if (!p.prevGround && p.onGround) {
      p.landDip = 7;
      p.landDipVel = 24;
      this.fx.spawnDustPuff(p.x, p.y, 5);
      this.audio.playFootstep('steel');
    }

    const speedRatio = Math.min(1, Math.abs(p.vx) / 220);
    p.gaitBlend += (speedRatio - p.gaitBlend) * Math.min(1, dt * 14);
    p.airBlend += ((p.onGround ? 0 : 1) - p.airBlend) * Math.min(1, dt * 12);
    if (p.onGround && speedRatio > 0.14) {
      const prevSin = Math.sin(p.gaitPhase);
      p.gaitPhase += dt * (4.5 + speedRatio * 7.8) * (p.vx * p.facing < 0 ? 0.85 : 1);
      if (prevSin < 0 && Math.sin(p.gaitPhase) >= 0) {
        this.audio.playFootstep(this.getCurrentSurface(p.x, p.y));
      }
    }

    // Pure manual aiming & firing by default (optional smart auto-fire only when toggled ON)
    const autoTarget = this.findSmartAutoFireTarget();
    let shouldFire = this.input.firing;
    if (this.input.aimActive) {
      p.aimAngle = this.applyAimAssist(this.input.aimAngle);
    } else if (autoTarget) {
      p.aimAngle = autoTarget.angle;
      shouldFire = true;
    } else if (Math.abs(this.input.moveX) > 0.25) {
      p.aimAngle = this.input.moveX > 0 ? 0 : Math.PI;
    }
    p.facing = updateFacingWithHysteresis(p.facing, p.aimAngle);

    if (shouldFire && !p.reloading && p.fireCd <= 0) {
      this.firePlayerWeapon();
    }

    if (this.input.grenadeJustPressed && p.grenadeCd <= 0 && p.grenades > 0) {
      this.throwGrenade(
        true,
        this.input.grenadePreviewActive ? this.input.grenadeAimAngle : p.aimAngle - 0.26 * p.facing,
        this.input.grenadePreviewActive ? this.input.grenadeAimPower : 0.72,
      );
      p.grenades--;
      p.grenadeCd = 0.55;
      p.throwBlend = 1.0;
    }
  }

  private startReload(): void {
    const p = this.player;
    p.reloading = true;
    p.reloadTimer = this.getEffectiveReloadTime(p.weapon);
    this.audio.playReload();
    // Eject physical tumbling empty magazine on reload (rifle / hmg)!
    if (p.weapon === 'rifle' || p.weapon === 'hmg') {
      this.fx.spawnMag(p.ejectWorldX, p.ejectWorldY + 8, -p.facing * (28 + Math.random() * 24) + p.vx * 0.2, -35);
    }
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    const def = WEAPONS[p.weapon];
    if (p.ammo[p.weapon] <= 0) {
      this.startReload();
      return;
    }
    p.ammo[p.weapon]--;
    p.fireCd = 1 / def.fireRate;
    this.shotsFired++;

    const crouchMult = p.crouchBlend > 0.5 ? def.crouchSpreadMult * this.armoryMods.crouchSpreadMult : 1;
    const bloomMult = 1 + p.crosshairSpread * 1.15;
    const dmg = def.damage * this.armoryMods.damageMult;
    const mx = p.muzzleWorldX;
    const my = p.muzzleWorldY;

    for (let i = 0; i < def.pellets; i++) {
      const a = p.aimAngle + (Math.random() - 0.5) * def.spreadRad * crouchMult * bloomMult;
      this.projectiles.push({
        fromPlayer: true,
        weaponId: p.weapon,
        x: mx,
        y: my,
        px: mx,
        py: my,
        vx: Math.cos(a) * def.projectileSpeed,
        vy: Math.sin(a) * def.projectileSpeed,
        damage: dmg,
        life: def.isRocket ? 3.2 : 1.45,
        radius: def.isRocket ? 8 : 3.5,
        isRocket: def.isRocket,
        rocketAge: 0,
        splashRadius: def.splashRadius,
      });
    }

    p.crosshairSpread = Math.min(1, p.crosshairSpread + (def.caliber === '12g' ? 0.34 : def.caliber === '7.62' ? 0.14 : 0.16));
    p.recoilOffset = Math.min(18, p.recoilOffset + def.recoilKick);
    p.recoilVel += 85;
    p.recoilLift = Math.min(0.24, p.recoilLift + def.recoilLift);
    this.camera.addTrauma(def.cameraShake);

    this.fx.triggerMuzzleFlash(
      mx,
      my,
      p.aimAngle,
      def.isRocket ? 1.8 : def.caliber === '12g' ? 1.5 : def.caliber === '7.62' ? 1.18 : 0.96,
    );

    if (!def.isRocket) {
      const backX = -p.facing * (70 + Math.random() * 85);
      this.fx.spawnShell(p.ejectWorldX, p.ejectWorldY, backX + p.vx * 0.25, -175 - Math.random() * 95, def.caliber);
    } else {
      for (let i = 0; i < 9; i++) {
        const ba = p.aimAngle + Math.PI + (Math.random() - 0.5) * 0.6;
        const spd = 85 + Math.random() * 145;
        this.fx.particles.push({
          x: p.x - Math.cos(p.aimAngle) * 28,
          y: p.y - 60 - Math.sin(p.aimAngle) * 18,
          vx: Math.cos(ba) * spd,
          vy: Math.sin(ba) * spd - 20,
          size: 8 + Math.random() * 8,
          sizeEnd: 26,
          color: '#7a756c',
          alpha: 0.56,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          gravity: -45,
          kind: 'smoke',
        });
      }
    }

    this.audio.playShot(def.caliber);
    for (const e of this.enemies) {
      if (e.alive && e.zoneIdx === this.currentZoneIdx && Math.abs(e.x - p.x) < 820) e.alerted = true;
    }

    if (p.ammo[p.weapon] === 0) this.startReload();
  }

  private throwGrenade(fromPlayer: boolean, angle: number, power01: number): void {
    const speed =
      PHYSICS.GRENADE_SPEED_MIN + (PHYSICS.GRENADE_SPEED_MAX - PHYSICS.GRENADE_SPEED_MIN) * Math.max(0.2, Math.min(1, power01));
    const sx = this.player.x + this.player.facing * 16;
    const sy = this.player.y - (this.player.crouchBlend > 0.5 ? 50 : 72);
    this.grenades.push({
      fromPlayer,
      x: sx,
      y: sy,
      vx: Math.cos(angle) * speed + (fromPlayer ? this.player.vx * PHYSICS.GRENADE_PLAYER_INHERIT : 0),
      vy: Math.sin(angle) * speed,
      rot: 0,
      vrot: (Math.cos(angle) >= 0 ? 1 : -1) * 11,
      fuse: PHYSICS.GRENADE_FUSE,
      maxFuse: PHYSICS.GRENADE_FUSE,
      nextBeep: PHYSICS.GRENADE_FUSE - 0.5,
      damage: PHYSICS.GRENADE_DAMAGE * (fromPlayer ? this.armoryMods.damageMult : 1),
      radius: PHYSICS.GRENADE_RADIUS * (fromPlayer ? this.armoryMods.grenadeRadiusMult : 1),
      bounces: 0,
    });
  }

  private updateEnemies(dt: number): void {
    const covers = this.props.filter((pr) => pr.alive && (pr.type === 'sandbag' || pr.type === 'crate'));
    const playerGrenades = this.grenades.filter((g) => g.fromPlayer);
    const effViewW = this.camera.getEffectiveViewW();
    const z = this.getActiveZone();

    for (const e of this.enemies) {
      if (!e.alive || e.zoneIdx !== this.currentZoneIdx) continue;
      stepEnemyAI(e, {
        dt,
        playerX: this.player.x,
        playerY: this.player.y,
        camX: this.camera.x,
        viewW: effViewW,
        zoneMinX: z.minX,
        zoneMaxX: z.maxX,
        levelWidth: this.chapter.levelWidth,
        platforms: this.chapter.platforms,
        coverPositions: covers,
        playerGrenades,
        onFire: (actor) => this.fireEnemyWeapon(actor),
      });
    }
  }

  private fireEnemyWeapon(e: EnemyActor): void {
    e.ammo--;
    const mx = e.x + e.facing * 32;
    const my = e.y - (e.crouchBlend > 0.5 ? 44 : 66);
    e.recoilOffset = 8;
    e.recoilLift = 0.08;

    if (e.type === 'grenadier') {
      const dx = this.player.x - mx;
      const t = Math.max(0.65, Math.min(1.15, Math.abs(dx) / 360));
      const g = PHYSICS.GRENADE_GRAVITY;
      const vx = dx / t;
      const vy = (this.player.y - 24 - my - 0.5 * g * t * t) / t;
      this.grenades.push({
        fromPlayer: false,
        x: mx,
        y: my,
        vx: Math.max(-440, Math.min(440, vx)),
        vy: Math.max(-620, vy),
        rot: 0,
        vrot: 9,
        fuse: 1.9,
        maxFuse: 1.9,
        nextBeep: 0.7,
        damage: 22,
        radius: 105,
        bounces: 0,
      });
      e.throwBlend = 1.0;
      return;
    }

    if (e.type === 'rocket') {
      const a = e.aimAngle + (Math.random() - 0.5) * 0.04;
      this.projectiles.push({
        fromPlayer: false,
        x: mx,
        y: my,
        px: mx,
        py: my,
        vx: Math.cos(a) * 290,
        vy: Math.sin(a) * 290,
        damage: 26,
        life: 3.0,
        radius: 7,
        isRocket: true,
        rocketAge: 0,
        splashRadius: 90,
      });
      this.audio.playShot('rocket');
      return;
    }

    const spread = e.type === 'heavy' ? 0.14 : e.type === 'elite' ? 0.06 : 0.1;
    const a = e.aimAngle + (Math.random() - 0.5) * spread;
    this.projectiles.push({
      fromPlayer: false,
      x: mx,
      y: my,
      px: mx,
      py: my,
      vx: Math.cos(a) * (e.type === 'elite' ? 540 : 440),
      vy: Math.sin(a) * (e.type === 'elite' ? 540 : 440),
      damage: e.type === 'heavy' ? 9 : e.type === 'elite' ? 12 : 8,
      life: 1.9,
      radius: 4,
      splashRadius: 0,
    });
    this.audio.playShot('enemy');
  }

  private updateBoss(dt: number): void {
    if (!this.boss) return;

    if (this.boss.wreckage && !this.bossWreckageActive) {
      this.bossWreckageActive = true;
      this.extractReady = true;
      this.extractTimer = 0;
      this.audio.setTension(0);
      this.audio.playGoCue();
      this.showToast(UI_TEXT.extractNow, 3.2);
      this.emitHud();
    }
    if (this.bossWreckageActive) {
      this.extractTimer += dt;
    }

    const actions = this.boss.update(dt, this.player.x, this.player.y);
    for (const act of actions) {
      if (act.fireBullet) {
        const b = act.fireBullet;
        this.projectiles.push({
          fromPlayer: false,
          x: b.x,
          y: b.y,
          px: b.x,
          py: b.y,
          vx: b.vx,
          vy: b.vy,
          damage: b.damage,
          life: 2.6,
          radius: b.radius,
          heavy: b.heavy,
          splashRadius: b.heavy ? 64 : 0,
        });
        this.audio.playShot(b.heavy ? 'cannon' : 'enemy');
        if (b.heavy) this.camera.addTrauma(7);
      }
      if (act.fireRocket) {
        const r = act.fireRocket;
        this.projectiles.push({
          fromPlayer: false,
          x: r.x,
          y: r.y,
          px: r.x,
          py: r.y,
          vx: r.vx,
          vy: r.vy,
          damage: r.damage,
          life: 3.0,
          radius: 7,
          isRocket: true,
          rocketAge: 0,
          splashRadius: 82,
        });
        this.audio.playShot('rocket');
      }
      if (act.fireMortar) {
        const m = act.fireMortar;
        this.grenades.push({
          fromPlayer: false,
          x: m.x,
          y: m.y,
          vx: m.vx,
          vy: m.vy,
          rot: 0,
          vrot: 6,
          fuse: 1.15,
          maxFuse: 1.15,
          nextBeep: 0.5,
          damage: m.damage,
          radius: m.radius,
          bounces: 0,
        });
        this.audio.playShot('cannon');
      }
      if (act.spawnSmoke) {
        const s = act.spawnSmoke;
        for (let i = 0; i < s.count; i++) {
          this.fx.particles.push({
            x: s.x,
            y: s.y,
            vx: -18 + (Math.random() - 0.5) * 32,
            vy: -45 - Math.random() * 45,
            size: s.fire ? 10 : 12,
            sizeEnd: s.fire ? 24 : 42,
            color: s.fire ? '#d97228' : '#2a2b2d',
            alpha: s.fire ? 0.85 : 0.65,
            life: s.fire ? 0.35 : 1.15,
            maxLife: s.fire ? 0.35 : 1.15,
            gravity: -35,
            additive: s.fire,
            kind: 'smoke',
          });
        }
      }
      if (act.spawnSteam) {
        this.fx.spawnSteam(act.spawnSteam.x, act.spawnSteam.y);
      }
      if (act.spawnRotorWash) {
        this.fx.spawnRotorWash(act.spawnRotorWash.x, PHYSICS.GROUND_Y);
      }
      if (act.spawnShrapnel) {
        this.fx.spawnDebris(act.spawnShrapnel.x, act.spawnShrapnel.y, '#3a3c40', act.spawnShrapnel.count);
      }
      if (act.stepThud) {
        this.camera.addVerticalThud(act.stepThud.amount);
        this.fx.spawnDustPuff(act.stepThud.x, PHYSICS.GROUND_Y, 4);
      }
      if (act.deathImpact) {
        this.fx.addDecal(act.deathImpact.x, PHYSICS.GROUND_Y + 2, 'crater', 68);
        this.camera.addTrauma(20);
      }
      if (act.explosion) {
        const ex = act.explosion;
        this.fx.spawnExplosion(ex.x, ex.y, ex.radius);
        this.camera.addTrauma(ex.shake);
        this.audio.playExplosion(ex.radius > 160 ? 1.45 : 0.92);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.px = pr.x;
      pr.py = pr.y;
      pr.life -= dt;

      if (pr.isRocket) {
        pr.rocketAge = (pr.rocketAge ?? 0) + dt;
        if (pr.rocketAge > 0.08) {
          const ang = Math.atan2(pr.vy, pr.vx);
          const spd = Math.min(820, Math.hypot(pr.vx, pr.vy) + 920 * dt);
          pr.vx = Math.cos(ang) * spd;
          pr.vy = Math.sin(ang) * spd;
        }
        this.fx.particles.push({
          x: pr.x,
          y: pr.y,
          vx: (Math.random() - 0.5) * 26,
          vy: (Math.random() - 0.5) * 26 - 12,
          size: 7,
          sizeEnd: 20,
          color: '#76726b',
          alpha: 0.56,
          life: 0.34,
          maxLife: 0.34,
          gravity: -28,
          kind: 'smoke',
        });
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      let remove = pr.life <= 0 || pr.y > PHYSICS.GROUND_Y + 4 || pr.x < -80 || pr.x > this.chapter.levelWidth + 80;
      if (pr.y >= PHYSICS.GROUND_Y && !remove) {
        if (pr.splashRadius > 0) this.applyExplosion(pr.x, PHYSICS.GROUND_Y - 4, pr.splashRadius, pr.damage, pr.fromPlayer);
        else {
          this.fx.spawnImpact(pr.x, PHYSICS.GROUND_Y - 2, 'dirt');
          this.fx.addDecal(pr.x, PHYSICS.GROUND_Y + 1, 'bullet', 4.5);
          this.audio.playImpact('dirt');
        }
        remove = true;
      }

      if (!remove) {
        for (const prop of this.props) {
          if (!prop.alive || prop.type === 'medkit' || prop.type === 'ammo' || prop.type === 'intel' || prop.type === 'weapon_cache') {
            continue;
          }
          if (pr.x >= prop.x - prop.w * 0.5 && pr.x <= prop.x + prop.w * 0.5 && pr.y >= prop.y - prop.h && pr.y <= prop.y) {
            if (pr.splashRadius > 0) {
              this.applyExplosion(pr.x, pr.y, pr.splashRadius, pr.damage, pr.fromPlayer);
            } else {
              this.damageProp(prop, pr.damage);
              const mat = prop.type === 'barrel' ? 'metal' : 'dirt';
              this.fx.spawnImpact(pr.x, pr.y, mat);
              this.audio.playImpact(mat);
            }
            if (pr.fromPlayer) this.shotsHit++;
            remove = true;
            break;
          }
        }
      }

      if (!remove && pr.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.alive || e.zoneIdx !== this.currentZoneIdx) continue;
          const eh = e.h * (1 - e.crouchBlend * 0.25);
          if (pr.x >= e.x - e.w * 0.55 && pr.x <= e.x + e.w * 0.55 && pr.y >= e.y - eh && pr.y <= e.y) {
            this.shotsHit++;
            if (pr.splashRadius > 0) {
              this.applyExplosion(pr.x, pr.y, pr.splashRadius, pr.damage, true);
              this.fx.addHitMarker(pr.x, pr.y, true);
            } else {
              // Heavy Gunner frontal ballistic shielding -> angle-based metallic ricochets!
              const hitFront = e.type === 'heavy' && Math.sign(pr.vx) === -e.facing;
              const finalDmg = hitFront ? pr.damage * 0.42 : pr.damage;
              this.damageEnemy(e, finalDmg, Math.sign(pr.vx), hitFront ? 40 : 120);
              if (hitFront) {
                this.fx.spawnRicochet(pr.x, pr.y, pr.vx, pr.vy, e.facing, -0.15);
              } else {
                this.fx.spawnImpact(pr.x, pr.y, 'flesh');
              }
              this.audio.playImpact(hitFront ? 'metal' : 'flesh');
              this.fx.addHitMarker(pr.x, pr.y, !hitFront && pr.damage >= 28);
            }
            remove = true;
            break;
          }
        }
        if (!remove && this.boss && !this.boss.dead && !this.boss.dying && !this.boss.wreckage) {
          for (const b of this.boss.getHitboxes()) {
            if (pr.x >= b.x && pr.x <= b.x + b.w && pr.y >= b.y && pr.y <= b.y + b.h) {
              this.shotsHit++;
              if (pr.splashRadius > 0) {
                this.applyExplosion(pr.x, pr.y, pr.splashRadius, pr.damage, true);
                this.fx.addHitMarker(pr.x, pr.y, true);
              } else {
                const res = this.boss.takeDamage(pr.damage, pr.x, pr.y);
                if (res.deadNow) {
                  this.fx.triggerHitstop(PHYSICS.HITSTOP_BOSS_DEATH);
                  this.camera.addTrauma(18);
                }
                if (res.armored) {
                  this.fx.spawnRicochet(pr.x, pr.y, pr.vx, pr.vy, -1, -0.2);
                } else {
                  this.fx.spawnImpact(pr.x, pr.y, res.crit ? 'crit' : 'metal');
                }
                this.audio.playImpact(res.crit ? 'flesh' : 'metal');
                this.fx.addHitMarker(pr.x, pr.y, res.crit);
                if (res.crit) this.score += 10;
              }
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !pr.fromPlayer) {
        const p = this.player;
        if (pr.x >= p.x - p.w * 0.45 && pr.x <= p.x + p.w * 0.45 && pr.y >= p.y - p.h && pr.y <= p.y) {
          // Snap-to-cover blocks horizontal frontal fire when crouched behind sandbag!
          if (p.inCover && p.peekLift < 0.35 && Math.abs(pr.vy) < 160 && pr.y > p.y - 46) {
            this.fx.spawnImpact(pr.x, pr.y, 'dirt');
            this.audio.playImpact('dirt');
          } else if (pr.splashRadius > 0) {
            this.applyExplosion(pr.x, pr.y, pr.splashRadius, pr.damage, false);
          } else {
            this.damagePlayer(pr.damage, Math.sign(pr.vx));
          }
          remove = true;
        }
      }

      if (remove) this.projectiles.splice(i, 1);
    }
  }

  private updateGrenades(dt: number): void {
    const z = this.getActiveZone();
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      if (g.fuse <= g.nextBeep && g.fuse > 0) {
        g.nextBeep = g.fuse - Math.max(0.12, g.fuse * 0.34);
        this.audio.playGrenadeBeep();
      }
      const prevY = g.y;
      g.vy += PHYSICS.GRENADE_GRAVITY * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += g.vrot * dt;

      const minX = this.bossTriggered ? this.chapter.bossArenaX + 12 : Math.max(12, z.minX + 12);
      const maxX = Math.min(this.chapter.levelWidth - 12, this.zoneGoActive ? this.chapter.levelWidth - 12 : z.maxX - 12);
      if (g.x < minX) {
        g.x = minX;
        g.vx = Math.abs(g.vx) * PHYSICS.GRENADE_RESTITUTION;
        this.audio.playGrenadeBounce();
      } else if (g.x > maxX) {
        g.x = maxX;
        g.vx = -Math.abs(g.vx) * PHYSICS.GRENADE_RESTITUTION;
        this.audio.playGrenadeBounce();
      }

      if (g.vy > 0) {
        for (const plat of this.chapter.platforms) {
          if (g.x >= plat.x && g.x <= plat.x + plat.w && prevY <= plat.y + 6 && g.y >= plat.y - 6) {
            g.y = plat.y - 6;
            g.vy = -Math.abs(g.vy) * PHYSICS.GRENADE_RESTITUTION;
            g.vx *= PHYSICS.GRENADE_FRICTION;
            g.vrot *= 0.72;
            g.bounces++;
            this.audio.playGrenadeBounce();
            break;
          }
        }
      }

      if (g.y >= PHYSICS.GROUND_Y - 7) {
        g.y = PHYSICS.GROUND_Y - 7;
        if (Math.abs(g.vy) > 65) {
          g.vy = -Math.abs(g.vy) * PHYSICS.GRENADE_RESTITUTION;
          g.vx *= PHYSICS.GRENADE_FRICTION;
          g.vrot *= 0.72;
          g.bounces++;
          this.audio.playGrenadeBounce();
          this.fx.spawnDustPuff(g.x, PHYSICS.GROUND_Y, 3);
        } else {
          g.vy = 0;
          g.vx *= Math.pow(0.08, dt);
          g.vrot *= Math.pow(0.08, dt);
        }
      }

      if (g.fuse <= 0) {
        this.applyExplosion(g.x, g.y, g.radius, g.damage, g.fromPlayer);
        this.grenades.splice(i, 1);
      }
    }
  }

  private applyExplosion(x: number, y: number, radius: number, damage: number, fromPlayer: boolean): void {
    this.fx.spawnExplosion(x, y, radius);
    this.camera.addTrauma(radius > 130 ? 13 : 8.5);
    this.fx.triggerHitstop(PHYSICS.HITSTOP_HEAVY);
    this.audio.playExplosion(radius / 135);

    for (const e of this.enemies) {
      if (!e.alive || e.zoneIdx !== this.currentZoneIdx) continue;
      const dist = Math.hypot(e.x - x, e.y - 50 - y);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * 0.7;
        this.damageEnemy(e, damage * falloff, e.x >= x ? 1 : -1, PHYSICS.GRENADE_KNOCKBACK * falloff);
      }
    }

    if (this.boss && !this.boss.dead && !this.boss.dying && !this.boss.wreckage) {
      const dist = Math.hypot(this.boss.x - x, this.boss.y - 80 - y);
      if (dist <= radius + 125) {
        const res = this.boss.takeDamage(damage * (fromPlayer ? 1.0 : 0.2), x, y);
        if (res.deadNow) {
          this.fx.triggerHitstop(PHYSICS.HITSTOP_BOSS_DEATH);
          this.camera.addTrauma(18);
        }
      }
    }

    for (const pr of this.props) {
      if (!pr.alive || pr.type === 'medkit' || pr.type === 'ammo' || pr.type === 'intel' || pr.type === 'weapon_cache') continue;
      const dist = Math.hypot(pr.x - x, pr.y - pr.h * 0.5 - y);
      if (dist <= radius) this.damageProp(pr, damage * (1 - (dist / radius) * 0.6));
    }

    const pDist = Math.hypot(this.player.x - x, this.player.y - 50 - y);
    if (pDist <= radius * 0.85) {
      const mult = fromPlayer ? 0.3 : 1.0;
      const falloff = 1 - (pDist / (radius * 0.85)) * 0.65;
      this.damagePlayer(Math.round(damage * 0.42 * mult * falloff), this.player.x >= x ? 1 : -1);
    }
  }

  private damageProp(pr: PropEntity, amount: number): void {
    if (!pr.alive) return;
    pr.hp -= amount;
    pr.hitFlash = 1.0;
    if (pr.type === 'barrel' && pr.hp <= 14 && !pr.ignited) {
      pr.ignited = true;
      pr.igniteTimer = PHYSICS.BARREL_IGNITE_DELAY;
    }
    if (pr.hp <= 0) {
      if (pr.type === 'barrel') {
        pr.alive = false;
        this.applyExplosion(pr.x, pr.y - 24, PHYSICS.BARREL_BLAST_RADIUS, PHYSICS.BARREL_BLAST_DAMAGE, true);
      } else {
        pr.alive = false;
        this.fx.spawnDebris(pr.x, pr.y - pr.h * 0.5, pr.type === 'crate' ? '#6a5b3c' : '#8c7e5d', 10);
        if (pr.drop) {
          const dims = this.getPropDims(pr.drop);
          this.props.push({
            id: this.nextPropId++,
            type: pr.drop,
            x: pr.x,
            y: pr.y,
            w: dims.w,
            h: dims.h,
            hp: 999,
            maxHp: 999,
            alive: true,
            ignited: false,
            igniteTimer: 0,
            hitFlash: 0,
            bobPhase: 0,
          });
        }
      }
    }
  }

  private updateProps(dt: number): void {
    const p = this.player;
    for (const pr of this.props) {
      if (!pr.alive) continue;
      pr.hitFlash = Math.max(0, pr.hitFlash - dt * 6);
      pr.bobPhase += dt * 3;
      if (pr.ignited) {
        pr.igniteTimer -= dt;
        if (Math.random() < 0.7) {
          this.fx.particles.push({
            x: pr.x + (Math.random() - 0.5) * 16,
            y: pr.y - pr.h,
            vx: (Math.random() - 0.5) * 28,
            vy: -70 - Math.random() * 60,
            size: 7,
            sizeEnd: 16,
            color: '#e07a24',
            alpha: 0.9,
            life: 0.25,
            maxLife: 0.25,
            gravity: -30,
            additive: true,
            kind: 'smoke',
          });
        }
        if (pr.igniteTimer <= 0) {
          pr.alive = false;
          this.applyExplosion(pr.x, pr.y - 24, PHYSICS.BARREL_BLAST_RADIUS, PHYSICS.BARREL_BLAST_DAMAGE, true);
        }
      }
      if (pr.type === 'medkit' || pr.type === 'ammo' || pr.type === 'intel' || pr.type === 'weapon_cache') {
        if (Math.hypot(p.x - pr.x, p.y - 44 - (pr.y - 16)) < 54) {
          pr.alive = false;
          this.audio.playPickup();
          if (pr.type === 'medkit') {
            p.hp = Math.min(p.maxHp, p.hp + 40);
            p.armor = Math.min(p.armorMax, p.armor + p.armorPlateSize * 2);
            this.score += 100;
          } else if (pr.type === 'ammo') {
            p.grenades = Math.min(p.maxGrenades, p.grenades + 2);
            for (const wid of WEAPON_ORDER) p.ammo[wid] = this.getEffectiveMagSize(wid);
            p.reloading = false;
            this.score += 100;
          } else if (pr.type === 'intel') {
            this.intelFound++;
            const isNew = pr.dossierId && this.cb.onIntelCollected ? this.cb.onIntelCollected(pr.dossierId) : true;
            this.score += isNew ? 350 : 75;
            this.showToast(UI_TEXT.intelRecovered, 2.4);
          } else if (pr.type === 'weapon_cache' && pr.weaponUnlock) {
            const wid = pr.weaponUnlock;
            if (!this.persistentWeapons.includes(wid)) {
              this.persistentWeapons.push(wid);
            }
            this.cb.onWeaponUnlocked?.(wid);
            p.weapon = wid;
            p.ammo[wid] = this.getEffectiveMagSize(wid);
            p.reloading = false;
            this.score += 250;
            this.showToast(
              {
                fa: `${UI_TEXT.weaponUnlocked.fa}: ${UI_TEXT.weapons[wid].fa}`,
                en: `${UI_TEXT.weaponUnlocked.en}: ${UI_TEXT.weapons[wid].en}`,
              },
              3.0,
            );
          }
        }
      }
    }
  }

  private damageEnemy(e: EnemyActor, amount: number, hitDir: number, knockback = 120): void {
    if (!e.alive) return;
    e.hp -= amount;
    e.hitFlash = 1.0;
    e.alerted = true;
    e.flinchAngle = -hitDir * e.facing * 0.26;
    e.vx += hitDir * knockback * (e.type === 'heavy' ? 0.35 : 0.72);
    if (e.hp <= 0) {
      e.alive = false;
      this.enemiesKilled++;
      this.score += e.type === 'heavy' ? 320 : e.type === 'elite' ? 280 : 150;
      this.fx.triggerHitstop(e.type === 'heavy' ? 0.036 : 0.022);
      this.spawnEnemyRagdoll(e, hitDir);
    }
  }

  private spawnEnemyRagdoll(e: EnemyActor, hitDir: number): void {
    const rig = ENEMY_RIGS[e.type];
    const parts: Array<{ key: AssetKey; w: number; h: number; yOff: number; spdX: number; spdY: number }> = [
      { key: rig.parts.head, w: 30, h: 32, yOff: 82, spdX: hitDir * (145 + Math.random() * 90), spdY: -280 - Math.random() * 95 },
      { key: rig.parts.torso, w: 42, h: 46, yOff: 56, spdX: hitDir * (90 + Math.random() * 60), spdY: -145 },
      { key: rig.weaponKey, w: rig.weaponLen * 0.85, h: 24, yOff: 60, spdX: hitDir * (170 + Math.random() * 80), spdY: -230 },
      { key: rig.parts.thigh, w: 20, h: 32, yOff: 38, spdX: hitDir * 45, spdY: -120 },
      { key: rig.parts.shin, w: 22, h: 34, yOff: 20, spdX: -hitDir * 48, spdY: -95 },
    ];
    for (const pt of parts) {
      this.corpses.push({
        key: pt.key,
        x: e.x,
        y: e.y - pt.yOff,
        vx: pt.spdX,
        vy: pt.spdY,
        rot: 0,
        vrot: hitDir * (4.5 + Math.random() * 7.5),
        w: pt.w,
        h: pt.h,
        life: 3.4,
        maxLife: 3.4,
        facing: e.facing,
      });
    }
    this.fx.spawnDustPuff(e.x, e.y - 12, 6);
  }

  private damagePlayer(amount: number, hitDir: number): void {
    const p = this.player;
    if (this.invulnCheat || p.invulnTimer > 0 || amount <= 0) return;
    this.timeSinceHit = 0;

    let rem = amount;
    if (p.armor > 0) {
      const absorbed = Math.min(p.armor, rem);
      p.armor -= absorbed;
      rem -= absorbed;
    }
    if (rem > 0) p.hp = Math.max(0, p.hp - rem);

    p.hitFlash = 1.0;
    p.invulnTimer = PHYSICS.HIT_INVULN_TIME;
    p.flinchAngle = -hitDir * p.facing * 0.24;
    this.camera.addTrauma(rem > 0 ? 6.5 : 4.2);
    this.audio.playImpact(rem > 0 ? 'flesh' : 'metal');

    if (p.hp <= 0) {
      this.lives--;
      this.deathsInRun++;
      if (this.lives > 0) {
        p.hp = p.maxHp;
        p.damageTrailHp = p.maxHp;
        p.armor = p.armorMax;
        p.invulnTimer = 1.8;
        p.x = this.bossTriggered ? this.chapter.bossArenaX + 140 : this.zoneCheckpointX;
        p.y = PHYSICS.GROUND_Y - 10;
        p.vy = -120;
        this.fx.spawnExplosion(p.x, p.y - 40, 75);
      } else {
        this.flushInputState();
        this.mode = 'gameover';
        this.emitHud();
      }
    }
  }

  private updateCorpses(dt: number): void {
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.corpses.splice(i, 1);
        continue;
      }
      const prevY = c.y;
      c.vy += PHYSICS.GRAVITY * 0.85 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;

      // Collide ragdoll parts with elevated walkways AND groundY!
      let floorY = PHYSICS.GROUND_Y - 6;
      for (const pl of this.chapter.platforms) {
        if (c.x >= pl.x && c.x <= pl.x + pl.w && prevY <= pl.y + 4 && c.y >= pl.y - 6) {
          floorY = pl.y - 6;
          break;
        }
      }
      if (c.y >= floorY) {
        c.y = floorY;
        if (Math.abs(c.vy) > 65) {
          c.vy = -Math.abs(c.vy) * 0.36;
          c.vx *= 0.58;
          c.vrot *= 0.5;
        } else {
          c.vy = 0;
          c.vx *= Math.pow(0.03, dt);
          c.vrot *= Math.pow(0.03, dt);
        }
      }
    }
  }

  // ==========================================
  // STRICT Z-ORDER RENDERING (HD 100% ASSET PIPELINE)
  // ==========================================
  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, cw, ch);

    const baseScale = ch / this.camera.viewH;
    ctx.setTransform(baseScale, 0, 0, baseScale, 0, 0);

    if (this.mode === 'title') {
      ctx.clearRect(0, 0, this.camera.viewW, this.camera.viewH);
      this.renderEmbers(ctx, 0);
      return;
    }

    // 1. Sky backdrop layer (0.1x)
    this.renderTiledLayer(ctx, this.chapter.skyKey, 0.1, 0, this.camera.viewH);

    // Chapter dynamic sky/background lighting!
    this.renderBackgroundDynamicLighting(ctx);

    // 2. Far parallax (0.3x) + atmospheric depth haze gradient
    this.renderTiledLayer(ctx, this.chapter.farKey, 0.3, 12, this.camera.viewH - 64);
    const haze1 = ctx.createLinearGradient(0, 0, 0, this.camera.viewH);
    haze1.addColorStop(0, 'rgba(18, 20, 24, 0.08)');
    haze1.addColorStop(0.65, this.chapter.fogColor);
    haze1.addColorStop(1, 'rgba(16, 18, 22, 0.44)');
    ctx.fillStyle = haze1;
    ctx.fillRect(0, 0, this.camera.viewW, this.camera.viewH);

    // 3. Near parallax (0.6x) + secondary separation haze
    this.renderTiledLayer(ctx, this.chapter.nearKey, 0.6, 36, this.camera.viewH - 56);
    ctx.fillStyle = 'rgba(16, 18, 22, 0.14)';
    ctx.fillRect(0, 0, this.camera.viewW, this.camera.viewH);

    // Chapter OP-02 drifting mist bands
    if (this.chapter.id === 2) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const mx = ((this.worldTime * (16 + i * 7) + i * 380) % (this.camera.viewW + 480)) - 240;
        const my = 210 + i * 68;
        const g = ctx.createLinearGradient(mx, my, mx + 360, my);
        g.addColorStop(0, 'rgba(155, 178, 198, 0)');
        g.addColorStop(0.5, 'rgba(155, 178, 198, 0.10)');
        g.addColorStop(1, 'rgba(155, 178, 198, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(mx, my, 360, 48);
      }
      ctx.restore();
    }

    // World space transform with smooth boss zoom-out & spring camera shake
    ctx.save();
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-Math.round(this.camera.x) + this.camera.shakeX, -Math.round(this.camera.y) + this.camera.shakeY);

    const effViewW = this.camera.getEffectiveViewW();

    // 4. Structural walkway support pillars extending cleanly into groundY behind combatants
    const pillarImg = this.assets.get('prop_pillar');
    for (const plat of this.chapter.platforms) {
      const pTop = plat.y + 24;
      const pH = PHYSICS.GROUND_Y + 6 - pTop;
      if (pH <= 0) continue;
      const xs =
        plat.w >= 220
          ? [plat.x + 24, plat.x + plat.w * 0.5, plat.x + plat.w - 24]
          : [plat.x + 24, plat.x + plat.w - 24];
      for (const px of xs) {
        ctx.drawImage(pillarImg, px - 14, pTop, 28, pH);
      }
    }

    // 5. Unique chapter ground tile anchored precisely using walkableTopOffset (boots seat inside surface strip!)
    const gMeta = this.assets.meta(this.chapter.groundKey);
    const gImg = this.assets.get(this.chapter.groundKey);
    const gDrawW = 640;
    const gScale = gDrawW / gImg.width;
    const gDrawH = gImg.height * gScale;
    const walkTopPx = (gMeta.walkableTopOffset ?? (gMeta.surfaceY ?? 0.012) * gImg.height) * gScale;
    const gTopY = PHYSICS.GROUND_Y - walkTopPx - 5; // seat boots & treads ~5px inside visual road surface strip!
    const startTile = Math.floor(this.camera.x / gDrawW) - 1;
    const endTile = Math.ceil((this.camera.x + effViewW) / gDrawW) + 1;
    for (let ti = startTile; ti <= endTile; ti++) {
      ctx.drawImage(gImg, ti * gDrawW, gTopY, gDrawW + 1, gDrawH);
    }

    // Persistent zone decals (craters, scorch rings, bullet scars)
    this.fx.renderDecals(ctx);

    // 6. Dynamic soft feathered Contact Shadows (SOLE renderer — SkeletonRig draws zero shadows!)
    const drawContactShadow = (x: number, y: number, baseW: number) => {
      const floor = this.raycastFloorY(x, y - 4);
      const height = Math.max(0, floor - y);
      const scale = Math.max(0.35, 1 - height / 260);
      const alpha = Math.max(0.08, 0.44 * scale);
      ctx.save();
      ctx.fillStyle = `rgba(8, 9, 12, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, floor + 2, baseW * scale, 5.8 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    for (const pr of this.props) {
      if (!pr.alive) continue;
      drawContactShadow(pr.x, pr.y, pr.w * 0.48);
    }
    for (const e of this.enemies) {
      if (!e.alive || e.zoneIdx !== this.currentZoneIdx) continue;
      drawContactShadow(e.x, e.y, e.type === 'heavy' ? 30 : 22);
    }
    if (this.boss && !this.boss.dead) {
      const bw = this.boss.type === 'dreadnought' ? 194 : this.boss.type === 'mech' ? 108 : 160;
      drawContactShadow(this.boss.x, this.boss.y, bw);
    }
    drawContactShadow(this.player.x, this.player.y, 24);

    // 7. Elevated steel walkway decks (1.0x)
    const platImg = this.assets.get('platform_steel');
    for (const plat of this.chapter.platforms) {
      const ph = 38;
      const nSeg = Math.max(1, Math.ceil(plat.w / 112));
      const eachW = plat.w / nSeg;
      for (let i = 0; i < nSeg; i++) {
        ctx.drawImage(platImg, plat.x + i * eachW, plat.y - 3, eachW + 1, ph);
      }
    }

    // 8. Props, progressive cover damage (<50%), intel dossiers & weapon field caches
    for (const pr of this.props) {
      if (!pr.alive) continue;
      ctx.save();
      if (pr.type === 'weapon_cache' && pr.weaponUnlock) {
        // Dark olive supply crate + weapon cutout floating slightly with warm amber beacon
        const crateImg = this.assets.get('prop_ammo');
        ctx.drawImage(crateImg, pr.x - pr.w * 0.48, pr.y - pr.h * 0.72, pr.w * 0.96, pr.h * 0.72);
        const pulse = 0.28 + Math.sin(pr.bobPhase * 1.6) * 0.16;
        const gr = ctx.createRadialGradient(pr.x, pr.y - 24, 3, pr.x, pr.y - 24, 42);
        gr.addColorStop(0, `rgba(228, 156, 58, ${pulse.toFixed(2)})`);
        gr.addColorStop(1, 'rgba(228, 156, 58, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y - 24, 42, 0, Math.PI * 2);
        ctx.fill();
        const wImg = this.assets.get(WEAPONS[pr.weaponUnlock].assetKey);
        const bob = Math.sin(pr.bobPhase * 1.5) * 3;
        ctx.translate(pr.x, pr.y - 38 + bob);
        ctx.rotate(-0.08);
        ctx.drawImage(wImg, -34, -12, 68, 24);
      } else if (pr.type === 'intel') {
        const img = this.assets.get('prop_intel');
        const m = this.assets.meta('prop_intel');
        const botOffScaled = ((m.bottomAnchorOffset ?? 0) / Math.max(1, img.height)) * pr.h;
        ctx.fillStyle = '#1b1d20';
        ctx.fillRect(pr.x - 19, pr.y - 5, 38, 5);
        ctx.fillStyle = '#3c4044';
        ctx.fillRect(pr.x - 17, pr.y - 4, 34, 1.5);
        const pulse = 0.25 + Math.sin(pr.bobPhase * 1.4) * 0.14;
        const gr = ctx.createRadialGradient(pr.x, pr.y - 18, 2, pr.x, pr.y - 18, 34);
        gr.addColorStop(0, `rgba(217, 138, 50, ${pulse.toFixed(2)})`);
        gr.addColorStop(1, 'rgba(217, 138, 50, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y - 18, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(pr.x, pr.y - 2);
        ctx.rotate(-0.19);
        ctx.drawImage(img, -pr.w * 0.5, -pr.h + botOffScaled, pr.w, pr.h);
      } else {
        const key = `prop_${pr.type}` as AssetKey;
        const img = this.assets.get(key);
        const m = this.assets.meta(key);
        const botOffScaled = ((m.bottomAnchorOffset ?? 0) / Math.max(1, img.height)) * pr.h;
        ctx.translate(pr.x, pr.y + botOffScaled);
        if ((pr.type === 'sandbag' || pr.type === 'crate') && pr.hp < pr.maxHp * 0.5) {
          ctx.filter = 'brightness(0.76) saturate(0.78)';
        }
        ctx.drawImage(img, -pr.w * 0.5, -pr.h, pr.w, pr.h);
        ctx.filter = 'none';
        // Progressive cracked/torn damage overlay below 50% HP
        if ((pr.type === 'sandbag' || pr.type === 'crate') && pr.hp < pr.maxHp * 0.5) {
          ctx.strokeStyle = 'rgba(18, 15, 12, 0.78)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-pr.w * 0.25, -pr.h * 0.75);
          ctx.lineTo(-pr.w * 0.05, -pr.h * 0.42);
          ctx.lineTo(pr.w * 0.14, -pr.h * 0.18);
          ctx.moveTo(pr.w * 0.22, -pr.h * 0.68);
          ctx.lineTo(pr.w * 0.04, -pr.h * 0.36);
          ctx.stroke();
        }
        if (pr.hitFlash > 0.05 || pr.ignited) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = pr.ignited ? 0.35 + Math.sin(this.worldTime * 28) * 0.2 : pr.hitFlash * 0.4;
          ctx.drawImage(img, -pr.w * 0.5, -pr.h, pr.w, pr.h);
        }
      }
      ctx.restore();
    }

    // 9. Articulated ragdoll corpse parts
    for (const c of this.corpses) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, c.life / 1.0);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(c.facing, 1);
      ctx.drawImage(this.assets.get(c.key), -c.w * 0.5, -c.h * 0.5, c.w, c.h);
      ctx.restore();
    }

    // 10. Boss multi-part articulated rig (or persistent smoking wreckage!)
    if (this.boss && !this.boss.dead) {
      this.boss.render(ctx, this.assets);
    }

    // Chapter OP-03 flickering refinery orange rim lighting on characters
    const refRimAlpha = this.chapter.id === 3 ? 0.16 + Math.sin(this.worldTime * 11) * 0.05 + Math.sin(this.worldTime * 23) * 0.03 : 0;

    // 11. Enemies (active zone) + SOLE rocket lock-on laser renderer
    for (const e of this.enemies) {
      if (!e.alive || e.zoneIdx !== this.currentZoneIdx) continue;
      if (e.x < this.camera.x - 200 || e.x > this.camera.x + effViewW + 200) continue;
      const rigDef = ENEMY_RIGS[e.type];
      const pose: SkeletonPoseState = {
        facing: e.facing,
        gaitPhase: e.gaitPhase,
        gaitBlend: e.gaitBlend,
        crouchBlend: e.crouchBlend,
        airBlend: e.airBlend,
        vy: e.vy,
        vx: e.vx,
        aimAngleWorld: e.aimAngle,
        recoilOffset: e.recoilOffset,
        recoilLift: e.recoilLift,
        landDip: 0,
        breathTime: e.breathTime,
        hitFlash: e.hitFlash,
        flinchAngle: e.flinchAngle,
        reloadBlend: e.reloadBlend,
        throwBlend: e.throwBlend,
        telegraphBlend: e.telegraphBlend,
        rimColor: '#e07228',
        rimAlpha: refRimAlpha,
      };
      const ePts = renderHumanoidRig(ctx, this.assets, e.x, e.y + 3, rigDef.parts, pose, rigDef.weaponKey, rigDef.weaponLen);

      // EXACTLY ONE crisp red lock-on laser sightline for Rocket Troopers
      if (e.type === 'rocket' && e.telegraphTimer > 0) {
        ctx.save();
        ctx.strokeStyle = e.telegraphTimer < 0.18 ? 'rgba(240, 62, 48, 0.94)' : 'rgba(218, 72, 54, 0.50)';
        ctx.lineWidth = e.telegraphTimer < 0.18 ? 2.2 : 1.3;
        ctx.setLineDash(e.telegraphTimer < 0.18 ? [] : [8, 6]);
        ctx.beginPath();
        ctx.moveTo(ePts.muzzleX, ePts.muzzleY);
        ctx.lineTo(ePts.muzzleX + Math.cos(e.aimAngle) * 560, ePts.muzzleY + Math.sin(e.aimAngle) * 560);
        ctx.stroke();
        ctx.restore();
      }
      if (e.grenadeCue) {
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 96, 48, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(e.grenadeCue.targetX, e.grenadeCue.targetY - 1, 26, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (e.hp < e.maxHp) {
        const bw = 42;
        ctx.fillStyle = 'rgba(15, 16, 18, 0.8)';
        ctx.fillRect(e.x - bw * 0.5, e.y - e.h - 14, bw, 4.5);
        ctx.fillStyle = '#c94c38';
        ctx.fillRect(e.x - bw * 0.5 + 0.5, e.y - e.h - 13.5, (bw - 1) * (e.hp / e.maxHp), 3.5);
      }
    }

    // 12. Major Arash (scaled +24% with analytical 2-Bone IK arms!)
    const p = this.player;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rim = ctx.createRadialGradient(p.x, p.y - 54, 8, p.x, p.y - 54, 48);
    rim.addColorStop(0, this.chapter.id === 3 ? 'rgba(242, 146, 62, 0.20)' : 'rgba(228, 178, 108, 0.14)');
    rim.addColorStop(1, 'rgba(228, 178, 108, 0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 54, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const pWeapon = WEAPONS[p.weapon];
    const pPose: SkeletonPoseState = {
      facing: p.facing,
      gaitPhase: p.gaitPhase,
      gaitBlend: p.gaitBlend,
      crouchBlend: p.crouchBlend,
      airBlend: p.airBlend,
      vy: p.vy,
      vx: p.vx,
      aimAngleWorld: p.aimAngle,
      recoilOffset: p.recoilOffset,
      recoilLift: p.recoilLift,
      landDip: p.landDip,
      breathTime: p.breathTime,
      hitFlash: p.hitFlash,
      flinchAngle: p.flinchAngle,
      reloadBlend: p.reloadBlend,
      throwBlend: p.throwBlend,
      telegraphBlend: 0,
      peekLift: p.peekLift,
      rimColor: '#e07228',
      rimAlpha: refRimAlpha,
    };
    const wPts = renderHumanoidRig(
      ctx,
      this.assets,
      p.x,
      p.y + 3,
      ARASH_RIG,
      pPose,
      pWeapon.assetKey,
      pWeapon.drawLength,
      pWeapon.holdOffsetX,
      pWeapon.holdOffsetY,
    );
    p.muzzleWorldX = wPts.muzzleX;
    p.muzzleWorldY = wPts.muzzleY;
    p.ejectWorldX = wPts.ejectX;
    p.ejectWorldY = wPts.ejectY;
    this.ikHandsAttached = wPts.ikAttached;

    if (p.reloading) {
      const pct = 1 - p.reloadTimer / this.getEffectiveReloadTime(p.weapon);
      ctx.save();
      ctx.strokeStyle = 'rgba(20, 22, 26, 0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y - p.h - 14, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#d98a32';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y - p.h - 14, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
      ctx.restore();
    }

    // Dynamic world aim line + expanding bloom reticle
    if (this.input.aimActive && this.mode === 'playing') {
      ctx.save();
      ctx.strokeStyle = this.input.firing ? 'rgba(217, 138, 50, 0.34)' : 'rgba(235, 228, 210, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(wPts.muzzleX, wPts.muzzleY);
      ctx.lineTo(wPts.muzzleX + Math.cos(p.aimAngle) * 230, wPts.muzzleY + Math.sin(p.aimAngle) * 230);
      ctx.stroke();
      ctx.setLineDash([]);
      const rx = wPts.muzzleX + Math.cos(p.aimAngle) * 185;
      const ry = wPts.muzzleY + Math.sin(p.aimAngle) * 185;
      const bloomGap = 5 + p.crosshairSpread * 12;
      ctx.strokeStyle = this.input.firing ? 'rgba(235, 162, 62, 0.85)' : 'rgba(235, 228, 210, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx - bloomGap - 6, ry); ctx.lineTo(rx - bloomGap, ry);
      ctx.moveTo(rx + bloomGap, ry); ctx.lineTo(rx + bloomGap + 6, ry);
      ctx.moveTo(rx, ry - bloomGap - 6); ctx.lineTo(rx, ry - bloomGap);
      ctx.moveTo(rx, ry + bloomGap); ctx.lineTo(rx, ry + bloomGap + 6);
      ctx.stroke();
      ctx.restore();
    }

    if (this.input.grenadePreviewActive && p.grenades > 0) {
      this.renderGrenadeArcPreview(ctx);
    }

    // 13. Velocity-stretched glowing tracers & rockets
    for (const pr of this.projectiles) {
      ctx.save();
      const ang = Math.atan2(pr.vy, pr.vx);
      if (pr.isRocket) {
        ctx.translate(pr.x, pr.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#4e5246';
        ctx.fillRect(-14, -4, 24, 8);
        ctx.fillStyle = '#d98a32';
        ctx.beginPath();
        ctx.moveTo(10, -5);
        ctx.lineTo(18, 0);
        ctx.lineTo(10, 5);
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 178, 72, 0.9)';
        ctx.beginPath();
        ctx.arc(-14, 0, 7 + Math.random() * 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (pr.heavy) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ffbc5a';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(pr.px - Math.cos(ang) * 14, pr.py - Math.sin(ang) * 14);
        ctx.lineTo(pr.x, pr.y);
        ctx.stroke();
        ctx.fillStyle = '#fff0cc';
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        const trailLen = pr.weaponId === 'hmg' ? 32 : pr.weaponId === 'shotgun' ? 18 : 26;
        ctx.strokeStyle = pr.fromPlayer
          ? pr.weaponId === 'hmg'
            ? 'rgba(255, 206, 98, 0.95)'
            : 'rgba(245, 194, 102, 0.9)'
          : 'rgba(232, 92, 62, 0.92)';
        ctx.lineWidth = pr.fromPlayer ? (pr.weaponId === 'hmg' ? 3.2 : 2.5) : 3.2;
        ctx.beginPath();
        ctx.moveTo(pr.x - Math.cos(ang) * trailLen, pr.y - Math.sin(ang) * trailLen);
        ctx.lineTo(pr.x, pr.y);
        ctx.stroke();
        ctx.fillStyle = pr.fromPlayer ? '#fff4d4' : '#ffd2c2';
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.fromPlayer ? 1.8 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 14. Physical bouncing grenades
    const grenImg = this.assets.get('prop_grenade');
    for (const g of this.grenades) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot);
      ctx.drawImage(grenImg, -10, -10, 20, 20);
      if (Math.sin((g.maxFuse - g.fuse) * 26) > 0.3 || g.fuse < 0.55) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g.fromPlayer ? 'rgba(235, 168, 52, 0.9)' : 'rgba(235, 68, 48, 0.95)';
        ctx.beginPath();
        ctx.arc(0, -6, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 15. CombatEffects: muzzle flash + ground pool + empty mags + brass shells + sparks/steam/rotor-wash + hit-markers
    this.fx.renderWorldEffects(ctx, this.assets);

    ctx.restore(); // end world transform

    // 16. Subtle fast-scrolling 1.15x Foreground Parallax silhouettes (low edge posts & barbed wire wisps)
    this.renderForegroundParallax(ctx);

    // 17. Foreground drifting embers & subtle ambient vignette
    this.renderEmbers(ctx, this.camera.x * 0.25);
    ctx.fillStyle = this.chapter.ambientTint;
    ctx.fillRect(0, 0, this.camera.viewW, this.camera.viewH);
  }

  private renderBackgroundDynamicLighting(ctx: CanvasRenderingContext2D): void {
    // OP-01: Distant horizon artillery flashes
    if (this.chapter.id === 1 && this.artilleryFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(this.camera.viewW * 0.72, 260, 12, this.camera.viewW * 0.72, 260, 260);
      g.addColorStop(0, `rgba(242, 162, 68, ${this.artilleryFlash.toFixed(3)})`);
      g.addColorStop(1, 'rgba(242, 122, 42, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.camera.viewW, this.camera.viewH);
      ctx.restore();
    }
    // OP-04: Sweeping Obsidian Citadel searchlight cones
    if (this.chapter.id === 4) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        const bx = this.camera.viewW * (i === 0 ? 0.24 : 0.76);
        const angle = -Math.PI * 0.5 + Math.sin(this.worldTime * (0.45 + i * 0.14) + i * 2.1) * 0.55;
        ctx.save();
        ctx.translate(bx, 390);
        ctx.rotate(angle + Math.PI * 0.5);
        const g = ctx.createLinearGradient(0, 0, 0, -420);
        g.addColorStop(0, 'rgba(218, 212, 198, 0.10)');
        g.addColorStop(1, 'rgba(218, 212, 198, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-96, -420);
        ctx.lineTo(96, -420);
        ctx.lineTo(6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  private renderForegroundParallax(ctx: CanvasRenderingContext2D): void {
    const scroll = this.camera.x * 1.15;
    const step = 420;
    const startX = -(scroll % step);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 11, 14, 0.34)';
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.42)';
    for (let x = startX; x < this.camera.viewW + step; x += step) {
      // Subtle low roadside steel stake silhouette + wispy wire edge (strictly bottom margin, zero combat blocking!)
      ctx.fillRect(x, this.camera.viewH - 42, 7, 42);
      ctx.fillRect(x + 170, this.camera.viewH - 28, 5, 28);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 3, this.camera.viewH - 26);
      ctx.quadraticCurveTo(x + 85, this.camera.viewH - 12, x + 172, this.camera.viewH - 20);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderGrenadeArcPreview(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    const speed =
      PHYSICS.GRENADE_SPEED_MIN + (PHYSICS.GRENADE_SPEED_MAX - PHYSICS.GRENADE_SPEED_MIN) * this.input.grenadeAimPower;
    let gx = p.x + p.facing * 16;
    let gy = p.y - (p.crouchBlend > 0.5 ? 50 : 72);
    let vx = Math.cos(this.input.grenadeAimAngle) * speed + p.vx * PHYSICS.GRENADE_PLAYER_INHERIT;
    let vy = Math.sin(this.input.grenadeAimAngle) * speed;
    const step = 0.045;

    ctx.save();
    for (let i = 0; i < 34; i++) {
      vy += PHYSICS.GRENADE_GRAVITY * step;
      gx += vx * step;
      gy += vy * step;
      if (gy >= PHYSICS.GROUND_Y - 5) {
        gy = PHYSICS.GROUND_Y - 5;
        vy = -Math.abs(vy) * PHYSICS.GRENADE_RESTITUTION;
        vx *= PHYSICS.GRENADE_FRICTION;
      }
      ctx.fillStyle = `rgba(217, 138, 50, ${(0.88 - i * 0.022).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(gx, gy, i % 4 === 0 ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(217, 138, 50, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(gx, Math.min(PHYSICS.GROUND_Y, gy), 56 * this.armoryMods.grenadeRadiusMult, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderTiledLayer(ctx: CanvasRenderingContext2D, key: AssetKey, factor: number, yOffset: number, drawH: number): void {
    const img = this.assets.get(key);
    const tileW = drawH * (img.width / img.height);
    const scroll = ((this.camera.x * factor) % tileW + tileW) % tileW;
    for (let x = -scroll; x < this.camera.viewW + tileW; x += tileW) {
      ctx.drawImage(img, x, yOffset, tileW + 1, drawH);
    }
  }

  private renderEmbers(ctx: CanvasRenderingContext2D, offsetX: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.embers) {
      const sx = (((e.x - offsetX) % (this.camera.viewW + 40)) + (this.camera.viewW + 40)) % (this.camera.viewW + 40) - 20;
      ctx.globalAlpha = e.alpha * (0.65 + Math.sin(this.worldTime * 3 + e.phase) * 0.35);
      ctx.fillStyle = this.chapter.emberColor;
      ctx.beginPath();
      ctx.arc(sx, e.y, e.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  public getHudSnapshot(): HudSnapshot {
    const p = this.player;
    const effMag = this.getEffectiveMagSize(p.weapon);
    const effReload = this.getEffectiveReloadTime(p.weapon);
    return {
      mode: this.mode,
      chapterId: this.chapter.id,
      chapterCode: this.chapter.code,
      chapterTitle: this.chapter.title,
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      damageTrailHp: Math.round(p.damageTrailHp),
      armor: Math.round(p.armor),
      armorMax: p.armorMax,
      armorPlateSize: p.armorPlateSize,
      lives: this.lives,
      deathsInRun: this.deathsInRun,
      score: Math.round(this.score),
      weapon: p.weapon,
      unlockedWeapons: this.getUnlockedWeapons(),
      ammo: p.ammo[p.weapon],
      maxAmmo: effMag,
      reloading: p.reloading,
      reloadProgress: p.reloading ? 1 - p.reloadTimer / effReload : 1,
      grenades: p.grenades,
      maxGrenades: p.maxGrenades,
      intelFound: this.intelFound,
      intelTotal: this.intelTotal,
      enemiesKilled: this.enemiesKilled,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      elapsedSec: this.elapsedSec,
      crouching: p.crouchBlend > 0.55,
      inCover: p.inCover,
      crosshairSpread: p.crosshairSpread,
      zoneIndex: this.currentZoneIdx + 1,
      zoneTotal: 4,
      zoneGoActive: this.zoneGoActive,
      extractReady: this.extractReady && this.extractTimer >= 1.1,
      bossWreckageActive: this.bossWreckageActive,
      toast: this.toast ? { text: this.toast.text, alpha: Math.min(1, this.toast.remaining / 0.5) } : null,
      radio: this.radio ? { ...this.radio } : null,
      boss:
        this.boss && !this.boss.dead && !this.boss.wreckage
          ? {
              type: this.boss.type,
              name: this.chapter.boss.name,
              subtitle: this.chapter.boss.subtitle,
              hp: Math.round(this.boss.hp),
              maxHp: this.boss.maxHp,
              phase: this.boss.phase,
              trailHp: Math.round(this.boss.trailHp),
              coreOpen: this.boss.isCoreOpen(),
            }
          : null,
      checkpointReached: this.checkpointReached,
      lastEarnedMp: this.lastEarnedMp,
      lastEarnedStars: this.lastEarnedStars,
    };
  }

  public emitHud(): void {
    this.cb.onHudUpdate(this.getHudSnapshot());
  }

  public screenToWorldAim(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const scale = (this.camera.viewH / Math.max(1, rect.height)) / this.camera.zoom;
    const wx = (clientX - rect.left) * scale + this.camera.x;
    const wy = (clientY - rect.top) * scale + this.camera.y;
    const sy = this.player.y - (this.player.crouchBlend > 0.5 ? 42 : 64);
    return Math.atan2(wy - sy, wx - this.player.x);
  }
}
