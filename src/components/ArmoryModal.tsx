import React from 'react';
import { Crosshair, Shield, Wrench, X, Zap } from 'lucide-react';
import {
  ARMORY_UPGRADES,
  getArmoryCost,
  type ArmoryUpgradeKey,
  type SaveDataV2,
} from '../data/progression';
import { t, type Lang } from '../config/i18n';

interface ArmoryModalProps {
  save: SaveDataV2;
  lang: Lang;
  onPurchase: (key: ArmoryUpgradeKey) => void;
  onClose: () => void;
}

function getUpgradeIcon(key: ArmoryUpgradeKey) {
  switch (key) {
    case 'extendedMags':
      return <Zap size={16} />;
    case 'ceramicArmor':
      return <Shield size={16} />;
    case 'highVelocity':
      return <Crosshair size={16} />;
    case 'heavyFrag':
      return <Wrench size={16} />;
  }
}

export const ArmoryModal: React.FC<ArmoryModalProps> = ({
  save,
  lang,
  onPurchase,
  onClose,
}) => {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card modal-wide theme-armory modal-anim-in" dir={lang === 'fa' ? 'rtl' : 'ltr'} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{lang === 'fa' ? 'تجهیزات و ارتقا' : 'FIELD ARMORY'}</h2>
            <div className="modal-sub font-tactical">
              {lang === 'fa' ? 'امتیاز مأموریت موجود:' : 'MISSION POINTS:'}{' '}
              <strong style={{ color: '#C9A24B' }}>{save.missionPoints} MP</strong>
            </div>
          </div>
          <button type="button" className="btn-tactical btn-tactical-sm btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="armory-grid">
          {ARMORY_UPGRADES.map((spec, idx) => {
            const tier = save.armory[spec.key];
            const cost = getArmoryCost(spec.key, tier);
            const canBuy = cost !== null && save.missionPoints >= cost;
            const curLabel = spec.tierLabels[tier];
            const nextLabel = tier < 3 ? spec.tierLabels[tier + 1] : null;
            return (
              <div key={spec.key} className="armory-card card-stagger" style={{ animationDelay: `${idx * 45}ms` }}>
                <div className="armory-card-head">
                  <span className="armory-icon">{getUpgradeIcon(spec.key)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="armory-title">{t(spec.title, lang)}</div>
                    <div className="armory-stat-label">{t(spec.statLabel, lang)}</div>
                  </div>
                  <div className="armory-pips">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={`armory-pip ${i < tier ? 'filled' : ''}`} />
                    ))}
                  </div>
                </div>

                <div className="armory-delta font-tactical" dir="ltr">
                  <span>{curLabel}</span>
                  {nextLabel && (
                    <>
                      <span style={{ opacity: 0.55 }}>→</span>
                      <span style={{ color: '#e09a44', fontWeight: 800 }}>{nextLabel}</span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${canBuy ? 'btn-tactical-primary' : ''}`}
                  disabled={!canBuy}
                  onClick={() => onPurchase(spec.key)}
                  style={{ width: '100%', opacity: cost === null ? 0.55 : canBuy ? 1 : 0.6 }}
                >
                  {cost === null
                    ? lang === 'fa'
                      ? 'حداکثر سطح'
                      : 'MAX TIER'
                    : `${lang === 'fa' ? 'ارتقا' : 'UPGRADE'} · ${cost} MP`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
