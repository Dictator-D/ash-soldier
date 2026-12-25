import { PHYSICS } from '../config/physicsConfig';
import type { EnemyType, PlatformDef } from '../config/campaign';
import { updateFacingWithHysteresis } from './SkeletonRig';

export type EnemyAIState =
  | 'PATROL'
  | 'SEEK_COVER'
  | 'CROUCH_COVER'
  | 'PEEK_FIRE'
  | 'RELOAD'
  | 'EVADE'
  | 'ADVANCE'
  | 'RETREAT'
  | 'DASH'
  | 'LOCK_ON';

export interface EnemyActor {
  id: number;
  zoneIdx: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  onGround: boolean;
  gaitPhase: number;
  gaitBlend: number;
  crouchBlend: number;
  airBlend: number;
  aimAngle: number;
  recoilOffset: number;
  recoilLift: number;
  hitFlash: number;
  flinchAngle: number;
  reloadBlend: number;
  throwBlend: number;
  telegraphBlend: number;
  breathTime: number;
  aiState: EnemyAIState;
  alerted: boolean;
  stateTimer: number;
  fireCd: number;
  ammo: number;
  maxAmmo: number;
  burstLeft: number;
  telegraphTimer: number;
  dashCd: number;
  homeX: number;
  targetCoverX: number | null;
  alive: boolean;
  grenadeCue?: { targetX: number; targetY: number; timer: number };
}

export interface AIWorldView {
  dt: number;
  playerX: number;
  playerY: number;
  camX: number;
  viewW: number;
  zoneMinX: number;
  zoneMaxX: number;
  levelWidth: number;
  platforms: PlatformDef[];
  coverPositions: Array<{ x: number; w: number }>;
  playerGrenades: Array<{ x: number; y: number }>;
  onFire: (e: EnemyActor) => void;
}

export function stepEnemyAI(e: EnemyActor, w: AIWorldView): void {
  const { dt, playerX, playerY, camX, viewW, platforms, coverPositions, playerGrenades } = w;
  if (!e.alive) return;

  e.breathTime += dt;
  e.hitFlash = Math.max(0, e.hitFlash - dt * 5.5);
  e.flinchAngle *= Math.pow(0.05, dt);
  e.recoilOffset = Math.max(0, e.recoilOffset - dt * 44);
  e.recoilLift *= Math.pow(0.005, dt);
  e.throwBlend = Math.max(0, e.throwBlend - dt * 3.5);
  e.fireCd = Math.max(0, e.fireCd - dt);
  e.dashCd = Math.max(0, e.dashCd - dt);
  e.stateTimer -= dt;
  if (e.grenadeCue) {
    e.grenadeCue.timer -= dt;
    if (e.grenadeCue.timer <= 0) e.grenadeCue = undefined;
  }

  const dx = playerX - e.x;
  const dy = playerY - 50 - (e.y - e.h * 0.58);
  const dist = Math.hypot(dx, dy);
  const screenRightSafeX = camX + viewW * 0.72; // Enemies walk clearly inside 72% viewport width before holding!

  if (dist < 760) e.alerted = true;

  // Immediate priority: grenade evasion dive/sprint
  const nearGren = playerGrenades.find((g) => Math.hypot(g.x - e.x, g.y - e.y) < 155);
  if (nearGren) {
    e.aiState = 'EVADE';
    const fleeDir = e.x >= nearGren.x ? 1 : -1;
    e.vx = fleeDir * (e.type === 'heavy' ? 120 : 235);
    e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 10);
    if (e.type !== 'heavy' && e.onGround && Math.abs(e.x - nearGren.x) < 82) {
      e.vy = -370;
      e.onGround = false;
    }
    e.telegraphBlend = 0;
  } else if (e.alerted) {
    e.aimAngle = Math.atan2(dy, dx);
    e.facing = updateFacingWithHysteresis(e.facing, e.aimAngle);

    // Pull right-edge enemies into visible safe combat frame before camping
    if (e.x > screenRightSafeX && e.x < camX + viewW + 140) {
      e.aiState = 'ADVANCE';
      e.vx = -140;
      e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 8);
    } else if (e.aiState === 'RELOAD') {
      e.vx *= Math.pow(0.02, dt);
      e.crouchBlend += (1 - e.crouchBlend) * Math.min(1, dt * 10);
      e.reloadBlend += (1 - e.reloadBlend) * Math.min(1, dt * 8);
      if (e.stateTimer <= 0) {
        e.ammo = e.maxAmmo;
        e.reloadBlend = 0;
        e.aiState = e.type === 'rifleman' ? 'SEEK_COVER' : 'ADVANCE';
        e.stateTimer = 0.8;
      }
    } else if (e.type === 'rifleman') {
      stepRifleman(e, dt, dx, dist, coverPositions, w.onFire);
    } else if (e.type === 'grenadier') {
      stepGrenadier(e, dt, dx, dist, playerX, playerY, w.onFire);
    } else if (e.type === 'rocket') {
      stepRocketTrooper(e, dt, dx, dist, w.onFire);
    } else if (e.type === 'heavy') {
      stepHeavyGunner(e, dt, dx, dist, w.onFire);
    } else {
      stepEliteCommando(e, dt, dx, dist, platforms, playerY, w.onFire);
    }
  } else {
    // Calm patrol
    if (e.stateTimer <= 0) {
      e.stateTimer = 2.0 + Math.random() * 1.5;
      const dir = e.x > e.homeX + 42 ? -1 : e.x < e.homeX - 42 ? 1 : Math.random() < 0.5 ? 1 : -1;
      e.vx = dir * 48;
      e.facing = dir as 1 | -1;
      e.aimAngle = e.facing === 1 ? 0 : Math.PI;
    }
  }

  // Gravity & one-way walkway physics bounded softly inside active zone
  const prevY = e.y;
  e.vy = Math.min(PHYSICS.MAX_FALL_SPEED, e.vy + PHYSICS.ENEMY_GRAVITY * dt);
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  const minBound = Math.max(40, w.zoneMinX + 24);
  const maxBound = Math.min(w.levelWidth - 40, w.zoneMaxX - 24);
  e.x = Math.max(minBound, Math.min(maxBound, e.x));
  e.onGround = false;

  if (e.vy >= 0) {
    for (const plat of platforms) {
      if (e.x >= plat.x && e.x <= plat.x + plat.w && prevY <= plat.y + 8 && e.y >= plat.y) {
        e.y = plat.y;
        e.vy = 0;
        e.onGround = true;
        break;
      }
    }
  }
  if (e.y >= PHYSICS.GROUND_Y) {
    e.y = PHYSICS.GROUND_Y;
    e.vy = 0;
    e.onGround = true;
  }

  const spdR = Math.min(1, Math.abs(e.vx) / 115);
  e.gaitBlend += (spdR - e.gaitBlend) * Math.min(1, dt * 12);
  e.airBlend = e.onGround ? 0 : 1;
  if (spdR > 0.1) e.gaitPhase += dt * (4 + spdR * 6.5);
}

function stepRifleman(
  e: EnemyActor,
  dt: number,
  dx: number,
  dist: number,
  covers: Array<{ x: number; w: number }>,
  onFire: (e: EnemyActor) => void,
): void {
  // Reposition if flanked / player rushed close
  if (dist < 130) {
    e.aiState = 'RETREAT';
    e.vx = -Math.sign(dx || 1) * 140;
    e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 10);
    return;
  }

  if (e.targetCoverX === null) {
    const best = covers
      .filter((c) => Math.abs(c.x - e.x) < 260)
      .sort((a, b) => Math.abs(a.x - e.x) - Math.abs(b.x - e.x))[0];
    if (best) {
      // Stand behind cover relative to player direction
      const side = dx < 0 ? 1 : -1;
      e.targetCoverX = best.x + side * (best.w * 0.42 + 12);
    }
  }

  if (e.aiState !== 'CROUCH_COVER' && e.aiState !== 'PEEK_FIRE') {
    if (e.targetCoverX !== null && Math.abs(e.targetCoverX - e.x) > 16) {
      e.aiState = 'SEEK_COVER';
      e.vx = Math.sign(e.targetCoverX - e.x) * 125;
      e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 8);
      return;
    }
    e.aiState = 'CROUCH_COVER';
    e.stateTimer = 0.75 + Math.random() * 0.55;
  }

  if (e.aiState === 'CROUCH_COVER') {
    e.vx *= Math.pow(0.02, dt);
    e.crouchBlend += ((e.targetCoverX !== null ? 1 : 0) - e.crouchBlend) * Math.min(1, dt * 10);
    e.telegraphBlend = Math.max(0, e.telegraphBlend - dt * 4);
    if (e.stateTimer <= 0 && dist < 640) {
      e.aiState = 'PEEK_FIRE';
      e.stateTimer = 1.25;
      e.telegraphTimer = 0.32; // brief aim glint before 3-round burst!
      e.telegraphBlend = 0.65;
      e.burstLeft = 3;
    }
  } else if (e.aiState === 'PEEK_FIRE') {
    e.vx *= Math.pow(0.02, dt);
    e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 12);
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      e.telegraphBlend = 0.85;
    } else if (e.burstLeft > 0 && e.fireCd <= 0) {
      e.telegraphBlend = 0.2;
      e.burstLeft--;
      onFire(e);
      e.fireCd = 0.16;
    } else if (e.burstLeft <= 0 || e.stateTimer <= 0) {
      e.telegraphBlend = 0;
      if (e.ammo <= 0) {
        e.aiState = 'RELOAD';
        e.stateTimer = 1.85;
      } else {
        e.aiState = 'CROUCH_COVER';
        e.stateTimer = 0.9 + Math.random() * 0.65;
      }
    }
  }
}

function stepGrenadier(
  e: EnemyActor,
  dt: number,
  dx: number,
  dist: number,
  playerX: number,
  playerY: number,
  onFire: (e: EnemyActor) => void,
): void {
  if (dist < 190) {
    e.vx = -Math.sign(dx || 1) * 122;
  } else if (dist > 470) {
    e.vx = Math.sign(dx || 1) * 95;
  } else {
    e.vx *= Math.pow(0.02, dt);
  }
  e.crouchBlend += (0 - e.crouchBlend) * Math.min(1, dt * 8);

  if (e.telegraphTimer > 0) {
    e.telegraphTimer -= dt;
    e.telegraphBlend = 0.72;
    e.grenadeCue = { targetX: playerX, targetY: playerY, timer: e.telegraphTimer };
    if (e.telegraphTimer <= 0) {
      e.telegraphBlend = 0;
      onFire(e);
      e.fireCd = 3.6;
    }
  } else if (dist < 580 && e.fireCd <= 0) {
    e.telegraphTimer = 0.72;
    e.grenadeCue = { targetX: playerX, targetY: playerY, timer: 0.72 };
  }
}

function stepRocketTrooper(
  e: EnemyActor,
  dt: number,
  dx: number,
  dist: number,
  onFire: (e: EnemyActor) => void,
): void {
  if (dist < 240) {
    e.vx = -Math.sign(dx || 1) * 100;
  } else if (dist > 560) {
    e.vx = Math.sign(dx || 1) * 85;
  } else {
    e.vx *= Math.pow(0.02, dt);
  }
  if (e.telegraphTimer > 0) {
    e.aiState = 'LOCK_ON';
    e.telegraphTimer -= dt;
    // Crisp 0.65s red lock-on laser cue tracking then brief hold
    e.telegraphBlend = e.telegraphTimer < 0.18 ? 1.0 : 0.6;
    if (e.telegraphTimer <= 0) {
      e.telegraphBlend = 0;
      onFire(e);
      e.fireCd = 3.4;
      e.aiState = 'ADVANCE';
    }
  } else if (dist < 650 && e.fireCd <= 0) {
    e.telegraphTimer = 0.68;
  }
}

function stepHeavyGunner(
  e: EnemyActor,
  dt: number,
  dx: number,
  dist: number,
  onFire: (e: EnemyActor) => void,
): void {
  // Steadily marches with ballistic shield front facing player
  if (dist > 250) {
    e.vx = Math.sign(dx || 1) * 52;
  } else {
    e.vx *= Math.pow(0.02, dt);
  }
  e.crouchBlend = 0;

  if (e.telegraphTimer > 0) {
    e.telegraphTimer -= dt;
    e.telegraphBlend = 0.78;
    if (e.telegraphTimer <= 0) {
      e.burstLeft = 5;
      e.fireCd = 0.08;
    }
  } else if (e.burstLeft > 0) {
    if (e.fireCd <= 0) {
      e.burstLeft--;
      onFire(e);
      e.fireCd = 0.15;
    }
    if (e.burstLeft <= 0) {
      e.telegraphBlend = 0;
      e.fireCd = 2.65;
    }
  } else if (dist < 610 && e.fireCd <= 0) {
    e.telegraphTimer = 0.52;
  }
}

function stepEliteCommando(
  e: EnemyActor,
  dt: number,
  dx: number,
  dist: number,
  platforms: PlatformDef[],
  playerY: number,
  onFire: (e: EnemyActor) => void,
): void {
  // Evasive dash after getting hit
  if (e.hitFlash > 0.65 && e.dashCd <= 0 && e.onGround) {
    e.aiState = 'DASH';
    e.vx = (dx > 0 ? -1 : 1) * 290;
    e.vy = -240;
    e.onGround = false;
    e.dashCd = 2.4;
    e.stateTimer = 0.34;
    return;
  }

  if (e.aiState === 'DASH' && e.stateTimer > 0) {
    return;
  }

  // Jump onto overhead platform if player is elevated or flanking opportunity exists
  if (e.onGround && playerY < e.y - 60 && e.fireCd > 0.4) {
    const plat = platforms.find((p) => e.x >= p.x - 20 && e.x <= p.x + p.w + 20 && p.y < e.y - 40);
    if (plat) {
      e.vy = -685;
      e.onGround = false;
    }
  }

  const desired = dist > 280 ? Math.sign(dx || 1) * 142 : dist < 140 ? -Math.sign(dx || 1) * 130 : 0;
  e.vx += (desired - e.vx) * Math.min(1, dt * 8);

  if (e.burstLeft > 0) {
    if (e.fireCd <= 0) {
      e.burstLeft--;
      onFire(e);
      e.fireCd = 0.14;
    }
    if (e.burstLeft <= 0) {
      e.fireCd = 1.65;
    }
  } else if (dist < 620 && e.fireCd <= 0) {
    e.burstLeft = 3;
    e.fireCd = 0.05;
  }
}
