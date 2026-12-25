# ASH SOLDIER (سرباز خاکستر) — Phaser v4.3.0 Migration QA Bug Log & Probe Matrix

**Branch:** `phaser4-migration` (safety baseline tagged `canvas-v2-backup` at commit `a926a89`)  
**Engine Target:** `phaser@4.3.0` ("Arrakis") — WebGL primary (`Phaser.AUTO` with graceful Canvas fallback)  
**Test Profiles:** Mobile Landscape `915x412` (`forceTouch`) & Desktop `1280x720`

---

## Empirical Feature & Optional Plugin Probes (`[GATE-02]`)

| Capability | Empirical Check Performed | Result | Action / Fallback Decision |
|---|---|---|---|
| **Phaser v4.3.0 ("Arrakis")** | `npm install phaser@latest` → `package.json` `^4.3.0`, verified `node_modules/phaser/package.json` = `4.3.0`, inspected official skills in `node_modules/phaser/skills/` | PASS | Core runtime target confirmed (`dist/phaser.esm.js`). |
| **`spine-phaser-v4` Skeletal Runtimes** | Scanned repo for `*.skel`, `*.atlas`, `*spine*`, checked `package.json` dependencies | UNAVAILABLE | No commercial Spine license or `.skel`/`.atlas` rig assets exist in repo. **Fallback:** Analytical flip-safe split-arm **2-Bone IK** with downward elbow pole vectors, shoulder-pocket buttstock seating, and rounded joint caps (`PhaserRig.ts`). |
| **Box2D (`@phaser-ae/physics-box2d`)** | Scanned repo for `*box2d*`, checked `package.json` (paid Phaser AE module not installed) | UNAVAILABLE | Do NOT install or assume paid `@phaser-ae/physics-box2d`. **Fallback:** Built-in **`Phaser.Physics.Arcade`** (primary deterministic combat/platformer physics) + built-in **`Matter.js 0.20`** (selective secondary rigid bodies in `High`/`Ultra` for turrets, mags, barrel husks, chains, explosive ragdolls). |
| **PCT Atlas Format (`this.load.atlasPCT`)** | Read `node_modules/phaser/src/loader/filetypes/PCTAtlasFile.js` lines 121–230 and PCT spec header | PARTIAL | `PCTAtlasFile` calls `new ImageFile(loader, imageKey, textureURL, textureXhrSettings)` without `[diffuse, normal]` array support; normal map pairing requires manual secondary load + `setDataSource`. **Fallback:** Extruded TexturePacker **JSON-Hash Atlas** (`game_atlas.webp` + `game_atlas_n.webp` + `game_atlas.json`) via native `this.load.atlas('game_atlas', ['game_atlas.webp', 'game_atlas_n.webp'], 'game_atlas.json')`, guaranteeing single-pass batched normal-mapped lighting. |
| **`World3D` (`this.add.world3D`)** | Inspected `skills/world3d/SKILL.md` and confirmed `src/phaser-no-3d.js` exists in package | PENDING RUNTIME PROBE | Will empirically test a subtle matte brutalist `World3D` diorama backdrop in `OP-04` Ultra inside Headless Chrome and compare visual cohesion + FPS; if it hurts FPS or looks low-poly vs painted 2D art, fall back cleanly to pure 2D GLSL fog/god-rays/Stencil/`addConeLight` layers. |
| **`SpriteGPULayer`** | Listed in Phaser 4.3 `v4-new-features` skill (WebGL-only) | PENDING RUNTIME PROBE | Will probe in `BackgroundEvents.ts` under WebGL for high-count ambient ash/dust/fallout particles with `ParticleEmitter` fallback on Canvas/Balanced. |
| **Custom Render Nodes / GLSL Filters** | Read `skills/custom-rendering/SKILL.md` (`BaseFilterShader` + `Phaser.Filters.Controller`, premultiplied output, `#pragma phaserTemplate(shaderName)`) | PENDING RUNTIME PROBE | Will implement heat-haze + shockwave distortion filter with `highp`/`mediump` & `NaN` guards and verify compilation + visual output in Headless Chrome. |
| **Matter.js 0.20** | Read `skills/physics-matter/SKILL.md` (notes 4.3 `restingThresh` default 2 / 2.449; `gravityScale` fixed; `engine.timing.timeScale`) | PASS (API VERIFIED) | Will use `restingThresh: 4, restingThreshTangent: 6` for crisp debris settling, and isolate Matter debris from Arcade actors (never two physics bodies on same object). |

---

## Defect & Iteration Log

*(Populated live during implementation and the 24-Gate QA Audit.)*

| ID | Gate | Severity | Component | Description | Fix Attempt & Verification | Status |
|---|---|---|---|---|---|---|
| `BUG-001` | Pre-migration Visual Defect | CRITICAL | `RoadRenderer` / `ch*_ground.webp` | Previous Canvas v2 build anchored entities on the top 4px edge of `ch1..ch4_ground.webp`, making soldiers walk along the rear curb/shoulder instead of inside the highway asphalt. | `scripts/build_phaser_assets.py` synthesizes centered 2.5D 192px-tall road ribbons (`ch*_road.webp` + `ch*_road_n.webp`) from real painted textures with `farShoulder`, `roadBackAsphalt` (lane stripe/ruts), `midLaneY = 438` (~50% road depth), `nearLaneAsphalt`, and `foregroundCurb`. Pending runtime screenshot proof. | IN PROGRESS |
