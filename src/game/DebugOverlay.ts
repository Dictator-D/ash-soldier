import Phaser from 'phaser';
import { PHYSICS } from '../config/physicsConfig';
import { ROAD_METRICS } from '../data/atlasManifest';
import { DEPTHS } from './RoadRenderer';
import type { RigDebugInfo } from './PhaserRig';
import type { BossHitbox } from '../engine/BossRig';

export interface DebugSnapshot {
  playerBox: { x: number; y: number; w: number; h: number };
  playerRig: RigDebugInfo;
  enemyBoxes: Array<{ x: number; y: number; w: number; h: number; state: string }>;
  bossBoxes: BossHitbox[];
  fps: number;
  rendererType: string;
  timeScale: number;
  tweensScale: number;
  physicsScale: number;
  droppedCount: number;
  decalCount: number;
  dustMode: string;
  world3dActive: boolean;
}

export class DebugOverlay {
  public readonly enabled: boolean;
  private gfx: Phaser.GameObjects.Graphics | null = null;
  private hudText: Phaser.GameObjects.Text | null = null;

  constructor(scene: Phaser.Scene) {
    this.enabled =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === 'hitboxes';
    if (this.enabled) {
      this.gfx = scene.add.graphics().setDepth(DEPTHS.DEBUG);
      this.hudText = scene.add
        .text(10, 48, '', {
          fontFamily: 'Chakra Petch, monospace',
          fontSize: '11px',
          color: '#e8d098',
          backgroundColor: 'rgba(12,14,18,0.82)',
          padding: { x: 6, y: 4 },
        })
        .setScrollFactor(0)
        .setDepth(DEPTHS.DEBUG + 1);
    }
  }

  public render(snap: DebugSnapshot, camLeft: number, camWidth: number): void {
    if (!this.enabled || !this.gfx || !this.hudText) return;
    const g = this.gfx;
    g.clear();

    // 1. Road plane reference lines: farShoulder, midLaneY (active combat line!), nearCurb
    g.lineStyle(1.5, 0x55aaff, 0.7);
    g.lineBetween(camLeft, ROAD_METRICS.farEdgeY, camLeft + camWidth, ROAD_METRICS.farEdgeY);
    g.lineStyle(2, 0x44ee88, 0.9);
    g.lineBetween(camLeft, PHYSICS.GROUND_Y, camLeft + camWidth, PHYSICS.GROUND_Y);
    g.lineStyle(1.5, 0xffaa44, 0.7);
    g.lineBetween(camLeft, ROAD_METRICS.nearCurbY, camLeft + camWidth, ROAD_METRICS.nearCurbY);

    // 2. Player hitbox & 2-Bone IK chain + pole vectors + muzzle/eject sockets
    const pb = snap.playerBox;
    g.lineStyle(1.5, 0x44ee88, 0.9);
    g.strokeRect(pb.x, pb.y, pb.w, pb.h);

    const rig = snap.playerRig;
    g.lineStyle(2, 0xffd055, 0.95);
    g.lineBetween(rig.shoulder.x, rig.shoulder.y, rig.elbowFront.x, rig.elbowFront.y);
    g.lineBetween(rig.elbowFront.x, rig.elbowFront.y, rig.handFront.x, rig.handFront.y);
    g.lineStyle(1.5, 0x66ccff, 0.85);
    g.lineBetween(rig.shoulder.x, rig.shoulder.y, rig.elbowBack.x, rig.elbowBack.y);
    g.lineBetween(rig.elbowBack.x, rig.elbowBack.y, rig.handBack.x, rig.handBack.y);

    g.fillStyle(0xff4444, 1);
    g.fillCircle(rig.muzzle.x, rig.muzzle.y, 4);
    g.fillStyle(0xffe066, 1);
    g.fillCircle(rig.eject.x, rig.eject.y, 3);
    g.fillStyle(0x44ee88, 1);
    g.fillCircle(rig.shoulder.x, rig.shoulder.y, 3.5);

    // 3. Enemy hitboxes
    g.lineStyle(1.5, 0xff7744, 0.85);
    for (const eb of snap.enemyBoxes) {
      g.strokeRect(eb.x, eb.y, eb.w, eb.h);
    }

    // 4. Boss hitboxes (amber = armor, bright crimson = weak spot)
    for (const bb of snap.bossBoxes) {
      g.lineStyle(2, bb.weakPoint ? 0xff3344 : 0xd99244, 0.95);
      g.strokeRect(bb.x, bb.y, bb.w, bb.h);
    }

    this.hudText.setText(
      `DEBUG | ${snap.rendererType} | FPS ${snap.fps.toFixed(0)} | midLaneY=${PHYSICS.GROUND_Y}\n` +
      `Clocks t=${snap.timeScale.toFixed(2)} tw=${snap.tweensScale.toFixed(2)} ph=${snap.physicsScale.toFixed(2)} | ` +
      `Decals=${snap.decalCount} Props=${snap.droppedCount} Dust=${snap.dustMode} W3D=${snap.world3dActive}`
    );
  }

  public destroy(): void {
    this.gfx?.destroy();
    this.hudText?.destroy();
  }
}
