import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  BookOpen,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { AssetStore } from './engine/AssetLoader';
import { AudioEngine } from './audio/AudioEngine';
import { GameEngine } from './engine/GameEngine';
import { TouchControls } from './components/TouchControls';
import { LiveRadioHud } from './components/LiveRadioHud';
import { BriefingOverlay } from './components/BriefingOverlay';
import { IntelArchiveModal } from './components/IntelArchiveModal';
import { ArmoryModal } from './components/ArmoryModal';
import { ArmorPlateIcon, FragGrenadeIcon, StarRatingIcon } from './components/Icons';
import { ASSET_MANIFEST } from './data/assetManifest';
import { CHAPTERS } from './config/campaign';
import { WEAPONS, WEAPON_ORDER, type WeaponId } from './config/weapons';
import { UI_TEXT, t, type Lang } from './config/i18n';
import {
  chapterNumberToSaveId,
  computeArmoryModifiers,
  isTouchDeviceDefault,
  loadSaveData,
  persistSaveData,
  purchaseArmoryUpgrade,
  type ArmoryUpgradeKey,
  type SaveDataV2,
} from './data/progression';
import { ENDINGS, STORY_CHAPTERS, type StoryBeat } from './data/storyScript';
import type { ControlSettings, HudSnapshot } from './types/game';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

interface ActiveBriefingState {
  kind: 'pre' | 'debrief' | 'ending';
  chapterId: number;
  title: string;
  subtitle: string;
  skyUrl: string;
  beats: StoryBeat[];
  finishLabel: string;
  isEnding?: 'standard' | 'true';
  replayOnly?: boolean;
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [save, setSave] = useState<SaveDataV2>(() => loadSaveData());
  const saveRef = useRef<SaveDataV2>(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const lang: Lang = save.settings.lang;
  const [loadingPct, setLoadingPct] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [showChapters, setShowChapters] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showArmory, setShowArmory] = useState(false);
  const [activeBriefing, setActiveBriefing] = useState<ActiveBriefingState | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [touchDetected, setTouchDetected] = useState(() => isTouchDeviceDefault());

  const bumpReset = () => setResetSignal((n) => n + 1);

  const toEngineSettings = (s: SaveDataV2['settings']): ControlSettings => ({
    audioEnabled: !s.muted,
    volume: s.sfxVolume,
    upJump: s.upJump,
    forceTouch: s.forceTouch,
    aimAssist: s.aimAssist,
    smartAutoFire: s.smartAutoFire,
    floatingSticks: s.floatingSticks,
  });

  const updateSave = (updater: (prev: SaveDataV2) => SaveDataV2) => {
    setSave((prev) => {
      const next = updater(prev);
      persistSaveData(next);
      saveRef.current = next;
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (hud?.mode !== 'playing' || showChapters || showSettings || showArchive || showArmory || !!activeBriefing) {
      bumpReset();
    }
  }, [hud?.mode, showChapters, showSettings, showArchive, showArmory, activeBriefing]);

  useEffect(() => {
    let alive = true;
    const assets = new AssetStore();
    const audio = new AudioEngine();
    audio.installUnlockListeners();

    assets
      .loadAll((p) => {
        if (alive) setLoadingPct(Math.round(p * 100));
      })
      .then(() => {
        if (!alive || !canvasRef.current) return;
        const eng = new GameEngine(canvasRef.current, assets, audio, {
          onHudUpdate: (snap) => {
            if (!alive) return;
            setHud(snap);
            if (snap.mode === 'debrief') {
              const ch = CHAPTERS[Math.max(0, snap.chapterId - 1)];
              const st = STORY_CHAPTERS[ch.id];
              setActiveBriefing((cur) => {
                if (cur?.kind === 'debrief' && cur.chapterId === ch.id) return cur;
                return {
                  kind: 'debrief',
                  chapterId: ch.id,
                  title: `${ch.code} · ${t(ch.title, saveRef.current.settings.lang)}`,
                  subtitle: t(st.sectorMapTag, saveRef.current.settings.lang),
                  skyUrl: ASSET_MANIFEST[ch.skyKey].url,
                  beats: st.postDebrief,
                  finishLabel:
                    ch.id < CHAPTERS.length
                      ? saveRef.current.settings.lang === 'fa'
                        ? 'گزارش عملیات'
                        : 'DEBRIEF SUMMARY'
                      : saveRef.current.settings.lang === 'fa'
                      ? 'ادامه'
                      : 'CONTINUE',
                };
              });
            }
          },
          onIntelCollected: (dossierId) => {
            let newlyAdded = false;
            updateSave((prev) => {
              if (prev.collectedIntel.includes(dossierId)) return prev;
              newlyAdded = true;
              return {
                ...prev,
                collectedIntel: [...prev.collectedIntel, dossierId],
                missionPoints: prev.missionPoints + 45,
              };
            });
            return newlyAdded;
          },
          onWeaponUnlocked: (weaponId) => {
            updateSave((prev) => {
              if (prev.unlockedWeapons.includes(weaponId)) return prev;
              return { ...prev, unlockedWeapons: [...prev.unlockedWeapons, weaponId] };
            });
          },
          onChapterCleared: (chapterId, info) => {
            const sid = chapterNumberToSaveId(chapterId);
            const cur = saveRef.current;
            const prevCh = cur.chapters[sid];
            const stars =
              1 +
              (info.intelFound >= info.intelTotal && info.intelTotal > 0 ? 1 : 0) +
              (info.deathsInRun <= 1 ? 1 : 0);
            const baseMp = chapterId * 60 + 80;
            const scoreBonus = Math.min(180, Math.round(info.score / 40));
            const firstClearBonus = prevCh.completed ? 0 : 40;
            const earnedMp = baseMp + scoreBonus + firstClearBonus;
            updateSave((prev) => ({
              ...prev,
              missionPoints: prev.missionPoints + earnedMp,
              chapters: {
                ...prev.chapters,
                [sid]: {
                  ...prev.chapters[sid],
                  completed: true,
                  bestScore: Math.max(prev.chapters[sid].bestScore, info.score),
                  stars: Math.max(prev.chapters[sid].stars, stars),
                  briefingSeen: true,
                },
              },
            }));
            return { earnedMp, stars };
          },
        });
        engineRef.current = eng;
        eng.applySettings(toEngineSettings(saveRef.current.settings));
        eng.applyArmoryModifiers(computeArmoryModifiers(saveRef.current.armory));
        eng.setUnlockedWeaponsExternal(saveRef.current.unlockedWeapons as WeaponId[]);
        eng.start();
        setHud(eng.getHudSnapshot());
        setLoaded(true);
      })
      .catch((err) => {
        console.error('Asset preload failed:', err);
      });

    const onResize = () => engineRef.current?.resize();
    window.addEventListener('resize', onResize);

    const onTouchOnce = () => setTouchDetected(true);
    window.addEventListener('touchstart', onTouchOnce, { passive: true, once: true });

    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      alive = false;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('touchstart', onTouchOnce);
      document.removeEventListener('fullscreenchange', onFsChange);
      engineRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    engineRef.current?.applySettings(toEngineSettings(save.settings));
    engineRef.current?.applyArmoryModifiers(computeArmoryModifiers(save.armory));
    engineRef.current?.setUnlockedWeaponsExternal(save.unlockedWeapons as WeaponId[]);
  }, [save.settings, save.armory, save.unlockedWeapons]);

  // Desktop Keyboard + Mouse Controls
  useEffect(() => {
    const keys = new Set<string>();

    const syncMove = () => {
      const eng = engineRef.current;
      if (!eng) return;
      const left = keys.has('KeyA') || keys.has('ArrowLeft');
      const right = keys.has('KeyD') || keys.has('ArrowRight');
      const down = keys.has('KeyS') || keys.has('ArrowDown');
      eng.input.moveX = (right ? 1 : 0) - (left ? 1 : 0);
      eng.input.crouchHeld = down;
      eng.input.moveY = down ? 1 : 0;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.audio.unlock();
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (eng.mode === 'playing') eng.setPaused(true);
        else if (eng.mode === 'paused') eng.setPaused(false);
        return;
      }
      if (eng.mode !== 'playing') return;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      syncMove();

      if ((e.code === 'KeyW' || e.code === 'Space' || e.code === 'ArrowUp') && !e.repeat) {
        eng.input.jumpHeld = true;
        eng.input.jumpJustPressed = true;
      }
      if (e.code === 'KeyR' && !e.repeat) eng.input.reloadJustPressed = true;
      if (e.code === 'KeyQ' && !e.repeat) eng.input.weaponSwitchJustPressed = true;
      if (e.code === 'KeyG' && !e.repeat) {
        eng.input.grenadePreviewActive = true;
        eng.input.grenadeAimAngle = eng.input.aimAngle - 0.25 * (Math.cos(eng.input.aimAngle) >= 0 ? 1 : -1);
        eng.input.grenadeAimPower = 0.72;
      }
      if (e.code === 'Digit1') eng.input.selectWeapon = 'rifle';
      if (e.code === 'Digit2') eng.input.selectWeapon = 'shotgun';
      if (e.code === 'Digit3') eng.input.selectWeapon = 'hmg';
      if (e.code === 'Digit4') eng.input.selectWeapon = 'rpg';
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      keys.delete(e.code);
      syncMove();
      if (e.code === 'KeyW' || e.code === 'Space' || e.code === 'ArrowUp') {
        eng.input.jumpHeld = false;
      }
      if (e.code === 'KeyG' && eng.input.grenadePreviewActive) {
        eng.input.grenadeJustPressed = true;
        requestAnimationFrame(() => {
          if (engineRef.current) engineRef.current.input.grenadePreviewActive = false;
        });
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const eng = engineRef.current;
      if (!eng || eng.mode !== 'playing' || touchDetected) return;
      eng.input.aimActive = true;
      eng.input.aimAngle = eng.screenToWorldAim(e.clientX, e.clientY);
      if (eng.input.grenadePreviewActive) {
        eng.input.grenadeAimAngle = eng.input.aimAngle - 0.22 * (Math.cos(eng.input.aimAngle) >= 0 ? 1 : -1);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const eng = engineRef.current;
      if (!eng || eng.mode !== 'playing') return;
      if ((e.target as HTMLElement).closest('button, .modal-card, .live-radio-hud, .stick-base')) return;
      eng.audio.unlock();
      if (e.button === 0 && !touchDetected) {
        eng.input.aimActive = true;
        eng.input.aimAngle = eng.screenToWorldAim(e.clientX, e.clientY);
        eng.input.firing = true;
      } else if (e.button === 2 && !touchDetected) {
        eng.input.grenadePreviewActive = true;
        eng.input.grenadeAimAngle = eng.input.aimAngle - 0.25 * (Math.cos(eng.input.aimAngle) >= 0 ? 1 : -1);
        eng.input.grenadeAimPower = 0.72;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (e.button === 0) eng.input.firing = false;
      if (e.button === 2 && eng.input.grenadePreviewActive) {
        eng.input.grenadeJustPressed = true;
        requestAnimationFrame(() => {
          if (engineRef.current) engineRef.current.input.grenadePreviewActive = false;
        });
      }
    };

    const onWheel = () => {
      const eng = engineRef.current;
      if (!eng || eng.mode !== 'playing') return;
      eng.input.weaponSwitchJustPressed = true;
    };

    const onCtx = (e: MouseEvent) => {
      if (engineRef.current?.mode === 'playing') e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('contextmenu', onCtx);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onCtx);
    };
  }, [touchDetected]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // unsupported in sandbox
    }
  };

  const openPreBriefing = (chapterId: number, replayOnly = false) => {
    const ch = CHAPTERS[Math.max(0, chapterId - 1)];
    const st = STORY_CHAPTERS[ch.id];
    setShowChapters(false);
    setShowSettings(false);
    setShowArchive(false);
    setShowArmory(false);
    if (!replayOnly) engineRef.current?.setModeExternal('briefing');
    setActiveBriefing({
      kind: 'pre',
      chapterId: ch.id,
      title: `${ch.code} · ${t(ch.title, lang)}`,
      subtitle: t(st.sectorMapTag, lang),
      skyUrl: ASSET_MANIFEST[ch.skyKey].url,
      beats: st.preBriefing,
      finishLabel: replayOnly ? t(UI_TEXT.back, lang) : t(UI_TEXT.deployNow, lang),
      replayOnly,
    });
  };

  const startGame = (chapterId: number, fromCheckpoint = false, bypassBriefing = false) => {
    engineRef.current?.audio.unlock();
    setShowChapters(false);
    setShowSettings(false);
    setShowArchive(false);
    setShowArmory(false);
    const sid = chapterNumberToSaveId(chapterId);
    if (!fromCheckpoint && !bypassBriefing && !saveRef.current.chapters[sid].briefingSeen) {
      openPreBriefing(chapterId, false);
      return;
    }
    setActiveBriefing(null);
    engineRef.current?.startChapter(chapterId, fromCheckpoint);
  };

  const handleBriefingComplete = () => {
    const b = activeBriefing;
    if (!b) return;
    if (b.kind === 'pre') {
      if (b.replayOnly) {
        setActiveBriefing(null);
        setShowChapters(true);
        return;
      }
      const sid = chapterNumberToSaveId(b.chapterId);
      updateSave((prev) => ({
        ...prev,
        chapters: { ...prev.chapters, [sid]: { ...prev.chapters[sid], briefingSeen: true } },
      }));
      setActiveBriefing(null);
      engineRef.current?.startChapter(b.chapterId, false);
      return;
    }
    if (b.kind === 'debrief') {
      if (b.chapterId >= CHAPTERS.length) {
        const isTrue = saveRef.current.collectedIntel.length >= 12;
        const ch = CHAPTERS[CHAPTERS.length - 1];
        engineRef.current?.setModeExternal('ending');
        setActiveBriefing({
          kind: 'ending',
          chapterId: ch.id,
          title: isTrue
            ? lang === 'fa'
              ? 'پایان واقعی: افشاگری'
              : 'TRUE ENDING: BROADCAST'
            : lang === 'fa'
            ? 'پایان عملیات خاکستر'
            : 'OPERATION ASH CONCLUDED',
          subtitle: t(STORY_CHAPTERS[4].sectorMapTag, lang),
          skyUrl: ASSET_MANIFEST[ch.skyKey].url,
          beats: isTrue ? ENDINGS.trueEnding : ENDINGS.standard,
          finishLabel: lang === 'fa' ? 'مشاهده آمار' : 'VIEW REPORT',
          isEnding: isTrue ? 'true' : 'standard',
        });
      } else {
        setActiveBriefing(null);
        engineRef.current?.setModeExternal('victory');
      }
      return;
    }
    if (b.kind === 'ending') {
      setActiveBriefing(null);
      engineRef.current?.setModeExternal('campaign_clear');
    }
  };

  const handleBuyUpgrade = (key: ArmoryUpgradeKey) => {
    const next = purchaseArmoryUpgrade(saveRef.current, key);
    if (!next) return;
    setSave(next);
    saveRef.current = next;
    engineRef.current?.audio.playPickup();
  };

  const anyModalOpen = showChapters || showSettings || showArchive || showArmory || !!activeBriefing;
  const showTouchOverlay = hud?.mode === 'playing' && !anyModalOpen && (touchDetected || save.settings.forceTouch);
  const accuracy = hud && hud.shotsFired > 0 ? Math.min(100, Math.round((hud.shotsHit / hud.shotsFired) * 100)) : 0;

  const armorPlates = hud
    ? [0, 1, 2].map((i) => {
        const start = i * hud.armorPlateSize;
        return Math.max(0, Math.min(1, (hud.armor - start) / Math.max(1, hud.armorPlateSize)));
      })
    : [1, 1, 1];

  const activeWeaponUrl = hud ? ASSET_MANIFEST[WEAPONS[hud.weapon].assetKey].url : ASSET_MANIFEST.weapon_rifle.url;

  return (
    <div className="app-root">
      <canvas ref={canvasRef} className="game-canvas" />

      {/* Preloader */}
      {!loaded && (
        <div className="loading-screen">
          <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#f4f1e8' }}>{t(UI_TEXT.title, lang)}</div>
          <div className="loading-bar">
            <div className="loading-fill" style={{ width: `${loadingPct}%` }} />
          </div>
          <div className="font-tactical" style={{ fontSize: '0.78rem', color: '#a8a498' }}>
            {loadingPct}%
          </div>
        </div>
      )}

      {/* ASYMMETRIC LEFT-RAIL TACTICAL LOBBY */}
      {loaded && hud?.mode === 'title' && (
        <>
          <div
            className="lobby-backdrop"
            style={{ backgroundImage: `url(${ASSET_MANIFEST.title_key_art.url})` }}
          >
            <div className="lobby-scrim" />
          </div>

          <div className="lobby-shell">
            <div className="lobby-topbar">
              <div className="lang-switch" role="group" aria-label="Language">
                <button
                  type="button"
                  className={lang === 'fa' ? 'active' : ''}
                  onClick={() => updateSave((s) => ({ ...s, settings: { ...s.settings, lang: 'fa' } }))}
                >
                  فارسی
                </button>
                <button
                  type="button"
                  className={lang === 'en' ? 'active' : ''}
                  onClick={() => updateSave((s) => ({ ...s, settings: { ...s.settings, lang: 'en' } }))}
                >
                  EN
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-tactical btn-tactical-sm" onClick={() => setShowSettings(true)}>
                  <Settings size={15} />
                  <span>{t(UI_TEXT.settings, lang)}</span>
                </button>
                <button
                  type="button"
                  className="btn-tactical btn-tactical-sm btn-icon"
                  onClick={toggleFullscreen}
                  aria-label="Fullscreen"
                >
                  {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>
            </div>

            <div className="lobby-rail-wrap">
              <div
                className="lobby-command-rail"
                dir={lang === 'fa' ? 'rtl' : 'ltr'}
                style={{ alignItems: 'flex-start', textAlign: lang === 'fa' ? 'right' : 'left' }}
              >
                <div className="lobby-kicker">
                  <Shield size={13} />
                  <span>{t(UI_TEXT.subtitle, lang)}</span>
                </div>
                <h1 className="lobby-title">{t(UI_TEXT.title, lang)}</h1>

                <div className="lobby-rail-btns">
                  <button
                    type="button"
                    className="btn-tactical btn-tactical-primary btn-chamfer btn-sheen"
                    onClick={() => startGame(1, false)}
                  >
                    <Play size={17} fill="currentColor" />
                    <span>{t(UI_TEXT.play, lang)}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-tactical btn-chamfer btn-sheen"
                    onClick={() => setShowChapters(true)}
                  >
                    <BookOpen size={16} />
                    <span>{t(UI_TEXT.chapters, lang)}</span>
                  </button>
                </div>

                <div className="lobby-rail-subbtns">
                  <button
                    type="button"
                    className="btn-tactical btn-tactical-sm btn-chamfer archive-accent-btn"
                    onClick={() => setShowArchive(true)}
                  >
                    <Archive size={14} />
                    <span>{t(UI_TEXT.intelArchive, lang)}</span>
                    <span className="pill-badge teal font-tactical">{save.collectedIntel.length}/12</span>
                  </button>
                  <button
                    type="button"
                    className="btn-tactical btn-tactical-sm btn-chamfer armory-accent-btn"
                    onClick={() => setShowArmory(true)}
                  >
                    <Wrench size={14} />
                    <span>{t(UI_TEXT.armory, lang)}</span>
                    <span className="pill-badge brass font-tactical">{save.missionPoints} MP</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Authoritative Director Credit & Bio constrained strictly away from Major Arash */}
            <div className="lobby-footer" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
              <span className="lobby-credit">{t(UI_TEXT.credit, lang)}</span>
              <span className="lobby-bio">{t(UI_TEXT.authorBio, lang)}</span>
              <span className="lobby-hint">
                {touchDetected ? t(UI_TEXT.hintTouch, lang) : t(UI_TEXT.hintDesktop, lang)}
              </span>
            </div>
          </div>
        </>
      )}

      {/* COLLISION-FREE IN-GAME HUD */}
      {loaded && hud && (hud.mode === 'playing' || hud.mode === 'paused') && (
        <div className="hud-layer">
          <div className="hud-top-left">
            <div className="hud-tl-row">
              <button
                type="button"
                className="btn-tactical btn-tactical-sm btn-icon"
                onClick={() => engineRef.current?.setPaused(hud.mode !== 'paused')}
                aria-label="Pause"
              >
                {hud.mode === 'paused' ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button
                type="button"
                className="btn-tactical btn-tactical-sm btn-icon"
                onClick={toggleFullscreen}
                aria-label="Fullscreen"
              >
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <div className="hud-chip" dir="ltr">
                <span className="hud-chip-title font-tactical" dir="ltr">{hud.chapterCode}</span>
                <span className="hud-zone-tag font-tactical" dir="ltr">Z{hud.zoneIndex}/{hud.zoneTotal}</span>
                <span className="font-tactical" dir="ltr" style={{ color: '#e09a44', fontWeight: 800 }}>
                  {hud.score.toLocaleString()}
                </span>
              </div>
              {hud.inCover && <span className="hud-cover-pill">{t(UI_TEXT.crouchBadge, lang)}</span>}
            </div>

            <LiveRadioHud radio={hud.radio} lang={lang} onDismiss={() => engineRef.current?.dismissRadio()} />
          </div>

          <div className="hud-top-center">
            {hud.boss && (
              <div className="boss-bar-card" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
                <div className="boss-bar-head">
                  <span className="boss-name">{t(hud.boss.name, lang)}</span>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    {hud.boss.coreOpen && (
                      <span className="boss-core-badge">{lang === 'fa' ? 'هسته باز!' : 'CORE OPEN'}</span>
                    )}
                    <span className="boss-phase-badge">
                      {t(UI_TEXT.phaseLabel, lang)} {hud.boss.phase}/3
                    </span>
                  </div>
                </div>
                <div className="boss-hp-track">
                  <div
                    className="boss-hp-trail"
                    style={{ width: `${Math.max(0, (hud.boss.trailHp / hud.boss.maxHp) * 100)}%` }}
                  />
                  <div
                    className="boss-hp-fill"
                    style={{ width: `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%` }}
                  />
                  <div className="boss-seg-mark-65" />
                  <div className="boss-seg-mark-30" />
                </div>
              </div>
            )}
            {hud.toast && (
              <div className="hud-toast" style={{ opacity: hud.toast.alpha }}>
                {t(hud.toast.text, lang)}
              </div>
            )}
          </div>

          {/* TOP-RIGHT: HP, Labeled Ceramic Armor Plates, Real Weapon Cutout & Non-Truncating Ammo Counter */}
          <div className="hud-top-right">
            <div className="hud-vitals">
              <div className="hp-wrap">
                <div className="hp-track">
                  <div
                    className="hp-trail"
                    style={{ width: `${Math.max(0, (hud.damageTrailHp / hud.maxHp) * 100)}%` }}
                  />
                  <div
                    className={`hp-fill ${hud.hp <= 30 ? 'low' : ''}`}
                    style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
                  />
                </div>
              </div>
              <span className="font-tactical" style={{ fontSize: '0.78rem', fontWeight: 800, minWidth: 26, textAlign: 'right' }}>
                {hud.hp}
              </span>
              <div className="armor-group" dir={lang === 'fa' ? 'rtl' : 'ltr'} title={t(UI_TEXT.armor, lang)}>
                <ArmorPlateIcon size={14} color="#e09a44" />
                <span className="armor-label">{t(UI_TEXT.armor, lang)}</span>
                <div className="armor-plates">
                  {armorPlates.map((fill, i) => (
                    <span key={i} className="armor-plate-slot">
                      <span className="armor-plate-fill" style={{ width: `${Math.round(fill * 100)}%` }} />
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="hud-weapon-strip" dir="ltr">
              <img src={activeWeaponUrl} alt={hud.weapon} className="hud-weapon-img" draggable={false} />
              <span className="hud-ammo-readout font-tactical">
                {hud.reloading ? `${Math.round(hud.reloadProgress * 100)}%` : `${hud.ammo}/${hud.maxAmmo}`}
              </span>
              <span style={{ color: '#6b6d72' }}>|</span>
              <span className="hud-frag-count font-tactical">
                <FragGrenadeIcon size={14} color="#e09a44" />
                <span>{hud.grenades}</span>
              </span>
            </div>
          </div>

          {/* Zone Clear GO Signpost */}
          {hud.zoneGoActive && hud.mode === 'playing' && (
            <div className="zone-go-banner font-tactical" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
              <span>{t(UI_TEXT.goAdvance, lang)}</span>
              <ArrowRight size={19} strokeWidth={2.8} />
            </div>
          )}

          {/* Post-Boss Wreckage EXTRACT Signpost & Tap Button */}
          {hud.extractReady && hud.mode === 'playing' && (
            <button
              type="button"
              className="extract-banner font-tactical"
              dir={lang === 'fa' ? 'rtl' : 'ltr'}
              onClick={() => engineRef.current?.triggerExtractNow()}
            >
              <span>{t(UI_TEXT.extractNow, lang)}</span>
              <ArrowRight size={18} strokeWidth={2.8} />
            </button>
          )}
        </div>
      )}

      {/* MOBILE FLOATING TWIN-STICK CONTROLS + DEDICATED MANUAL FIRE */}
      {loaded && showTouchOverlay && engineRef.current && hud && (
        <TouchControls
          engine={engineRef.current}
          lang={lang}
          weapon={hud.weapon}
          unlockedCount={hud.unlockedWeapons.length}
          grenades={hud.grenades}
          upJump={save.settings.upJump}
          floatingSticks={save.settings.floatingSticks}
          resetSignal={resetSignal}
        />
      )}

      {/* BRIEFING / DEBRIEF / DUAL ENDING OVERLAY */}
      {activeBriefing && (
        <BriefingOverlay
          title={activeBriefing.title}
          subtitle={activeBriefing.subtitle}
          skyUrl={activeBriefing.skyUrl}
          beats={activeBriefing.beats}
          lang={lang}
          finishLabel={activeBriefing.finishLabel}
          isEnding={activeBriefing.isEnding}
          onComplete={handleBriefingComplete}
        />
      )}

      {/* PAUSE MODAL */}
      {loaded && hud?.mode === 'paused' && !anyModalOpen && (
        <div className="modal-overlay">
          <div className="modal-card modal-anim-in" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            <h2>{t(UI_TEXT.paused, lang)}</h2>
            <p style={{ margin: '0 0 12px', color: '#b4b0a4', fontSize: '0.84rem' }}>
              <bdi dir="ltr">{hud.chapterCode}</bdi> — {t(hud.chapterTitle, lang)} · {t(UI_TEXT.zoneLabel, lang)} {hud.zoneIndex}/4
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <button
                type="button"
                className="btn-tactical btn-tactical-primary"
                onClick={() => engineRef.current?.setPaused(false)}
              >
                <Play size={15} />
                <span>{t(UI_TEXT.resume, lang)}</span>
              </button>
              {hud.checkpointReached && (
                <button
                  type="button"
                  className="btn-tactical"
                  onClick={() => startGame(hud.chapterId, true, true)}
                >
                  <RotateCcw size={15} />
                  <span>{t(UI_TEXT.restartCheckpoint, lang)}</span>
                </button>
              )}
              <button
                type="button"
                className="btn-tactical"
                onClick={() => startGame(hud.chapterId, false, true)}
              >
                <span>{t(UI_TEXT.restartChapter, lang)}</span>
              </button>
              <button type="button" className="btn-tactical" onClick={() => setShowSettings(true)}>
                <Settings size={15} />
                <span>{t(UI_TEXT.settings, lang)}</span>
              </button>
              <button
                type="button"
                className="btn-tactical"
                onClick={() => engineRef.current?.returnToTitle()}
              >
                <span>{t(UI_TEXT.mainMenu, lang)}</span>
              </button>
            </div>
            <div style={{ fontSize: '0.72rem', color: '#9c988e' }}>
              {t(UI_TEXT.weapons.rifle, lang)} [1] · {t(UI_TEXT.weapons.shotgun, lang)} [2] · {t(UI_TEXT.weapons.hmg, lang)} [3] · {t(UI_TEXT.weapons.rpg, lang)} [4]
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER / CHAPTER CLEAR / CAMPAIGN VICTORY MODAL */}
      {loaded && hud && !activeBriefing && (hud.mode === 'gameover' || hud.mode === 'victory' || hud.mode === 'campaign_clear') && (
        <div className="modal-overlay">
          <div className={`modal-card modal-anim-in ${hud.mode === 'gameover' ? 'danger' : ''}`} dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            <div className="modal-head">
              <div>
                <h2>
                  {hud.mode === 'gameover'
                    ? t(UI_TEXT.gameOver, lang)
                    : hud.mode === 'campaign_clear'
                    ? t(UI_TEXT.campaignVictory, lang)
                    : t(UI_TEXT.chapterClear, lang)}
                </h2>
                <p style={{ margin: 0, color: '#c2bfb4', fontSize: '0.84rem' }}>
                  <bdi dir="ltr">{hud.chapterCode}</bdi> — {t(hud.chapterTitle, lang)}
                </p>
              </div>
              {hud.mode !== 'gameover' && (
                <div style={{ display: 'flex', gap: 3 }}>
                  {[0, 1, 2].map((i) => (
                    <StarRatingIcon key={i} filled={i < hud.lastEarnedStars} size={20} />
                  ))}
                </div>
              )}
            </div>

            <div className="stats-grid">
              <div className="stat-box">
                <div className="stat-label">{t(UI_TEXT.score, lang)}</div>
                <div className="stat-value font-tactical">{hud.score.toLocaleString()}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">{t(UI_TEXT.accuracy, lang)}</div>
                <div className="stat-value font-tactical">{accuracy}%</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">{t(UI_TEXT.enemiesDefeated, lang)}</div>
                <div className="stat-value font-tactical">{hud.enemiesKilled}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">{t(UI_TEXT.intelFound, lang)}</div>
                <div className="stat-value font-tactical">
                  {hud.intelFound}/{hud.intelTotal} · {formatTime(hud.elapsedSec)}
                </div>
              </div>
            </div>

            {hud.mode !== 'gameover' && hud.lastEarnedMp > 0 && (
              <div className="earned-mp-banner font-tactical">
                {t(UI_TEXT.earnedMp, lang)}: <strong>+{hud.lastEarnedMp} MP</strong>
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {hud.mode === 'victory' && (
                <button
                  type="button"
                  className="btn-tactical btn-tactical-primary"
                  onClick={() => startGame(hud.chapterId + 1, false)}
                >
                  <Play size={15} />
                  <span>{t(UI_TEXT.nextChapter, lang)}</span>
                </button>
              )}
              {hud.mode === 'gameover' && hud.checkpointReached && (
                <button
                  type="button"
                  className="btn-tactical btn-tactical-primary"
                  onClick={() => startGame(hud.chapterId, true, true)}
                >
                  <RotateCcw size={15} />
                  <span>{t(UI_TEXT.continue, lang)}</span>
                </button>
              )}
              {hud.mode !== 'gameover' && (
                <button type="button" className="btn-tactical" onClick={() => setShowArmory(true)}>
                  <Wrench size={15} />
                  <span>{t(UI_TEXT.armory, lang)}</span>
                </button>
              )}
              <button
                type="button"
                className={`btn-tactical ${hud.mode === 'gameover' && !hud.checkpointReached ? 'btn-tactical-primary' : ''}`}
                onClick={() => startGame(hud.mode === 'campaign_clear' ? 1 : hud.chapterId, false, true)}
              >
                <RotateCcw size={15} />
                <span>{t(UI_TEXT.retry, lang)}</span>
              </button>
              <button
                type="button"
                className="btn-tactical"
                onClick={() => engineRef.current?.returnToTitle()}
              >
                <span>{t(UI_TEXT.mainMenu, lang)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MULTI-COLOR LINEAR CHAPTER SELECT OPERATION MAP (OP-01 → OP-02 → OP-03 → OP-04) */}
      {showChapters && (
        <div className="modal-overlay" onClick={() => setShowChapters(false)}>
          <div className="modal-card modal-wide modal-ops-map modal-anim-in" dir={lang === 'fa' ? 'rtl' : 'ltr'} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>{t(UI_TEXT.chapters, lang)}</h2>
                <div className="modal-sub font-tactical" dir="ltr">OP-01 → OP-02 → OP-03 → OP-04</div>
              </div>
              <button type="button" className="btn-tactical btn-tactical-sm btn-icon" onClick={() => setShowChapters(false)}>
                <X size={15} />
              </button>
            </div>

            <div className="ops-map-track" dir="ltr">
              <div className="ops-route-line" aria-hidden="true" />
              {CHAPTERS.map((ch, idx) => {
                const prog = save.chapters[ch.saveId];
                const chIntel = save.collectedIntel.filter((id) => id.startsWith(`ch${ch.id}_intel_`)).length;
                return (
                  <div
                    key={ch.id}
                    className={`ops-node-card card-stagger ${prog.completed ? 'cleared' : ''}`}
                    dir={lang === 'fa' ? 'rtl' : 'ltr'}
                    style={
                      {
                        '--ch-accent': ch.theme.accent,
                        '--ch-soft': ch.theme.accentSoft,
                        '--ch-dark': ch.theme.bgDark,
                        '--ch-border': ch.theme.border,
                        animationDelay: `${idx * 55}ms`,
                      } as React.CSSProperties
                    }
                  >
                    <div className="ops-node-top">
                      <span className="ops-code-pill font-tactical" dir="ltr">{ch.code}</span>
                      <div style={{ display: 'flex', gap: 2 }}>
                        {[0, 1, 2].map((i) => (
                          <StarRatingIcon key={i} filled={i < prog.stars} size={12} />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="chapter-card-main"
                      onClick={() => startGame(ch.id, false)}
                    >
                      <div className="chapter-card-title">{t(ch.title, lang)}</div>
                      <div className="ops-boss-name">{t(ch.boss.name, lang)}</div>
                      <div className="chapter-card-summary">{t(ch.briefing, lang)}</div>
                    </button>
                    <div className="chapter-card-foot font-tactical">
                      <span>{chIntel}/3</span>
                      <span>{prog.bestScore.toLocaleString()}</span>
                      <button
                        type="button"
                        className="btn-briefing-replay"
                        title={t(UI_TEXT.replayBriefing, lang)}
                        onClick={() => openPreBriefing(ch.id, true)}
                      >
                        <Radio size={11} />
                        <span>{t(UI_TEXT.briefing, lang)}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: '0.7rem', color: '#9c988e', marginTop: 8 }}>
              {WEAPON_ORDER.map((id) => t(UI_TEXT.weapons[id], lang)).join(' · ')}
            </div>
          </div>
        </div>
      )}

      {showArchive && (
        <IntelArchiveModal collectedIntel={save.collectedIntel} lang={lang} onClose={() => setShowArchive(false)} />
      )}

      {showArmory && (
        <ArmoryModal save={save} lang={lang} onPurchase={handleBuyUpgrade} onClose={() => setShowArmory(false)} />
      )}

      {/* SETTINGS MODAL */}
      {showSettings && (
        <div className="modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="modal-card modal-anim-in" dir={lang === 'fa' ? 'rtl' : 'ltr'} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{t(UI_TEXT.settings, lang)}</h2>
              <button type="button" className="btn-tactical btn-tactical-sm btn-icon" onClick={() => setShowSettings(false)}>
                <X size={15} />
              </button>
            </div>

            <div className="setting-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {!save.settings.muted ? <Volume2 size={16} /> : <VolumeX size={16} />}
                {t(UI_TEXT.audioEnabled, lang)}
              </span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${!save.settings.muted ? 'btn-tactical-primary' : ''}`}
                onClick={() => updateSave((s) => ({ ...s, settings: { ...s.settings, muted: !s.settings.muted } }))}
              >
                {!save.settings.muted ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>

            <div className="setting-row">
              <span>{t(UI_TEXT.volume, lang)}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(save.settings.sfxVolume * 100)}
                onChange={(e) =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, sfxVolume: Number(e.target.value) / 100 } }))
                }
                style={{ width: 140, accentColor: '#d4822c' }}
              />
            </div>

            <div className="setting-row">
              <span>{t(UI_TEXT.smartAutoFireToggle, lang)}</span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${save.settings.smartAutoFire ? 'btn-tactical-primary' : ''}`}
                onClick={() =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, smartAutoFire: !s.settings.smartAutoFire } }))
                }
              >
                {save.settings.smartAutoFire ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>

            <div className="setting-row">
              <span>{t(UI_TEXT.floatingSticksToggle, lang)}</span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${save.settings.floatingSticks ? 'btn-tactical-primary' : ''}`}
                onClick={() =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, floatingSticks: !s.settings.floatingSticks } }))
                }
              >
                {save.settings.floatingSticks ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>

            <div className="setting-row">
              <span>{t(UI_TEXT.aimAssistToggle, lang)}</span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${save.settings.aimAssist ? 'btn-tactical-primary' : ''}`}
                onClick={() =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, aimAssist: !s.settings.aimAssist } }))
                }
              >
                {save.settings.aimAssist ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>

            <div className="setting-row">
              <span>{t(UI_TEXT.upJumpToggle, lang)}</span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${save.settings.upJump ? 'btn-tactical-primary' : ''}`}
                onClick={() =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, upJump: !s.settings.upJump } }))
                }
              >
                {save.settings.upJump ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>

            <div className="setting-row" style={{ borderBottom: 'none' }}>
              <span>{t(UI_TEXT.forceTouchToggle, lang)}</span>
              <button
                type="button"
                className={`btn-tactical btn-tactical-sm ${save.settings.forceTouch ? 'btn-tactical-primary' : ''}`}
                onClick={() =>
                  updateSave((s) => ({ ...s, settings: { ...s.settings, forceTouch: !s.settings.forceTouch } }))
                }
              >
                {save.settings.forceTouch ? t(UI_TEXT.on, lang) : t(UI_TEXT.off, lang)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
