import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FastForward, Radio } from 'lucide-react';
import { ASSET_MANIFEST } from '../data/assetManifest';
import { UI_TEXT, t, type Lang } from '../config/i18n';
import type { StoryBeat } from '../data/storyScript';

export interface BriefingOverlayProps {
  title: string;
  subtitle: string;
  skyUrl: string;
  beats: StoryBeat[];
  lang: Lang;
  finishLabel: string;
  isEnding?: 'standard' | 'true';
  onComplete: () => void;
}

const PORTRAIT_MAP = {
  arash: ASSET_MANIFEST.portrait_arash.url,
  rafiei: ASSET_MANIFEST.portrait_rafiei.url,
  karran: ASSET_MANIFEST.portrait_karran.url,
};

export const BriefingOverlay: React.FC<BriefingOverlayProps> = ({
  title,
  subtitle,
  skyUrl,
  beats,
  lang,
  finishLabel,
  isEnding,
  onComplete,
}) => {
  const [beatIdx, setBeatIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);

  const beat = beats[Math.min(beatIdx, beats.length - 1)];
  const fullText = t(beat.text, lang);

  // Determine secondary listening character for active/dim staging
  const otherSpeaker =
    beats.find((b) => b.speaker !== beat.speaker)?.speaker ??
    (beat.speaker === 'arash' ? 'rafiei' : 'arash');

  useEffect(() => {
    setTypedLen(0);
    const id = window.setInterval(() => {
      setTypedLen((n) => {
        if (n >= fullText.length) {
          window.clearInterval(id);
          return fullText.length;
        }
        return n + 2;
      });
    }, 22);
    return () => window.clearInterval(id);
  }, [beatIdx, fullText]);

  const handleNext = () => {
    if (typedLen < fullText.length) {
      setTypedLen(fullText.length);
      return;
    }
    if (beatIdx < beats.length - 1) {
      setBeatIdx((i) => i + 1);
    } else {
      onComplete();
    }
  };

  const isEnemy = beat.speaker === 'karran';

  return (
    <div className="briefing-overlay" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
      <div className="briefing-bg briefing-kenburns" style={{ backgroundImage: `url(${skyUrl})` }} />
      <div className="briefing-scanlines" aria-hidden="true" />
      <svg
        className="briefing-topo-svg"
        viewBox="0 0 800 400"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <g stroke="rgba(217, 138, 50, 0.14)" strokeWidth="1" fill="none">
          <path d="M-20 310 Q180 260 360 295 T820 270" />
          <path d="M-20 260 Q220 190 430 240 T820 200" />
          <path d="M-20 180 Q240 130 490 175 T820 135" />
          <path d="M80 410 Q250 300 410 340 T760 290" strokeDasharray="6 6" />
          <circle cx="560" cy="190" r="56" strokeDasharray="4 5" />
          <circle cx="560" cy="190" r="110" stroke="rgba(186, 190, 184, 0.08)" />
          <line x1="560" y1="70" x2="560" y2="310" stroke="rgba(217, 138, 50, 0.10)" />
          <line x1="440" y1="190" x2="680" y2="190" stroke="rgba(217, 138, 50, 0.10)" />
        </g>
        <circle cx="560" cy="190" r="4" fill="#d98a32" opacity="0.7" />
      </svg>
      <div className="briefing-scrim" />

      <div className="briefing-card modal-anim-in">
        <div className="briefing-header">
          <div className="briefing-meta">
            <span className="briefing-kicker font-tactical">
              <Radio size={13} />
              <span>{subtitle}</span>
              {isEnding === 'true' && (
                <span className="ending-pill true-end">
                  {lang === 'fa' ? 'پایان واقعی' : 'TRUE ENDING'}
                </span>
              )}
            </span>
            <h2 className="briefing-title" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
              <bdi dir="ltr">{title.split(' · ')[0]}</bdi>
              {title.includes(' · ') ? ` · ${title.split(' · ').slice(1).join(' · ')}` : ''}
            </h2>
          </div>
          <button type="button" className="btn-tactical btn-tactical-sm" onClick={onComplete}>
            <FastForward size={14} />
            <span>{t(UI_TEXT.skip, lang)}</span>
          </button>
        </div>

        {/* Active speaker illuminated + listener gently dimmed */}
        <div className="briefing-stage">
          <div className={`stage-portrait-wrap ${isEnemy ? 'enemy-speaking' : 'active'}`}>
            <img
              className="briefing-portrait"
              src={PORTRAIT_MAP[beat.speaker]}
              alt={t(UI_TEXT.characters[beat.speaker], lang)}
            />
          </div>
          <div className={`briefing-dialogue ${isEnemy ? 'enemy' : ''}`}>
            <div className="briefing-body">
              <div className={`briefing-speaker ${isEnemy ? 'enemy' : ''}`}>
                {t(UI_TEXT.characters[beat.speaker], lang)}
              </div>
              <p className="briefing-text">{fullText.slice(0, typedLen)}</p>
            </div>
          </div>
          <div className="stage-portrait-wrap dimmed" aria-hidden="true">
            <img className="briefing-portrait" src={PORTRAIT_MAP[otherSpeaker]} alt="" />
          </div>
        </div>

        <div className="briefing-footer">
          <div className="briefing-dots">
            {beats.map((_, idx) => (
              <span
                key={idx}
                className={`briefing-dot ${idx === beatIdx ? 'active' : idx < beatIdx ? 'done' : ''}`}
              />
            ))}
          </div>
          <button type="button" className="btn-tactical btn-tactical-primary" onClick={handleNext}>
            <span>
              {beatIdx < beats.length - 1
                ? lang === 'fa'
                  ? 'ادامه'
                  : 'CONTINUE'
                : finishLabel}
            </span>
            {lang === 'fa' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
};
