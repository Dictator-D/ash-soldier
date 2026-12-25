import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Crosshair, RefreshCw } from 'lucide-react';
import type { GameEngine } from '../engine/GameEngine';
import { UI_TEXT, t, type Lang } from '../config/i18n';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { ASSET_MANIFEST } from '../data/assetManifest';
import { FragGrenadeIcon } from './Icons';

interface TouchControlsProps {
  engine: GameEngine;
  lang: Lang;
  weapon: WeaponId;
  unlockedCount: number;
  grenades: number;
  upJump: boolean;
  floatingSticks: boolean;
  resetSignal: number;
}

const STICK_RADIUS = 126;
const MAX_R = 44;

export const TouchControls: React.FC<TouchControlsProps> = ({
  engine,
  lang,
  weapon,
  unlockedCount,
  grenades,
  upJump,
  floatingSticks,
  resetSignal,
}) => {
  const [leftOrigin, setLeftOrigin] = useState<{ x: number; y: number } | null>(null);
  const [leftOffset, setLeftOffset] = useState({ x: 0, y: 0 });
  const [rightOrigin, setRightOrigin] = useState<{ x: number; y: number } | null>(null);
  const [rightOffset, setRightOffset] = useState({ x: 0, y: 0 });
  const [aimFiring, setAimFiring] = useState(false);
  const [fireBtnActive, setFireBtnActive] = useState(false);
  const [jumpActive, setJumpActive] = useState(false);
  const [grenadeDragging, setGrenadeDragging] = useState(false);

  const leftPtr = useRef<number | null>(null);
  const rightPtr = useRef<number | null>(null);
  const firePtr = useRef<number | null>(null);
  const jumpPtr = useRef<number | null>(null);
  const grenPtr = useRef<number | null>(null);
  const leftOriginRef = useRef<{ x: number; y: number } | null>(null);
  const rightOriginRef = useRef<{ x: number; y: number } | null>(null);
  const fireStart = useRef({ x: 0, y: 0 });
  const grenStart = useRef({ x: 0, y: 0 });

  const flushAll = () => {
    leftPtr.current = null;
    rightPtr.current = null;
    firePtr.current = null;
    jumpPtr.current = null;
    grenPtr.current = null;
    leftOriginRef.current = null;
    rightOriginRef.current = null;
    setLeftOrigin(null);
    setLeftOffset({ x: 0, y: 0 });
    setRightOrigin(null);
    setRightOffset({ x: 0, y: 0 });
    setAimFiring(false);
    setFireBtnActive(false);
    setJumpActive(false);
    setGrenadeDragging(false);
    engine.flushInputState();
  };

  useEffect(() => {
    flushAll();
  }, [resetSignal]);

  const clampOrigin = (x: number, y: number, side: 'left' | 'right') => {
    const pad = STICK_RADIUS * 0.54;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx =
      side === 'left'
        ? Math.max(pad, Math.min(vw * 0.36, x))
        : Math.max(vw * 0.62, Math.min(vw - pad, x));
    const cy = Math.max(vh * 0.44, Math.min(vh - pad, y));
    return { x: cx, y: cy };
  };

  const applyLeftVec = (clientX: number, clientY: number) => {
    const orig = leftOriginRef.current;
    if (!orig) return;
    let dx = clientX - orig.x;
    let dy = clientY - orig.y;
    const len = Math.hypot(dx, dy);
    if (len > MAX_R) {
      dx = (dx / len) * MAX_R;
      dy = (dy / len) * MAX_R;
    }
    setLeftOffset({ x: dx, y: dy });
    const nx = dx / MAX_R;
    const ny = dy / MAX_R;
    engine.input.moveX = Math.abs(nx) < 0.14 ? 0 : nx;
    engine.input.moveY = ny;
    engine.input.crouchHeld = ny > 0.55;
    if (upJump) {
      const wantJump = ny < -0.58;
      if (wantJump && !engine.input.jumpHeld) engine.input.jumpJustPressed = true;
      engine.input.jumpHeld = wantJump;
    }
  };

  const applyRightVec = (clientX: number, clientY: number) => {
    const orig = rightOriginRef.current;
    if (!orig) return;
    let dx = clientX - orig.x;
    let dy = clientY - orig.y;
    const len = Math.hypot(dx, dy);
    if (len > MAX_R) {
      dx = (dx / len) * MAX_R;
      dy = (dy / len) * MAX_R;
    }
    setRightOffset({ x: dx, y: dy });
    const mag = Math.min(1, len / MAX_R);
    engine.input.aimMagnitude = mag;
    if (mag >= 0.16) {
      engine.input.aimActive = true;
      engine.input.aimAngle = Math.atan2(dy, dx);
    }
    const isStickFire = mag > 0.62;
    setAimFiring(isStickFire);
    engine.input.firing = isStickFire || firePtr.current !== null;
  };

  const onLeftQuadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (leftPtr.current !== null) return;
    e.stopPropagation();
    engine.audio.unlock();
    leftPtr.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (floatingSticks) {
      const clamped = clampOrigin(e.clientX, e.clientY, 'left');
      leftOriginRef.current = clamped;
      setLeftOrigin(clamped);
    } else {
      const base = e.currentTarget.querySelector('.stick-anchor-left')?.getBoundingClientRect();
      leftOriginRef.current = base
        ? { x: base.left + base.width / 2, y: base.top + base.height / 2 }
        : clampOrigin(e.clientX, e.clientY, 'left');
    }
    applyLeftVec(e.clientX, e.clientY);
  };

  const onLeftQuadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPtr.current !== e.pointerId) return;
    applyLeftVec(e.clientX, e.clientY);
  };

  const onLeftQuadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPtr.current !== e.pointerId) return;
    leftPtr.current = null;
    leftOriginRef.current = null;
    setLeftOrigin(null);
    setLeftOffset({ x: 0, y: 0 });
    engine.input.moveX = 0;
    engine.input.moveY = 0;
    engine.input.crouchHeld = false;
    if (upJump) engine.input.jumpHeld = false;
  };

  const onRightQuadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (rightPtr.current !== null) return;
    e.stopPropagation();
    engine.audio.unlock();
    rightPtr.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (floatingSticks) {
      const clamped = clampOrigin(e.clientX, e.clientY, 'right');
      rightOriginRef.current = clamped;
      setRightOrigin(clamped);
    } else {
      const base = e.currentTarget.querySelector('.stick-anchor-right')?.getBoundingClientRect();
      rightOriginRef.current = base
        ? { x: base.left + base.width / 2, y: base.top + base.height / 2 }
        : clampOrigin(e.clientX, e.clientY, 'right');
    }
    applyRightVec(e.clientX, e.clientY);
  };

  const onRightQuadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPtr.current !== e.pointerId) return;
    applyRightVec(e.clientX, e.clientY);
  };

  const onRightQuadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPtr.current !== e.pointerId) return;
    rightPtr.current = null;
    rightOriginRef.current = null;
    setRightOrigin(null);
    setRightOffset({ x: 0, y: 0 });
    setAimFiring(false);
    engine.input.aimMagnitude = 0;
    engine.input.firing = firePtr.current !== null;
    if (firePtr.current === null) engine.input.aimActive = false;
  };

  // Large dedicated manual Fire button supporting tap bursts AND hold-and-drag 360° aiming!
  const onFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    engine.audio.unlock();
    firePtr.current = e.pointerId;
    fireStart.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setFireBtnActive(true);
    engine.input.firing = true;
    engine.input.aimActive = true;
  };

  const onFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePtr.current !== e.pointerId) return;
    const dx = e.clientX - fireStart.current.x;
    const dy = e.clientY - fireStart.current.y;
    if (Math.hypot(dx, dy) > 10) {
      engine.input.aimActive = true;
      engine.input.aimAngle = Math.atan2(dy, dx);
    }
  };

  const onFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePtr.current !== e.pointerId) return;
    firePtr.current = null;
    setFireBtnActive(false);
    engine.input.firing = aimFiring;
  };

  const onJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    engine.audio.unlock();
    jumpPtr.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setJumpActive(true);
    engine.input.jumpHeld = true;
    engine.input.jumpJustPressed = true;
  };

  const onJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (jumpPtr.current !== null && jumpPtr.current !== e.pointerId) return;
    jumpPtr.current = null;
    setJumpActive(false);
    engine.input.jumpHeld = false;
  };

  const onGrenadeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    engine.audio.unlock();
    if (grenades <= 0) return;
    grenPtr.current = e.pointerId;
    grenStart.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setGrenadeDragging(true);
    engine.input.grenadePreviewActive = true;
    engine.input.grenadeAimAngle = engine.input.aimActive ? engine.input.aimAngle : -0.46;
    engine.input.grenadeAimPower = 0.72;
  };

  const onGrenadeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (grenPtr.current !== e.pointerId) return;
    const dx = grenStart.current.x - e.clientX;
    const dy = grenStart.current.y - e.clientY;
    const dist = Math.hypot(dx, dy);
    if (dist > 14) {
      engine.input.grenadeAimAngle = Math.atan2(-Math.abs(dy) - 18, Math.abs(dx) < 2 ? 1 : dx);
      engine.input.grenadeAimPower = Math.max(0.28, Math.min(1, dist / 95));
    }
  };

  const onGrenadeUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (grenPtr.current !== e.pointerId) return;
    grenPtr.current = null;
    setGrenadeDragging(false);
    engine.input.grenadeJustPressed = true;
    requestAnimationFrame(() => {
      engine.input.grenadePreviewActive = false;
    });
  };

  const wUrl = ASSET_MANIFEST[WEAPONS[weapon].assetKey].url;

  return (
    <div className="touch-layer" aria-hidden={false} dir="ltr">
      {/* Floating Quadrant Capture Zones (strictly below buttons in z-index!) */}
      <div
        className="stick-quadrant stick-quadrant-left"
        onPointerDown={onLeftQuadDown}
        onPointerMove={onLeftQuadMove}
        onPointerUp={onLeftQuadUp}
        onPointerCancel={onLeftQuadUp}
      >
        <div
          className={`stick-base stick-anchor-left ${leftOrigin ? 'floating-active' : ''}`}
          style={
            leftOrigin
              ? {
                  position: 'fixed',
                  left: leftOrigin.x - STICK_RADIUS / 2,
                  top: leftOrigin.y - STICK_RADIUS / 2,
                  right: 'auto',
                  bottom: 'auto',
                }
              : undefined
          }
        >
          <span className="stick-outer-ring-label">{t(UI_TEXT.moveLabel, lang)}</span>
          <div className="stick-nub" style={{ transform: `translate(${leftOffset.x}px, ${leftOffset.y}px)` }} />
        </div>
      </div>

      <div
        className="stick-quadrant stick-quadrant-right"
        onPointerDown={onRightQuadDown}
        onPointerMove={onRightQuadMove}
        onPointerUp={onRightQuadUp}
        onPointerCancel={onRightQuadUp}
      >
        <div
          className={`stick-base aim-base stick-anchor-right ${aimFiring ? 'firing' : ''} ${rightOrigin ? 'floating-active' : ''}`}
          style={
            rightOrigin
              ? {
                  position: 'fixed',
                  left: rightOrigin.x - STICK_RADIUS / 2,
                  top: rightOrigin.y - STICK_RADIUS / 2,
                  right: 'auto',
                  bottom: 'auto',
                }
              : undefined
          }
        >
          <div className="stick-inner-ring" />
          <span className="stick-outer-ring-label">{t(UI_TEXT.aimLabel, lang)}</span>
          <div className="stick-nub" style={{ transform: `translate(${rightOffset.x}px, ${rightOffset.y}px)` }} />
        </div>
      </div>

      {/* Explicit Action Buttons ABOVE capture quadrants (>=14px edge-to-edge gap!) */}
      <button
        type="button"
        className={`tac-action-btn tac-btn-jump ${jumpActive ? 'active' : ''}`}
        aria-label={t(UI_TEXT.jump, lang)}
        onPointerDown={onJumpDown}
        onPointerUp={onJumpUp}
        onPointerCancel={onJumpUp}
      >
        <ArrowUp size={21} strokeWidth={2.6} />
        <span>{t(UI_TEXT.jump, lang)}</span>
      </button>

      {/* Large Dedicated Manual Fire Button (Tap burst OR Hold-and-Drag 360° aim!) */}
      <button
        type="button"
        className={`tac-action-btn tac-btn-fire ${fireBtnActive ? 'active' : ''}`}
        aria-label={t(UI_TEXT.fireLabel, lang)}
        onPointerDown={onFireDown}
        onPointerMove={onFireMove}
        onPointerUp={onFireUp}
        onPointerCancel={onFireUp}
      >
        <Crosshair size={24} strokeWidth={2.4} />
        <span>{t(UI_TEXT.fireLabel, lang)}</span>
      </button>

      <button
        type="button"
        className={`tac-action-btn tac-btn-grenade ${grenadeDragging ? 'active' : ''}`}
        aria-label={t(UI_TEXT.grenade, lang)}
        onPointerDown={onGrenadeDown}
        onPointerMove={onGrenadeMove}
        onPointerUp={onGrenadeUp}
        onPointerCancel={onGrenadeUp}
      >
        <FragGrenadeIcon size={18} />
        <span>{t(UI_TEXT.grenade, lang)}</span>
        <span className="grenade-count-badge font-tactical">{grenades}</span>
      </button>

      <button
        type="button"
        className="tac-action-btn tac-btn-swap"
        aria-label={t(UI_TEXT.switchWeapon, lang)}
        disabled={unlockedCount <= 1}
        style={{ opacity: unlockedCount <= 1 ? 0.78 : 1 }}
        onPointerDown={(e) => {
          e.stopPropagation();
          engine.audio.unlock();
          engine.input.weaponSwitchJustPressed = true;
        }}
      >
        <img src={wUrl} alt={weapon} className="btn-weapon-img" draggable={false} />
        <span>{t(UI_TEXT.switchWeapon, lang)}</span>
      </button>

      <button
        type="button"
        className="tac-action-btn tac-btn-reload"
        aria-label={t(UI_TEXT.reload, lang)}
        onPointerDown={(e) => {
          e.stopPropagation();
          engine.audio.unlock();
          engine.input.reloadJustPressed = true;
        }}
      >
        <RefreshCw size={15} />
        <span>{t(UI_TEXT.reload, lang)}</span>
      </button>
    </div>
  );
};
