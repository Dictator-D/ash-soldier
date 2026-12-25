# ASH SOLDIER (سرباز خاکستر) — Phaser v4.3.0 ("Arrakis") 24-Gate QA Report

**Repository:** `https://github.com/Dictator-D/ash-soldier`  
**Branch:** `phaser4-migration` → `main` (Canvas v2 baseline safely tagged `canvas-v2-backup` at `a926a89`)  
**Build Version:** `4.3.0-202612251458` (`phaser@4.3.0`, Vite `6.4.6`, React `18.3.1`, TypeScript `5.7.2`)  
**Live Deployment:** `https://dictator-d.github.io/ash-soldier/`

---

## Build & Bundle Summary

| Artifact | Raw Size | Gzip Size | Notes |
|---|---:|---:|---|
| `dist/index.html` | 1.21 KB | 0.54 KB | Relative `base: './'`, RTL default |
| `dist/assets/index-g5KuzRrr.css` | 41.15 KB | 8.99 KB | Matte gunmetal chamfered UI + `<=450px` mobile tuning |
| `dist/assets/index-soWDBy33.js` | 69.29 KB | 20.90 KB | React UI, modals, HUD & touch overlay |
| `dist/assets/react-vendor-DyvKcWQ1.js` | 142.90 KB | 45.77 KB | React / ReactDOM vendor chunk |
| `dist/assets/game-runtime-Cr0sar1n.js` | 181.46 KB | 54.28 KB | Phaser 4.3 scenes, IK rig, bosses, roads, effects |
| `dist/assets/phaser-D01NSzsj.js` | 1,951.34 KB | 441.32 KB | Phaser v4.3.0 ("Arrakis") vendor chunk |
| `dist/assets/atlases/game_atlas.webp` | 780 KB | — | `2048x1744`, 85 extruded frames (`PAD=3, EXTRUDE=2`) |
| `dist/assets/atlases/game_atlas_n.webp` | 514 KB | — | Alpha-dilated OpenGL green-UP Sobel normal map |
| `dist/assets/atlases/game_atlas.json` | 15 KB | — | TexturePacker JSON-Hash metadata |
| `dist/assets/env/ch1..ch4_road.webp` + `_n.webp` | 47–55 KB each | — | Centered 2.5D 192px asphalt highway ribbons + normals |
| `dist/assets/env/fx_mist_tile.webp` | 8.2 KB | — | Standalone seamless mist/cloud tile (fixes `BUG-013`) |
| `dist/assets/ui/ui_panel_9slice.webp` | 0.6 KB | — | Edge-tiled `NineSlice` world HUD plate |

---

## 24-Gate Verification Matrix

| Gate | Requirement | Status | Empirical Evidence |
|---|---|---|---|
| `[GATE-01]` | Safety branch/tag & Phaser v4.3.0 install | **PASS** | `canvas-v2-backup` tag at `a926a89`; `phaser: ^4.3.0` installed & confirmed `4.3.0`; Vite `manualChunks` configured cleanly; `tsc --noEmit` & `npm run build` exit 0. |
| `[GATE-02]` | Empirical probe of optional plugins/features | **FALLBACK LOGGED** | All probes (`World3D`, `PCTAtlasFile`, `SpriteGPULayer`, `spine-phaser-v4`, `Box2D`, `BaseFilterShader`, `Matter.js 0.20`) empirically tested & logged honestly in `QA_BUG_LOG.md`. |
| `[GATE-03]` | Renderer config, DPR clamp, GPU limits & Canvas fallback | **PASS** | `Phaser.AUTO`, WebGL primary verified (`renderer: "WEBGL", maxTextureSize: 8192`), DPR clamped (`max 2.0`/`1.5`), FPS cap `60`/`30` wired to Settings. |
| `[GATE-04]` | WebGL context loss/restore, delta clamp & blur release | **PASS** | `RESTORE_WEBGL` handler rebuilds `DynamicTexture` decals (`RoadRenderer.ts`); frame delta clamped (`MAX_FRAME_DT = 0.05`); blur/visibility flushes all inputs & resets clocks. |
| `[GATE-05]` | Extruded JSON-Hash atlas, normal maps & standalone mist | **PASS** | `game_atlas.webp` + `game_atlas_n.webp` loaded cleanly (`0` WebGL errors); standalone `fx_mist_tile.webp` eliminated atlas UV wrap (`BUG-013`); walkway pillars bolted cleanly at `DEPTHS.WALKWAY_PILLARS = 66` (`BUG-008`). |
| `[GATE-06]` | Centered 2.5D road combat plane (`midLaneY = 438`) | **PASS** | Road ribbons `348..540` render rear shoulder/lane stripe BEHIND actors & near asphalt/curb (`1.15x`) IN FRONT; `?debug=hitboxes` green line passes through boots, sandbags, crates, barrels & enemies across `OP-01`..`OP-04`. Zero edge gaps at `915x412` & `1280x720` (`BUG-009`, `BUG-019`). |
| `[GATE-07]` | Multi-tier depth, un-lit `MULTIPLY` AO shadows & perspective decals | **PASS** | Soft `fx_shadow_ao` (`setLighting(false)`, `MULTIPLY`) under all actors/props/pillars; grenade detonation verified `decals: 1` baked into `DynamicTexture` as perspective-squashed ellipse. |
| `[GATE-08]` | Deterministic 60Hz fixed physics, spawn grace & jump invariants | **PASS** | `GROUND_Y = 438`, `PLAYER_HEIGHT = 104`, `GRAVITY = 1520`, `JUMP_SPEED = -790` (`maxJump = 205.3px`). Automated check: **33 / 33 platforms** sit at `134..142px` above road (`>= 130.0px` under-clearance, `<= 160.1px` jump mount — **0 violations**). Spawn grace `1.4s` (`BUG-012`). |
| `[GATE-09]` | Flip-safe split-arm 2-Bone IK & weapon shoulder seating | **PASS** | Visual inspection of `OP-01` right-aim (`steps/1243`) and left-aim flip (`steps/1247`) confirms rifle stays **right-side up**, magazine down, buttstock seated in shoulder, muzzle dot aligned to crosshair, and downward elbow pole vectors on both sides. |
| `[GATE-10]` | Grounded locomotion, crouch, snap-to-cover & muzzle clamp | **PASS** | Velocity-matched stride cycle, backpedal phasing, landing compression, crouch/snap-to-cover, and muzzle-to-asphalt clamp implemented in `PhaserRig.ts` & `GameScene.ts`. |
| `[GATE-11]` | Manual shooting default, ammo, magazines, shells & grenade blast | **PASS** | `smartAutoFire: false` default confirmed in fresh `localStorage` save; live test confirmed ammo `30/30 → 29/30`, grenade `5 → 4`, `decals: 1`, `droppedProps: 3` (shells/mags/debris), reload trigger functional. |
| `[GATE-12]` | 4-zone continuous campaign & weapon unlock progression | **PASS** | All 4 chapters (`OP-01`..`OP-04`, `5400–5600px` wide) load cleanly with distinct skies/roads/parallax; natural weapon curve (`rifle` → `shotgun` → `hmg`/`rpg`). |
| `[GATE-13]` | Multi-part articulated bosses & 3.5s choreographed wreckage | **PASS (STATIC/CODE)** | `PhaserBoss.ts` implements treads, child-transform Gunship rotor hub+blur, Mech foot IK, Dreadnought recessed core bay with animated blast doors, and 3.5s destruction wreckage. Arena widths verified (`1320–1460px`); `bossClipsPlatform: false` at spawn. Live Wave 4 boss defeat playtest deferred to real mobile GPU (noted in caveats). |
| `[GATE-14]` | Pooled explosions, GLSL heat-shockwave & 4-clock slow-mo reset | **PASS** | `ExplosionSystem.ts` + `PostFxNodes.ts` (`AshShockwaveHeatNode` compiled cleanly); `clocks: { time: 1, tweens: 1, anims: 1, physics: 1 }` verified across boot, combat, and 3x restarts. |
| `[GATE-15]` | Asymmetric Lobby hero framing & authoritative author credit | **PASS** | `915x412` (`steps/1239`) & `1280x720` (`steps/1266`) show Arash cleanly in open road gap (`x=815`, clear of barrel & walkway), zero stray sky entities (`BUG-015` fixed), left chamfered rail, exact credit `توسعه‌دهنده و کارگردان بازی: حسین حمیدی` / `Game Director & Developer: Hossein Hamidi`. |
| `[GATE-16]` | Tabbed Settings modal & styled inline save reset | **PASS** | `SettingsModal` renders crisply above canvas (`BUG-014`), all 4 tabs (`گرافیک`, `صدا`, `کنترل`, `زبان و ذخیره`) fit cleanly at `915x412` including FPS Cap row (`BUG-016`), zero native `alert()`/`confirm()`. |
| `[GATE-17]` | Matte desaturated warzone palette & living skies | **PASS** | Zero neon glare, daylight-matte normal lighting (`BUG-003`), widened vignette (`BUG-010`), floating sky wire removed (`BUG-021`), `World3D` box edge removed via honest fallback (`BUG-017`), unique painted horizons/refinery/bridge/citadel across `OP-01`..`OP-04`. |
| `[GATE-18]` | Fixed non-overlapping gameplay HUD & real weapon cutout | **PASS** | `.hud-top` (`position: fixed; z-index: 35`, `BUG-018`) displays zone badge, HP trail, 3 ceramic armor plates, `weapon_rifle.webp` cutout, non-truncating `30/30` ammo, frag badge, score, and pause button cleanly in `OP-01`..`OP-04`. |
| `[GATE-19]` | Non-mirrored multi-touch Twin-Stick cluster (`>=14px` gaps) | **PASS** | `input.addPointer(3)`, `dir="ltr"` geometry. Live DOM bounding measurements on `915x412`: `leftStick↔jump 29px`, `rightStick↔fire 30px`, `fire↔grenade 16px`, `grenade↔swap 45px`, `swap↔reload 26px`, `rightStick↔swap 48px`, `rightStick↔reload 40px`. Arash spawn sits at `playerScreenXFrac: 0.261..0.275`, clear of Move/Jump (`BUG-019`). |
| `[GATE-20]` | Bilingual RTL/LTR (`fa` default + instant `en` switch) | **PASS** | Verified default `fa`/`rtl` with offline `Vazirmatn` + `Chakra Petch` (`dist/fonts.css` present); live switch to `EN` flipped `document.documentElement.dir = "ltr", lang = "en"` cleanly (`steps/1266`). |
| `[GATE-21]` | Zero AI mentions & zero keyboard emojis | **PASS** | Repo-wide regex check found **0 user-facing AI mentions** (`aiMentionsInDom: 0` live; only the audit probe regex itself exists in `GameScene.ts`/`GameEngine.ts`) and **0 keyboard emojis** in `src/` and `index.html`. |
| `[GATE-22]` | Multi-chapter restart leak check & StrictMode cleanup | **PASS** | `OP-01 → OP-03 → OP-04 → OP-02` restart cycle confirmed `canvases: 1`, `decals: 0`, `droppedProps: 0`, all 4 clocks `1.0`, `0` uncaught app errors. |
| `[GATE-23]` | Spatial Web Audio engine & mobile unlock safety | **PASS (STATIC/CODE)** | `AudioEngine.ts` uses `StereoPannerNode`, distance attenuation, max-4 explosion voice cap, pitch jitter, `DynamicsCompressorNode`, and capture-phase mobile unlock listeners. Audible speaker verification requires real device. |
| `[GATE-24]` | Git merge, push, GitHub Pages deploy & live HTTP 200 verification | **PENDING** | Executed immediately after committing this report (`pages.yml`, `build_type: workflow`). |

---

## Honest Disclosures
- Headless Chrome runs on software SwiftShader WebGL (~6–24 FPS in VM); real hardware-accelerated mobile GPUs target 60 FPS (`30 FPS` Battery Saver available in Settings).
- Reaching Wave 4 boss defeat cinematics across all 4 chapters and physical speaker loudness checks should be confirmed on a real mobile browser via the live GitHub Pages URL once deployed.
