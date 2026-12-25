import Phaser from 'phaser';
import {
  CHAPTERS,
  type ChapterConfig,
  type EnemyType,
  type PropType,
} from '../config/campaign';
import { PHYSICS } from '../config/physicsConfig';
import { WEAPONS, WEAPON_ORDER, type WeaponId } from '../config/weapons';
import {
  chapterNumberToSaveId,
  computeArmoryModifiers,
  loadSaveData,
  persistSaveData,
  type ArmoryModifiers,
  type SaveDataV2,
} from '../data/progression';
import { AudioEngine } from '../audio/AudioEngine';
import { BossEntity } from '../engine/BossRig';
import { stepEnemyAI, type EnemyActor } from '../engine/EnemyAI';
import { ENEMY_RIGS, updateFacingWithHysteresis } from '../engine/SkeletonRig';
import type { ActiveRadio, GameMode, HudSnapshot, InputState, SurfaceMaterial } from '../types/game';
import { ATLAS_META, ROAD_METRICS } from '../data/atlasManifest';
import { CHAPTER_GRADING, getQualityProfile, type QualityProfile } from './QualityConfig';
import { setupCameraPostFx, type CameraFxRig } from './PostFxNodes';
import { DEPTHS, RoadRenderer, createContactShadow, updateContactShadow } from './RoadRenderer';
import { BackgroundEvents } from './BackgroundEvents';
import { PhaserRig } from './PhaserRig';
import { PhaserBoss } from './PhaserBoss';
import { ExplosionSystem, type DeathVariant } from './ExplosionSystem';
import { DebugOverlay } from './DebugOverlay';
import type { HudOverlayPacket } from './WorldHudScene';

interface PropEntity {
  id: number;
  type: PropType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  drop?: 'medkit' | 'ammo';
  dossierId?: string;
  weaponUnlock?: WeaponId;
  igniting: boolean;
  igniteTimer: number;
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  hitFlash: number;
  bobPhase: number;
  crackGfx?: Phaser.GameObjects.Graphics;
}

interface BulletEntity {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayer: boolean;
  isRocket?: boolean;
  heavy?: boolean;
  splashRadius: number;
  life: number;
  img: Phaser.GameObjects.Image;
  smokeAccum: number;
}

interface GrenadeEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  fuse: number;
  beepTimer: number;
  fromPlayer: boolean;
  damage: number;
  radius: number;
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
}

interface EnemyRuntime {
  actor: EnemyActor;
  rig: PhaserRig;
  shadow: Phaser.GameObjects.Image;
  laserGfx?: Phaser.GameObjects.Graphics;
}

export interface GameControllerBridge {
  setTouchInput: (partial: Partial<InputState>) => void;
  flushInputs: () => void;
  startChapter: (chapterId: number, startMode?: GameMode) => void;
  setMode: (mode: GameMode) => void;
  restartCheckpoint: () => void;
  restartChapter: () => void;
  applySettings: (save: SaveDataV2) => void;
  selectWeapon: (w: WeaponId) => void;
  getAudio: () => AudioEngine;
}

export class GameScene extends Phaser.Scene {
  private chapter!: ChapterConfig;
  private save!: SaveDataV2;
  private armory!: ArmoryModifiers;
  private profile!: QualityProfile;
  private audio!: AudioEngine;

  private mode: GameMode = 'title';
  private road!: RoadRenderer;
  private bg!: BackgroundEvents;
  private postFx!: CameraFxRig;
  private explosions!: ExplosionSystem;
  private debugOverlay!: DebugOverlay;
  private grenadeArcGfx!: Phaser.GameObjects.Graphics;
  private keyLight: Phaser.GameObjects.Light | null = null;
  private muzzleLight: Phaser.GameObjects.Light | null = null;

  // Player state
  private playerRig!: PhaserRig;
  private playerShadow!: Phaser.GameObjects.Image;
  private px = 180;
  private py: number = PHYSICS.GROUND_Y;
  private pvx = 0;
  private pvy = 0;
  private pFacing: 1 | -1 = 1;
  private pOnGround = true;
  private pCrouch = false;
  private pInCover = false;
  private pPeekLift = 0;
  private pCoyote = 0;
  private pJumpBuf = 0;
  private pDropTimer = 0;
  private pGaitPhase = 0;
  private pGaitBlend = 0;
  private pCrouchBlend = 0;
  private pAirBlend = 0;
  private pAimAngle = 0;
  private pRecoilOff = 0;
  private pRecoilLift = 0;
  private pLandDip = 0;
  private pBreath = 0;
  private pHitFlash = 0;
  private pFlinch = 0;
  private pThrowBlend = 0;
  private pReloadBlend = 0;
  private pInvuln = 0;
  private pPrevStepSign = 1;

  private hp = 100;
  private maxHp = 100;
  private trailHp = 100;
  private armor = 60;
  private armorDelay = 0;
  private lives = 3;
  private deathsInRun = 0;
  private score = 0;
  private weapon: WeaponId = 'rifle';
  private unlockedWeapons: WeaponId[] = ['rifle'];
  private ammoByWeapon: Record<WeaponId, number> = { rifle: 30, shotgun: 8, hmg: 60, rpg: 1 };
  private reloading = false;
  private reloadTimer = 0;
  private fireCd = 0;
  private crosshairBloom = 0;
  private grenades = 5;
  private maxGrenades = 5;
  private enemiesKilled = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private elapsedSec = 0;
  private intelInRun = new Set<string>();
  private lastEarnedMp = 0;
  private lastEarnedStars = 0;

  // Zones & world
  private zoneIdx = 0;
  private checkpointX = 120;
  private checkpointReached = false;
  private zoneGoActive = false;
  private extractReady = false;
  private bossTriggered = false;
  private bossRig: PhaserBoss | null = null;
  private bossEntity: BossEntity | null = null;
  private enemies: EnemyRuntime[] = [];
  private props: PropEntity[] = [];
  private bullets: BulletEntity[] = [];
  private grenadeList: GrenadeEntity[] = [];
  private triggeredRadios = new Set<string>();
  private activeRadio: ActiveRadio | null = null;
  private toast: { text: { fa: string; en: string }; alpha: number } | null = null;

  // Camera & juice
  private camTargetX = 0;
  private camCurrentX = 0;
  private camZoom = 1.0;
  private trauma = 0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private accumTime = 0;
  private simTime = 0;
  private lastHudEmit = 0;
  private nextId = 1;
  private lobbyTime = 0;

  // Input state (Keyboard + Mouse + Multi-Touch + Gamepad)
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private mouseWorldX = 500;
  private mouseWorldY = 360;
  private mousePointerX = 480;
  private mousePointerY = 240;
  private mouseDown = false;
  private mouseMovedRecently = false;
  private touchInput: InputState = {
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
    grenadeAimAngle: -0.55,
    grenadeAimPower: 0.72,
    weaponSwitchJustPressed: false,
    selectWeapon: null,
  };
  private prevTouchJump = false;
  private prevPadFire = false;
  private prevPadJump = false;
  private prevPadGren = false;
  private prevPadReload = false;
  private prevPadSwap = false;

  // Bound event listeners
  private onAppBlur = () => this.handleBlurOrPause();
  private onVisibility = (visible: boolean) => {
    if (!visible) this.handleBlurOrPause();
  };
  private onResize = (size: Phaser.Structs.Size) => {
    this.road?.resize(size.width);
    this.bg?.resize(size.width, size.height);
    this.updateCameraScale();
  };

  constructor() {
    super('GameScene');
  }

  public init(data?: { chapterId?: number; startMode?: GameMode }): void {
    this.save = (this.game.registry.get('saveData') as SaveDataV2 | undefined) ?? loadSaveData();
    this.game.registry.set('saveData', this.save);
    this.armory = computeArmoryModifiers(this.save.armory);
    this.profile = getQualityProfile(this.save.settings.quality);

    let audio = this.game.registry.get('audioEngine') as AudioEngine | undefined;
    if (!audio) {
      audio = new AudioEngine();
      audio.installUnlockListeners();
      this.game.registry.set('audioEngine', audio);
    }
    this.audio = audio;
    this.audio.enabled = !this.save.settings.muted;
    this.audio.volume = this.save.settings.sfxVolume;

    const chId = data?.chapterId ?? 1;
    this.chapter = CHAPTERS.find((c) => c.id === chId) ?? CHAPTERS[0];
    this.mode = data?.startMode ?? 'title';
  }

  public create(): void {
    // Unconditionally reset all 4 clocks on every Scene create / restart!
    this.resetAllClocks();

    const { width, height } = this.scale;
    const isWebGL = this.renderer.type === Phaser.WEBGL;
    const grade = CHAPTER_GRADING[this.chapter.id] ?? CHAPTER_GRADING[1];

    // Configure WebGL lights safely (must enable ONCE per scene before setLighting(true) sprites draw!)
    if (this.profile.useLighting && isWebGL) {
      this.lights.enable().setAmbientColor(grade.ambientColor);
      this.keyLight = this.lights.addLight(320, 180, 920, grade.keyLightColor, grade.keyLightIntensity);
      this.muzzleLight = this.lights.addLight(-500, -500, 220, 0xffb85e, 0);
    } else {
      this.keyLight = null;
      this.muzzleLight = null;
    }

    // Build 5+ parallax warzone backdrop + living sky events + World3D probe
    this.bg = new BackgroundEvents(this, this.chapter.id, this.profile, this.audio);
    this.bg.build(width, height);

    // Build centered 2.5D highway road + baked decals + structural pillars + foreground stanchions
    this.road = new RoadRenderer(this, this.chapter.envPrefix, this.chapter.levelWidth, this.profile.useLighting);
    this.road.build(this.chapter.platforms);

    // Post-FX external camera filters (ColorMatrix, Shockwave/HeatHaze, optional Bloom, Concussion blur, Vignette)
    this.postFx = setupCameraPostFx(
      this,
      this.cameras.main,
      this.chapter.id,
      this.profile.useShockwaveFilter,
      this.profile.useBloom,
    );

    // 7-stage explosion & multi-variant death debris system
    this.explosions = new ExplosionSystem(
      this,
      this.road,
      this.audio,
      this.postFx,
      this.profile.useLighting,
      this.profile.useMatter,
      this.profile.maxDroppedGear,
    );

    this.grenadeArcGfx = this.add.graphics().setDepth(DEPTHS.VFX + 1);
    this.debugOverlay = new DebugOverlay(this);

    // Set up player rig & grounded contact shadow inside midLaneY=438
    this.playerRig = new PhaserRig(this, 'arash', DEPTHS.PLAYER, this.profile.useLighting, this.profile.useSelfShadow);
    this.playerShadow = createContactShadow(this, this.px, PHYSICS.GROUND_Y + 2, 56, 16);

    // Keyboard controls (preserved desktop controls: A/D, W/Space, S, G, R, Q, P/Esc)
    const kb = this.input.keyboard!;
    this.keys = kb.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      arrowLeft: Phaser.Input.Keyboard.KeyCodes.LEFT,
      arrowRight: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      up: Phaser.Input.Keyboard.KeyCodes.W,
      arrowUp: Phaser.Input.Keyboard.KeyCodes.UP,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      arrowDown: Phaser.Input.Keyboard.KeyCodes.DOWN,
      grenade: Phaser.Input.Keyboard.KeyCodes.G,
      reload: Phaser.Input.Keyboard.KeyCodes.R,
      swap: Phaser.Input.Keyboard.KeyCodes.Q,
      pause: Phaser.Input.Keyboard.KeyCodes.ESC,
      pKey: Phaser.Input.Keyboard.KeyCodes.P,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch) {
        this.mousePointerX = p.x;
        this.mousePointerY = p.y;
        this.mouseMovedRecently = true;
      }
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && this.mode === 'playing') {
        if (p.rightButtonDown()) {
          this.touchInput.grenadeJustPressed = true;
        } else {
          this.mouseDown = true;
          this.mousePointerX = p.x;
          this.mousePointerY = p.y;
          this.mouseMovedRecently = true;
        }
      }
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch) this.mouseDown = false;
    });

    // Reset state & spawn full 4-zone chapter entities
    this.resetChapterState(this.mode === 'title' ? 540 : 120);
    this.spawnWorldEntities();
    this.audio.startAmbient(this.chapter.id);
    this.audio.setTension(this.mode === 'playing' ? 0 : 0);
    this.updateCameraScale();

    // Expose React bridge on game.registry so React UI never talks directly to Scene internals
    const bridge: GameControllerBridge = {
      setTouchInput: (partial) => Object.assign(this.touchInput, partial),
      flushInputs: () => this.flushAllInputs(),
      startChapter: (chapterId, startMode = 'playing') => {
        this.flushAllInputs();
        this.game.registry.set('pendingChapterId', chapterId);
        this.game.registry.set('pendingStartMode', startMode);
        this.scene.restart({ chapterId, startMode });
      },
      setMode: (mode) => {
        this.mode = mode;
        if (mode === 'paused' || mode === 'briefing' || mode === 'debrief' || mode === 'gameover' || mode === 'victory' || mode === 'campaign_clear') {
          this.flushAllInputs();
          this.audio.setPaused(mode === 'paused');
        } else {
          this.audio.setPaused(false);
        }
        if (mode === 'playing') {
          this.resetAllClocks();
        }
        this.emitHudSnapshot(true);
      },
      restartCheckpoint: () => {
        this.flushAllInputs();
        this.respawnAtCheckpoint();
        this.mode = 'playing';
        this.audio.setPaused(false);
        this.emitHudSnapshot(true);
      },
      restartChapter: () => {
        this.flushAllInputs();
        this.scene.restart({ chapterId: this.chapter.id, startMode: 'playing' });
      },
      applySettings: (nextSave) => {
        this.save = nextSave;
        this.game.registry.set('saveData', nextSave);
        this.armory = computeArmoryModifiers(nextSave.armory);
        this.audio.enabled = !nextSave.settings.muted;
        this.audio.volume = nextSave.settings.sfxVolume;
        this.audio.syncVolume();
        this.game.loop.setFPSLimit(nextSave.settings.fpsCap);
        this.maxGrenades = 5 + this.armory.bonusGrenades;
      },
      selectWeapon: (w) => {
        if (this.unlockedWeapons.includes(w) && this.weapon !== w) {
          this.weapon = w;
          this.reloading = false;
          this.reloadTimer = 0;
          this.playerRig.setWeapon(w);
          this.audio.playUiClick();
          this.emitHudSnapshot(true);
        }
      },
      getAudio: () => this.audio,
    };
    this.game.registry.set('gameBridge', bridge);

    // Expose empirical telemetry audit hook for Headless Chrome 24-Gate QA Suite
    (window as unknown as { __ASH_AUDIT__?: () => unknown }).__ASH_AUDIT__ = () => this.buildAuditTelemetry();

    // Global lifecycle safety listeners (removed atomically on SHUTDOWN!)
    this.game.events.on('ash:app-blur', this.onAppBlur);
    this.game.events.on('ash:app-visibility', this.onVisibility);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.resetAllClocks();
      this.game.events.off('ash:app-blur', this.onAppBlur);
      this.game.events.off('ash:app-visibility', this.onVisibility);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
      this.bg?.destroy();
      this.road?.destroy();
      this.postFx?.destroy();
      this.explosions?.destroy();
      this.debugOverlay?.destroy();
      this.playerRig?.destroy();
      this.playerShadow?.destroy();
      this.bossRig?.destroy();
      this.bossRig = null;
      this.enemies.forEach((e) => {
        e.rig.destroy();
        e.shadow.destroy();
        e.laserGfx?.destroy();
      });
      this.enemies = [];
      this.props.forEach((p) => {
        p.img.destroy();
        p.shadow.destroy();
        p.crackGfx?.destroy();
      });
      this.props = [];
      this.bullets.forEach((b) => b.img.destroy());
      this.bullets = [];
      this.grenadeList.forEach((g) => {
        g.img.destroy();
        g.shadow.destroy();
      });
      this.grenadeList = [];
      this.grenadeArcGfx?.destroy();
    });

    // Apply initial FPS limit & DPR clarity
    this.game.loop.setFPSLimit(this.save.settings.fpsCap);
    this.emitHudSnapshot(true);
  }

  private resetAllClocks(): void {
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;
    this.time.timeScale = 1.0;
    this.tweens.timeScale = 1.0;
    this.anims.globalTimeScale = 1.0;
    if (this.physics?.world) {
      this.physics.world.timeScale = 1.0;
    }
  }

  private triggerSlowMo(durationMs: number = PHYSICS.SLOWMO_DURATION_MS, factor: number = PHYSICS.SLOWMO_FACTOR): void {
    this.slowMoTimer = Math.max(this.slowMoTimer, durationMs / 1000);
    // Synchronized 4-clock slow motion (Arcade physics world.timeScale is INVERSE!)
    this.time.timeScale = factor;
    this.tweens.timeScale = factor;
    this.anims.globalTimeScale = factor;
    if (this.physics?.world) {
      this.physics.world.timeScale = 1.0 / factor;
    }
  }

  private handleBlurOrPause(): void {
    this.flushAllInputs();
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.resetAllClocks();
      this.audio.setPaused(true);
      this.emitHudSnapshot(true);
    }
  }

  private flushAllInputs(): void {
    this.mouseDown = false;
    this.touchInput.moveX = 0;
    this.touchInput.moveY = 0;
    this.touchInput.aimActive = false;
    this.touchInput.aimMagnitude = 0;
    this.touchInput.firing = false;
    this.touchInput.jumpHeld = false;
    this.touchInput.jumpJustPressed = false;
    this.touchInput.crouchHeld = false;
    this.touchInput.reloadJustPressed = false;
    this.touchInput.grenadeJustPressed = false;
    this.touchInput.grenadePreviewActive = false;
    this.touchInput.weaponSwitchJustPressed = false;
    this.touchInput.selectWeapon = null;
    this.prevTouchJump = false;
  }

  private updateCameraScale(): void {
    const cam = this.cameras.main;
    const baseZoom = Math.max(0.5, this.scale.height / PHYSICS.VIRTUAL_HEIGHT);
    cam.setZoom(baseZoom * this.camZoom);
  }

  private resetChapterState(spawnX: number): void {
    this.px = spawnX;
    this.py = PHYSICS.GROUND_Y;
    this.pvx = 0;
    this.pvy = 0;
    this.pFacing = 1;
    this.pOnGround = true;
    this.pCrouch = false;
    this.pInCover = false;
    this.pCoyote = 0;
    this.pJumpBuf = 0;
    this.pInvuln = 1.4;
    this.pHitFlash = 0;
    this.pRecoilOff = 0;
    this.pRecoilLift = 0;
    this.pLandDip = 0;
    this.pReloadBlend = 0;
    this.pThrowBlend = 0;
    this.hp = this.maxHp;
    this.trailHp = this.maxHp;
    this.armor = this.armory.armorMax;
    this.armorDelay = 0;
    this.lives = 3;
    this.deathsInRun = 0;
    this.score = 0;
    this.enemiesKilled = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.elapsedSec = 0;
    this.lastEarnedMp = 0;
    this.lastEarnedStars = 0;
    this.zoneIdx = 0;
    this.checkpointX = 120;
    this.checkpointReached = false;
    this.zoneGoActive = false;
    this.extractReady = false;
    this.bossTriggered = false;
    this.triggeredRadios.clear();
    this.activeRadio = null;
    this.toast = null;
    this.intelInRun.clear();

    // Natural campaign weapon unlock curve + persistent unlocked weapons
    const unlocked = new Set<WeaponId>(this.save.unlockedWeapons as WeaponId[]);
    unlocked.add('rifle');
    if (this.chapter.id >= 2) unlocked.add('shotgun');
    if (this.chapter.id >= 3) {
      unlocked.add('hmg');
      unlocked.add('rpg');
    }
    this.unlockedWeapons = WEAPON_ORDER.filter((id) => unlocked.has(id));
    this.weapon = this.unlockedWeapons.includes('rifle') ? 'rifle' : this.unlockedWeapons[0];
    this.playerRig.setWeapon(this.weapon);

    for (const id of WEAPON_ORDER) {
      this.ammoByWeapon[id] = Math.round(WEAPONS[id].magSize * this.armory.magMult);
    }
    this.maxGrenades = 5 + this.armory.bonusGrenades;
    this.grenades = this.maxGrenades;
    this.reloading = false;
    this.reloadTimer = 0;
    const baseZoom = Math.max(0.5, this.scale.height / PHYSICS.VIRTUAL_HEIGHT);
    const viewW = this.scale.width / Math.max(0.01, baseZoom);
    const leftShift = (this.scale.width - viewW) * 0.5;
    this.camTargetX = (spawnX - viewW * 0.30 + 30) - leftShift;
    this.camCurrentX = this.camTargetX;
    this.camZoom = 1.0;
    this.trauma = 0;
  }

  private respawnAtCheckpoint(): void {
    this.px = this.checkpointX;
    this.py = PHYSICS.GROUND_Y;
    this.pvx = 0;
    this.pvy = 0;
    this.hp = this.maxHp;
    this.trailHp = this.maxHp;
    this.armor = this.armory.armorMax;
    this.pInvuln = 1.4;
    this.reloading = false;
    this.reloadTimer = 0;
    this.ammoByWeapon[this.weapon] = Math.round(WEAPONS[this.weapon].magSize * this.armory.magMult);
    this.grenades = Math.max(this.grenades, 3);
    this.resetAllClocks();
  }

  private spawnWorldEntities(): void {
    // Clear previous
    this.enemies.forEach((e) => {
      e.rig.destroy();
      e.shadow.destroy();
      e.laserGfx?.destroy();
    });
    this.enemies = [];
    this.props.forEach((p) => {
      p.img.destroy();
      p.shadow.destroy();
      p.crackGfx?.destroy();
    });
    this.props = [];
    this.bossRig?.destroy();
    this.bossRig = null;
    this.bossEntity = null;

    // 1. Props (sandbags, crates, barrels, medkits, ammo, intel cases, weapon caches)
    for (const sp of this.chapter.props) {
      // Skip already-owned weapon caches on replay
      if (sp.type === 'weapon_cache' && sp.weaponUnlock && this.unlockedWeapons.includes(sp.weaponUnlock)) {
        continue;
      }
      const floorY = sp.y ?? PHYSICS.GROUND_Y;
      const frame =
        sp.type === 'sandbag'
          ? 'prop_sandbag'
          : sp.type === 'crate' || sp.type === 'weapon_cache'
            ? 'prop_crate'
            : sp.type === 'barrel'
              ? 'prop_barrel'
              : sp.type === 'medkit'
                ? 'prop_medkit'
                : sp.type === 'ammo'
                  ? 'prop_ammo'
                  : 'prop_intel';
      const img = this.add.image(sp.x, floorY, ATLAS_META.key, frame);
      img.setOrigin(0.5, 0.94).setDepth(DEPTHS.MID_PROPS);
      if (sp.type === 'sandbag') img.setDisplaySize(96, 44);
      else if (sp.type === 'crate') img.setDisplaySize(64, 48);
      else if (sp.type === 'weapon_cache') {
        img.setDisplaySize(72, 52).setTint(0xe8c488);
      } else if (sp.type === 'barrel') img.setDisplaySize(42, 66);
      else if (sp.type === 'intel') {
        img.setDisplaySize(34, 40).setRotation(-0.18).setTint(0xf2deb8);
      } else img.setDisplaySize(40, 34);
      if (this.profile.useLighting && this.renderer.type === Phaser.WEBGL && sp.type !== 'intel') {
        img.setLighting(true);
      }
      const shadow = createContactShadow(this, sp.x, floorY + 2, img.displayWidth * 0.92, 13);
      const maxHp = sp.type === 'sandbag' ? 160 : sp.type === 'crate' ? 65 : sp.type === 'barrel' ? 42 : 9999;
      this.props.push({
        id: this.nextId++,
        type: sp.type,
        x: sp.x,
        y: floorY,
        hp: maxHp,
        maxHp,
        alive: true,
        drop: sp.drop,
        dossierId: sp.dossierId,
        weaponUnlock: sp.weaponUnlock,
        igniting: false,
        igniteTimer: 0,
        img,
        shadow,
        hitFlash: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }

    // 2. Enemies across Zones 1..3
    for (const se of this.chapter.enemies) {
      const floorY = se.y ?? PHYSICS.GROUND_Y;
      const hpMap: Record<EnemyType, number> = {
        rifleman: 68,
        grenadier: 78,
        rocket: 85,
        heavy: 175,
        elite: 145,
      };
      const chScale = 1 + (this.chapter.id - 1) * 0.14;
      const maxHp = Math.round(hpMap[se.type] * chScale);
      const actor: EnemyActor = {
        id: this.nextId++,
        zoneIdx: se.zoneIdx,
        type: se.type,
        x: se.x,
        y: floorY,
        vx: 0,
        vy: 0,
        w: se.type === 'heavy' ? 50 : 42,
        h: se.type === 'heavy' ? 108 : 98,
        hp: maxHp,
        maxHp,
        facing: -1,
        onGround: true,
        gaitPhase: 0,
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
        breathTime: Math.random() * 4,
        aiState: 'PATROL',
        alerted: false,
        stateTimer: 0.8 + Math.random() * 1.4,
        fireCd: 0.9 + Math.random() * 0.6,
        ammo: se.type === 'heavy' ? 20 : 6,
        maxAmmo: se.type === 'heavy' ? 20 : 6,
        burstLeft: 0,
        telegraphTimer: 0,
        dashCd: 0,
        homeX: se.x,
        targetCoverX: null,
        alive: true,
      };
      const rig = new PhaserRig(this, se.type, DEPTHS.ENEMIES, this.profile.useLighting, this.profile.useSelfShadow);
      rig.setVisible(false);
      const shadow = createContactShadow(this, se.x, floorY + 2, se.type === 'heavy' ? 62 : 52, 14);
      shadow.setVisible(false);
      const laserGfx = se.type === 'rocket' ? this.add.graphics().setDepth(DEPTHS.VFX - 1) : undefined;
      this.enemies.push({ actor, rig, shadow, laserGfx });
    }
  }

  public update(time: number, delta: number): void {
    // Clamp delta strictly <= 50ms so tab switches never tunnel entities through floors!
    const rawDt = Math.min(PHYSICS.MAX_FRAME_DT, delta / 1000);
    this.lobbyTime += rawDt;

    // 4-clock slow-mo recovery (runs on unscaled wall-time delta!)
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      if (this.slowMoTimer <= 0) {
        this.resetAllClocks();
      }
    }

    if (this.mode === 'title' || this.mode === 'briefing') {
      this.updateLobbyAmbient(rawDt);
      return;
    }

    if (this.mode !== 'playing') {
      this.postFx.step(rawDt);
      this.bg.update(rawDt, this.camCurrentX, this.lobbyTime);
      this.road.updateForegroundParallax(this.camCurrentX);
      return;
    }

    // Check pause key
    if (Phaser.Input.Keyboard.JustDown(this.keys.pause) || Phaser.Input.Keyboard.JustDown(this.keys.pKey)) {
      this.mode = 'paused';
      this.flushAllInputs();
      this.resetAllClocks();
      this.audio.setPaused(true);
      this.emitHudSnapshot(true);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateCamera(rawDt);
      this.postFx.step(rawDt);
      return;
    }

    // Step simulation at fixed 60 Hz with slow-mo scaling
    const scaledDt = rawDt * (this.slowMoTimer > 0 ? PHYSICS.SLOWMO_FACTOR : 1.0);
    this.accumTime += scaledDt;
    let safety = 0;
    while (this.accumTime >= PHYSICS.FIXED_DT && safety < 4) {
      this.fixedStep(PHYSICS.FIXED_DT);
      this.accumTime -= PHYSICS.FIXED_DT;
      safety++;
    }

    this.postFx.step(rawDt);
    this.postFx.applyLowHp(this.hp / this.maxHp);
    this.explosions.update(scaledDt);
    this.bg.update(scaledDt, this.camCurrentX, this.simTime);
    this.road.updateForegroundParallax(this.camCurrentX);
    this.updateCamera(rawDt);

    // Push debug telemetry overlay if ?debug=hitboxes
    if (this.debugOverlay.enabled) {
      const pH = this.pCrouch ? PHYSICS.PLAYER_CROUCH_HEIGHT : PHYSICS.PLAYER_HEIGHT;
      this.debugOverlay.render(
        {
          playerBox: { x: this.px - PHYSICS.PLAYER_WIDTH * 0.5, y: this.py - pH, w: PHYSICS.PLAYER_WIDTH, h: pH },
          playerRig: this.playerRig.getLastDebug(),
          enemyBoxes: this.enemies
            .filter((e) => e.actor.alive)
            .map((e) => ({
              x: e.actor.x - e.actor.w * 0.5,
              y: e.actor.y - e.actor.h,
              w: e.actor.w,
              h: e.actor.h,
              state: e.actor.aiState,
            })),
          bossBoxes: this.bossEntity && !this.bossEntity.wreckage ? this.bossEntity.getHitboxes() : [],
          fps: this.game.loop.actualFps,
          rendererType: this.renderer.type === Phaser.WEBGL ? 'WebGL' : 'Canvas',
          timeScale: this.time.timeScale,
          tweensScale: this.tweens.timeScale,
          physicsScale: this.physics?.world?.timeScale ?? 1,
          droppedCount: this.explosions.getStats().droppedProps,
          decalCount: this.road.getDecalCount(),
          dustMode: this.bg.getDustMode(),
          world3dActive: this.bg.getWorld3dStatus().active,
        },
        this.camCurrentX,
        this.cameras.main.worldView.width,
      );
    }

    // Throttle React HUD snapshots (~18 Hz or immediate on discrete events)
    if (time - this.lastHudEmit > 55) {
      this.lastHudEmit = time;
      this.emitHudSnapshot(false);
    }
    this.emitWorldHudPacket();
  }

  private updateLobbyAmbient(dt: number): void {
    this.pBreath += dt;
    // Only pin hero stance in open road during Lobby ('title'), never override spawn during 'briefing'!
    if (this.mode === 'title') {
      this.px = 815;
      this.py = PHYSICS.GROUND_Y;
    }
    this.pFacing = 1;
    this.playerRig.update(
      this.px,
      this.py,
      {
        facing: 1,
        gaitPhase: 0,
        gaitBlend: 0,
        crouchBlend: 0,
        airBlend: 0,
        vy: 0,
        vx: 0,
        aimAngleWorld: -0.04 + Math.sin(this.lobbyTime * 0.65) * 0.04,
        recoilOffset: 0,
        recoilLift: 0,
        landDip: 0,
        breathTime: this.pBreath,
        hitFlash: 0,
        flinchAngle: 0,
        reloadBlend: 0,
        throwBlend: 0,
        telegraphBlend: 0,
      },
      dt,
    );
    updateContactShadow(this.playerShadow, this.px, this.py, PHYSICS.GROUND_Y + 2, 58, 16);

    const cam = this.cameras.main;
    const viewW = cam.width / Math.max(0.01, cam.zoom);
    // Keep Arash heroically framed on the right half away from the left command rail & inside full road asphalt!
    this.camCurrentX = Math.max(0, this.px - viewW * 0.65 + Math.sin(this.lobbyTime * 0.25) * 28);
    const vertOffset = (PHYSICS.VIRTUAL_HEIGHT - this.scale.height / Math.max(0.01, cam.zoom)) * 0.5;
    cam.setScroll(this.camCurrentX, -vertOffset);
    if (this.keyLight) {
      this.keyLight.setPosition(this.px + 75, 190);
    }
    this.bg.update(dt, this.camCurrentX, this.lobbyTime);
    this.road.updateForegroundParallax(this.camCurrentX);
    this.postFx.step(dt);
  }

  private fixedStep(dt: number): void {
    this.simTime += dt;
    this.elapsedSec += dt;
    this.pBreath += dt;

    // 1. Poll unified inputs (Keyboard + Mouse + Multi-Touch + Gamepad!)
    const pad = this.input.gamepad?.pad1;
    let moveX = (this.keys.right.isDown || this.keys.arrowRight.isDown ? 1 : 0) - (this.keys.left.isDown || this.keys.arrowLeft.isDown ? 1 : 0);
    if (Math.abs(this.touchInput.moveX) > 0.06) moveX = this.touchInput.moveX;
    let crouchHeld = this.keys.down.isDown || this.keys.arrowDown.isDown || this.touchInput.crouchHeld;
    if (this.touchInput.moveY > 0.56) crouchHeld = true;

    let jumpHeld = this.keys.up.isDown || this.keys.arrowUp.isDown || this.keys.space.isDown || this.touchInput.jumpHeld;
    let jumpJust =
      Phaser.Input.Keyboard.JustDown(this.keys.up) ||
      Phaser.Input.Keyboard.JustDown(this.keys.arrowUp) ||
      Phaser.Input.Keyboard.JustDown(this.keys.space) ||
      (this.touchInput.jumpHeld && !this.prevTouchJump) ||
      this.touchInput.jumpJustPressed;
    this.prevTouchJump = this.touchInput.jumpHeld;
    this.touchInput.jumpJustPressed = false;
    if (this.save.settings.upJump && this.touchInput.moveY < -0.68) {
      jumpHeld = true;
      jumpJust = true;
    }

    let reloadJust = Phaser.Input.Keyboard.JustDown(this.keys.reload) || this.touchInput.reloadJustPressed;
    this.touchInput.reloadJustPressed = false;
    let grenJust = Phaser.Input.Keyboard.JustDown(this.keys.grenade) || this.touchInput.grenadeJustPressed;
    this.touchInput.grenadeJustPressed = false;
    let swapJust = Phaser.Input.Keyboard.JustDown(this.keys.swap) || this.touchInput.weaponSwitchJustPressed;
    this.touchInput.weaponSwitchJustPressed = false;
    let firing = this.mouseDown || this.touchInput.firing;

    // Optional Bluetooth/USB Gamepad support with radial inner deadzones
    if (pad) {
      if (Math.abs(pad.leftStick.x) > 0.18) moveX = pad.leftStick.x;
      if (pad.leftStick.y > 0.55 || pad.down) crouchHeld = true;
      if (Math.hypot(pad.rightStick.x, pad.rightStick.y) > 0.25) {
        this.pAimAngle = Math.atan2(pad.rightStick.y, pad.rightStick.x);
        this.mouseMovedRecently = false;
      }
      const pFire = pad.R2 > 0.25 || Boolean(pad.R1);
      if (pFire) firing = true;
      this.prevPadFire = pFire;
      const pJump = Boolean(pad.A);
      if (pJump) jumpHeld = true;
      if (pJump && !this.prevPadJump) jumpJust = true;
      this.prevPadJump = pJump;
      const pGren = Boolean(pad.B) || Boolean(pad.L1);
      if (pGren && !this.prevPadGren) grenJust = true;
      this.prevPadGren = pGren;
      const pRel = pad.X;
      if (pRel && !this.prevPadReload) reloadJust = true;
      this.prevPadReload = pRel;
      const pSwap = pad.Y;
      if (pSwap && !this.prevPadSwap) swapJust = true;
      this.prevPadSwap = pSwap;
    }
    void this.prevPadFire;

    // Weapon swap
    if (swapJust && this.unlockedWeapons.length > 1) {
      const idx = this.unlockedWeapons.indexOf(this.weapon);
      this.weapon = this.unlockedWeapons[(idx + 1) % this.unlockedWeapons.length];
      this.reloading = false;
      this.reloadTimer = 0;
      this.playerRig.setWeapon(this.weapon);
      this.audio.playUiClick();
      this.emitHudSnapshot(true);
    }

    // 2. Aim resolution (touch aim stick > mouse > optional smart aim assist!)
    if (this.touchInput.aimActive) {
      this.pAimAngle = this.touchInput.aimAngle;
    } else if (this.mouseMovedRecently) {
      const wp = this.cameras.main.getWorldPoint(this.mousePointerX, this.mousePointerY);
      this.mouseWorldX = wp.x;
      this.mouseWorldY = wp.y;
      const shY = this.py - (this.pCrouch ? 46 : 70);
      this.pAimAngle = Math.atan2(this.mouseWorldY - shY, this.mouseWorldX - this.px);
    }

    if (this.save.settings.aimAssist && this.touchInput.aimActive) {
      const assisted = this.findAimAssistAngle(this.px, this.py - 68, this.pAimAngle);
      if (assisted !== null) this.pAimAngle = assisted;
    }

    this.pFacing = updateFacingWithHysteresis(this.pFacing, this.pAimAngle);

    // Optional Smart Auto-Fire (default FALSE — pure manual shooting!)
    if (this.save.settings.smartAutoFire && !firing && this.hasEnemyInSightCone()) {
      firing = true;
    }

    // 3. Player movement, coyote time, jump buffer, one-way drop-through
    const activeZone = this.chapter.zones[this.zoneIdx];
    const minBound = Math.max(36, activeZone.minX + 28);
    const maxBound = this.zoneGoActive || this.extractReady ? this.chapter.levelWidth - 40 : activeZone.maxX - 24;

    this.pCrouch = crouchHeld && this.pOnGround;
    const isBackpedal = moveX * this.pFacing < -0.05;
    const maxSpd =
      PHYSICS.MAX_RUN_SPEED *
      (this.pCrouch ? PHYSICS.CROUCH_SPEED_MULT : isBackpedal ? PHYSICS.BACKPEDAL_MULT : 1.0);
    const targetVx = moveX * maxSpd;
    const accel = this.pOnGround
      ? Math.abs(moveX) > 0.05
        ? PHYSICS.GROUND_ACCEL
        : PHYSICS.GROUND_DECEL
      : Math.abs(moveX) > 0.05
        ? PHYSICS.AIR_ACCEL
        : PHYSICS.AIR_DRAG;
    if (this.pvx < targetVx) this.pvx = Math.min(targetVx, this.pvx + accel * dt);
    else if (this.pvx > targetVx) this.pvx = Math.max(targetVx, this.pvx - accel * dt);

    // Jump buffering & coyote time
    if (this.pOnGround) this.pCoyote = PHYSICS.COYOTE_TIME;
    else this.pCoyote = Math.max(0, this.pCoyote - dt);
    if (jumpJust) this.pJumpBuf = PHYSICS.JUMP_BUFFER;
    else this.pJumpBuf = Math.max(0, this.pJumpBuf - dt);
    this.pDropTimer = Math.max(0, this.pDropTimer - dt);

    // Drop through one-way walkway when holding crouch + jump!
    if (jumpJust && crouchHeld && this.py < PHYSICS.GROUND_Y - 10) {
      this.pDropTimer = PHYSICS.DROP_THROUGH_TIME;
      this.pOnGround = false;
      this.pJumpBuf = 0;
    } else if (this.pJumpBuf > 0 && this.pCoyote > 0) {
      this.pvy = PHYSICS.JUMP_SPEED;
      this.pOnGround = false;
      this.pCoyote = 0;
      this.pJumpBuf = 0;
      this.audio.playFootstep(this.getCurrentSurface());
    }
    if (!jumpHeld && this.pvy < -180) {
      this.pvy *= Math.pow(PHYSICS.JUMP_CUT_MULT, dt * 10);
    }

    const prevY = this.py;
    this.pvy = Math.min(PHYSICS.MAX_FALL_SPEED, this.pvy + PHYSICS.GRAVITY * dt);
    this.px = Math.max(minBound, Math.min(maxBound, this.px + this.pvx * dt));
    this.py += this.pvy * dt;

    const wasGround = this.pOnGround;
    this.pOnGround = false;
    if (this.pvy >= 0 && this.pDropTimer <= 0) {
      for (const plat of this.chapter.platforms) {
        if (this.px >= plat.x - 10 && this.px <= plat.x + plat.w + 10 && prevY <= plat.y + 8 && this.py >= plat.y) {
          this.py = plat.y;
          this.pvy = 0;
          this.pOnGround = true;
          break;
        }
      }
    }
    if (this.py >= PHYSICS.GROUND_Y) {
      this.py = PHYSICS.GROUND_Y;
      this.pvy = 0;
      this.pOnGround = true;
    }
    if (!wasGround && this.pOnGround) {
      this.pLandDip = 9.5;
      this.explosions.spawnSmokePuff(this.px, this.py, 2, false);
      this.audio.playFootstep(this.getCurrentSurface());
    }

    // Snap-to-Cover detection (crouching behind intact sandbag blocks frontal shots; peekLift when aiming high)
    this.pInCover = false;
    if (this.pCrouch && this.pOnGround) {
      for (const pr of this.props) {
        if (pr.alive && pr.type === 'sandbag' && Math.abs(pr.x - this.px) < 58 && Math.abs(pr.y - this.py) < 18) {
          this.pInCover = true;
          break;
        }
      }
    }
    const targetPeek = this.pInCover && firing ? 1 : 0;
    this.pPeekLift += (targetPeek - this.pPeekLift) * Math.min(1, dt * 12);

    // 4. Locomotion animation blending & boot-heel dust puffs synced to foot plants
    const speedRatio = Math.min(1, Math.abs(this.pvx) / PHYSICS.MAX_RUN_SPEED);
    this.pGaitBlend += (speedRatio - this.pGaitBlend) * Math.min(1, dt * 14);
    if (this.pOnGround && Math.abs(this.pvx) > 20) {
      this.pGaitPhase += (Math.abs(this.pvx) / 34) * dt;
      const stepSign = Math.sin(this.pGaitPhase) >= 0 ? 1 : -1;
      if (stepSign !== this.pPrevStepSign) {
        this.pPrevStepSign = stepSign;
        this.audio.playFootstep(this.getCurrentSurface());
        this.explosions.spawnSmokePuff(this.px - this.pFacing * 4, this.py - 2, 1, false);
      }
    }
    this.pCrouchBlend += ((this.pCrouch ? 1 : 0) - this.pCrouchBlend) * Math.min(1, dt * 14);
    this.pAirBlend += ((this.pOnGround ? 0 : 1) - this.pAirBlend) * Math.min(1, dt * 12);
    this.pLandDip *= Math.pow(0.001, dt);
    this.pRecoilOff = Math.max(0, this.pRecoilOff - dt * 52);
    this.pRecoilLift *= Math.pow(0.004, dt);
    this.pHitFlash = Math.max(0, this.pHitFlash - dt * 5.2);
    this.pFlinch *= Math.pow(0.02, dt);
    this.pThrowBlend = Math.max(0, this.pThrowBlend - dt * 3.8);
    this.pInvuln = Math.max(0, this.pInvuln - dt);
    this.trailHp += (this.hp - this.trailHp) * Math.min(1, dt * 4.5);

    // Passive ceramic armor plate recovery
    if (this.armorDelay > 0) this.armorDelay -= dt;
    else if (this.armor < this.armory.armorMax) {
      this.armor = Math.min(this.armory.armorMax, this.armor + this.armory.armorRegenRate * dt);
    }

    // 5. Update player IK rig BEFORE spawning bullets/shells so muzzle tip is 100% live!
    const rigSockets = this.playerRig.update(
      this.px,
      this.py,
      {
        facing: this.pFacing,
        gaitPhase: this.pGaitPhase,
        gaitBlend: this.pGaitBlend,
        crouchBlend: this.pCrouchBlend,
        airBlend: this.pAirBlend,
        vy: this.pvy,
        vx: this.pvx,
        aimAngleWorld: this.pAimAngle,
        recoilOffset: this.pRecoilOff,
        recoilLift: this.pRecoilLift,
        landDip: this.pLandDip,
        breathTime: this.pBreath,
        hitFlash: this.pHitFlash,
        flinchAngle: this.pFlinch,
        reloadBlend: this.pReloadBlend,
        throwBlend: this.pThrowBlend,
        telegraphBlend: 0,
        peekLift: this.pPeekLift,
      },
      dt,
    );

    // Update player grounded contact shadow straight downward to nearest surface below!
    const shadowY = this.raycastWalkableBelow(this.px, this.py);
    updateContactShadow(this.playerShadow, this.px, this.py, shadowY + 2, 56, 16);

    // Dynamic lighting tracks Arash
    if (this.keyLight) {
      this.keyLight.setPosition(this.px + this.pFacing * 90, this.py - 220);
    }
    if (this.muzzleLight && this.muzzleLight.intensity > 0.02) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 22);
    }

    // 6. Weapons, Reload & Grenades
    const wDef = WEAPONS[this.weapon];
    const maxMag = Math.round(wDef.magSize * this.armory.magMult);
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.crosshairBloom = Math.max(0, this.crosshairBloom - dt * (this.pCrouch ? 32 : 20));

    if (this.reloading) {
      this.reloadTimer -= dt;
      const rDur = wDef.reloadTime * this.armory.reloadMult;
      this.pReloadBlend = Math.sin(Math.max(0, Math.min(1, 1 - this.reloadTimer / rDur)) * Math.PI);
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.pReloadBlend = 0;
        this.ammoByWeapon[this.weapon] = maxMag;
        this.audio.playReload();
      }
    } else if ((reloadJust || this.ammoByWeapon[this.weapon] <= 0) && this.ammoByWeapon[this.weapon] < maxMag) {
      this.reloading = true;
      this.reloadTimer = wDef.reloadTime * this.armory.reloadMult;
      this.audio.playMagDrop(this.getCurrentSurface());
      this.explosions.spawnMagDrop(rigSockets.magWell.x, rigSockets.magWell.y, this.pFacing);
    }

    if (firing && !this.reloading && this.fireCd <= 0 && this.ammoByWeapon[this.weapon] > 0) {
      this.ammoByWeapon[this.weapon]--;
      this.fireCd = 1 / wDef.fireRate;
      this.pRecoilOff = wDef.recoilKick;
      this.pRecoilLift = wDef.recoilLift;
      this.trauma = Math.min(1, this.trauma + wDef.cameraShake * 0.032);
      this.crosshairBloom = Math.min(18, this.crosshairBloom + (wDef.id === 'shotgun' ? 9 : wDef.id === 'hmg' ? 3.2 : 2.6));
      this.shotsFired++;

      this.explosions.spawnMuzzleFlash(rigSockets.muzzle.x, rigSockets.muzzle.y, this.pAimAngle, Boolean(wDef.isRocket || wDef.id === 'shotgun'));
      if (this.muzzleLight) {
        this.muzzleLight.setPosition(rigSockets.muzzle.x, rigSockets.muzzle.y);
        this.muzzleLight.intensity = wDef.isRocket ? 3.2 : 2.1;
      }
      this.audio.playShot(wDef.caliber, { pan: 0, distance: 0 });
      if (!wDef.isRocket) {
        this.explosions.spawnShellCasing(rigSockets.eject.x, rigSockets.eject.y, this.pFacing);
      }

      const spreadMult = (this.pCrouch ? wDef.crouchSpreadMult * this.armory.crouchSpreadMult : 1) + this.crosshairBloom * 0.015;
      for (let i = 0; i < wDef.pellets; i++) {
        const spread = (Math.random() - 0.5) * wDef.spreadRad * spreadMult;
        const ang = this.pAimAngle + spread;
        this.spawnBullet(
          rigSockets.muzzle.x,
          rigSockets.muzzle.y,
          ang,
          wDef.projectileSpeed,
          Math.round(wDef.damage * this.armory.damageMult),
          true,
          wDef.splashRadius * (wDef.isRocket ? this.armory.grenadeRadiusMult : 1),
          Boolean(wDef.isRocket),
        );
      }
    }

    // Grenade throw & trajectory preview
    this.grenadeArcGfx.clear();
    if (this.touchInput.grenadePreviewActive && this.grenades > 0) {
      const spd = PHYSICS.GRENADE_SPEED_MIN + (PHYSICS.GRENADE_SPEED_MAX - PHYSICS.GRENADE_SPEED_MIN) * this.touchInput.grenadeAimPower;
      let gx = rigSockets.shoulder.x;
      let gy = rigSockets.shoulder.y;
      let gvx = Math.cos(this.touchInput.grenadeAimAngle) * spd + this.pvx * PHYSICS.GRENADE_PLAYER_INHERIT;
      let gvy = Math.sin(this.touchInput.grenadeAimAngle) * spd;
      this.grenadeArcGfx.fillStyle(0xf2b55a, 0.72);
      for (let s = 0; s < 22; s++) {
        gx += gvx * 0.04;
        gy += gvy * 0.04;
        gvy += PHYSICS.GRENADE_GRAVITY * 0.04;
        if (gy > PHYSICS.GROUND_Y) break;
        this.grenadeArcGfx.fillCircle(gx, gy, s % 2 === 0 ? 2.6 : 1.8);
      }
    }

    if (grenJust && this.grenades > 0) {
      this.grenades--;
      this.pThrowBlend = 1;
      const gAng = this.touchInput.grenadePreviewActive ? this.touchInput.grenadeAimAngle : this.pAimAngle - 0.35;
      const spd = PHYSICS.GRENADE_SPEED_MIN + (PHYSICS.GRENADE_SPEED_MAX - PHYSICS.GRENADE_SPEED_MIN) * (this.touchInput.grenadeAimPower || 0.72);
      this.spawnGrenade(
        rigSockets.shoulder.x,
        rigSockets.shoulder.y,
        Math.cos(gAng) * spd + this.pvx * PHYSICS.GRENADE_PLAYER_INHERIT,
        Math.sin(gAng) * spd,
        true,
        Math.round(PHYSICS.GRENADE_DAMAGE * (1 + this.armory.bonusGrenades * 0.12)),
        PHYSICS.GRENADE_RADIUS * this.armory.grenadeRadiusMult,
      );
      this.emitHudSnapshot(true);
    }

    // 7. Zone transitions, radios, enemies, boss, projectiles, props
    this.updateZonesAndRadios();
    this.updateProps(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateBullets(dt);
    this.updateGrenades(dt);

    // Toast fade & radio timer
    if (this.toast) {
      this.toast.alpha = Math.max(0, this.toast.alpha - dt * 0.55);
      if (this.toast.alpha <= 0) this.toast = null;
    }
    if (this.activeRadio) {
      this.activeRadio.remaining -= dt;
      if (this.activeRadio.remaining <= 0) this.activeRadio = null;
    }
  }

  private updateZonesAndRadios(): void {
    // Advance into next zone once GO arrow is active
    const curZone = this.chapter.zones[this.zoneIdx];
    const zoneEnemiesAlive = this.enemies.some((e) => e.actor.alive && e.actor.zoneIdx === this.zoneIdx);

    if (!curZone.isBoss && !zoneEnemiesAlive) {
      if (!this.zoneGoActive) {
        this.zoneGoActive = true;
        this.audio.playGoCue();
        this.showToast({ fa: 'منطقه پاک‌سازی شد — پیشروی!', en: 'ZONE CLEARED — ADVANCE!' });
      }
      if (this.px > curZone.maxX + 26 && this.zoneIdx < this.chapter.zones.length - 1) {
        this.zoneIdx++;
        this.zoneGoActive = false;
        this.checkpointX = this.chapter.zones[this.zoneIdx].minX + 90;
        this.checkpointReached = true;
        this.armor = Math.min(this.armory.armorMax, this.armor + this.armory.armorPlateSize);
        this.showToast({ fa: 'ایستگاه بازرسی ذخیره شد', en: 'CHECKPOINT SAVED' });
        this.audio.setTension(this.zoneIdx === 2 ? 1 : this.zoneIdx === 3 ? 2 : 0);
        this.emitHudSnapshot(true);
      }
    }

    // Trigger Boss when entering Zone 4
    if (this.chapter.zones[this.zoneIdx].isBoss && !this.bossTriggered) {
      this.bossTriggered = true;
      this.audio.playBossWarning();
      this.audio.setTension(2);
      const b = this.chapter.boss;
      this.bossEntity = new BossEntity(b.type, b.spawnX, b.maxHp, b.patrolMinX, b.patrolMaxX);
      this.bossEntity.onPhaseChange = (phase) => {
        this.hitstopTimer = PHYSICS.HITSTOP_BOSS_PHASE;
        this.triggerSlowMo(300, 0.42);
        this.trauma = Math.min(1, this.trauma + 0.55);
        this.showToast({
          fa: `هشدار: فاز ${phase} تهدید زرهی`,
          en: `WARNING: PHASE ${phase}`,
        });
      };
      this.bossRig = new PhaserBoss(this, this.bossEntity, this.profile.useLighting);
      this.emitHudSnapshot(true);
    }

    // Radio triggers
    for (const r of this.chapter.radios) {
      if (this.triggeredRadios.has(r.id)) continue;
      if (r.onBoss && !this.bossTriggered) continue;
      if (r.onBossPhase && (!this.bossEntity || this.bossEntity.phase < r.onBossPhase)) continue;
      if (!r.onBoss && !r.onBossPhase && this.px < r.x) continue;
      this.triggeredRadios.add(r.id);
      this.activeRadio = {
        id: r.id,
        speaker: r.speaker,
        text: r.text,
        duration: r.duration ?? 4.5,
        remaining: r.duration ?? 4.5,
      };
      this.audio.playRadioCue();
      this.emitHudSnapshot(true);
    }

    // Walk-past Extraction after boss wreckage settles!
    if (this.extractReady && this.px >= this.chapter.levelWidth - 135) {
      this.completeChapter();
    }
  }

  private updateProps(dt: number): void {
    for (const p of this.props) {
      if (!p.alive) continue;
      p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
      p.bobPhase += dt * 3;
      const surface = this.raycastWalkableBelow(p.x, p.y);
      updateContactShadow(p.shadow, p.x, p.y, surface + 2, p.img.displayWidth * 0.9, 12);

      // Gentle beacon pulse on Intel dossiers & weapon caches
      if (p.type === 'intel' || p.type === 'weapon_cache') {
        p.img.setY(p.y + Math.sin(p.bobPhase) * 2.5);
      }

      // Pickup checks
      if (
        (p.type === 'medkit' || p.type === 'ammo' || p.type === 'intel' || p.type === 'weapon_cache') &&
        Math.abs(p.x - this.px) < 42 &&
        Math.abs(p.y - this.py) < 64
      ) {
        p.alive = false;
        p.img.setVisible(false);
        p.shadow.setVisible(false);
        this.audio.playPickup();
        if (p.type === 'medkit') {
          this.hp = Math.min(this.maxHp, this.hp + 40);
          this.armor = Math.min(this.armory.armorMax, this.armor + this.armory.armorPlateSize);
          this.emitPopup(p.x, p.y - 44, '+40 HP', '#82d49a');
        } else if (p.type === 'ammo') {
          this.ammoByWeapon[this.weapon] = Math.round(WEAPONS[this.weapon].magSize * this.armory.magMult);
          this.grenades = Math.min(this.maxGrenades, this.grenades + 2);
          this.emitPopup(p.x, p.y - 44, '+AMMO', '#f2cf82');
        } else if (p.type === 'intel' && p.dossierId) {
          this.intelInRun.add(p.dossierId);
          const already = this.save.collectedIntel.includes(p.dossierId);
          if (!already) {
            this.save.collectedIntel.push(p.dossierId);
            this.save.missionPoints += 75;
            persistSaveData(this.save);
            this.score += 250;
            this.showToast({ fa: 'سند محرمانه بازیابی شد (+75 MP)', en: 'INTEL RECOVERED (+75 MP)' });
          } else {
            this.score += 80;
            this.showToast({ fa: 'سند تکراری (+80 امتیاز)', en: 'INTEL LOGGED (+80 PTS)' });
          }
          this.emitPopup(p.x, p.y - 48, 'INTEL', '#f4ca76');
        } else if (p.type === 'weapon_cache' && p.weaponUnlock) {
          if (!this.unlockedWeapons.includes(p.weaponUnlock)) {
            this.unlockedWeapons.push(p.weaponUnlock);
            this.unlockedWeapons = WEAPON_ORDER.filter((id) => this.unlockedWeapons.includes(id));
            if (!this.save.unlockedWeapons.includes(p.weaponUnlock)) {
              this.save.unlockedWeapons.push(p.weaponUnlock);
              persistSaveData(this.save);
            }
          }
          this.weapon = p.weaponUnlock;
          this.playerRig.setWeapon(this.weapon);
          this.reloading = false;
          this.showToast({
            fa: `سلاح جدید آزاد شد: ${p.weaponUnlock.toUpperCase()}`,
            en: `WEAPON UNLOCKED: ${p.weaponUnlock.toUpperCase()}`,
          });
        }
        this.emitHudSnapshot(true);
        continue;
      }

      // Igniting fuel barrels delayed chain-reaction detonation!
      if (p.igniting) {
        p.igniteTimer -= dt;
        p.img.setTint(Math.sin(performance.now() * 0.04) > 0 ? 0xff7038 : 0xffcc66);
        this.explosions.spawnSmokePuff(p.x, p.y - 54, 1, true);
        if (p.igniteTimer <= 0) {
          this.destroyProp(p, true);
        }
      } else if (p.hitFlash > 0.05) {
        p.img.setTint(0xe8a048);
      } else if (p.hp < p.maxHp * 0.5 && (p.type === 'sandbag' || p.type === 'crate')) {
        // Progressive damaged cover visual cue below 50% HP
        p.img.setTint(0x7c7268);
        if (!p.crackGfx) {
          p.crackGfx = this.add.graphics().setDepth(DEPTHS.MID_PROPS + 1);
          p.crackGfx.lineStyle(2, 0x1a1612, 0.85);
          p.crackGfx.lineBetween(p.x - 16, p.y - 32, p.x + 2, p.y - 16);
          p.crackGfx.lineBetween(p.x + 2, p.y - 16, p.x + 18, p.y - 26);
        }
      }
    }
  }

  private destroyProp(p: PropEntity, explodeBarrel = false): void {
    if (!p.alive) return;
    p.alive = false;
    p.img.setVisible(false);
    p.shadow.setVisible(false);
    p.crackGfx?.destroy();
    if (p.type === 'barrel' || explodeBarrel) {
      this.explosions.triggerExplosion(p.x, p.y - 24, 1.15, this.camCurrentX + 420, true);
      this.trauma = Math.min(1, this.trauma + 0.65);
      this.hitstopTimer = PHYSICS.HITSTOP_HEAVY;
      this.applyRadialDamage(p.x, p.y - 24, PHYSICS.BARREL_BLAST_RADIUS, PHYSICS.BARREL_BLAST_DAMAGE, true);
    } else {
      this.explosions.spawnImpact(p.x, p.y - 22, 'dirt');
      if (p.drop) {
        // Spawn dropped supply pickup grounded cleanly
        const frame = p.drop === 'medkit' ? 'prop_medkit' : 'prop_ammo';
        const img = this.add.image(p.x, p.y, ATLAS_META.key, frame).setOrigin(0.5, 0.94).setDisplaySize(40, 34).setDepth(DEPTHS.MID_PROPS);
        const shadow = createContactShadow(this, p.x, p.y + 2, 36, 11);
        this.props.push({
          id: this.nextId++,
          type: p.drop,
          x: p.x,
          y: p.y,
          hp: 9999,
          maxHp: 9999,
          alive: true,
          igniting: false,
          igniteTimer: 0,
          img,
          shadow,
          hitFlash: 0,
          bobPhase: 0,
        });
      }
    }
  }

  private updateEnemies(dt: number): void {
    const viewW = this.cameras.main.worldView.width || 960;
    const activeZone = this.chapter.zones[this.zoneIdx];
    const covers = this.props.filter((p) => p.alive && p.type === 'sandbag').map((p) => ({ x: p.x, w: 72 }));
    const grenPos = this.grenadeList.filter((g) => g.fromPlayer).map((g) => ({ x: g.x, y: g.y }));

    for (const er of this.enemies) {
      const e = er.actor;
      if (!e.alive) continue;
      if (e.zoneIdx > this.zoneIdx && e.x > activeZone.maxX + 180) {
        er.rig.setVisible(false);
        er.shadow.setVisible(false);
        er.laserGfx?.clear();
        continue;
      }
      er.rig.setVisible(true);
      er.shadow.setVisible(true);

      stepEnemyAI(e, {
        dt,
        playerX: this.px,
        playerY: this.py,
        camX: this.camCurrentX,
        viewW,
        zoneMinX: this.chapter.zones[e.zoneIdx].minX,
        zoneMaxX: this.chapter.zones[e.zoneIdx].maxX,
        levelWidth: this.chapter.levelWidth,
        platforms: this.chapter.platforms,
        coverPositions: covers,
        playerGrenades: grenPos,
        onFire: (actor) => this.enemyFire(er, actor),
      });

      const sockets = er.rig.update(
        e.x,
        e.y,
        {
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
        },
        dt,
      );

      // Grounded shadow raycast straight downward
      const sY = this.raycastWalkableBelow(e.x, e.y);
      updateContactShadow(er.shadow, e.x, e.y, sY + 2, e.type === 'heavy' ? 62 : 52, 14);

      // Exactly ONE crisp red targeting laser for rocket troopers!
      if (er.laserGfx) {
        er.laserGfx.clear();
        if (e.telegraphBlend > 0.15) {
          er.laserGfx.lineStyle(1.6, 0xe84030, Math.min(0.88, e.telegraphBlend));
          er.laserGfx.lineBetween(
            sockets.muzzle.x,
            sockets.muzzle.y,
            sockets.muzzle.x + Math.cos(e.aimAngle) * 580,
            sockets.muzzle.y + Math.sin(e.aimAngle) * 580,
          );
        }
      }
    }
  }

  private enemyFire(er: EnemyRuntime, e: EnemyActor): void {
    const sockets = er.rig.getLastDebug();
    const dx = e.x - (this.camCurrentX + 440);
    const sp = { pan: Math.max(-0.9, Math.min(0.9, dx / 520)), distance: Math.abs(dx) };
    if (e.type === 'grenadier' && e.grenadeCue) {
      this.spawnGrenade(
        sockets.shoulder.x,
        sockets.shoulder.y,
        (e.grenadeCue.targetX - e.x) * 1.15,
        -420,
        false,
        24,
        120,
      );
      return;
    }
    if (e.type === 'rocket') {
      this.explosions.spawnMuzzleFlash(sockets.muzzle.x, sockets.muzzle.y, e.aimAngle, true);
      this.audio.playShot('rocket', sp);
      this.spawnBullet(sockets.muzzle.x, sockets.muzzle.y, e.aimAngle, 340, 28, false, 110, true);
      return;
    }
    this.explosions.spawnMuzzleFlash(sockets.muzzle.x, sockets.muzzle.y, e.aimAngle, false);
    this.audio.playShot('enemy', sp);
    this.spawnBullet(
      sockets.muzzle.x,
      sockets.muzzle.y,
      e.aimAngle + (Math.random() - 0.5) * 0.08,
      e.type === 'heavy' ? 680 : 620,
      e.type === 'elite' ? 14 : e.type === 'heavy' ? 11 : 9,
      false,
      0,
      false,
    );
  }

  private updateBoss(dt: number): void {
    if (!this.bossEntity || !this.bossRig) return;
    const actions = this.bossEntity.update(dt, this.px, this.py);
    this.bossRig.sync(dt);

    for (const action of actions) {
      if (action.fireBullet) {
        const fb = action.fireBullet;
        const dx = fb.x - (this.camCurrentX + 440);
        this.audio.playShot(fb.heavy ? 'cannon' : 'enemy', { pan: Math.max(-0.9, Math.min(0.9, dx / 520)), distance: Math.abs(dx) });
        this.spawnBullet(fb.x, fb.y, Math.atan2(fb.vy, fb.vx), Math.hypot(fb.vx, fb.vy), fb.damage, false, fb.heavy ? 58 : 0, false, fb.heavy);
      }
      if (action.fireMortar) {
        const fm = action.fireMortar;
        this.spawnGrenade(fm.x, fm.y, fm.vx, fm.vy, false, fm.damage, fm.radius);
      }
      if (action.fireRocket) {
        const fr = action.fireRocket;
        this.spawnBullet(fr.x, fr.y, Math.atan2(fr.vy, fr.vx), Math.hypot(fr.vx, fr.vy), fr.damage, false, 95, true);
      }
      if (action.spawnSmoke) this.explosions.spawnSmokePuff(action.spawnSmoke.x, action.spawnSmoke.y, action.spawnSmoke.count, action.spawnSmoke.fire);
      if (action.spawnSteam) this.explosions.spawnSmokePuff(action.spawnSteam.x, action.spawnSteam.y, 1, false);
      if (action.spawnRotorWash) this.explosions.spawnSmokePuff(action.spawnRotorWash.x, PHYSICS.GROUND_Y - 4, 2, false);
      if (action.stepThud) this.trauma = Math.min(1, this.trauma + action.stepThud.amount * 0.08);
      if (action.explosion) {
        this.explosions.triggerExplosion(action.explosion.x, action.explosion.y, action.explosion.radius / 110, this.camCurrentX + 440, true);
        this.trauma = Math.min(1, this.trauma + action.explosion.shake * 0.045);
      }
      if (action.deathImpact) {
        this.explosions.triggerExplosion(action.deathImpact.x, action.deathImpact.y, 1.5, this.camCurrentX + 440, true);
        this.triggerSlowMo(380, 0.35);
      }
    }

    if (this.bossEntity.wreckage && !this.extractReady) {
      this.extractReady = true;
      this.audio.setTension(0);
      this.audio.playGoCue();
      this.score += 1200;
      this.showToast({ fa: 'هدف زرهی نابود شد — به سمت خروج پیش برو!', en: 'TARGET DESTROYED — MOVE TO EXTRACT!' });
      this.emitHudSnapshot(true);
    }
  }

  private spawnBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    fromPlayer: boolean,
    splashRadius: number,
    isRocket: boolean,
    heavy = false,
  ): void {
    const img = this.add.image(x, y, ATLAS_META.key, isRocket ? 'fx_muzzle_flash' : 'fx_tracer');
    img.setRotation(angle).setDepth(DEPTHS.PROJECTILES);
    if (isRocket) {
      img.setDisplaySize(34, 14).setTint(0xf5a84b);
    } else if (fromPlayer) {
      img.setDisplaySize(heavy ? 38 : 30, heavy ? 6 : 4).setTint(0xffdfa0).setBlendMode(Phaser.BlendModes.ADD);
    } else {
      img.setDisplaySize(heavy ? 36 : 24, heavy ? 7 : 4.5).setTint(0xf07842).setBlendMode(Phaser.BlendModes.ADD);
    }
    this.bullets.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage,
      fromPlayer,
      isRocket,
      heavy,
      splashRadius,
      life: 2.2,
      img,
      smokeAccum: 0,
    });
  }

  private updateBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.prevX = b.x;
      b.prevY = b.y;
      if (b.isRocket) {
        // Rocket accelerates slightly with dense smoke puffs!
        b.vx *= Math.pow(2.4, dt);
        b.vy *= Math.pow(2.4, dt);
        b.smokeAccum += dt;
        if (b.smokeAccum > 0.035) {
          b.smokeAccum = 0;
          this.explosions.spawnSmokePuff(b.x, b.y, 1, false);
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      b.img.setPosition(b.x, b.y);

      let hit = false;

      // Ground collision
      if (b.y >= PHYSICS.GROUND_Y) {
        this.onBulletImpact(b, b.x, PHYSICS.GROUND_Y, 'dirt');
        hit = true;
      }

      // Destructible props & cover blocking
      if (!hit) {
        for (const p of this.props) {
          if (!p.alive || p.type === 'medkit' || p.type === 'ammo' || p.type === 'intel' || p.type === 'weapon_cache') continue;
          const halfW = p.type === 'sandbag' ? 42 : p.type === 'crate' ? 30 : 19;
          const h = p.type === 'sandbag' ? 38 : p.type === 'crate' ? 44 : 62;
          if (b.x >= p.x - halfW && b.x <= p.x + halfW && b.y >= p.y - h && b.y <= p.y) {
            if (!b.fromPlayer && p.type === 'sandbag' && this.pInCover && Math.abs(p.x - this.px) < 58 && this.pPeekLift < 0.4) {
              // Sandbag blocks incoming enemy fire cleanly!
              p.hp -= b.damage * 0.45;
              p.hitFlash = 1;
              this.onBulletImpact(b, b.x, b.y, 'dirt');
              if (p.hp <= 0) this.destroyProp(p);
              hit = true;
              break;
            }
            if (b.fromPlayer && p.type === 'sandbag') continue; // Player shoots cleanly past own cover
            p.hp -= b.damage;
            p.hitFlash = 1;
            this.onBulletImpact(b, b.x, b.y, p.type === 'barrel' ? 'metal' : 'dirt');
            if (p.hp <= 0) {
              if (p.type === 'barrel') {
                p.igniting = true;
                p.igniteTimer = PHYSICS.BARREL_IGNITE_DELAY;
              } else {
                this.destroyProp(p);
              }
            }
            hit = true;
            break;
          }
        }
      }

      // Swept player bullet vs Enemies + Bosses
      if (!hit && b.fromPlayer) {
        for (const er of this.enemies) {
          const e = er.actor;
          if (!e.alive) continue;
          const ex0 = e.x - e.w * 0.5;
          const ey0 = e.y - e.h;
          if (b.x >= ex0 && b.x <= ex0 + e.w && b.y >= ey0 && b.y <= e.y) {
            const isHeadshot = b.y <= ey0 + e.h * 0.27;
            const dmg = Math.round(isHeadshot ? b.damage * 1.65 : b.damage);
            this.shotsHit++;
            this.damageEnemy(er, dmg, b.x, b.y, b.isRocket ? 'explosive' : isHeadshot ? 'headshot' : e.type === 'heavy' ? 'heavy_armor' : 'ballistic', isHeadshot);
            this.onBulletImpact(b, b.x, b.y, e.type === 'heavy' ? 'metal' : 'flesh');
            hit = true;
            break;
          }
        }
        if (!hit && this.bossEntity && !this.bossEntity.dying && !this.bossEntity.wreckage) {
          for (const box of this.bossEntity.getHitboxes()) {
            if (b.x >= box.x && b.x <= box.x + box.w && b.y >= box.y && b.y <= box.y + box.h) {
              const res = this.bossEntity.takeDamage(b.damage, b.x, b.y);
              this.shotsHit++;
              this.game.events.emit('ash:hit-marker', res.deadNow);
              this.emitPopup(
                b.x,
                b.y - 14,
                res.crit ? 'CRIT!' : res.armored ? 'ARMOR' : `${Math.round(b.damage)}`,
                res.crit ? '#f5b048' : res.armored ? '#9ea6b2' : '#e8e0d0',
              );
              this.onBulletImpact(b, b.x, b.y, 'metal');
              if (res.deadNow) {
                this.hitstopTimer = PHYSICS.HITSTOP_BOSS_DEATH;
                this.triggerSlowMo(420, 0.35);
                this.audio.playKillTick(true);
              }
              hit = true;
              break;
            }
          }
        }
      } else if (!hit && !b.fromPlayer) {
        // Enemy bullet vs Player (hitbox respects crouch!)
        const pH = this.pCrouch ? PHYSICS.PLAYER_CROUCH_HEIGHT : PHYSICS.PLAYER_HEIGHT;
        if (
          this.pInvuln <= 0 &&
          Math.abs(b.x - this.px) <= PHYSICS.PLAYER_WIDTH * 0.5 &&
          b.y >= this.py - pH &&
          b.y <= this.py
        ) {
          this.damagePlayer(b.damage, b.x);
          this.onBulletImpact(b, b.x, b.y, 'flesh');
          hit = true;
        }
      }

      if (hit || b.life <= 0) {
        b.img.destroy();
        this.bullets.splice(i, 1);
      }
    }
  }

  private onBulletImpact(b: BulletEntity, x: number, y: number, material: 'metal' | 'dirt' | 'flesh'): void {
    const dx = x - (this.camCurrentX + 440);
    const sp = { pan: Math.max(-0.9, Math.min(0.9, dx / 520)), distance: Math.abs(dx) };
    if (b.isRocket || b.splashRadius > 0) {
      this.explosions.triggerExplosion(x, y, b.isRocket ? 1.15 : 0.65, this.camCurrentX + 440, Boolean(b.isRocket));
      this.trauma = Math.min(1, this.trauma + (b.isRocket ? 0.58 : 0.25));
      if (b.isRocket) {
        this.hitstopTimer = PHYSICS.HITSTOP_HEAVY;
        this.applyRadialDamage(x, y, b.splashRadius, b.damage, b.fromPlayer);
      }
    } else {
      this.explosions.spawnImpact(x, y, material);
      this.audio.playImpact(material, sp);
    }
  }

  private damageEnemy(
    er: EnemyRuntime,
    amount: number,
    hitX: number,
    hitY: number,
    variant: DeathVariant,
    headshot = false,
  ): void {
    const e = er.actor;
    e.hp -= amount;
    e.hitFlash = 1.0;
    e.flinchAngle = -e.facing * 0.22;
    this.emitPopup(hitX, hitY - 12, headshot ? `HS ${amount}` : `${amount}`, headshot ? '#ff8b4a' : '#e8e0d0');

    if (e.hp <= 0) {
      e.alive = false;
      this.enemiesKilled++;
      const pts = e.type === 'heavy' ? 280 : e.type === 'elite' ? 240 : 120;
      this.score += headshot ? Math.round(pts * 1.4) : pts;
      this.game.events.emit('ash:hit-marker', true);
      this.audio.playKillTick(headshot);
      const rigDef = ENEMY_RIGS[e.type];
      this.explosions.spawnEnemyDeath(
        variant,
        e.x,
        e.y,
        e.facing,
        rigDef.parts.head,
        rigDef.parts.torso,
        rigDef.weaponKey,
      );
      er.rig.destroy();
      er.shadow.destroy();
      er.laserGfx?.destroy();
      this.emitHudSnapshot(true);
    } else {
      this.game.events.emit('ash:hit-marker', false);
    }
  }

  private damagePlayer(amount: number, sourceX: number): void {
    if (this.pInvuln > 0) return;
    this.pInvuln = 0.28;
    this.pHitFlash = 1.0;
    this.pFlinch = sourceX > this.px ? -0.25 : 0.25;
    this.armorDelay = 3.2;
    this.trauma = Math.min(1, this.trauma + 0.34);
    const dmgAng = sourceX >= this.px ? 0 : Math.PI;
    this.game.events.emit('ash:damage-arc', dmgAng);

    let rem = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, rem);
      this.armor -= absorbed;
      rem -= absorbed;
    }
    this.hp = Math.max(0, this.hp - rem);
    this.emitHudSnapshot(true);

    if (this.hp <= 0) {
      this.deathsInRun++;
      this.lives--;
      if (this.lives > 0) {
        this.respawnAtCheckpoint();
        this.showToast({ fa: 'بازگشت به ایستگاه بازرسی', en: 'DEPLOYING FROM CHECKPOINT' });
      } else {
        this.mode = 'gameover';
        this.flushAllInputs();
        this.resetAllClocks();
        this.emitHudSnapshot(true);
      }
    }
  }

  private spawnGrenade(x: number, y: number, vx: number, vy: number, fromPlayer: boolean, damage: number, radius: number): void {
    const img = this.add.image(x, y, ATLAS_META.key, 'prop_grenade').setDisplaySize(16, 22).setDepth(DEPTHS.PROJECTILES);
    const shadow = createContactShadow(this, x, PHYSICS.GROUND_Y + 2, 16, 6);
    this.grenadeList.push({
      x,
      y,
      vx,
      vy,
      rot: 0,
      vrot: fromPlayer ? 9 : -8,
      fuse: fromPlayer ? PHYSICS.GRENADE_FUSE : 1.7,
      beepTimer: 0.4,
      fromPlayer,
      damage,
      radius,
      img,
      shadow,
    });
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenadeList.length - 1; i >= 0; i--) {
      const g = this.grenadeList[i];
      g.fuse -= dt;
      g.beepTimer -= dt;
      g.vy += PHYSICS.GRENADE_GRAVITY * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += g.vrot * dt;

      if (g.y >= PHYSICS.GROUND_Y - 8) {
        g.y = PHYSICS.GROUND_Y - 8;
        if (Math.abs(g.vy) > 65) {
          g.vy = -g.vy * PHYSICS.GRENADE_RESTITUTION;
          g.vx *= PHYSICS.GRENADE_FRICTION;
          g.vrot *= 0.65;
          const dx = g.x - (this.camCurrentX + 440);
          this.audio.playGrenadeBounce({ pan: Math.max(-0.9, Math.min(0.9, dx / 520)), distance: Math.abs(dx) });
        } else {
          g.vy = 0;
          g.vx *= 0.85;
        }
      }
      if (g.beepTimer <= 0 && g.fuse < 1.1) {
        g.beepTimer = g.fuse < 0.45 ? 0.14 : 0.28;
        g.img.setTint(0xff5533);
        const dx = g.x - (this.camCurrentX + 440);
        this.audio.playGrenadeBeep({ pan: Math.max(-0.9, Math.min(0.9, dx / 520)), distance: Math.abs(dx) });
      }
      g.img.setPosition(g.x, g.y).setRotation(g.rot);
      updateContactShadow(g.shadow, g.x, g.y + 8, PHYSICS.GROUND_Y + 2, 18, 6);

      if (g.fuse <= 0) {
        this.explosions.triggerExplosion(g.x, g.y, 1.15, this.camCurrentX + 440, true);
        this.trauma = Math.min(1, this.trauma + 0.56);
        this.hitstopTimer = PHYSICS.HITSTOP_HEAVY;
        this.applyRadialDamage(g.x, g.y, g.radius, g.damage, g.fromPlayer);
        g.img.destroy();
        g.shadow.destroy();
        this.grenadeList.splice(i, 1);
      }
    }
  }

  private applyRadialDamage(cx: number, cy: number, radius: number, maxDmg: number, hurtBossAndEnemies: boolean): void {
    for (const er of this.enemies) {
      const e = er.actor;
      if (!e.alive) continue;
      const d = Math.hypot(e.x - cx, e.y - 45 - cy);
      if (d <= radius) {
        const dmg = Math.round(maxDmg * (1 - (d / radius) * 0.55));
        this.damageEnemy(er, dmg, e.x, e.y - 48, 'explosive', false);
      }
    }
    if (hurtBossAndEnemies && this.bossEntity && !this.bossEntity.dying && !this.bossEntity.wreckage) {
      const hb = this.bossEntity.getHullBounds();
      const bx = hb.x + hb.w * 0.5;
      const by = hb.y + hb.h * 0.5;
      const d = Math.hypot(bx - cx, by - cy);
      if (d <= radius + hb.w * 0.42) {
        const res = this.bossEntity.takeDamage(maxDmg, cx, cy);
        this.game.events.emit('ash:hit-marker', res.deadNow);
        if (res.deadNow) {
          this.hitstopTimer = PHYSICS.HITSTOP_BOSS_DEATH;
          this.triggerSlowMo(420, 0.35);
        }
      }
    }
    // Chain-detonate barrels inside blast radius
    for (const p of this.props) {
      if (p.alive && p.type === 'barrel' && !p.igniting && Math.hypot(p.x - cx, p.y - cy) <= radius) {
        p.igniting = true;
        p.igniteTimer = 0.22;
      }
    }
    // Partial self-damage check for player
    if (!hurtBossAndEnemies || Math.hypot(this.px - cx, this.py - 45 - cy) <= radius * 0.65) {
      const d = Math.hypot(this.px - cx, this.py - 45 - cy);
      if (d <= radius) {
        const dmg = Math.round((hurtBossAndEnemies ? maxDmg * 0.16 : maxDmg * 0.42) * (1 - (d / radius) * 0.6));
        if (dmg > 0) this.damagePlayer(dmg, cx);
      }
    }
  }

  private completeChapter(): void {
    const saveId = chapterNumberToSaveId(this.chapter.id);
    const prev = this.save.chapters[saveId];
    const stars = 1 + (this.deathsInRun === 0 ? 1 : 0) + (this.intelInRun.size >= 2 ? 1 : 0);
    const mpEarned = 140 + this.enemiesKilled * 8 + this.chapter.id * 45 + (stars === 3 ? 60 : 0);
    this.lastEarnedMp = mpEarned;
    this.lastEarnedStars = stars;
    this.save.missionPoints += mpEarned;
    this.save.chapters[saveId] = {
      completed: true,
      bestScore: Math.max(prev.bestScore, this.score),
      stars: Math.max(prev.stars, stars),
      briefingSeen: true,
    };
    if (this.chapter.id === 1 && !this.save.unlockedWeapons.includes('shotgun')) {
      this.save.unlockedWeapons.push('shotgun');
    }
    if (this.chapter.id === 2 && !this.save.unlockedWeapons.includes('hmg')) {
      this.save.unlockedWeapons.push('hmg');
    }
    if (this.chapter.id === 2 && !this.save.unlockedWeapons.includes('rpg')) {
      this.save.unlockedWeapons.push('rpg');
    }
    persistSaveData(this.save);
    this.mode = this.chapter.id === 4 ? 'debrief' : 'debrief';
    this.flushAllInputs();
    this.resetAllClocks();
    this.audio.setTension(0);
    this.emitHudSnapshot(true);
  }

  private updateCamera(dt: number): void {
    const cam = this.cameras.main;
    const isBoss = this.chapter.zones[this.zoneIdx]?.isBoss && !this.extractReady;
    const targetZoom = isBoss ? 0.85 : 1.0;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dt * 3.0);
    this.updateCameraScale();

    const viewW = this.scale.width / Math.max(0.01, cam.zoom);
    const leftShift = (this.scale.width - viewW) * 0.5;
    // Keep Arash safely inside [28% .. 70%] viewport width — NEVER trapped beneath Left Move Joystick or Jump button (BUG-019)!
    const targetFrac = isBoss ? 0.34 : 0.30;
    let desiredWorldLeft = this.px - viewW * targetFrac + this.pFacing * (isBoss ? 18 : 30);
    const activeZone = this.chapter.zones[this.zoneIdx];
    const minWorldLeft = isBoss
      ? Math.min(activeZone.minX - 60, this.px - viewW * 0.28)
      : Math.min(-240, this.px - viewW * 0.30);
    const maxWorldLeft = Math.max(minWorldLeft, this.chapter.levelWidth - viewW + 140);
    desiredWorldLeft = Math.max(minWorldLeft, Math.min(maxWorldLeft, desiredWorldLeft));
    const desiredX = desiredWorldLeft - leftShift;

    this.camCurrentX += (desiredX - this.camCurrentX) * Math.min(1, dt * PHYSICS.CAMERA_SMOOTH_X);
    // Trauma damped spring shake
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shakeMag = this.trauma * this.trauma * 12;
    const sx = (Math.random() - 0.5) * 2 * shakeMag;
    const sy = (Math.random() - 0.5) * 2 * shakeMag * 0.7;

    const vertOffset = (PHYSICS.VIRTUAL_HEIGHT - this.scale.height / Math.max(0.01, cam.zoom)) * 0.5;
    cam.setScroll(this.camCurrentX + sx, -vertOffset + sy);
  }

  private raycastWalkableBelow(x: number, y: number): number {
    for (const p of this.chapter.platforms) {
      if (x >= p.x && x <= p.x + p.w && y <= p.y + 8) {
        return p.y;
      }
    }
    return PHYSICS.GROUND_Y;
  }

  private findAimAssistAngle(x: number, y: number, rawAngle: number): number | null {
    let bestAngle: number | null = null;
    let bestDiff = PHYSICS.AIM_ASSIST_CONE_RAD;
    for (const er of this.enemies) {
      const e = er.actor;
      if (!e.alive) continue;
      const d = Math.hypot(e.x - x, e.y - 54 - y);
      if (d > PHYSICS.AIM_ASSIST_RANGE) continue;
      const ang = Math.atan2(e.y - 54 - y, e.x - x);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(ang - rawAngle));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestAngle = ang;
      }
    }
    return bestAngle;
  }

  private hasEnemyInSightCone(): boolean {
    for (const er of this.enemies) {
      const e = er.actor;
      if (!e.alive) continue;
      const d = Math.hypot(e.x - this.px, e.y - 50 - (this.py - 60));
      if (d < 560) {
        const ang = Math.atan2(e.y - 50 - (this.py - 60), e.x - this.px);
        if (Math.abs(Phaser.Math.Angle.Wrap(ang - this.pAimAngle)) < 0.28) return true;
      }
    }
    if (this.bossEntity && !this.bossEntity.dying && !this.bossEntity.wreckage) {
      return Math.abs(this.bossEntity.x - this.px) < 760;
    }
    return false;
  }

  private getCurrentSurface(): SurfaceMaterial {
    for (const p of this.chapter.platforms) {
      if (this.px >= p.x && this.px <= p.x + p.w && Math.abs(this.py - p.y) < 10) return 'steel';
    }
    return this.chapter.surface;
  }

  private showToast(text: { fa: string; en: string }): void {
    this.toast = { text, alpha: 1.8 };
  }

  private emitPopup(worldX: number, worldY: number, label: string, color: string): void {
    const cam = this.cameras.main;
    const sx = (worldX - cam.worldView.x) * cam.zoom;
    const sy = (worldY - cam.worldView.y) * cam.zoom;
    this.game.events.emit('ash:world-popup', sx, sy, label, color);
  }

  private emitWorldHudPacket(): void {
    const cam = this.cameras.main;
    const wv = cam.worldView;
    const threatLeft = this.enemies.some((e) => e.actor.alive && e.actor.x < wv.x - 10);
    const threatRight = this.enemies.some((e) => e.actor.alive && e.actor.zoneIdx === this.zoneIdx && e.actor.x > wv.right + 10);
    let bossWeakScreenPos: { x: number; y: number } | null = null;
    if (this.bossEntity && !this.bossEntity.dying && !this.bossEntity.wreckage) {
      const weak = this.bossEntity.getHitboxes().find((b) => b.weakPoint);
      if (weak) {
        bossWeakScreenPos = {
          x: (weak.x + weak.w * 0.5 - wv.x) * cam.zoom,
          y: (weak.y + weak.h * 0.5 - wv.y) * cam.zoom,
        };
      }
    }
    const wDef = WEAPONS[this.weapon];
    const rDur = wDef.reloadTime * this.armory.reloadMult;
    const pkt: HudOverlayPacket = {
      mode: this.mode,
      lang: this.save.settings.lang,
      zoneGoActive: this.zoneGoActive && !this.extractReady,
      extractReady: this.extractReady,
      reloading: this.reloading,
      reloadProgress: this.reloading ? Math.max(0, Math.min(1, 1 - this.reloadTimer / rDur)) : 0,
      crosshairSpread: (this.pCrouch ? 5 : 8) + this.crosshairBloom,
      showCrosshair: this.mode === 'playing' && !this.touchInput.aimActive && this.mouseMovedRecently,
      pointerX: this.mousePointerX,
      pointerY: this.mousePointerY,
      crouching: this.pCrouch,
      threatLeft,
      threatRight,
      bossWeakScreenPos,
    };
    this.game.events.emit('ash:hud-packet', pkt);
  }

  private emitHudSnapshot(force: boolean): void {
    void force;
    const wDef = WEAPONS[this.weapon];
    const maxMag = Math.round(wDef.magSize * this.armory.magMult);
    const rDur = wDef.reloadTime * this.armory.reloadMult;
    const snap: HudSnapshot = {
      mode: this.mode,
      chapterId: this.chapter.id,
      chapterCode: this.chapter.code,
      chapterTitle: this.chapter.title,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      damageTrailHp: Math.round(this.trailHp),
      armor: Math.round(this.armor),
      armorMax: this.armory.armorMax,
      armorPlateSize: this.armory.armorPlateSize,
      lives: this.lives,
      deathsInRun: this.deathsInRun,
      score: this.score,
      weapon: this.weapon,
      unlockedWeapons: this.unlockedWeapons,
      ammo: this.ammoByWeapon[this.weapon],
      maxAmmo: maxMag,
      reloading: this.reloading,
      reloadProgress: this.reloading ? Math.max(0, Math.min(1, 1 - this.reloadTimer / rDur)) : 0,
      grenades: this.grenades,
      maxGrenades: this.maxGrenades,
      intelFound: this.intelInRun.size,
      intelTotal: 3,
      enemiesKilled: this.enemiesKilled,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      elapsedSec: Math.round(this.elapsedSec),
      crouching: this.pCrouch,
      inCover: this.pInCover,
      crosshairSpread: this.crosshairBloom,
      zoneIndex: this.zoneIdx + 1,
      zoneTotal: 4,
      zoneGoActive: this.zoneGoActive && !this.extractReady,
      extractReady: this.extractReady,
      bossWreckageActive: Boolean(this.bossEntity?.wreckage),
      toast: this.toast ? { text: this.toast.text, alpha: Math.min(1, this.toast.alpha) } : null,
      radio: this.activeRadio,
      boss: this.bossEntity
        ? {
            type: this.bossEntity.type,
            name: this.chapter.boss.name,
            subtitle: this.chapter.boss.subtitle,
            hp: Math.round(this.bossEntity.hp),
            maxHp: this.bossEntity.maxHp,
            phase: this.bossEntity.phase,
            trailHp: Math.round(this.bossEntity.trailHp),
            coreOpen: this.bossEntity.isCoreOpen(),
          }
        : null,
      checkpointReached: this.checkpointReached,
      lastEarnedMp: this.lastEarnedMp,
      lastEarnedStars: this.lastEarnedStars,
    };
    this.game.registry.set('hudSnapshot', snap);
    this.game.events.emit('ash:hud-snapshot', snap);
  }

  private buildAuditTelemetry() {
    const cam = this.cameras.main;
    const wv = cam.worldView;
    const playerScreenXFrac = (this.px - wv.x) / Math.max(1, wv.width);
    const playerHeightFrac = (PHYSICS.PLAYER_HEIGHT * cam.zoom) / Math.max(1, this.scale.height);
    const bodyText = document.body.innerText || '';
    const aiMatches = bodyText.match(/ساخته‌شده با هوش مصنوعی|هوش مصنوعی|made with ai|built with ai|ai-generated/gi);
    let bossClipsPlatform = false;
    if (this.bossEntity && !this.bossEntity.wreckage) {
      const hb = this.bossEntity.getHullBounds();
      for (const plat of this.chapter.platforms) {
        if (hb.x < plat.x + plat.w && hb.x + hb.w > plat.x && hb.y < plat.y + 18 && hb.y + hb.h > plat.y) {
          bossClipsPlatform = true;
        }
      }
    }
    return {
      engine: `Phaser ${Phaser.VERSION}`,
      renderer: this.renderer.type === Phaser.WEBGL ? 'WEBGL' : 'CANVAS',
      maxTextureSize: this.game.registry.get('maxTextureSize'),
      fps: Math.round(this.game.loop.actualFps),
      mode: this.mode,
      chapterId: this.chapter.id,
      zone: this.zoneIdx + 1,
      midLaneY: PHYSICS.GROUND_Y,
      roadTopY: ROAD_METRICS.roadTopY,
      roadBottomY: ROAD_METRICS.roadTopY + ROAD_METRICS.roadHeight,
      player: { x: Math.round(this.px), y: Math.round(this.py), facing: this.pFacing, weapon: this.weapon, hp: this.hp, armor: Math.round(this.armor) },
      playerScreenXFrac: Number(playerScreenXFrac.toFixed(3)),
      playerHeightFrac: Number(playerHeightFrac.toFixed(3)),
      enemiesAlive: this.enemies.filter((e) => e.actor.alive).length,
      bossClipsPlatform,
      bossActive: Boolean(this.bossEntity && !this.bossEntity.wreckage),
      decals: this.road.getDecalCount(),
      droppedProps: this.explosions.getStats().droppedProps,
      clocks: { time: this.time.timeScale, tweens: this.tweens.timeScale, anims: this.anims.globalTimeScale, physics: this.physics?.world?.timeScale ?? 1 },
      dustMode: this.bg.getDustMode(),
      world3d: this.bg.getWorld3dStatus(),
      smartAutoFireDefault: this.save.settings.smartAutoFire,
      quality: this.save.settings.quality,
      fpsCap: this.save.settings.fpsCap,
      aiMentionsInDom: aiMatches ? aiMatches.length : 0,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      buildVersion: typeof __BUILD_VERSION__ !== 'undefined' ? __BUILD_VERSION__ : 'dev',
    };
  }
}

declare const __BUILD_VERSION__: string | undefined;
