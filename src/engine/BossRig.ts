import type { AssetStore } from './AssetLoader';
import type { BossType } from '../config/campaign';
import { PHYSICS } from '../config/physicsConfig';
import { solveTwoBoneIK } from './SkeletonRig';

export interface BossActionOutput {
  fireBullet?: { x: number; y: number; vx: number; vy: number; damage: number; radius: number; heavy?: boolean };
  fireMortar?: { x: number; y: number; vx: number; vy: number; damage: number; radius: number; targetX: number };
  fireRocket?: { x: number; y: number; vx: number; vy: number; damage: number };
  spawnSmoke?: { x: number; y: number; count: number; fire?: boolean };
  spawnSteam?: { x: number; y: number };
  spawnRotorWash?: { x: number };
  spawnShrapnel?: { x: number; y: number; count: number };
  explosion?: { x: number; y: number; radius: number; shake: number };
  stepThud?: { x: number; amount: number };
  deathImpact?: { x: number; y: number };
}

export interface BossHitbox {
  x: number;
  y: number;
  w: number;
  h: number;
  weakPoint?: boolean;
}

export interface BossHullBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DetachedPart {
  key: Parameters<AssetStore['get']>[0];
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  w: number;
  h: number;
  settled: boolean;
}

const SC = 1.15; // Synchronized boss silhouette scale alongside +24% combatants

export class BossEntity {
  public type: BossType;
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public hp: number;
  public maxHp: number;
  public trailHp: number;
  public phase: 1 | 2 | 3 = 1;
  public turretAngle = 0;
  public cannonRecoil = 0;
  public hullRecoil = 0;
  public mgRecoil = 0;
  public wheelRot = 0;
  public rotorPhase = 0;
  public walkPhase = 0;
  public coreDoorOpen = 0;
  public coreCycleTimer = 0;
  public coreIsVenting = false;
  public hitFlash = 0;
  public telegraphTimer = 0;
  public telegraphType: 'none' | 'cannon' | 'mortar' | 'burst' | 'strafe' | 'slam' = 'none';
  public mortarTargets: Array<{ x: number; timer: number }> = [];
  public dying = false;
  public wreckage = false; // Persistent burnt smoking wreckage after 3.5s choreographed death!
  public dead = false;
  public deathTimer = 0;

  private attackTimer = 1.6;
  private subBurstLeft = 0;
  private subBurstCd = 0;
  private moveDir = -1;
  private patrolMinX: number;
  private patrolMaxX: number;
  private baseHoverY: number;
  private bobTime = 0;
  private lastExplosionT = 0;
  private smokeAccum = 0;
  private washAccum = 0;
  private exhaustAccum = 0;
  private prevStepSign = 1;
  private crashPitch = 0;
  private crashImpactDone = false;
  private mechCollapseT = 0;
  private detached: DetachedPart[] = [];

  public onPhaseChange?: (phase: 2 | 3) => void;

  constructor(
    type: BossType,
    spawnX: number,
    maxHp: number,
    patrolMinX: number,
    patrolMaxX: number,
  ) {
    this.type = type;
    this.x = spawnX;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.trailHp = maxHp;
    this.patrolMinX = patrolMinX;
    this.patrolMaxX = patrolMaxX;
    // Gunship hovers cleanly overhead (walkway y=328, hull bottom ~256 -> >70px clear vertical gap!)
    this.baseHoverY = type === 'gunship' ? PHYSICS.GROUND_Y - 258 : PHYSICS.GROUND_Y;
    this.y = this.baseHoverY;
  }

  public getHullBounds(): BossHullBounds {
    if (this.type === 'tank') {
      return { x: this.x - 148 * SC, y: this.y - 150 * SC, w: 296 * SC, h: 150 * SC };
    }
    if (this.type === 'gunship') {
      return { x: this.x - 155 * SC, y: this.y - 52 * SC, w: 310 * SC, h: 98 * SC };
    }
    if (this.type === 'mech') {
      return { x: this.x - 92 * SC, y: this.y - 236 * SC, w: 184 * SC, h: 236 * SC };
    }
    return { x: this.x - 184 * SC, y: this.y - 166 * SC, w: 368 * SC, h: 166 * SC };
  }

  public getHitboxes(): BossHitbox[] {
    if (this.type === 'tank') {
      return [
        { x: this.x - 138 * SC, y: this.y - 108 * SC, w: 276 * SC, h: 102 * SC },
        { x: this.x - 74 * SC, y: this.y - 150 * SC, w: 162 * SC, h: 52 * SC, weakPoint: this.phase >= 2 },
      ];
    }
    if (this.type === 'gunship') {
      return [{ x: this.x - 136 * SC, y: this.y - 46 * SC, w: 268 * SC, h: 86 * SC, weakPoint: true }];
    }
    if (this.type === 'mech') {
      return [
        { x: this.x - 86 * SC, y: this.y - 232 * SC, w: 174 * SC, h: 118 * SC, weakPoint: this.phase >= 2 },
        { x: this.x - 58 * SC, y: this.y - 115 * SC, w: 118 * SC, h: 115 * SC },
      ];
    }
    const boxes: BossHitbox[] = [
      { x: this.x - 176 * SC, y: this.y - 118 * SC, w: 352 * SC, h: 112 * SC },
      { x: this.x - 74 * SC, y: this.y - 176 * SC, w: 160 * SC, h: 68 * SC },
    ];
    if (this.coreDoorOpen > 0.55) {
      boxes.push({ x: this.x - 44 * SC, y: this.y - 98 * SC, w: 76 * SC, h: 66 * SC, weakPoint: true });
    }
    return boxes;
  }

  public isCoreOpen(): boolean {
    return this.type === 'dreadnought' && this.coreDoorOpen > 0.55 && !this.dying && !this.wreckage;
  }

  public takeDamage(
    amount: number,
    hitX: number,
    hitY: number,
  ): { deadNow: boolean; phaseBreak: boolean; crit: boolean; armored: boolean } {
    if (this.dying || this.wreckage || this.dead) {
      return { deadNow: false, phaseBreak: false, crit: false, armored: false };
    }
    let crit = false;
    for (const b of this.getHitboxes()) {
      if (b.weakPoint && hitX >= b.x - 8 && hitX <= b.x + b.w + 8 && hitY >= b.y - 8 && hitY <= b.y + b.h + 8) {
        crit = true;
        break;
      }
    }
    const armored = this.type === 'dreadnought' && !crit && this.coreDoorOpen < 0.55;
    const finalDmg = crit ? amount * 1.48 : armored ? amount * 0.45 : amount;
    this.hp = Math.max(0, this.hp - finalDmg);
    this.hitFlash = crit ? 1.0 : 0.72;

    let phaseBreak = false;
    const pct = this.hp / this.maxHp;
    if (this.phase === 1 && pct <= 0.65 && this.hp > 0) {
      this.phase = 2;
      phaseBreak = true;
      if (this.type === 'dreadnought') {
        this.coreIsVenting = true;
        this.coreCycleTimer = 6.0;
      }
      this.onPhaseChange?.(2);
    } else if (this.phase === 2 && pct <= 0.30 && this.hp > 0) {
      this.phase = 3;
      phaseBreak = true;
      if (this.type === 'dreadnought') {
        this.coreIsVenting = true;
        this.coreCycleTimer = 7.0;
      }
      this.onPhaseChange?.(3);
    }

    if (this.hp <= 0) {
      this.dying = true;
      this.deathTimer = 0;
      this.lastExplosionT = 0;
      this.telegraphType = 'none';
      this.mortarTargets = [];
      this.crashImpactDone = false;
      this.vx = 0;
      this.vy = 0;
      this.detached = [];
      // Immediately detach signature destruction part for Tank/Dreadnought/Gunship
      if (this.type === 'gunship') {
        this.detached.push({
          key: 'boss2_rotor',
          x: this.x - 24 * SC,
          y: this.y - 50 * SC,
          vx: -115,
          vy: -320,
          rot: 0,
          vrot: -13,
          w: 240 * SC,
          h: 16 * SC,
          settled: false,
        });
      }
      return { deadNow: true, phaseBreak: true, crit, armored: false };
    }
    return { deadNow: false, phaseBreak, crit, armored };
  }

  public update(dt: number, playerX: number, playerY: number): BossActionOutput[] {
    const out: BossActionOutput[] = [];
    this.bobTime += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 52);
    this.hullRecoil = Math.max(0, this.hullRecoil - dt * 28);
    this.mgRecoil = Math.max(0, this.mgRecoil - dt * 64);
    this.trailHp += (this.hp - this.trailHp) * Math.min(1, dt * 3.2);

    // Tick detached tumbling debris parts (snapped rotor, blasted turrets)
    for (const dp of this.detached) {
      if (dp.settled) continue;
      dp.vy += PHYSICS.GRAVITY * 0.65 * dt;
      dp.x += dp.vx * dt;
      dp.y += dp.vy * dt;
      dp.rot += dp.vrot * dt;
      if (Math.random() < 0.45) {
        out.push({ spawnSmoke: { x: dp.x, y: dp.y, count: 1, fire: Math.random() < 0.35 } });
      }
      const floor = PHYSICS.GROUND_Y - dp.h * 0.24;
      if (dp.y >= floor) {
        dp.y = floor;
        if (Math.abs(dp.vy) > 90) {
          dp.vy = -Math.abs(dp.vy) * 0.28;
          dp.vx *= 0.55;
          dp.vrot *= 0.45;
          out.push({ explosion: { x: dp.x, y: dp.y, radius: 75, shake: 8 } });
        } else {
          dp.vy = 0;
          dp.vx = 0;
          dp.vrot = 0;
          // Rest flat/slightly skewed on road deck instead of standing vertically
          dp.rot = dp.key === 'boss2_rotor' ? 0.08 : -0.22;
          dp.y = PHYSICS.GROUND_Y - dp.h * 0.26;
          dp.settled = true;
        }
      }
    }

    // Persistent burnt smoking wreckage mode
    if (this.wreckage) {
      this.smokeAccum += dt * 4.2;
      if (this.smokeAccum >= 1) {
        this.smokeAccum = 0;
        out.push({
          spawnSmoke: {
            x: this.x + (Math.random() - 0.5) * 115,
            y: this.y - (this.type === 'mech' ? 58 : this.type === 'gunship' ? 38 : 75),
            count: 1,
            fire: Math.random() < 0.24,
          },
        });
      }
      return out;
    }

    this.rotorPhase += dt * (this.dying ? 12 : 30);

    for (let i = this.mortarTargets.length - 1; i >= 0; i--) {
      this.mortarTargets[i].timer -= dt;
      if (this.mortarTargets[i].timer <= 0) this.mortarTargets.splice(i, 1);
    }

    // 3.5-Second Choreographed Multi-Stage Destruction Sequence!
    if (this.dying) {
      this.deathTimer += dt;
      if (this.deathTimer < 0.14 && !this.lastExplosionT) {
        out.push({ explosion: { x: this.x, y: this.y - 75 * SC, radius: 130, shake: 13 }, spawnShrapnel: { x: this.x, y: this.y - 75 * SC, count: 14 } });
        this.lastExplosionT = 0.01;
      }

      if (this.type === 'gunship') {
        // Fuselage spirals nose-down into bridge deck with heavy smoke trail
        this.crashPitch = Math.min(0.68, this.crashPitch + dt * 0.42);
        this.vy += 170 * dt;
        this.x -= 44 * dt;
        this.y += this.vy * dt;
        const deckY = PHYSICS.GROUND_Y - 26;
        if (this.y >= deckY) {
          this.y = deckY;
          this.vy = 0;
          if (!this.crashImpactDone) {
            this.crashImpactDone = true;
            out.push({
              explosion: { x: this.x, y: this.y - 18, radius: 240, shake: 20 },
              spawnShrapnel: { x: this.x, y: this.y - 18, count: 20 },
              deathImpact: { x: this.x, y: this.y },
            });
          }
        }
      } else if (this.type === 'tank' || this.type === 'dreadnought') {
        // Turret blasts upward off the hull ring at 0.85s and slams beside chassis!
        if (this.deathTimer >= 0.85 && this.detached.length === 0) {
          const isD = this.type === 'dreadnought';
          this.detached.push({
            key: isD ? 'boss4_turret' : 'boss1_turret',
            x: this.x + 8 * SC,
            y: this.y - (isD ? 122 : 96) * SC,
            vx: -115,
            vy: -430,
            rot: 0,
            vrot: -6.5,
            w: 166 * SC,
            h: (isD ? 82 : 86) * SC,
            settled: false,
          });
          out.push({
            explosion: { x: this.x, y: this.y - 110 * SC, radius: 215, shake: 18 },
            spawnShrapnel: { x: this.x, y: this.y - 110 * SC, count: 20 },
          });
        }
      } else if (this.type === 'mech') {
        // Furnace Goliath staggers backward & collapses onto refinery tarmac
        if (this.deathTimer >= 0.75) {
          this.mechCollapseT = Math.min(1, (this.deathTimer - 0.75) / 1.45);
          this.x += dt * (this.mechCollapseT < 1 ? 26 : 0);
          if (this.mechCollapseT >= 1 && !this.crashImpactDone) {
            this.crashImpactDone = true;
            out.push({
              explosion: { x: this.x, y: this.y - 50, radius: 230, shake: 20 },
              spawnShrapnel: { x: this.x, y: this.y - 50, count: 18 },
              deathImpact: { x: this.x, y: this.y },
            });
          }
        }
      }

      // Cascading internal blasts throughout destruction window
      if (this.deathTimer < 2.95 && this.deathTimer - this.lastExplosionT > 0.28) {
        this.lastExplosionT = this.deathTimer;
        out.push({
          explosion: {
            x: this.x + (Math.random() - 0.5) * 195 * SC,
            y: this.y - 36 - Math.random() * 110 * SC,
            radius: 90 + Math.random() * 50,
            shake: 10,
          },
          spawnShrapnel: { x: this.x, y: this.y - 80, count: 6 },
        });
      }

      // Smoke plume during crash
      if (Math.random() < 0.75) {
        out.push({
          spawnSmoke: { x: this.x + (Math.random() - 0.5) * 100, y: this.y - 55, count: 2, fire: Math.random() < 0.48 },
        });
      }

      if (this.deathTimer >= 3.5) {
        this.dying = false;
        this.wreckage = true;
        this.smokeAccum = 0;
        out.push({ explosion: { x: this.x, y: this.y - 68, radius: 185, shake: 15 } });
      }
      return out;
    }

    // Gunship ground rotor-wash dust
    if (this.type === 'gunship') {
      this.washAccum += dt * 11;
      if (this.washAccum >= 1) {
        this.washAccum = 0;
        out.push({ spawnRotorWash: { x: this.x } });
      }
    }

    // Exhaust smoke puffs for Tank & Dreadnought
    if (this.type === 'tank' || this.type === 'dreadnought') {
      this.exhaustAccum += dt * (Math.abs(this.vx) > 5 ? 6 : 2.5);
      if (this.exhaustAccum >= 1) {
        this.exhaustAccum = 0;
        out.push({ spawnSmoke: { x: this.x + 120 * SC, y: this.y - 84 * SC, count: 1 } });
      }
    }

    // Dreadnought blast-door overheat cycle
    if (this.type === 'dreadnought') {
      if (this.phase >= 2) {
        this.coreCycleTimer -= dt;
        if (this.coreCycleTimer <= 0) {
          this.coreIsVenting = !this.coreIsVenting;
          this.coreCycleTimer = this.coreIsVenting ? (this.phase === 3 ? 6.2 : 5.2) : 3.2;
        }
      } else {
        this.coreIsVenting = false;
      }
      const target = this.coreIsVenting ? 1 : 0;
      this.coreDoorOpen += (target - this.coreDoorOpen) * Math.min(1, dt * 4.2);
      if (this.coreDoorOpen > 0.25 && Math.random() < 0.35) {
        out.push({ spawnSteam: { x: this.x - 6, y: this.y - 72 * SC } });
      }
    }

    // Progressive smoke/sparks damage state (<65%, <50% secondary sub-part wear, <30%)
    const hpPct = this.hp / this.maxHp;
    if (hpPct < 0.65) {
      this.smokeAccum += dt * (hpPct < 0.30 ? 12 : 5.2);
      if (this.smokeAccum >= 1) {
        this.smokeAccum = 0;
        out.push({
          spawnSmoke: {
            x: this.x + (Math.random() - 0.5) * 95 * SC,
            y: this.y - (this.type === 'gunship' ? 24 : this.type === 'mech' ? 168 * SC : 108 * SC),
            count: hpPct < 0.30 ? 2 : 1,
            fire: hpPct < 0.30 && Math.random() < 0.55,
          },
        });
        // Secondary sub-part wear sparks below 50% HP
        if (hpPct < 0.5 && Math.random() < 0.6) {
          out.push({
            spawnSmoke: {
              x: this.x - (this.type === 'gunship' ? 40 : -20),
              y: this.y - (this.type === 'gunship' ? 10 : 140 * SC),
              count: 1,
              fire: true,
            },
          });
        }
      }
    }

    // Patrol bounded strictly clear of flanking walkways
    const speed =
      this.type === 'gunship'
        ? this.phase === 3 ? 114 : 78
        : this.type === 'mech'
        ? this.phase === 3 ? 62 : 42
        : this.phase === 3 ? 58 : 38;

    if (this.x <= this.patrolMinX) this.moveDir = 1;
    if (this.x >= this.patrolMaxX) this.moveDir = -1;
    this.vx = this.moveDir * speed;
    this.x += this.vx * dt;
    this.wheelRot += (this.vx * dt) / (24 * SC);

    if (this.type === 'gunship') {
      this.y = this.baseHoverY + Math.sin(this.bobTime * 2.1) * 16 + (this.phase === 3 ? Math.sin(this.bobTime * 3.8) * 10 : 0);
    } else if (this.type === 'mech') {
      this.walkPhase += Math.abs(this.vx * dt) * 0.056;
      const stepSign = Math.sin(this.walkPhase) >= 0 ? 1 : -1;
      if (stepSign !== this.prevStepSign) {
        this.prevStepSign = stepSign;
        out.push({ stepThud: { x: this.x, amount: 5.5 } });
      }
    }

    const turretOriginX = this.x - 16 * SC;
    const turretOriginY =
      this.type === 'gunship'
        ? this.y + 18 * SC
        : this.type === 'mech'
        ? this.y - 168 * SC
        : this.type === 'dreadnought'
        ? this.y - 148 * SC
        : this.y - 104 * SC;
    const dx = Math.min(-40, playerX - turretOriginX);
    const dy = playerY - 50 - turretOriginY;
    const desiredLeft = Math.max(-0.42, Math.min(0.45, Math.atan2(-dy, -dx)));
    this.turretAngle += (desiredLeft - this.turretAngle) * Math.min(1, dt * 4.5);

    if (this.subBurstLeft > 0) {
      this.subBurstCd -= dt;
      if (this.subBurstCd <= 0) {
        this.subBurstLeft--;
        this.subBurstCd = this.phase === 3 ? 0.14 : 0.19;
        this.mgRecoil = 7;
        const aimW = Math.PI + this.turretAngle + (Math.random() - 0.5) * 0.07;
        out.push({
          fireBullet: {
            x: turretOriginX - 58 * SC,
            y: turretOriginY + (this.type === 'gunship' ? 8 * SC : -8 * SC),
            vx: Math.cos(aimW) * 510,
            vy: Math.sin(aimW) * 510,
            damage: 10,
            radius: 5,
          },
        });
      }
      return out;
    }

    if (this.telegraphTimer > 0) {
      this.telegraphTimer -= dt;
      if (this.telegraphTimer <= 0) {
        const mode = this.telegraphType;
        this.telegraphType = 'none';
        if (mode === 'cannon' || mode === 'strafe') {
          this.cannonRecoil = 24;
          this.hullRecoil = 9;
          const aimW = Math.PI + this.turretAngle;
          const mx = turretOriginX + Math.cos(aimW) * 118 * SC;
          const my = turretOriginY + Math.sin(aimW) * 118 * SC;
          if (this.type === 'gunship') {
            for (let i = -1; i <= (this.phase >= 2 ? 1 : 0); i++) {
              out.push({
                fireRocket: {
                  x: turretOriginX - 42 * SC,
                  y: turretOriginY - 12 * SC + i * 16 * SC,
                  vx: Math.cos(aimW + i * 0.08) * 340,
                  vy: Math.sin(aimW + i * 0.08) * 340,
                  damage: 20,
                },
              });
            }
          } else {
            out.push({
              fireBullet: {
                x: mx,
                y: my,
                vx: Math.cos(aimW) * (this.phase === 3 ? 580 : 480),
                vy: Math.sin(aimW) * (this.phase === 3 ? 580 : 480),
                damage: this.type === 'dreadnought' ? 24 : 18,
                radius: 9,
                heavy: true,
              },
            });
          }
        } else if (mode === 'mortar') {
          const count = this.phase === 3 ? 3 : this.phase === 2 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const targetX = playerX + (i - (count - 1) / 2) * 115;
            const flightT = 1.15;
            const gx = PHYSICS.GRENADE_GRAVITY * 0.72;
            const vx = (targetX - (this.x - 10)) / flightT;
            const vy = (PHYSICS.GROUND_Y - (this.y - 180 * SC) - 0.5 * gx * flightT * flightT) / flightT;
            this.mortarTargets.push({ x: targetX, timer: flightT });
            out.push({
              fireMortar: {
                x: this.x - 10,
                y: this.y - 185 * SC,
                vx,
                vy,
                damage: 20,
                radius: 92,
                targetX,
              },
            });
          }
        } else if (mode === 'burst') {
          this.subBurstLeft = this.phase === 3 ? 7 : 5;
          this.subBurstCd = 0.02;
        }
        this.attackTimer = this.phase === 3 ? 1.85 : this.phase === 2 ? 2.35 : 2.85;
      }
      return out;
    }

    this.attackTimer -= dt;
    if (this.attackTimer <= 0) {
      const r = Math.random();
      if (r < 0.42) {
        this.telegraphType = this.type === 'gunship' ? 'strafe' : 'cannon';
        this.telegraphTimer = this.phase === 3 ? 0.62 : 0.85;
      } else if (r < 0.74) {
        this.telegraphType = 'burst';
        this.telegraphTimer = 0.46;
      } else {
        this.telegraphType = 'mortar';
        this.telegraphTimer = 0.70;
      }
    }

    return out;
  }

  private drawArticulatedTreads(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    groundY: number,
    halfLen: number,
    height: number,
  ): void {
    const r = height * 0.5;
    const topY = groundY - height;
    ctx.save();
    // Outer track housing silhouette
    ctx.fillStyle = '#181a1d';
    ctx.strokeStyle = '#33363b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(centerX - halfLen, topY, halfLen * 2, height, r);
    ctx.fill();
    ctx.stroke();

    // Inner track dark cavity
    ctx.fillStyle = '#0e0f12';
    ctx.beginPath();
    ctx.roundRect(centerX - halfLen + 4, topY + 4, halfLen * 2 - 8, height - 8, Math.max(4, r - 4));
    ctx.fill();

    // Animated scrolling tread grouser links driven by ground velocity (wheelRot)!
    const step = 18;
    const offset = ((this.wheelRot * 24) % step + step) % step;
    ctx.fillStyle = this.wreckage ? '#25211f' : '#42464c';
    for (let lx = centerX - halfLen + r + offset - step; lx <= centerX + halfLen - r; lx += step) {
      if (lx < centerX - halfLen + r - 4) continue;
      // Top track run links
      ctx.fillRect(lx, topY - 1.5, 9, 4.5);
      // Bottom contact run links (scrolls opposite direction!)
      const bx = centerX + (centerX - lx);
      ctx.fillRect(bx - 9, groundY - 3, 9, 4.5);
    }
    ctx.restore();
  }

  private drawScorchCracks(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number): void {
    const pct = this.wreckage ? 0 : this.hp / this.maxHp;
    if (pct >= 0.65 && !this.wreckage) return;
    ctx.save();
    ctx.strokeStyle = this.wreckage ? 'rgba(10, 9, 9, 0.85)' : 'rgba(20, 16, 14, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.28, cy - h * 0.14);
    ctx.lineTo(cx - w * 0.12, cy + h * 0.04);
    ctx.lineTo(cx - w * 0.2, cy + h * 0.18);
    ctx.moveTo(cx - w * 0.12, cy + h * 0.04);
    ctx.lineTo(cx + w * 0.02, cy + h * 0.09);
    if (pct < 0.30 || this.wreckage) {
      ctx.moveTo(cx + w * 0.16, cy - h * 0.18);
      ctx.lineTo(cx + w * 0.08, cy + h * 0.05);
      ctx.lineTo(cx + w * 0.22, cy + h * 0.16);
    }
    ctx.stroke();

    // Soft soot scorch patch
    const g = ctx.createRadialGradient(cx - w * 0.12, cy, 4, cx - w * 0.12, cy, w * 0.28);
    g.addColorStop(0, this.wreckage ? 'rgba(12, 10, 9, 0.75)' : 'rgba(16, 12, 10, 0.48)');
    g.addColorStop(1, 'rgba(16, 12, 10, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.12, cy, w * 0.28, h * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  public render(ctx: CanvasRenderingContext2D, assets: AssetStore): void {
    if (this.dead) return;
    ctx.save();

    // Render readable ground mortar drop-zone danger rings
    for (const mt of this.mortarTargets) {
      ctx.save();
      const pulse = 0.35 + Math.sin(this.bobTime * 18) * 0.25;
      ctx.fillStyle = `rgba(196, 62, 42, ${(0.18 * pulse).toFixed(2)})`;
      ctx.strokeStyle = `rgba(226, 86, 52, ${(0.65 + pulse * 0.3).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mt.x, PHYSICS.GROUND_Y - 1, 58, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const drawKey = (k: Parameters<AssetStore['get']>[0], w: number, h: number, flashBoost = 0) => {
      const img = assets.get(k);
      const m = assets.meta(k);
      if (this.wreckage) {
        ctx.save();
        ctx.filter = 'brightness(0.42) saturate(0.28)';
        ctx.drawImage(img, -w * m.pivotX, -h * m.pivotY, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, -w * m.pivotX, -h * m.pivotY, w, h);
      }
      if (!this.wreckage && (this.hitFlash > 0.05 || flashBoost > 0)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(this.hitFlash * 0.30, flashBoost);
        ctx.drawImage(img, -w * m.pivotX, -h * m.pivotY, w, h);
        ctx.restore();
      }
    };

    const seatY = this.type === 'gunship' ? this.y : this.y + 5; // seated ~5px inside visual road surface strip!
    const turretBlastedOff = (this.type === 'tank' || this.type === 'dreadnought') && this.detached.length > 0;

    if (this.type === 'tank') {
      const wheelXs = [-102, -52, 0, 52, 102].map((v) => v * SC);
      this.drawArticulatedTreads(ctx, this.x, seatY, 130 * SC, 44 * SC);
      for (const wx of wheelXs) {
        ctx.save();
        ctx.translate(this.x + wx, seatY - 22 * SC);
        ctx.rotate(this.wheelRot);
        drawKey('boss1_wheel', 40 * SC, 40 * SC);
        ctx.restore();
      }
      const hullY = seatY - 32 * SC + Math.sin(this.bobTime * 14) * (Math.abs(this.vx) > 2 ? 1.0 : 0.3);
      ctx.save();
      ctx.translate(this.x + this.hullRecoil, hullY);
      drawKey('boss1_hull', 296 * SC, 142 * SC);
      this.drawScorchCracks(ctx, 0, -45 * SC, 296 * SC, 142 * SC);
      ctx.restore();

      if (!turretBlastedOff) {
        ctx.save();
        ctx.translate(this.x + 12 * SC + this.hullRecoil * 0.8, seatY - 96 * SC);
        ctx.save();
        ctx.translate(-34 * SC, -8 * SC);
        ctx.rotate(this.turretAngle);
        ctx.translate(this.cannonRecoil, 0);
        if (this.telegraphType === 'cannon') this.drawTelegraphLine(ctx, -120 * SC, 0, -520);
        drawKey('boss1_cannon', 132 * SC, 26 * SC);
        ctx.restore();
        drawKey('boss1_turret', 166 * SC, 86 * SC);
        ctx.save();
        ctx.translate(16 * SC + this.mgRecoil * 0.6, -42 * SC);
        ctx.rotate(this.turretAngle * 0.6);
        drawKey('boss1_mg_pod', 64 * SC, 28 * SC);
        ctx.restore();
        ctx.restore();
      }
    } else if (this.type === 'gunship') {
      const pitch = this.dying || this.wreckage
        ? this.crashPitch
        : Math.sin(this.bobTime * 1.9) * 0.036 + (this.moveDir < 0 ? -0.042 : 0.036);
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(pitch);

      drawKey('boss2_hull', 310 * SC, 88 * SC);
      this.drawScorchCracks(ctx, 0, 0, 260 * SC, 78 * SC);

      // Mast hub always flush with fuselage roof socket (-24, -36)
      ctx.save();
      ctx.translate(-24 * SC, -36 * SC);
      drawKey('boss2_rotor_hub', 48 * SC, 30 * SC);
      if (!this.dying && !this.wreckage) {
        ctx.save();
        ctx.translate(0, -14 * SC);
        ctx.globalAlpha = 0.72;
        ctx.scale(0.88 + Math.sin(this.rotorPhase * 0.9) * 0.1, 1);
        drawKey('boss2_rotor_blur', 360 * SC, 22 * SC);
        ctx.restore();

        ctx.save();
        ctx.translate(0, -14 * SC);
        ctx.globalAlpha = 0.55;
        ctx.scale(Math.cos(this.rotorPhase), 1);
        drawKey('boss2_rotor', 240 * SC, 14 * SC);
        ctx.restore();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(-34 * SC, 20 * SC);
      ctx.rotate(this.turretAngle * 0.3);
      ctx.translate(this.cannonRecoil * 0.4, 0);
      drawKey('boss2_rocket_pod', 64 * SC, 42 * SC);
      ctx.restore();

      ctx.save();
      ctx.translate(-112 * SC, 26 * SC);
      ctx.rotate(this.turretAngle);
      ctx.translate(this.mgRecoil * 0.5, 0);
      if (this.telegraphType === 'strafe') this.drawTelegraphLine(ctx, -40 * SC, 2, -520);
      drawKey('boss2_turret', 62 * SC, 28 * SC);
      ctx.restore();

      ctx.save();
      ctx.translate(142 * SC, -26 * SC);
      ctx.rotate(this.rotorPhase * 1.4);
      drawKey('boss2_tail_rotor', 34 * SC, 34 * SC);
      ctx.restore();
      ctx.restore();
    } else if (this.type === 'mech') {
      // Furnace Goliath IK foot planting locked to seatY!
      const collapseRot = this.mechCollapseT * 1.24;
      const collapseDrop = this.mechCollapseT * 82;
      ctx.save();
      ctx.translate(this.x, seatY + collapseDrop * 0.25);
      ctx.rotate(collapseRot);

      const drawMechIKLeg = (phaseOff: number, hipX: number, dark: boolean) => {
        const p = this.walkPhase + phaseOff;
        const stride = this.dying || this.wreckage ? 0 : Math.sin(p) * 38 * SC;
        const lift = this.dying || this.wreckage ? 0 : Math.max(0, Math.cos(p)) * 22 * SC;
        const shX = hipX;
        const shY = -126 * SC;
        const footX = hipX + stride;
        const footY = -lift; // 0 == planted solidly on ground!
        const L1 = 70 * SC;
        const L2 = 76 * SC;
        const ik = solveTwoBoneIK(shX, shY, footX, footY, L1, L2, -1); // reverse-jointed walker knee bend!

        ctx.save();
        if (dark) ctx.filter = 'brightness(0.76)';
        ctx.translate(shX, shY);
        ctx.rotate(ik.shoulderAngle - Math.PI * 0.5);
        drawKey('boss3_leg_upper', 32 * SC, 92 * SC);
        ctx.restore();

        ctx.save();
        if (dark) ctx.filter = 'brightness(0.76)';
        ctx.translate(ik.elbowX, ik.elbowY);
        ctx.rotate(ik.elbowAngle - Math.PI * 0.5);
        drawKey('boss3_leg_lower', 68 * SC, 96 * SC);
        ctx.restore();
      };
      drawMechIKLeg(Math.PI, -18 * SC, true);
      drawMechIKLeg(0, 18 * SC, false);

      const torsoBob = this.dying || this.wreckage ? 0 : Math.abs(Math.sin(this.walkPhase)) * 7;
      ctx.save();
      ctx.translate(0, -135 * SC - torsoBob + collapseDrop * 0.55);

      ctx.save();
      ctx.translate(22 * SC, -78 * SC);
      if (this.telegraphType === 'mortar') {
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 128, 46, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(-48, -88);
        ctx.stroke();
        ctx.restore();
      }
      drawKey('boss3_mortar', 74 * SC, 56 * SC);
      ctx.restore();

      drawKey('boss3_hull', 176 * SC, 136 * SC);
      this.drawScorchCracks(ctx, 0, -25 * SC, 176 * SC, 136 * SC);

      if (!this.wreckage) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.28 + Math.sin(this.bobTime * 6) * 0.14 + (this.telegraphType !== 'none' ? 0.35 : 0);
        const grad = ctx.createRadialGradient(-44 * SC, -22 * SC, 4, -44 * SC, -22 * SC, 56 * SC);
        grad.addColorStop(0, `rgba(235, 132, 42, ${pulse})`);
        grad.addColorStop(1, 'rgba(235, 132, 42, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-104 * SC, -82 * SC, 118 * SC, 118 * SC);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(-30 * SC, -24 * SC);
      ctx.rotate(this.turretAngle);
      ctx.translate(this.cannonRecoil, 0);
      if (this.telegraphType === 'cannon') this.drawTelegraphLine(ctx, -110 * SC, 0, -520);
      drawKey('boss3_cannon', 152 * SC, 54 * SC);
      ctx.restore();

      ctx.restore();
      ctx.restore();
    } else {
      // Boss 4: Obsidian Dreadnought with scrolling articulated treads & recessed blast-door core bay
      const wheelXs = [-132, -78, -26, 26, 78, 132].map((v) => v * SC);
      this.drawArticulatedTreads(ctx, this.x, seatY, 166 * SC, 48 * SC);
      for (const wx of wheelXs) {
        ctx.save();
        ctx.translate(this.x + wx, seatY - 24 * SC);
        ctx.rotate(this.wheelRot * 0.85);
        drawKey('boss4_wheel', 46 * SC, 46 * SC);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(this.x + this.hullRecoil, seatY - 28 * SC + Math.sin(this.bobTime * 10) * 0.5);
      drawKey('boss4_hull', 368 * SC, 106 * SC);
      this.drawScorchCracks(ctx, 0, -35 * SC, 368 * SC, 106 * SC);

      const bayX = -6 * SC;
      const bayY = -36 * SC;
      const bayW = 74 * SC;
      const bayH = 56 * SC;
      ctx.save();
      ctx.translate(bayX, bayY);
      ctx.fillStyle = '#0c0d10';
      ctx.fillRect(-bayW * 0.5, -bayH * 0.5, bayW, bayH);
      ctx.strokeStyle = '#383b40';
      ctx.lineWidth = 2;
      ctx.strokeRect(-bayW * 0.5, -bayH * 0.5, bayW, bayH);

      ctx.beginPath();
      ctx.rect(-bayW * 0.5 + 1, -bayH * 0.5 + 1, bayW - 2, bayH - 2);
      ctx.clip();

      if (!this.wreckage) {
        const glow = 0.25 + this.coreDoorOpen * (0.45 + Math.sin(this.bobTime * 9) * 0.16);
        const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, 48 * SC);
        gr.addColorStop(0, `rgba(235, 132, 42, ${glow})`);
        gr.addColorStop(1, 'rgba(235, 132, 42, 0)');
        ctx.fillStyle = gr;
        ctx.fillRect(-bayW * 0.5, -bayH * 0.5, bayW, bayH);
      }
      drawKey('boss4_core', 54 * SC, 48 * SC, this.wreckage ? 0 : 0.28 * this.coreDoorOpen);

      const slide = this.wreckage ? bayW * 0.44 : this.coreDoorOpen * (bayW * 0.46);
      ctx.fillStyle = '#25282e';
      ctx.fillRect(-bayW * 0.5 - slide, -bayH * 0.5, bayW * 0.5 + 1, bayH);
      ctx.fillStyle = '#3c4048';
      ctx.fillRect(-bayW * 0.5 - slide + 4, -bayH * 0.5 + 4, bayW * 0.5 - 8, 4);
      ctx.fillStyle = '#9e382e';
      ctx.fillRect(-slide - 5, -bayH * 0.5 + 10, 3, bayH - 20);
      ctx.fillStyle = '#25282e';
      ctx.fillRect(slide - 1, -bayH * 0.5, bayW * 0.5 + 1, bayH);
      ctx.fillStyle = '#3c4048';
      ctx.fillRect(slide + 4, -bayH * 0.5 + 4, bayW * 0.5 - 8, 4);
      ctx.fillStyle = '#9e382e';
      ctx.fillRect(slide + 2, -bayH * 0.5 + 10, 3, bayH - 20);
      ctx.restore();

      ctx.strokeStyle = this.coreDoorOpen > 0.5 && !this.wreckage ? 'rgba(224, 142, 48, 0.85)' : 'rgba(130, 134, 140, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bayX - bayW * 0.5 - 2, bayY - bayH * 0.5 - 2, bayW + 4, bayH + 4);
      ctx.restore();

      if (!turretBlastedOff) {
        ctx.save();
        ctx.translate(this.x + 8 * SC + this.hullRecoil * 0.7, seatY - 122 * SC);
        ctx.save();
        ctx.translate(-34 * SC, -14 * SC);
        ctx.rotate(this.turretAngle);
        ctx.translate(this.cannonRecoil, 0);
        if (this.telegraphType === 'cannon') this.drawTelegraphLine(ctx, -140 * SC, 0, -560);
        drawKey('boss4_cannon', 180 * SC, 32 * SC);
        ctx.restore();
        drawKey('boss4_turret', 166 * SC, 82 * SC);
        ctx.restore();
      }
    }

    // Render detached spinning turrets / snapped helicopter rotors on top
    for (const dp of this.detached) {
      ctx.save();
      ctx.translate(dp.x, dp.y);
      ctx.rotate(dp.rot);
      drawKey(dp.key, dp.w, dp.h);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTelegraphLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(224, 98, 48, 0.78)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0);
    ctx.stroke();
    ctx.restore();
  }
}
