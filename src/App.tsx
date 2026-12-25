import React, { useEffect, useMemo, useRef, useState } from 'react';
import type Phaser from 'phaser';
import {
  Archive,
  BookOpen,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { PhaserHost } from './game/PhaserHost';
import { ErrorBoundary } from './game/ErrorBoundary';
import type { GameControllerBridge } from './game/GameScene';
import { TouchControls, type TouchInputSink } from './components/TouchControls';
import { LiveRadioHud } from './components/LiveRadioHud';
import { BriefingOverlay } from './components/BriefingOverlay';
import { IntelArchiveModal } from './components/IntelArchiveModal';
import { ArmoryModal } from './components/ArmoryModal';
import { SettingsModal } from './components/SettingsModal';
import { ArmorPlateIcon, FragGrenadeIcon, StarRatingIcon } from './components/Icons';
import { ASSET_MANIFEST } from './data/assetManifest';
import { CHAPTERS } from './config/campaign';
import { WEAPONS } from './config/weapons';
import { UI_TEXT, t, type Lang } from './config/i18n';
import {
  chapterNumberToSaveId,
  isTouchDeviceDefault,
  loadSaveData,
  persistSaveData,
  purchaseArmoryUpgrade,
  resetSaveData,
  type ArmoryUpgradeKey,
  type SaveDataV2,
} from './data/progression';
import { ENDINGS, STORY_CHAPTERS, type StoryBeat } from './data/storyScript';
import type { HudSnapshot } from './types/game';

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
  const gameRef = useRef<Phaser.Game | null>(null);
  const [save, setSave] = useState<SaveDataV2>(() => loadSaveData());
  const saveRef = useRef<SaveDataV2>(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const lang: Lang = save.settings.lang;
  const [assetsReady, setAssetsReady] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showArmory, setShowArmory] = useState(false);
  const [activeBriefing, setActiveBriefing] = useState<ActiveBriefingState | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [touchDetected, setTouchDetected] = useState(() => isTouchDeviceDefault());

  const getBridge = (): GameControllerBridge | null => {
    return (gameRef.current?.registry.get('gameBridge') as GameControllerBridge | undefined) ?? null;
  };

  const playClickTick = () => {
    const b = getBridge();
    if (b) {
      b.getAudio().unlock();
      b.getAudio().playUiClick();
    }
  };

  const updateSave = (updater: (prev: SaveDataV2) => SaveDataV2) => {
    setSave((prev) => {
      const next = updater(prev);
      persistSaveData(next);
      saveRef.current = next;
      getBridge()?.applySettings(next);
      return next;
    });
  };

  const handleUpdateSettings = (patch: Partial<SaveDataV2['settings']>) => {
    updateSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleResetSave = () => {
    const fresh = resetSaveData(save.settings.lang);
    setSave(fresh);
    saveRef.current = fresh;
    getBridge()?.applySettings(fresh);
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const onTouchOnce = () => setTouchDetected(true);
    window.addEventListener('touchstart', onTouchOnce, { passive: true, once: true });
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('touchstart', onTouchOnce);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (hud?.mode !== 'playing' || showChapters || showSettings || showArchive || showArmory || !!activeBriefing) {
      setResetSignal((n) => n + 1);
      getBridge()?.flushInputs();
    }
  }, [hud?.mode, showChapters, showSettings, showArchive, showArmory, activeBriefing]);

  const handleGameReady = (game: Phaser.Game) => {
    gameRef.current = game;
    game.registry.set('saveData', saveRef.current);

    game.events.on('ash:assets-ready', () => {
      setAssetsReady(true);
      const snap = game.registry.get('hudSnapshot') as HudSnapshot | undefined;
      if (snap) setHud(snap);
    });
    game.events.on('ash:webgl-lost', () => setWebglLost(true));
    game.events.on('ash:webgl-restored', () => setWebglLost(false));
    game.events.on('ash:hud-snapshot', (snap: HudSnapshot) => {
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
                  ? 'مرحله بعدی'
                  : 'NEXT OPERATION'
                : saveRef.current.settings.lang === 'fa'
                  ? 'ادامه'
                  : 'CONTINUE',
          };
        });
      }
    });
  };

  const launchChapterWithBriefing = (chapterId: number) => {
    playClickTick();
    setShowChapters(false);
    setShowArchive(false);
    setShowArmory(false);
    setShowSettings(false);
    const ch = CHAPTERS.find((c) => c.id === chapterId) ?? CHAPTERS[0];
    const st = STORY_CHAPTERS[ch.id];
    getBridge()?.startChapter(chapterId, 'briefing');
    setActiveBriefing({
      kind: 'pre',
      chapterId: ch.id,
      title: `${ch.code} · ${t(ch.title, lang)}`,
      subtitle: t(st.sectorMapTag, lang),
      skyUrl: ASSET_MANIFEST[ch.skyKey].url,
      beats: st.preBriefing,
      finishLabel: t(UI_TEXT.deployNow, lang),
    });
  };

  const handleFinishBriefing = () => {
    playClickTick();
    const cur = activeBriefing;
    if (!cur) return;
    if (cur.replayOnly) {
      setActiveBriefing(null);
      return;
    }
    if (cur.kind === 'pre') {
      setActiveBriefing(null);
      getBridge()?.setMode('playing');
      return;
    }
    if (cur.kind === 'debrief') {
      if (cur.chapterId < CHAPTERS.length) {
        launchChapterWithBriefing(cur.chapterId + 1);
      } else {
        const isTrue = saveRef.current.collectedIntel.length >= 9;
        const beats = isTrue ? ENDINGS.trueEnding : ENDINGS.standard;
        setActiveBriefing({
          kind: 'ending',
          chapterId: 4,
          title: isTrue ? (lang === 'fa' ? 'سپیده‌دم پس از خاکستر' : 'DAWN AFTER ASH') : (lang === 'fa' ? 'سکوت خط مقدم' : 'SILENT FRONT'),
          subtitle: isTrue ? (lang === 'fa' ? 'پایان واقعی' : 'TRUE ENDING') : (lang === 'fa' ? 'پایان استاندارد' : 'STANDARD ENDING'),
          skyUrl: ASSET_MANIFEST.ch4_sky.url,
          beats,
          finishLabel: t(UI_TEXT.mainMenu, lang),
          isEnding: isTrue ? 'true' : 'standard',
        });
      }
      return;
    }
    setActiveBriefing(null);
    getBridge()?.startChapter(1, 'title');
  };

  const handlePurchaseUpgrade = (key: ArmoryUpgradeKey) => {
    playClickTick();
    const next = purchaseArmoryUpgrade(saveRef.current, key);
    if (next) {
      setSave(next);
      saveRef.current = next;
      getBridge()?.applySettings(next);
    }
  };

  const toggleFullscreen = () => {
    playClickTick();
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const touchSink = useMemo<TouchInputSink>(
    () => ({
      setTouchInput: (p) => getBridge()?.setTouchInput(p),
      flushInputs: () => getBridge()?.flushInputs(),
      unlockAudio: () => getBridge()?.getAudio().unlock(),
    }),
    [],
  );

  const showTouch =
    hud?.mode === 'playing' &&
    !showChapters &&
    !showSettings &&
    !showArchive &&
    !showArmory &&
    !activeBriefing &&
    (touchDetected || save.settings.forceTouch);

  const isTitle = !hud || hud.mode === 'title';
  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const trailPct = hud ? Math.max(hpPct, Math.min(100, (hud.damageTrailHp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const plates = [0, 1, 2];

  return (
    <ErrorBoundary lang={lang}>
      <div
        className="app-root"
        dir={lang === 'fa' ? 'rtl' : 'ltr'}
        style={{
          paddingLeft: save.settings.safeAreaOffset ? `${save.settings.safeAreaOffset}px` : undefined,
          paddingRight: save.settings.safeAreaOffset ? `${save.settings.safeAreaOffset}px` : undefined,
        }}
      >
        {/* Live Full-Viewport Phaser v4.3.0 WebGL Battlefield */}
        <PhaserHost
          initialQuality={save.settings.quality}
          initialFpsCap={save.settings.fpsCap}
          onGameReady={handleGameReady}
        />

        {/* WebGL Context Lost Recovery Notice */}
        {webglLost && (
          <div className="webgl-lost-banner" role="alert">
            <span>
              {lang === 'fa'
                ? 'در حال بازیابی حافظه گرافیکی (WebGL)...'
                : 'Recovering graphics context (WebGL)...'}
            </span>
          </div>
        )}

        {/* ===========================
            LIVING PHASER-GROUNDED LOBBY (Asymmetric left command rail keeps Arash on live road clear!)
            =========================== */}
        {isTitle && assetsReady && !showChapters && !showSettings && !showArchive && !showArmory && !activeBriefing && (
          <div className="lobby-overlay-live">
            <div className="lobby-scrim-live" />
            <div className="lobby-shell">
              <div className="lobby-topbar">
                <div className="lobby-badge-row">
                  <span className="lobby-op-chip font-tactical">ASH-04 · WEBGL</span>
                  <span className="lobby-op-chip amber font-tactical">
                    {save.missionPoints} MP · {save.collectedIntel.length}/12
                  </span>
                </div>
                <div className="lobby-top-actions">
                  <div className="lang-switch" dir="ltr">
                    <button
                      type="button"
                      className={`lang-btn ${lang === 'fa' ? 'active' : ''}`}
                      onClick={() => {
                        playClickTick();
                        handleUpdateSettings({ lang: 'fa' });
                      }}
                    >
                      فارسی
                    </button>
                    <button
                      type="button"
                      className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
                      onClick={() => {
                        playClickTick();
                        handleUpdateSettings({ lang: 'en' });
                      }}
                    >
                      EN
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-tactical btn-icon"
                    aria-label={t(UI_TEXT.audioEnabled, lang)}
                    onClick={() => {
                      handleUpdateSettings({ muted: !save.settings.muted });
                      playClickTick();
                    }}
                  >
                    {save.settings.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <button
                    type="button"
                    className="btn-tactical btn-icon"
                    aria-label="Fullscreen"
                    onClick={toggleFullscreen}
                  >
                    {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </button>
                </div>
              </div>

              {/* Asymmetric Angled Left Command Rail */}
              <div className="lobby-rail" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
                <h1 className="lobby-title">{t(UI_TEXT.title, lang)}</h1>
                <p className="lobby-subtitle">{t(UI_TEXT.subtitle, lang)}</p>

                <div className="lobby-rail-buttons">
                  <button
                    type="button"
                    className="btn-tactical btn-tactical-primary btn-rail-main"
                    onClick={() => launchChapterWithBriefing(1)}
                  >
                    <Play size={18} />
                    <span>{t(UI_TEXT.play, lang)}</span>
                  </button>

                  <button
                    type="button"
                    className="btn-tactical btn-rail"
                    onClick={() => {
                      playClickTick();
                      setShowChapters(true);
                    }}
                  >
                    <BookOpen size={16} />
                    <span>{t(UI_TEXT.chapters, lang)}</span>
                  </button>

                  <div className="lobby-rail-row">
                    <button
                      type="button"
                      className="btn-tactical btn-rail-half"
                      onClick={() => {
                        playClickTick();
                        setShowArmory(true);
                      }}
                    >
                      <Wrench size={15} />
                      <span>{t(UI_TEXT.armory, lang)}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-tactical btn-rail-half"
                      onClick={() => {
                        playClickTick();
                        setShowArchive(true);
                      }}
                    >
                      <Archive size={15} />
                      <span>{t(UI_TEXT.intelArchive, lang)}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn-tactical btn-rail"
                    onClick={() => {
                      playClickTick();
                      setShowSettings(true);
                    }}
                  >
                    <Settings size={16} />
                    <span>{t(UI_TEXT.settings, lang)}</span>
                  </button>
                </div>

                {/* Authoritative Author Credit & Bio (Zero AI references) */}
                <div className="lobby-author-box">
                  <div className="lobby-credit">{t(UI_TEXT.credit, lang)}</div>
                  <div className="lobby-bio">{t(UI_TEXT.authorBio, lang)}</div>
                </div>
              </div>

              <div className="lobby-footer-bar">
                <span className="lobby-hint">
                  {touchDetected ? t(UI_TEXT.hintTouch, lang) : t(UI_TEXT.hintDesktop, lang)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ===========================
            IN-GAME HUD (Non-overlapping top strip)
            =========================== */}
        {hud && hud.mode === 'playing' && (
          <>
            <div className="hud-top" dir="ltr">
              <div className="hud-cluster hud-vitals">
                <div className="hud-hp-row">
                  <span className="hud-chip font-tactical">{hud.chapterCode} · Z{hud.zoneIndex}/4</span>
                  <span className="hud-chip lives-chip font-tactical">×{hud.lives}</span>
                  {hud.inCover && <span className="hud-chip cover-chip">{t(UI_TEXT.crouchBadge, lang)}</span>}
                </div>
                <div className="hud-bar-track">
                  <div className="hud-bar-trail" style={{ width: `${trailPct}%` }} />
                  <div className="hud-bar-fill" style={{ width: `${hpPct}%` }} />
                </div>
                <div className="hud-armor-row">
                  <ArmorPlateIcon size={13} color="#a4b6c4" />
                  <div className="armor-plates">
                    {plates.map((idx) => {
                      const low = idx * hud.armorPlateSize;
                      const fill = Math.max(0, Math.min(1, (hud.armor - low) / Math.max(1, hud.armorPlateSize)));
                      return (
                        <div key={idx} className="armor-plate-slot">
                          <div className="armor-plate-fill" style={{ width: `${fill * 100}%` }} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="hud-cluster hud-right">
                <div className="hud-weapon-card">
                  <img
                    src={ASSET_MANIFEST[WEAPONS[hud.weapon].assetKey].url}
                    alt={hud.weapon}
                    className="hud-weapon-icon"
                    draggable={false}
                  />
                  <div className="hud-ammo-col">
                    <span className="hud-ammo-num font-tactical">
                      {hud.ammo}/{hud.maxAmmo}
                    </span>
                    <span className="hud-frag-row font-tactical">
                      <FragGrenadeIcon size={13} color="#e09a44" />
                      {hud.grenades}
                    </span>
                  </div>
                </div>
                <div className="hud-score-chip font-tactical">{hud.score}</div>
                <button
                  type="button"
                  className="btn-tactical btn-icon hud-pause-btn"
                  aria-label={t(UI_TEXT.paused, lang)}
                  onClick={() => {
                    playClickTick();
                    getBridge()?.setMode('paused');
                  }}
                >
                  <Pause size={16} />
                </button>
              </div>
            </div>

            {/* Boss Health Bar anchored cleanly top-center below top HUD */}
            {hud.boss && !hud.bossWreckageActive && (
              <div className="boss-bar-wrap" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
                <div className="boss-bar-head">
                  <span className="boss-name">{t(hud.boss.name, lang)}</span>
                  <span className="boss-phase font-tactical">
                    {t(UI_TEXT.phaseLabel, lang)} {hud.boss.phase}
                    {hud.boss.coreOpen ? (lang === 'fa' ? ' · هسته باز' : ' · CORE OPEN') : ''}
                  </span>
                </div>
                <div className="boss-track">
                  <div
                    className="boss-trail"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.boss.trailHp / Math.max(1, hud.boss.maxHp)) * 100))}%` }}
                  />
                  <div
                    className="boss-fill"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Upper-side non-blocking live radio widget */}
            {hud.radio && <LiveRadioHud radio={hud.radio} lang={lang} onDismiss={() => {}} />}

            {/* Subtle Center-Top Toast */}
            {hud.toast && (
              <div className="hud-toast" style={{ opacity: hud.toast.alpha }}>
                {t(hud.toast.text, lang)}
              </div>
            )}

            {showTouch && (
              <TouchControls
                sink={touchSink}
                lang={lang}
                weapon={hud.weapon}
                unlockedCount={hud.unlockedWeapons.length}
                grenades={hud.grenades}
                upJump={save.settings.upJump}
                floatingSticks={save.settings.floatingSticks}
                safeAreaOffset={save.settings.safeAreaOffset}
                resetSignal={resetSignal}
              />
            )}
          </>
        )}

        {/* PAUSE MODAL */}
        {hud?.mode === 'paused' && !showSettings && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            <div className="modal-card compact-card">
              <div className="modal-head">
                <div className="modal-title-row">
                  <Shield size={18} color="#d9822b" />
                  <h2 className="modal-title">{t(UI_TEXT.paused, lang)}</h2>
                </div>
              </div>
              <div className="modal-btn-stack">
                <button
                  type="button"
                  className="btn-tactical btn-tactical-primary"
                  onClick={() => {
                    playClickTick();
                    getBridge()?.setMode('playing');
                  }}
                >
                  <Play size={16} />
                  <span>{t(UI_TEXT.resume, lang)}</span>
                </button>
                <button
                  type="button"
                  className="btn-tactical"
                  onClick={() => {
                    playClickTick();
                    getBridge()?.restartCheckpoint();
                  }}
                >
                  <RotateCcw size={16} />
                  <span>{t(UI_TEXT.restartCheckpoint, lang)}</span>
                </button>
                <button
                  type="button"
                  className="btn-tactical"
                  onClick={() => {
                    playClickTick();
                    setShowSettings(true);
                  }}
                >
                  <Settings size={16} />
                  <span>{t(UI_TEXT.settings, lang)}</span>
                </button>
                <button
                  type="button"
                  className="btn-tactical"
                  onClick={() => {
                    playClickTick();
                    getBridge()?.startChapter(1, 'title');
                  }}
                >
                  <span>{t(UI_TEXT.mainMenu, lang)}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER MODAL */}
        {hud?.mode === 'gameover' && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            <div className="modal-card compact-card">
              <div className="modal-head">
                <h2 className="modal-title danger-text">{t(UI_TEXT.gameOver, lang)}</h2>
              </div>
              <div className="stat-grid">
                <div className="stat-cell">
                  <span className="stat-k">{t(UI_TEXT.score, lang)}</span>
                  <span className="stat-v font-tactical">{hud.score}</span>
                </div>
                <div className="stat-cell">
                  <span className="stat-k">{t(UI_TEXT.enemiesDefeated, lang)}</span>
                  <span className="stat-v font-tactical">{hud.enemiesKilled}</span>
                </div>
              </div>
              <div className="modal-btn-stack">
                <button
                  type="button"
                  className="btn-tactical btn-tactical-primary"
                  onClick={() => {
                    playClickTick();
                    getBridge()?.restartChapter();
                  }}
                >
                  <RotateCcw size={16} />
                  <span>{t(UI_TEXT.retry, lang)}</span>
                </button>
                <button
                  type="button"
                  className="btn-tactical"
                  onClick={() => {
                    playClickTick();
                    getBridge()?.startChapter(1, 'title');
                  }}
                >
                  <span>{t(UI_TEXT.mainMenu, lang)}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CHAPTER SELECT MODAL */}
        {showChapters && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            <div className="modal-card chapters-card">
              <div className="modal-head">
                <div className="modal-title-row">
                  <span className="modal-title-accent" />
                  <h2 className="modal-title">{t(UI_TEXT.chapters, lang)}</h2>
                </div>
                <button
                  type="button"
                  className="btn-tactical btn-icon"
                  aria-label="Close"
                  onClick={() => {
                    playClickTick();
                    setShowChapters(false);
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="chapter-grid rtl-scroll">
                {CHAPTERS.map((ch) => {
                  const pr = save.chapters[chapterNumberToSaveId(ch.id)];
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className="chapter-tile"
                      onClick={() => launchChapterWithBriefing(ch.id)}
                    >
                      <div
                        className="chapter-thumb"
                        style={{ backgroundImage: `url(${ASSET_MANIFEST[ch.skyKey].url})` }}
                      >
                        <span className="chapter-code-badge font-tactical">{ch.code}</span>
                        <div className="chapter-stars">
                          {[1, 2, 3].map((st) => (
                            <StarRatingIcon key={st} filled={pr.stars >= st} size={14} />
                          ))}
                        </div>
                      </div>
                      <div className="chapter-info">
                        <div className="chapter-name">{t(ch.title, lang)}</div>
                        <div className="chapter-meta">{t(ch.briefing, lang)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS MODAL (Tabbed + Inline Confirm Reset) */}
        {showSettings && (
          <SettingsModal
            lang={lang}
            save={save}
            onUpdateSettings={handleUpdateSettings}
            onResetSave={handleResetSave}
            onTestTick={playClickTick}
            onClose={() => setShowSettings(false)}
          />
        )}

        {/* ARMORY MODAL */}
        {showArmory && (
          <ArmoryModal
            lang={lang}
            save={save}
            onPurchase={handlePurchaseUpgrade}
            onClose={() => {
              playClickTick();
              setShowArmory(false);
            }}
          />
        )}

        {/* INTEL ARCHIVE MODAL */}
        {showArchive && (
          <IntelArchiveModal
            lang={lang}
            collectedIntel={save.collectedIntel}
            onClose={() => {
              playClickTick();
              setShowArchive(false);
            }}
          />
        )}

        {/* BRIEFING / DEBRIEF / ENDING PLAYER */}
        {activeBriefing && (
          <BriefingOverlay
            lang={lang}
            title={activeBriefing.title}
            subtitle={activeBriefing.subtitle}
            skyUrl={activeBriefing.skyUrl}
            beats={activeBriefing.beats}
            finishLabel={activeBriefing.finishLabel}
            isEnding={activeBriefing.isEnding}
            onComplete={handleFinishBriefing}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};
