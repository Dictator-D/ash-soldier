import { PHYSICS } from '../config/physicsConfig';

export interface CameraConfig {
  levelWidth: number;
  zoneMinX: number;
  zoneMaxX: number;
  bossArenaX: number;
  bossActive: boolean;
  playerX: number;
  playerY: number;
  playerFacing: 1 | -1;
  aimAngle: number;
  aimActive: boolean;
}

export class CameraSystem {
  public x = 0;
  public y = 0;
  public zoom = 1.0; // smooth boss arena zoom-out (1.0 -> 0.78 for scaled-up combatants!)
  public viewW = 960;
  public viewH = PHYSICS.VIRTUAL_HEIGHT;
  public shakeMag = 0;
  public shakeX = 0;
  public shakeY = 0;
  public shakeRot = 0;
  public vertThud = 0;

  public setViewport(cssW: number, cssH: number): void {
    this.viewH = PHYSICS.VIRTUAL_HEIGHT;
    this.viewW = (cssW / Math.max(1, cssH)) * this.viewH;
  }

  public getEffectiveViewW(): number {
    return this.viewW / this.zoom;
  }

  public getEffectiveViewH(): number {
    return this.viewH / this.zoom;
  }

  public addTrauma(amount: number): void {
    this.shakeMag = Math.min(22, Math.max(this.shakeMag, amount));
  }

  public addVerticalThud(amount: number): void {
    this.vertThud = Math.min(12, Math.max(this.vertThud, amount));
  }

  private computeBossZoom(): number {
    // Slightly wider zoom-out so +24% scaled Arash, full boss chassis/turret/wreckage & flanking decks stay clear of twin sticks
    return 0.78;
  }

  private enforceSafePlayerBounds(
    tx: number,
    effW: number,
    playerX: number,
    minAnchor: number,
    maxCam: number,
  ): number {
    const maxTxForLeftSafe = playerX - effW * 0.27;
    const minTxForRightSafe = playerX - effW * 0.68;
    let clamped = Math.max(minAnchor, Math.min(maxCam, tx));
    if (clamped > maxTxForLeftSafe) clamped = maxTxForLeftSafe;
    if (clamped < minTxForRightSafe) clamped = minTxForRightSafe;
    const hardMax = Math.max(0, maxCam);
    return Math.max(0, Math.min(hardMax, clamped));
  }

  public snapTo(cfg: CameraConfig): void {
    this.zoom = cfg.bossActive ? this.computeBossZoom() : 1.0;
    const effW = this.getEffectiveViewW();
    const minAnchor = cfg.bossActive ? Math.max(0, cfg.bossArenaX - 240) : Math.max(0, cfg.zoneMinX);
    const maxCam = Math.max(0, cfg.levelWidth - effW);
    const desiredPlayerFrac = cfg.bossActive ? 0.30 : 0.37;
    const tx = this.enforceSafePlayerBounds(cfg.playerX - effW * desiredPlayerFrac, effW, cfg.playerX, minAnchor, maxCam);
    this.x = tx;
    const effH = this.getEffectiveViewH();
    this.y = cfg.bossActive ? Math.min(0, PHYSICS.GROUND_Y - effH * 0.855) : 0;
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeRot = 0;
    this.vertThud = 0;
  }

  public update(dt: number, cfg: CameraConfig): void {
    const targetZoom = cfg.bossActive ? this.computeBossZoom() : 1.0;
    this.zoom += (targetZoom - this.zoom) * Math.min(1, dt * 3.2);

    const effW = this.getEffectiveViewW();
    const lookX = cfg.aimActive
      ? Math.cos(cfg.aimAngle) * (cfg.bossActive ? 56 : PHYSICS.CAMERA_LOOKAHEAD_X)
      : cfg.playerFacing * (cfg.bossActive ? 42 : 76);

    const anchorFrac = cfg.bossActive ? 0.30 : 0.38;
    const arenaFrameX = cfg.bossActive ? cfg.bossArenaX - 60 : 0;
    const rawTarget = cfg.bossActive
      ? Math.min(cfg.playerX - effW * 0.28, arenaFrameX)
      : cfg.playerX + lookX - effW * anchorFrac;

    const minAnchor = cfg.bossActive ? Math.max(0, cfg.bossArenaX - 240) : Math.max(0, cfg.zoneMinX);
    const maxCam = Math.max(0, Math.min(cfg.levelWidth - effW, cfg.zoneMaxX - effW + (cfg.bossActive ? 160 : 120)));
    const targetX = this.enforceSafePlayerBounds(rawTarget, effW, cfg.playerX, minAnchor, Math.max(minAnchor, maxCam));

    this.x += (targetX - this.x) * Math.min(1, dt * PHYSICS.CAMERA_SMOOTH_X);

    const effH = this.getEffectiveViewH();
    const relY = cfg.playerY - (PHYSICS.GROUND_Y - 120);
    const baseYOffset = cfg.bossActive ? PHYSICS.GROUND_Y - effH * 0.855 : 0;
    const deadzoneY =
      Math.abs(relY) > PHYSICS.CAMERA_DEADZONE_Y
        ? (relY - Math.sign(relY) * PHYSICS.CAMERA_DEADZONE_Y) * 0.14
        : 0;
    const targetY = Math.min(0, baseYOffset) + deadzoneY;
    this.y += (targetY - this.y) * Math.min(1, dt * PHYSICS.CAMERA_SMOOTH_Y);

    if (this.shakeMag > 0.08) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeRot = ((Math.random() - 0.5) * this.shakeMag) / 680;
      this.shakeMag *= Math.pow(0.004, dt);
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeRot = 0;
    }

    if (this.vertThud > 0.05) {
      this.shakeY += this.vertThud;
      this.vertThud *= Math.pow(0.001, dt);
    } else {
      this.vertThud = 0;
    }
  }

  public worldToScreen(
    wx: number,
    wy: number,
    canvasCssW: number,
    canvasCssH: number,
  ): { x: number; y: number } {
    const scale = (canvasCssH / this.viewH) * this.zoom;
    return {
      x: (wx - this.x + this.shakeX) * scale,
      y: (wy - this.y + this.shakeY) * scale,
    };
  }
}
