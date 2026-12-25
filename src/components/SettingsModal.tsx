import React, { useState } from 'react';
import { Monitor, Sliders, Volume2, Globe, X, RotateCcw, AlertTriangle } from 'lucide-react';
import type { Lang } from '../config/i18n';
import type { QualityTier, SaveDataV2 } from '../data/progression';

type TabKey = 'graphics' | 'audio' | 'controls' | 'lang_save';

interface SettingsModalProps {
  lang: Lang;
  save: SaveDataV2;
  onUpdateSettings: (patch: Partial<SaveDataV2['settings']>) => void;
  onResetSave: () => void;
  onTestTick: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  lang,
  save,
  onUpdateSettings,
  onResetSave,
  onTestTick,
  onClose,
}) => {
  const isFa = lang === 'fa';
  const [tab, setTab] = useState<TabKey>('graphics');
  const [confirmReset, setConfirmReset] = useState(false);

  const s = save.settings;

  const tabs: Array<{ key: TabKey; label: string; Icon: React.ElementType }> = [
    { key: 'graphics', label: isFa ? 'گرافیک' : 'GRAPHICS', Icon: Monitor },
    { key: 'audio', label: isFa ? 'صدا' : 'AUDIO', Icon: Volume2 },
    { key: 'controls', label: isFa ? 'کنترل' : 'CONTROLS', Icon: Sliders },
    { key: 'lang_save', label: isFa ? 'زبان و ذخیره' : 'LANG & SAVE', Icon: Globe },
  ];

  const selectQuality = (q: QualityTier) => {
    onTestTick();
    onUpdateSettings({ quality: q });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" dir={isFa ? 'rtl' : 'ltr'}>
      <div className="modal-card settings-card-tabbed">
        <div className="modal-head">
          <div className="modal-title-row">
            <span className="modal-title-accent" />
            <h2 className="modal-title">{isFa ? 'تنظیمات سیستم' : 'SYSTEM SETTINGS'}</h2>
          </div>
          <button
            type="button"
            className="btn-tactical btn-icon"
            aria-label={isFa ? 'بستن' : 'Close'}
            onClick={() => {
              onTestTick();
              onClose();
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist">
          {tabs.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`settings-tab-btn ${tab === key ? 'active' : ''}`}
              onClick={() => {
                onTestTick();
                setTab(key);
              }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="settings-body rtl-scroll">
          {tab === 'graphics' && (
            <div className="settings-section">
              <div className="setting-block">
                <div className="setting-label">
                  {isFa ? 'پروفایل گرافیک WebGL' : 'WEBGL QUALITY PROFILE'}
                </div>
                <div className="setting-seg-row">
                  {(['balanced', 'high', 'ultra'] as QualityTier[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`btn-tactical btn-tactical-sm seg-btn ${s.quality === q ? 'btn-tactical-primary' : ''}`}
                      onClick={() => selectQuality(q)}
                    >
                      {q === 'balanced'
                        ? isFa ? 'متوازن' : 'BALANCED'
                        : q === 'high'
                          ? isFa ? 'بالا' : 'HIGH'
                          : isFa ? 'فوق‌العاده' : 'ULTRA'}
                    </button>
                  ))}
                </div>
                <div className="setting-note">
                  {isFa
                    ? 'تغییر پروفایل گرافیک (نورپردازی، سایه خودی، Matter.js) در شروع بعدی فصل یا بارگذاری مجدد اعمال می‌شود.'
                    : 'Quality profile changes (lighting, self-shadows, Matter.js) apply cleanly on next chapter load or restart.'}
                </div>
              </div>

              <div className="setting-block">
                <div className="setting-label">{isFa ? 'سقف نرخ فریم (FPS)' : 'FRAME RATE LIMIT'}</div>
                <div className="setting-seg-row">
                  {([60, 30] as const).map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      className={`btn-tactical btn-tactical-sm seg-btn ${s.fpsCap === cap ? 'btn-tactical-primary' : ''}`}
                      onClick={() => {
                        onTestTick();
                        onUpdateSettings({ fpsCap: cap });
                      }}
                    >
                      {cap === 60
                        ? isFa ? '۶۰ فریم (روان)' : '60 FPS (SMOOTH)'
                        : isFa ? '۳۰ فریم (ذخیره باتری)' : '30 FPS (BATTERY)'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="settings-section">
              <div className="setting-row-inline">
                <span className="setting-label">{isFa ? 'صدای نبرد و محیط' : 'COMBAT & AMBIENT AUDIO'}</span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${!s.muted ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onUpdateSettings({ muted: !s.muted });
                    onTestTick();
                  }}
                >
                  {!s.muted ? (isFa ? 'فعال' : 'ON') : isFa ? 'بی‌صدا' : 'MUTED'}
                </button>
              </div>

              <div className="setting-block">
                <div className="setting-label-row">
                  <span className="setting-label">{isFa ? 'بلندی صدای اصلی' : 'MASTER VOLUME'}</span>
                  <span className="font-tactical setting-val">{Math.round(s.sfxVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(s.sfxVolume * 100)}
                  className="tac-slider"
                  onChange={(e) => {
                    onUpdateSettings({ sfxVolume: Number(e.target.value) / 100 });
                  }}
                  onPointerUp={onTestTick}
                />
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="settings-section">
              <div className="setting-row-inline">
                <span className="setting-label">
                  {isFa ? 'حالت شلیک دستی خالص / کمکی' : 'FIRE MODE'}
                </span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${s.smartAutoFire ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onTestTick();
                    onUpdateSettings({ smartAutoFire: !s.smartAutoFire });
                  }}
                >
                  {s.smartAutoFire
                    ? isFa ? 'هدف‌گیری کمکی' : 'SMART AUTO'
                    : isFa ? 'دستی خالص' : 'PURE MANUAL'}
                </button>
              </div>

              <div className="setting-row-inline">
                <span className="setting-label">{isFa ? 'کمک‌نشانه تاکتیکی' : 'TACTICAL AIM ASSIST'}</span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${s.aimAssist ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onTestTick();
                    onUpdateSettings({ aimAssist: !s.aimAssist });
                  }}
                >
                  {s.aimAssist ? (isFa ? 'فعال' : 'ON') : isFa ? 'غیرفعال' : 'OFF'}
                </button>
              </div>

              <div className="setting-row-inline">
                <span className="setting-label">{isFa ? 'جویستیک شناور' : 'FLOATING STICKS'}</span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${s.floatingSticks ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onTestTick();
                    onUpdateSettings({ floatingSticks: !s.floatingSticks });
                  }}
                >
                  {s.floatingSticks ? (isFa ? 'فعال' : 'ON') : isFa ? 'ثابت' : 'FIXED'}
                </button>
              </div>

              <div className="setting-row-inline">
                <span className="setting-label">{isFa ? 'پرش با بالا بردن جویستیک' : 'PUSH-UP TO JUMP'}</span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${s.upJump ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onTestTick();
                    onUpdateSettings({ upJump: !s.upJump });
                  }}
                >
                  {s.upJump ? (isFa ? 'فعال' : 'ON') : isFa ? 'غیرفعال' : 'OFF'}
                </button>
              </div>

              <div className="setting-row-inline">
                <span className="setting-label">{isFa ? 'نمایش دائم دکمه‌های لمسی' : 'ALWAYS SHOW TOUCH'}</span>
                <button
                  type="button"
                  className={`btn-tactical btn-tactical-sm ${s.forceTouch ? 'btn-tactical-primary' : ''}`}
                  onClick={() => {
                    onTestTick();
                    onUpdateSettings({ forceTouch: !s.forceTouch });
                  }}
                >
                  {s.forceTouch ? (isFa ? 'فعال' : 'ON') : isFa ? 'خودکار' : 'AUTO'}
                </button>
              </div>

              <div className="setting-block">
                <div className="setting-label-row">
                  <span className="setting-label">{isFa ? 'حاشیه امن صفحه‌نمایش (ناچ)' : 'SAFE-AREA INSET'}</span>
                  <span className="font-tactical setting-val">{s.safeAreaOffset} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={36}
                  step={2}
                  value={s.safeAreaOffset}
                  className="tac-slider"
                  onChange={(e) => onUpdateSettings({ safeAreaOffset: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {tab === 'lang_save' && (
            <div className="settings-section">
              <div className="setting-block">
                <div className="setting-label">{isFa ? 'زبان رابط کاربری' : 'INTERFACE LANGUAGE'}</div>
                <div className="setting-seg-row">
                  <button
                    type="button"
                    className={`btn-tactical btn-tactical-sm seg-btn ${lang === 'fa' ? 'btn-tactical-primary' : ''}`}
                    onClick={() => {
                      onTestTick();
                      onUpdateSettings({ lang: 'fa' });
                    }}
                  >
                    فارسی (RTL)
                  </button>
                  <button
                    type="button"
                    className={`btn-tactical btn-tactical-sm seg-btn ${lang === 'en' ? 'btn-tactical-primary' : ''}`}
                    onClick={() => {
                      onTestTick();
                      onUpdateSettings({ lang: 'en' });
                    }}
                  >
                    ENGLISH (LTR)
                  </button>
                </div>
              </div>

              <div className="setting-block setting-danger-zone">
                <div className="setting-label">{isFa ? 'مدیریت فایل ذخیره' : 'SAVE DATA MANAGEMENT'}</div>
                <div className="setting-note">
                  {isFa
                    ? `اسناد بازیابی‌شده: ${save.collectedIntel.length}/۱۲ · امتیاز تدارکات: ${save.missionPoints} MP`
                    : `Recovered Dossiers: ${save.collectedIntel.length}/12 · Supplies: ${save.missionPoints} MP`}
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    className="btn-tactical btn-tactical-sm btn-danger"
                    onClick={() => {
                      onTestTick();
                      setConfirmReset(true);
                    }}
                  >
                    <RotateCcw size={14} />
                    <span>{isFa ? 'بازنشانی پیشرفت و ذخیره' : 'RESET SAVE PROGRESS'}</span>
                  </button>
                ) : (
                  <div className="confirm-inline-box">
                    <div className="confirm-inline-text">
                      <AlertTriangle size={15} />
                      <span>
                        {isFa
                          ? 'آیا از پاک‌کردن کامل پیشرفت، ارتقاها و اسناد مطمئن هستید؟'
                          : 'Permanently wipe all chapter stars, intel, and armory upgrades?'}
                      </span>
                    </div>
                    <div className="confirm-inline-actions">
                      <button
                        type="button"
                        className="btn-tactical btn-tactical-sm btn-danger"
                        onClick={() => {
                          onTestTick();
                          setConfirmReset(false);
                          onResetSave();
                        }}
                      >
                        {isFa ? 'بله، پاک شود' : 'CONFIRM WIPE'}
                      </button>
                      <button
                        type="button"
                        className="btn-tactical btn-tactical-sm"
                        onClick={() => {
                          onTestTick();
                          setConfirmReset(false);
                        }}
                      >
                        {isFa ? 'انصراف' : 'CANCEL'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
