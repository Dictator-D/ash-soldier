import Phaser from 'phaser';

export interface WorldPopup {
  text: Phaser.GameObjects.Text;
  vy: number;
  life: number;
  maxLife: number;
}

export interface HudOverlayPacket {
  mode: string;
  lang: 'fa' | 'en';
  zoneGoActive: boolean;
  extractReady: boolean;
  reloading: boolean;
  reloadProgress: number;
  crosshairSpread: number;
  showCrosshair: boolean;
  pointerX: number;
  pointerY: number;
  crouching: boolean;
  threatLeft: boolean;
  threatRight: boolean;
  bossWeakScreenPos: { x: number; y: number } | null;
}

/**
 * Parallel un-filtered Phaser v4.3.0 overlay scene for crisp tactical world-space UI:
 * unaffected by GameScene ColorMatrix, blur, vignette, or shockwave refraction!
 * Uses NineSlice (tileX/tileY), SDF Graphics/Shapes (hardEdges), floating popups,
 * hit-marker X flashes, directional damage arcs, weak-spot reticles, and GO/EXTRACT prompts.
 */
export class WorldHudScene extends Phaser.Scene {
  private sdfGfx!: Phaser.GameObjects.Graphics;
  private goPlate!: Phaser.GameObjects.NineSlice;
  private goText!: Phaser.GameObjects.Text;
  private hitMarkerTimer = 0;
  private hitMarkerKill = false;
  private damageArcTimer = 0;
  private damageArcAngle = 0;
  private popups: WorldPopup[] = [];
  private packet: HudOverlayPacket = {
    mode: 'title',
    lang: 'fa',
    zoneGoActive: false,
    extractReady: false,
    reloading: false,
    reloadProgress: 0,
    crosshairSpread: 6,
    showCrosshair: false,
    pointerX: 480,
    pointerY: 220,
    crouching: false,
    threatLeft: false,
    threatRight: false,
    bossWeakScreenPos: null,
  };

  private onPacket = (p: HudOverlayPacket) => {
    this.packet = p;
  };
  private onHitMarker = (kill: boolean) => {
    this.hitMarkerTimer = kill ? 0.22 : 0.12;
    this.hitMarkerKill = kill;
  };
  private onDamageArc = (angleRad: number) => {
    this.damageArcAngle = angleRad;
    this.damageArcTimer = 0.45;
  };
  private onPopup = (x: number, y: number, label: string, color: string) => {
    this.spawnPopup(x, y, label, color);
  };

  constructor() {
    super('WorldHudScene');
  }

  public create(): void {
    // Hard-edged SDF Graphics for razor-sharp tactical reticles & indicators
    this.sdfGfx = this.add.graphics({ hardEdges: true }).setDepth(20);

    // Edge-tiled NineSlice matte gunmetal plate for GO -> / EXTRACT -> indicator
    this.goPlate = this.add.nineslice(0, 0, 'ui_panel_9slice', undefined, 168, 42, 12, 12, 12, 12);
    this.goPlate.setOrigin(0.5).setDepth(25).setVisible(false);
    this.goText = this.add
      .text(0, 0, 'پیشروی ←', {
        fontFamily: 'Vazirmatn, Chakra Petch, sans-serif',
        fontSize: '14px',
        color: '#f2cb85',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(26)
      .setVisible(false);

    this.game.events.on('ash:hud-packet', this.onPacket);
    this.game.events.on('ash:hit-marker', this.onHitMarker);
    this.game.events.on('ash:damage-arc', this.onDamageArc);
    this.game.events.on('ash:world-popup', this.onPopup);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('ash:hud-packet', this.onPacket);
      this.game.events.off('ash:hit-marker', this.onHitMarker);
      this.game.events.off('ash:damage-arc', this.onDamageArc);
      this.game.events.off('ash:world-popup', this.onPopup);
      this.popups.forEach((p) => p.text.destroy());
      this.popups = [];
    });
  }

  private spawnPopup(x: number, y: number, label: string, color: string): void {
    if (this.popups.length >= 16) {
      const oldest = this.popups.shift()!;
      oldest.text.destroy();
    }
    const text = this.add
      .text(x, y, label, {
        fontFamily: 'Chakra Petch, Vazirmatn, sans-serif',
        fontSize: label.length > 4 ? '13px' : '15px',
        fontStyle: 'bold',
        color,
        stroke: '#0d0f12',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(30);
    this.popups.push({ text, vy: -52, life: 0.72, maxLife: 0.72 });
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    const { width, height } = this.scale;
    const g = this.sdfGfx;
    g.clear();

    // Update floating damage / crit / armor popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.text.destroy();
        this.popups.splice(i, 1);
      } else {
        p.text.y += p.vy * dt;
        p.vy *= Math.pow(0.25, dt);
        p.text.setAlpha(Math.min(1, p.life / (p.maxLife * 0.45)));
      }
    }

    const pkt = this.packet;
    if (pkt.mode !== 'playing') {
      this.goPlate.setVisible(false);
      this.goText.setVisible(false);
      return;
    }

    const now = performance.now();

    // 1. Directional damage arc around viewport center
    if (this.damageArcTimer > 0) {
      this.damageArcTimer = Math.max(0, this.damageArcTimer - dt);
      const a = Math.min(0.85, this.damageArcTimer * 1.9);
      const r = Math.min(width, height) * 0.34;
      g.lineStyle(5, 0xcc3828, a);
      g.beginPath();
      g.arc(width * 0.5, height * 0.5, r, this.damageArcAngle - 0.55, this.damageArcAngle + 0.55);
      g.strokePath();
    }

    // 2. Boss weak-spot reticle diamond (tracks exposed Dreadnought core or boss turret!)
    if (pkt.bossWeakScreenPos) {
      const bx = pkt.bossWeakScreenPos.x;
      const by = pkt.bossWeakScreenPos.y;
      const pulse = 18 + Math.sin(now * 0.012) * 3;
      g.lineStyle(2, 0xf2a044, 0.92);
      g.strokeCircle(bx, by, pulse);
      g.lineBetween(bx - pulse - 6, by, bx - pulse + 4, by);
      g.lineBetween(bx + pulse - 4, by, bx + pulse + 6, by);
      g.lineBetween(bx, by - pulse - 6, bx, by - pulse + 4);
      g.lineBetween(bx, by + pulse - 4, bx, by + pulse + 6);
    }

    // 3. Off-screen threat chevrons (amber tactical warning markers at left/right edges)
    const threatPulse = 0.55 + Math.sin(now * 0.015) * 0.35;
    if (pkt.threatLeft) {
      g.fillStyle(0xd96832, threatPulse);
      g.fillTriangle(18, height * 0.45, 34, height * 0.45 - 12, 34, height * 0.45 + 12);
    }
    if (pkt.threatRight) {
      g.fillStyle(0xd96832, threatPulse);
      g.fillTriangle(width - 18, height * 0.45, width - 34, height * 0.45 - 12, width - 34, height * 0.45 + 12);
    }

    // 4. Desktop Dynamic Crosshair Bloom + Reload Arc + Hit-Marker X
    const cx = pkt.showCrosshair ? pkt.pointerX : width * 0.5;
    const cy = pkt.showCrosshair ? pkt.pointerY : height * 0.44;
    if (pkt.showCrosshair) {
      const sp = Math.max(5, Math.min(26, pkt.crosshairSpread));
      const len = 7;
      g.lineStyle(2, pkt.crouching ? 0x8ad0a2 : 0xe8dfd0, 0.88);
      g.lineBetween(cx - sp - len, cy, cx - sp, cy);
      g.lineBetween(cx + sp, cy, cx + sp + len, cy);
      g.lineBetween(cx, cy - sp - len, cx, cy - sp);
      g.lineBetween(cx, cy + sp, cx, cy + sp + len);
      g.fillStyle(0xd9822b, 0.95);
      g.fillCircle(cx, cy, 1.8);
    }

    if (pkt.reloading) {
      g.lineStyle(3, 0x202428, 0.72);
      g.beginPath();
      g.arc(cx, cy, 18, -Math.PI * 0.5, Math.PI * 1.5);
      g.strokePath();
      g.lineStyle(3, 0xe09a44, 0.95);
      g.beginPath();
      g.arc(cx, cy, 18, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pkt.reloadProgress);
      g.strokePath();
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      const hmA = Math.min(1, this.hitMarkerTimer * 7);
      const hmCol = this.hitMarkerKill ? 0xe84838 : 0xf4cf84;
      const d0 = this.hitMarkerKill ? 5 : 4;
      const d1 = this.hitMarkerKill ? 15 : 11;
      g.lineStyle(this.hitMarkerKill ? 2.6 : 2.0, hmCol, hmA);
      g.lineBetween(cx - d1, cy - d1, cx - d0, cy - d0);
      g.lineBetween(cx + d0, cy - d0, cx + d1, cy - d1);
      g.lineBetween(cx - d1, cy + d1, cx - d0, cy + d0);
      g.lineBetween(cx + d0, cy + d0, cx + d1, cy + d1);
    }

    // 5. Flashing matte NineSlice GO -> / EXTRACT -> indicator positioned clear of touch buttons (top 30%!)
    if (pkt.zoneGoActive || pkt.extractReady) {
      const pulse = 0.76 + Math.sin(now * 0.008) * 0.24;
      const xPos = width - 110 + Math.sin(now * 0.008) * 6;
      const yPos = Math.max(82, height * 0.29);
      this.goPlate.setVisible(true).setPosition(xPos, yPos).setAlpha(pulse);
      this.goText.setVisible(true).setPosition(xPos, yPos).setAlpha(Math.min(1, pulse + 0.1));
      if (pkt.extractReady) {
        this.goText.setText(pkt.lang === 'fa' ? 'تکمیل عملیات →' : 'EXTRACT →');
      } else {
        this.goText.setText(pkt.lang === 'fa' ? 'پیشروی →' : 'ADVANCE →');
      }
    } else {
      this.goPlate.setVisible(false);
      this.goText.setVisible(false);
    }
  }
}
