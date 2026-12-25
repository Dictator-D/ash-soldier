import React, { useState } from 'react';
import { FileText, Lock, X } from 'lucide-react';
import { CHAPTERS } from '../config/campaign';
import { INTEL_DOSSIERS, type DossierEntry } from '../data/storyScript';
import { t, type Lang } from '../config/i18n';

interface IntelArchiveModalProps {
  collectedIntel: string[];
  lang: Lang;
  onClose: () => void;
}

export const IntelArchiveModal: React.FC<IntelArchiveModalProps> = ({
  collectedIntel,
  lang,
  onClose,
}) => {
  const [selected, setSelected] = useState<DossierEntry | null>(() => {
    const firstFound = INTEL_DOSSIERS.find((d) => collectedIntel.includes(d.id));
    return firstFound ?? null;
  });

  const collectedSet = new Set(collectedIntel);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card modal-wide theme-archive modal-anim-in" dir={lang === 'fa' ? 'rtl' : 'ltr'} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>
              {lang === 'fa' ? 'آرشیو اسناد محرمانه' : 'CLASSIFIED INTEL ARCHIVE'}
            </h2>
            <div className="modal-sub font-tactical">
              {collectedIntel.length}/12 ·{' '}
              {collectedIntel.length >= 12
                ? lang === 'fa'
                  ? 'پایان واقعی فعال شد'
                  : 'TRUE ENDING UNLOCKED'
                : lang === 'fa'
                ? 'برای پایان واقعی هر ۱۲ سند را بیابید'
                : 'Recover all 12 dossiers for the True Ending'}
            </div>
          </div>
          <button type="button" className="btn-tactical btn-tactical-sm btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="archive-layout">
          <div className="archive-list">
            {CHAPTERS.map((ch) => {
              const items = INTEL_DOSSIERS.filter((d) => d.chapterId === ch.id);
              return (
                <div key={ch.id} className="archive-group">
                  <div className="archive-group-head font-tactical">
                    <bdi dir="ltr">{ch.code}</bdi> · {t(ch.title, lang)}
                  </div>
                  <div className="archive-items">
                    {items.map((d) => {
                      const unlocked = collectedSet.has(d.id);
                      const isSel = selected?.id === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          className={`archive-item ${unlocked ? 'unlocked' : 'locked'} ${isSel ? 'selected' : ''}`}
                          onClick={() => unlocked && setSelected(d)}
                          disabled={!unlocked}
                        >
                          {unlocked ? <FileText size={13} /> : <Lock size={13} />}
                          <span className="font-tactical" dir="ltr" style={{ opacity: 0.8 }}>{d.code}</span>
                          <span className="archive-item-title">
                            {unlocked ? t(d.title, lang) : lang === 'fa' ? 'رمزگذاری‌شده' : 'ENCRYPTED'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="archive-reader">
            {selected && collectedSet.has(selected.id) ? (
              <>
                <div className="archive-doc-code font-tactical">{selected.code}</div>
                <h3 className="archive-doc-title">{t(selected.title, lang)}</h3>
                <div className="archive-doc-summary">{t(selected.summary, lang)}</div>
                <p className="archive-doc-body">{t(selected.body, lang)}</p>
              </>
            ) : (
              <div className="archive-empty">
                <Lock size={26} opacity={0.45} />
                <p>
                  {lang === 'fa'
                    ? 'یک سند بازیابی‌شده را برای مطالعه انتخاب کنید.'
                    : 'Select a recovered dossier to read decrypted logs.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
