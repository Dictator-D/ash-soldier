import React from 'react';
import { ASSET_MANIFEST } from '../data/assetManifest';
import { UI_TEXT, t, type Lang } from '../config/i18n';
import type { ActiveRadio } from '../types/game';

interface LiveRadioHudProps {
  radio: ActiveRadio | null;
  lang: Lang;
  onDismiss: () => void;
}

const PORTRAIT_MAP = {
  arash: ASSET_MANIFEST.portrait_arash.url,
  rafiei: ASSET_MANIFEST.portrait_rafiei.url,
  karran: ASSET_MANIFEST.portrait_karran.url,
};

export const LiveRadioHud: React.FC<LiveRadioHudProps> = ({ radio, lang, onDismiss }) => {
  if (!radio) return null;
  const isEnemy = radio.speaker === 'karran';

  return (
    <button
      type="button"
      className={`live-radio-hud ${isEnemy ? 'enemy' : ''}`}
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      onClick={onDismiss}
      aria-label={t(UI_TEXT.skip, lang)}
    >
      <img
        className="live-radio-portrait"
        src={PORTRAIT_MAP[radio.speaker]}
        alt={t(UI_TEXT.characters[radio.speaker], lang)}
      />
      <div className="live-radio-content">
        <div className="live-radio-head">
          <span className={`live-radio-name ${isEnemy ? 'enemy' : ''}`}>
            {t(UI_TEXT.characters[radio.speaker], lang)}
          </span>
          <svg
            className="radio-waveform"
            width="28"
            height="12"
            viewBox="0 0 28 12"
            aria-hidden="true"
          >
            <rect className="wf-bar wf1" x="1" y="3" width="3" height="6" rx="1" />
            <rect className="wf-bar wf2" x="6" y="1" width="3" height="10" rx="1" />
            <rect className="wf-bar wf3" x="11" y="2" width="3" height="8" rx="1" />
            <rect className="wf-bar wf4" x="16" y="4" width="3" height="4" rx="1" />
            <rect className="wf-bar wf5" x="21" y="1" width="3" height="10" rx="1" />
          </svg>
        </div>
        <p className="live-radio-msg">{t(radio.text, lang)}</p>
      </div>
    </button>
  );
};
