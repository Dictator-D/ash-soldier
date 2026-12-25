import Phaser from 'phaser';
import { CHAPTER_GRADING } from './QualityConfig';

// Mobile-safe Phaser v4.3.0 custom Render Node filter for radial blast shockwave refraction
// and subtle OP-03 furnace heat-haze shimmer. Includes explicit NaN guards and premultiplied output.
export class ShockwaveHeatController extends Phaser.Filters.Controller {
  public time = 0;
  public hazeStrength = 0;
  public shockCenterX = 0.5;
  public shockCenterY = 0.5;
  public shockProgress = 0; // 0 = inactive, 0..1 expanding
  public shockStrength = 0;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, 'AshShockwaveHeat');
  }

  public triggerShockwave(screenNormX: number, screenNormY: number, strength = 0.018): void {
    this.shockCenterX = Math.max(0.0, Math.min(1.0, screenNormX));
    this.shockCenterY = Math.max(0.0, Math.min(1.0, 1.0 - screenNormY)); // WebGL framebuffer y=0 is bottom!
    this.shockProgress = 0.01;
    this.shockStrength = strength;
  }

  public step(dt: number): void {
    this.time = (this.time + dt) % 1000.0;
    if (this.shockProgress > 0) {
      this.shockProgress += dt * 2.5;
      if (this.shockProgress >= 1.0) {
        this.shockProgress = 0;
        this.shockStrength = 0;
      }
    }
  }
}

const SHOCKWAVE_HEAT_FRAG = `
#pragma phaserTemplate(shaderName)
precision highp float;

uniform sampler2D uMainSampler;
uniform vec2 uResolution;
uniform float uTime;
uniform float uHazeStrength;
uniform vec2 uShockCenter;
uniform float uShockProgress;
uniform float uShockStrength;

varying vec2 outTexCoord;

void main ()
{
    vec2 uv = outTexCoord;
    float aspect = max(uResolution.x / max(uResolution.y, 1.0), 0.1);

    // Subtle OP-03 atmospheric furnace heat-haze (strictly bounded, zero NaN)
    if (uHazeStrength > 0.0001) {
        float heightMask = smoothstep(0.0, 0.55, 1.0 - uv.y);
        float waveX = sin(uv.y * 38.0 + uTime * 3.1) * 0.6 + sin(uv.x * 19.0 - uTime * 2.2) * 0.4;
        uv.x += waveX * uHazeStrength * heightMask;
    }

    // Radial expanding perspective-elliptical shockwave refraction
    if (uShockProgress > 0.001 && uShockStrength > 0.0001) {
        vec2 delta = uv - uShockCenter;
        delta.x *= aspect;
        // Squash slightly vertically to harmonize with 2.5D road pitch
        delta.y *= 1.15;
        float dist = length(delta);
        float safeDist = max(dist, 0.0005);
        float radius = uShockProgress * 0.72;
        float ringWidth = 0.085;
        float band = abs(dist - radius);
        if (band < ringWidth) {
            float falloff = 1.0 - smoothstep(0.0, ringWidth, band);
            float fade = 1.0 - uShockProgress;
            vec2 dir = delta / safeDist;
            dir.x /= aspect;
            uv -= dir * (falloff * fade * uShockStrength);
        }
    }

    uv = clamp(uv, vec2(0.001), vec2(0.999));
    vec4 color = texture2D(uMainSampler, uv);
    gl_FragColor = color;
}
`;

export class AshShockwaveHeatNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super('AshShockwaveHeat', manager, undefined, SHOCKWAVE_HEAT_FRAG);
  }

  public setupUniforms(controller: Phaser.Filters.Controller, drawingContext: Phaser.Renderer.WebGL.DrawingContext): void {
    const c = controller as ShockwaveHeatController;
    this.programManager.setUniform('uResolution', [Math.max(1, drawingContext.width), Math.max(1, drawingContext.height)]);
    this.programManager.setUniform('uTime', c.time);
    this.programManager.setUniform('uHazeStrength', c.hazeStrength);
    this.programManager.setUniform('uShockCenter', [c.shockCenterX, c.shockCenterY]);
    this.programManager.setUniform('uShockProgress', c.shockProgress);
    this.programManager.setUniform('uShockStrength', c.shockStrength);
  }
}

export function registerCustomRenderNodes(renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer): boolean {
  if (renderer.type !== Phaser.WEBGL) return false;
  const nodes = (renderer as Phaser.Renderer.WebGL.WebGLRenderer).renderNodes;
  if (!nodes) return false;
  if (!nodes.hasNode('AshShockwaveHeat')) {
    nodes.addNodeConstructor('AshShockwaveHeat', AshShockwaveHeatNode);
  }
  return true;
}

export interface CameraFxRig {
  shockHeat: ShockwaveHeatController | null;
  vignette: Phaser.Filters.Vignette | null;
  concussionBlur: Phaser.Filters.Blur | null;
  concussionTimer: number;
  baseVignette: number;
  applyLowHp: (hpFrac: number) => void;
  triggerConcussion: (ms?: number) => void;
  step: (dt: number) => void;
  destroy: () => void;
}

export function setupCameraPostFx(
  scene: Phaser.Scene,
  camera: Phaser.Cameras.Scene2D.Camera,
  chapterId: number,
  enableShockwave: boolean,
  enableBloom: boolean,
): CameraFxRig {
  const grade = CHAPTER_GRADING[chapterId] ?? CHAPTER_GRADING[1];
  const isWebGL = scene.renderer.type === Phaser.WEBGL;

  let shockHeat: ShockwaveHeatController | null = null;
  let vignette: Phaser.Filters.Vignette | null = null;
  let concussionBlur: Phaser.Filters.Blur | null = null;

  if (isWebGL) {
    // 1. Subtle desaturated matte ColorMatrix grading (zero neon!)
    const cm = camera.filters.external.addColorMatrix();
    cm.colorMatrix.saturate(grade.saturation, false);
    cm.colorMatrix.contrast(grade.contrast, true);

    // 2. Shockwave & heat haze (registered safely)
    if (enableShockwave && registerCustomRenderNodes(scene.renderer)) {
      shockHeat = new ShockwaveHeatController(camera);
      shockHeat.hazeStrength = grade.heatHaze ? 0.0011 : 0;
      camera.filters.external.add(shockHeat);
    }

    // 3. Optional subtle Ultra bloom (matte threshold high so only muzzle flashes/cores catch it!)
    if (enableBloom) {
      try {
        Phaser.Actions.AddEffectBloom(camera, {
          threshold: 0.78,
          blurRadius: 1.5,
          blurSteps: 2,
          blendAmount: 0.24,
        });
      } catch {
        // graceful no-op if action signature differs
      }
    }

    // 4. Concussion blur (70ms off by default, toggled on big blasts)
    concussionBlur = camera.filters.external.addBlur(0, 1.4, 1.4, 0, 0xffffff, 2);
    concussionBlur.setActive(false);

    // 5. Soft matte edge vignette (wide radius so sky & road stay clear!) + low-HP pulse
    vignette = camera.filters.external.addVignette(0.5, 0.5, 0.92, grade.vignetteStrength);
  }

  let concussionTimer = 0;

  return {
    shockHeat,
    vignette,
    concussionBlur,
    concussionTimer,
    baseVignette: grade.vignetteStrength,
    applyLowHp(hpFrac: number) {
      if (!vignette) return;
      const danger = hpFrac < 0.35 ? (0.35 - hpFrac) / 0.35 : 0;
      const pulse = danger > 0 ? Math.sin(performance.now() * 0.009) * 0.07 * danger : 0;
      vignette.strength = grade.vignetteStrength + danger * 0.30 + pulse;
      vignette.radius = 0.92 - danger * 0.22;
    },
    triggerConcussion(ms = 75) {
      concussionTimer = Math.max(concussionTimer, ms / 1000);
      if (concussionBlur) concussionBlur.setActive(true);
    },
    step(dt: number) {
      if (shockHeat) shockHeat.step(dt);
      if (concussionTimer > 0) {
        concussionTimer -= dt;
        if (concussionTimer <= 0 && concussionBlur) {
          concussionBlur.setActive(false);
        }
      }
    },
    destroy() {
      camera.filters.external.clear();
    },
  };
}
