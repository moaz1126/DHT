import { strings, type Lang } from '../i18n/translations.js';

export type Tab = 'home' | 'log' | 'wellness' | 'chat' | 'settings';

export function MaterialSwitch({
  checked,
  isRtl,
  onToggle,
}: {
  checked: boolean;
  isRtl?: boolean;
  onToggle?: () => void;
}) {
  return (
    <view
      className={checked ? 'm3-switch-track m3-switch-track-on' : 'm3-switch-track'}
      style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
      bindtap={onToggle}
    >
      <view className="m3-switch-thumb" />
    </view>
  );
}

export function IconBadge({
  glyph,
  bgColor = '#DCFCE7',
  textColor = '#15803D',
}: {
  glyph: string;
  bgColor?: string;
  textColor?: string;
}) {
  return (
    <view className="dht-icon-badge" style={{ backgroundColor: bgColor }}>
      <text style={{ fontSize: '16px', color: textColor }}>{glyph}</text>
    </view>
  );
}

export function TopAppBar({
  lang,
  ramadanMode,
  healthScore,
  sosBusy,
  onTriggerSos,
  showSos = true,
}: {
  lang: Lang;
  ramadanMode: boolean;
  healthScore?: number | null;
  sosBusy?: boolean;
  onTriggerSos?: () => void;
  showSos?: boolean;
}) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  return (
    <view
      className="dht-topbar"
      style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
    >
      <view
        className="dht-brand-row"
        style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
      >
        <view className="dht-brand-icon">
          <text className="dht-brand-icon-text">🫀</text>
        </view>
        <view className="dht-brand-text-col">
          <text
            className="dht-header-title"
            style={{ textAlign: isRtl ? 'right' : 'left' }}
          >
            {t.brandTitle}
          </text>
          <text
            className="dht-header-sub"
            style={{ textAlign: isRtl ? 'right' : 'left' }}
          >
            {ramadanMode ? `🌙 ${t.headerSubRamadan}` : t.headerSubNormal}
          </text>
        </view>
      </view>

      <view
        className="dht-topbar-actions"
        style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
      >
        <view className="dht-status-chip">
          <text className="dht-status-chip-text">
            {typeof healthScore === 'number' ? `${healthScore}/100` : '--/100'}
          </text>
        </view>
        {showSos && onTriggerSos ? (
          <view
            className="dht-topbar-sos-btn"
            style={{ opacity: sosBusy ? 0.65 : 1 }}
            bindtap={() => {
              if (!sosBusy) onTriggerSos();
            }}
          >
            <text className="dht-topbar-sos-text">
              {sosBusy ? `🆘 ${t.sendingSosShort}` : `🆘 ${t.sosBtn}`}
            </text>
          </view>
        ) : null}
      </view>
    </view>
  );
}

const NAV_ITEMS: { key: Tab; icon: string }[] = [
  { key: 'home', icon: '⌂' },
  { key: 'log', icon: '＋' },
  { key: 'wellness', icon: '☾' },
  { key: 'chat', icon: '✦' },
  { key: 'settings', icon: '⚙' },
];

export function BottomNavBar({
  lang,
  activeTab,
  onSelectTab,
  chatBadge,
}: {
  lang: Lang;
  activeTab: Tab;
  onSelectTab: (tab: Tab) => void;
  chatBadge?: number;
}) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  return (
    <view
      className="m3-navbar"
      style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
    >
      {NAV_ITEMS.map((item) => {
        const active = activeTab === item.key;
        const badge = item.key === 'chat' && chatBadge ? chatBadge : 0;
        return (
          <view
            key={item.key}
            className="m3-nav-item"
            bindtap={() => onSelectTab(item.key)}
          >
            <view
              className={active ? 'm3-nav-pill m3-nav-pill-active' : 'm3-nav-pill'}
            >
              <text
                className="m3-nav-icon"
                style={{ color: active ? '#15803D' : '#64748B', fontWeight: active ? '700' : '500' }}
              >
                {item.icon}
              </text>
            </view>
            <view
              style={{
                display: 'flex',
                flexDirection: isRtl ? 'row-reverse' : 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <text className={active ? 'm3-nav-label-active' : 'm3-nav-label'}>
                {t.tabs[item.key]}
              </text>
              {badge > 0 ? (
                <view className="dht-nav-badge">
                  <text className="dht-nav-badge-text">
                    {badge > 9 ? '9+' : String(badge)}
                  </text>
                </view>
              ) : null}
            </view>
          </view>
        );
      })}
    </view>
  );
}
