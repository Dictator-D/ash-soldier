import Phaser from 'phaser';
import { registerCustomRenderNodes } from './PostFxNodes';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
    const isWebGL = this.renderer.type === Phaser.WEBGL;
    let maxTextureSize = 2048;
    if (isWebGL) {
      const gl = (this.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl;
      if (gl) {
        maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
      }
      registerCustomRenderNodes(this.renderer);
    }

    this.game.registry.set('rendererType', isWebGL ? 'WEBGL' : 'CANVAS');
    this.game.registry.set('maxTextureSize', maxTextureSize);
    this.game.registry.set('webglLost', false);

    // Explicitly listen for Phaser 4.3 WebGL context loss/restore events on renderer
    if (isWebGL) {
      this.renderer.on(Phaser.Renderer.Events.LOSE_WEBGL, () => {
        this.game.registry.set('webglLost', true);
        this.game.events.emit('ash:webgl-lost');
      });
      this.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, () => {
        this.game.registry.set('webglLost', false);
        this.game.events.emit('ash:webgl-restored');
      });
    }

    // Reserve extra multi-touch pointers (Move stick + Aim stick + Fire trigger + action btn)
    this.input.addPointer(3);
    if (this.input.mouse) {
      this.input.mouse.disableContextMenu();
    }

    this.scene.start('PreloadScene');
  }
}
