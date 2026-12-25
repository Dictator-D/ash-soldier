import React, { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { BootScene } from './BootScene';
import { PreloadScene } from './PreloadScene';
import { GameScene } from './GameScene';
import { WorldHudScene } from './WorldHudScene';
import { getQualityProfile } from './QualityConfig';
import type { QualityTier } from '../data/progression';

interface PhaserHostProps {
  initialQuality: QualityTier;
  initialFpsCap: 60 | 30;
  onGameReady: (game: Phaser.Game) => void;
}

/**
 * StrictMode-safe React mount wrapper for Phaser v4.3.0 ("Arrakis").
 * Ensures double-mounts NEVER create duplicate Phaser instances and tears down GPU/listeners atomically.
 */
export const PhaserHost: React.FC<PhaserHostProps> = ({
  initialQuality,
  initialFpsCap,
  onGameReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent || gameRef.current) return;

    const profile = getQualityProfile(initialQuality);
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO, // WebGL primary, graceful Canvas fallback on restricted devices (4.3+)
      parent,
      backgroundColor: '#121417',
      banner: false,
      disableContextMenu: true,
      powerPreference: 'high-performance',
      antialias: true,
      antialiasGL: true,
      roundPixels: false,
      fps: {
        limit: initialFpsCap,
        target: 60,
        smoothStep: true,
      },
      render: {
        maxLights: profile.maxLights,
        sdfShapes: true,
        stencil: true,
        skipUnreadyShaders: false,
      },
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: '100%',
        height: '100%',
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      input: {
        keyboard: true,
        mouse: true,
        touch: true,
        gamepad: true,
        activePointers: 4,
      },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { x: 0, y: 0 },
          fixedStep: true,
          fps: 60,
          debug: false,
        },
      },
      scene: [BootScene, PreloadScene, GameScene, WorldHudScene],
    };

    const game = new Phaser.Game(config);
    gameRef.current = game;
    onGameReady(game);

    const onVisibility = () => {
      game.events.emit('ash:app-visibility', document.visibilityState === 'visible');
    };
    const onBlur = () => {
      game.events.emit('ash:app-blur');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      if (gameRef.current) {
        gameRef.current.destroy(true);
        gameRef.current = null;
      }
    };
    // Intentionally run once on mount; runtime quality/FPS updates flow through game.registry/events
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={containerRef} className="phaser-mount" />;
};
