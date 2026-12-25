import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Crosshair, RefreshCw } from 'lucide-react';
import { UI_TEXT, t, type Lang } from '../config/i18n';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { ASSET_MANIFEST } from '../data/assetManifest';
import type { InputState } from '../types/game';
import { FragGrenadeIcon } from './Icons';

export interface TouchInputSink {
  setTouchInput: (partial: Partial<InputState>) => void;
  flushInputs: () => void;
  unlockAudio: () => void;
}

interface TouchControlsProps {
  sink: TouchInputSink;
  lang: Lang;
  weapon: WeaponId;
  unlockedCount: number;
  grenades: number;
  upJump: boolean;
  floatingSticks: boolean;
  safeAreaOffset?: number;
  resetSignal: number;
}

const STICK_RADIUS = 126;
const MAX_R = 44;

export const TouchControls: React.FC<TouchControlsProps> = ({
  sink,
  lang,
  weapon,
  unlockedCount,
  grenades,
  upJump,
  floatingSticks,
  safeAreaOffset = 0,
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
  const aimAngleRef = useRef(0);
  const aimActiveRef = useRef(false);
  const jumpHeldRef = useRef(false);

  const flushAll = () => {
    leftPtr.current = null;
    rightPtr.current = null;
    firePtr.current = null;
    jumpPtr.current = null;
    grenPtr.current = null;
    leftOriginRef.current = null;
    rightOriginRef.current = null;
    aimActiveRef.current = false;
    jumpHeldRef.current = false;
    setLeftOrigin(null);
    setLeftOffset({ x: 0, y: 0 });
    setRightOrigin(null);
    setRightOffset({ x: 0, y: 0 });
    setAimFiring(false);
    setFireBtnActive(false);
    setJumpActive(false);
    setGrenadeDragging(false);
    sink.flushInputs();
  };

  useEffect(() => {
    flushAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const clampOrigin = (x: number, y: number, side: 'left' | 'right') => {
    const pad = STICK_RADIUS * 0.54;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx =
      side === 'left'
        ? Math.max(pad + safeAreaOffset, Math.min(vw * 0.36, x))
        : Math.max(vw * 0.62, Math.min(vw - pad - safeAreaOffset, x));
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
    const patch: Partial<InputState> = {
      moveX: Math.abs(nx) < 0.14 ? 0 : nx,
      moveY: ny,
      crouchHeld: ny > 0.55,
    };
    if (upJump) {
      const wantJump = ny < -0.58;
      if (wantJump && !jumpHeldRef.current) patch.jumpJustPressed = true;
      jumpHeldRef.current = wantJump;
      patch.jumpHeld = wantJump;
    }
    sink.setTouchInput(patch);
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
    const patch: Partial<InputState> = { aimMagnitude: mag };
    if (mag >= 0.16) {
      aimActiveRef.current = true;
      aimAngleRef.current = Math.atan2(dy, dx);
      patch.aimActive = true;
      patch.aimAngle = aimAngleRef.current;
    }
    const isStickFire = mag > 0.62;
    setAimFiring(isStickFire);
    patch.firing = isStickFire || firePtr.current !== null;
    sink.setTouchInput(patch);
  };

  const onLeftQuadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (leftPtr.current !== null) return;
    e.stopPropagation();
    sink.unlockAudio();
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
    const patch: Partial<InputState> = { moveX: 0, moveY: 0, crouchHeld: false };
    if (upJump) {
      jumpHeldRef.current = false;
      patch.jumpHeld = false;
    }
    sink.setTouchInput(patch);
  };

  const onRightQuadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (rightPtr.current !== null) return;
    e.stopPropagation();
    sink.unlockAudio();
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
    const keepFire = firePtr.current !== null;
    if (!keepFire) aimActiveRef.current = false;
    sink.setTouchInput({
      aimMagnitude: 0,
      firing: keepFire,
      aimActive: keepFire ? aimActiveRef.current : false,
    });
  };

  const onFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sink.unlockAudio();
    firePtr.current = e.pointerId;
    fireStart.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setFireBtnActive(true);
    aimActiveRef.current = true;
    sink.setTouchInput({ firing: true, aimActive: true });
  };

  const onFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePtr.current !== e.pointerId) return;
    const dx = e.clientX - fireStart.current.x;
    const dy = e.clientY - fireStart.current.y;
    if (Math.hypot(dx, dy) > 10) {
      aimActiveRef.current = true;
      aimAngleRef.current = Math.atan2(dy, dx);
      sink.setTouchInput({ aimActive: true, aimAngle: aimAngleRef.current });
    }
  };

  const onFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePtr.current !== e.pointerId) return;
    firePtr.current = null;
    setFireBtnActive(false);
    sink.setTouchInput({ firing: aimFiring });
  };

  const onJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sink.unlockAudio();
    jumpPtr.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setJumpActive(true);
    jumpHeldRef.current = true;
    sink.setTouchInput({ jumpHeld: true, jumpJustPressed: true });
  };

  const onJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (jumpPtr.current !== null && jumpPtr.current !== e.pointerId) return;
    jumpPtr.current = null;
    setJumpActive(false);
    jumpHeldRef.current = false;
    sink.setTouchInput({ jumpHeld: false });
  };

  const onGrenadeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    sink.unlockAudio();
    if (grenades <= 0) return;
    grenPtr.current = e.pointerId;
    grenStart.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setGrenadeDragging(true);
    sink.setTouchInput({
      grenadePreviewActive: true,
      grenadeAimAngle: aimActiveRef.current ? aimAngleRef.current : -0.46,
      grenadeAimPower: 0.72,
    });
  };

  const onGrenadeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (grenPtr.current !== e.pointerId) return;
    const dx = grenStart.current.x - e.clientX;
    const dy = grenStart.current.y - e.clientY;
    const dist = Math.hypot(dx, dy);
    if (dist > 14) {
      sink.setTouchInput({
        grenadeAimAngle: Math.atan2(-Math.abs(dy) - 18, Math.abs(dx) < 2 ? 1 : dx),
        grenadeAimPower: Math.max(0.28, Math.min(1, dist / 95)),
      });
    }
  };

  const onGrenadeUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (grenPtr.current !== e.pointerId) return;
    grenPtr.current = null;
    setGrenadeDragging(false);
    sink.setTouchInput({ grenadeJustPressed: true });
    requestAnimationFrame(() => {
      sink.setTouchInput({ grenadePreviewActive: false });
    });
  };

  const wUrl = ASSET_MANIFEST[WEAPONS[weapon].assetKey].url;

  return (
    <div
      className="touch-layer"
      aria-hidden={false}
      dir="ltr"
      style={{ paddingLeft: safeAreaOffset, paddingRight: safeAreaOffset }}
    >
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
          sink.unlockAudio();
          sink.setTouchInput({ weaponSwitchJustPressed: true });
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
          sink.unlockAudio();
          sink.setTouchInput({ reloadJustPressed: true });
        }}
      >
        <RefreshCw size={15} />
        <span>{t(UI_TEXT.reload, lang)}</span>
      </button>
    </div>
  );
};
