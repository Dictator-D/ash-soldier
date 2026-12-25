// Tunable deterministic 60Hz physics, centered 2.5D road metrics, scaled-up character geometry (+30%),
// ballistics, and camera configuration. Shared across Arcade, Matter.js floor, and Lobby stance!

import { ROAD_METRICS } from '../data/atlasManifest';

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,

  // World scale (virtual vertical height in world units so gameplay matches across aspect ratios)
  VIRTUAL_HEIGHT: 540,
  ROAD_TOP_Y: ROAD_METRICS.roadTopY,     // 348
  ROAD_HEIGHT: ROAD_METRICS.roadHeight,  // 192
  FAR_EDGE_Y: ROAD_METRICS.farEdgeY,     // 366
  GROUND_Y: ROAD_METRICS.midLaneY,       // 438 (~50% inside visible 134px road asphalt!)
  NEAR_CURB_Y: ROAD_METRICS.nearCurbY,   // 500

  // Character visual & hitbox scale (Arash stands ~19.3%–22% of mobile landscape viewport height!)
  CHARACTER_SCALE: 1.30,
  PLAYER_WIDTH: 44,
  PLAYER_HEIGHT: 104,
  PLAYER_CROUCH_HEIGHT: 70,
  MAX_RUN_SPEED: 326,
  BACKPEDAL_MULT: 0.80,
  CROUCH_SPEED_MULT: 0.50,
  GROUND_ACCEL: 2600,
  GROUND_DECEL: 2950,
  AIR_ACCEL: 1750,
  AIR_DRAG: 420,
  GRAVITY: 1520,
  MAX_FALL_SPEED: 940,

  // Jump feel: apex = 790^2 / (2*1520) = 205.3px -> 0.78x = 160.1px; 1.25x PLAYER_HEIGHT = 130px
  // Elevated walkway decks sit at y = 296..304 (134..142px above midLaneY=438 -> satisfies BOTH invariants!)
  JUMP_SPEED: -790,
  JUMP_CUT_MULT: 0.44, // variable jump height on early release
  COYOTE_TIME: 0.11,
  JUMP_BUFFER: 0.12,
  DROP_THROUGH_TIME: 0.24,

  // Combat & knockback
  HIT_INVULN_TIME: 0.55,
  ENEMY_GRAVITY: 1520,

  // Grenade physics
  GRENADE_SPEED_MIN: 410,
  GRENADE_SPEED_MAX: 820,
  GRENADE_GRAVITY: 980,
  GRENADE_RESTITUTION: 0.48,
  GRENADE_FRICTION: 0.74,
  GRENADE_FUSE: 2.15,
  GRENADE_RADIUS: 168,
  GRENADE_DAMAGE: 148,
  GRENADE_KNOCKBACK: 485,
  GRENADE_PLAYER_INHERIT: 0.35,

  // Fuel barrel chain reaction
  BARREL_BLAST_RADIUS: 178,
  BARREL_BLAST_DAMAGE: 175,
  BARREL_IGNITE_DELAY: 0.42,

  // Shell casing & magazine physics
  SHELL_GRAVITY: 1080,
  SHELL_RESTITUTION: 0.42,
  SHELL_LIFE: 3.4,

  // Hitstop & synchronized 4-clock slow-motion
  HITSTOP_HEAVY: 0.036,
  HITSTOP_BOSS_PHASE: 0.055,
  HITSTOP_BOSS_DEATH: 0.085,
  SLOWMO_FACTOR: 0.35,
  SLOWMO_DURATION_MS: 360,

  // Camera framing
  CAMERA_LOOKAHEAD_X: 150,
  CAMERA_LOOKAHEAD_Y: 32,
  CAMERA_SMOOTH_X: 6.5,
  CAMERA_SMOOTH_Y: 5.5,
  CAMERA_DEADZONE_Y: 30,
  AIM_ASSIST_CONE_RAD: (5.8 * Math.PI) / 180,
  AIM_ASSIST_RANGE: 690,
} as const;
