// Tunable deterministic 60Hz physics, scaled-up character geometry (+23%), ballistics, and camera configuration

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,

  // World scale (virtual vertical height in world units so gameplay matches across aspect ratios)
  VIRTUAL_HEIGHT: 540,
  GROUND_Y: 462, // walkable road surface centerline (boots & treads seat ~5px inside visual road surface strip)

  // Character visual & hitbox scale (Arash stands ~18.9% of viewport height on 915x412!)
  CHARACTER_SCALE: 1.24,
  PLAYER_WIDTH: 42,
  PLAYER_HEIGHT: 100,
  PLAYER_CROUCH_HEIGHT: 68,
  MAX_RUN_SPEED: 320,
  BACKPEDAL_MULT: 0.80,
  CROUCH_SPEED_MULT: 0.50,
  GROUND_ACCEL: 2550,
  GROUND_DECEL: 2900,
  AIR_ACCEL: 1700,
  AIR_DRAG: 420,
  GRAVITY: 1520,
  MAX_FALL_SPEED: 920,

  // Jump feel: apex = 760^2 / (2*1520) = 190px -> 0.78x = 148.2px; 1.25x PLAYER_HEIGHT = 125px
  // Elevated walkway decks sit at y = 324..330 (132..138px above groundY=462 -> satisfies BOTH invariants!)
  JUMP_SPEED: -760,
  JUMP_CUT_MULT: 0.44, // variable jump height on early release
  COYOTE_TIME: 0.11,
  JUMP_BUFFER: 0.12,
  DROP_THROUGH_TIME: 0.24,

  // Combat & knockback
  HIT_INVULN_TIME: 0.55,
  ENEMY_GRAVITY: 1520,

  // Grenade physics
  GRENADE_SPEED_MIN: 400,
  GRENADE_SPEED_MAX: 800,
  GRENADE_GRAVITY: 980,
  GRENADE_RESTITUTION: 0.48,
  GRENADE_FRICTION: 0.74,
  GRENADE_FUSE: 2.15,
  GRENADE_RADIUS: 165,
  GRENADE_DAMAGE: 145,
  GRENADE_KNOCKBACK: 480,
  GRENADE_PLAYER_INHERIT: 0.35,

  // Fuel barrel chain reaction
  BARREL_BLAST_RADIUS: 175,
  BARREL_BLAST_DAMAGE: 170,
  BARREL_IGNITE_DELAY: 0.42,

  // Shell casing & magazine physics
  SHELL_GRAVITY: 1080,
  SHELL_RESTITUTION: 0.42,
  SHELL_LIFE: 3.4,

  // Hitstop & camera juice
  HITSTOP_HEAVY: 0.036,
  HITSTOP_BOSS_PHASE: 0.058,
  HITSTOP_BOSS_DEATH: 0.095,
  CAMERA_LOOKAHEAD_X: 155,
  CAMERA_LOOKAHEAD_Y: 36,
  CAMERA_SMOOTH_X: 6.5,
  CAMERA_SMOOTH_Y: 5.5,
  CAMERA_DEADZONE_Y: 32,
  AIM_ASSIST_CONE_RAD: (5.8 * Math.PI) / 180,
  AIM_ASSIST_RANGE: 680,
} as const;
