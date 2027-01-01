import {
  ArrowDownToLine,
  Check,
  Cloud,
  Globe,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_SETTINGS,
  formatPrimaryShortcut,
  formatShortcutKeys,
  isMacPlatform,
} from '../constants/presets';
import { LOCALE_OPTIONS, getLocaleOption, getThemeLabel } from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import type {
  AppSettings,
  CloudSyncStatus,
  ThemeMode,
  UpdateCheckResult,
  UpdateProgress,
} from '../types';
import { ShortcutKeycaps } from './ShortcutKeycaps';
import { WoodpeckerLogo } from './WoodpeckerLogo';

export type NavTab = 'playground' | 'history' | 'review';

const NAV_TABS: NavTab[] = ['playground', 'history', 'review'];
const THEME_ICONS: Record<ThemeMode, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };
const THEME_MODES: ThemeMode[] = ['system', 'light', 'dark'];
const CONTENT_HALF_WIDTH = 560;

const QUIET_BUTTON_CLASS =
  'inline-flex h-[34px] shrink-0 items-center justify-center rounded-full text-[#52525B] transition-colors hover:bg-black/[0.05] hover:text-[#18181B] aria-expanded:bg-black/[0.06] dark:text-[#D4D4D8] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7] dark:aria-expanded:bg-white/[0.1]';
const ICON_BUTTON_CLASS = `${QUIET_BUTTON_CLASS} w-[34px]`;

interface MenuOption<Value extends string> {
  value: Value;
  label: string;
  icon?: LucideIcon;
}

function HeaderMenu<Value extends string>({
  name,
  title,
  ariaLabel,
  triggerClass,
  trigger,
  options,
  value,
  onSelect,
}: {
  name: 'language' | 'theme';
  title: string;
  ariaLabel: string;
  triggerClass: string;
  trigger: ReactNode;
  options: ReadonlyArray<MenuOption<Value>>;
  value: Value;
  onSelect: (value: Value) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node | null)) setOpen(false);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      } else if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', closeOutside);
    window.addEventListener('keydown', closeOnKey);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      window.removeEventListener('keydown', closeOnKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-testid={`${name}-switcher`}
        onClick={() => setOpen((previous) => !previous)}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        className={triggerClass}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          data-testid={`${name}-menu`}
          aria-label={ariaLabel}
          className="apple-popover absolute right-0 top-[calc(100%+6px)] z-40 w-[154px] rounded-2xl p-1.5"
        >
          {options.map(({ value: optionValue, label, icon: Icon }) => {
            const active = optionValue === value;
            return (
              <button
                key={optionValue}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-testid={`${name}-option-${optionValue}`}
                onClick={() => {
                  setOpen(false);
                  if (!active) onSelect(optionValue);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.08] ${
                  active
                    ? 'font-medium text-[#0071E3] dark:text-[#3898FF]'
                    : 'text-[#1D1D1F] dark:text-[#E5E5EA]'
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <span className="flex-1">{label}</span>
                {active && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function UpdateButton({
  info,
  progress,
  onInstall,
}: {
  info: UpdateCheckResult;
  progress: UpdateProgress | null;
  onInstall: () => void;
}) {
  const { t } = useI18n();
  const downloading = progress?.stage === 'downloading';
  const installing = progress?.stage === 'installing' || progress?.stage === 'restarting';
  const busy = downloading || installing;
  const Icon = busy ? Loader2 : ArrowDownToLine;
  const label = downloading
    ? `${progress.percent ?? 0}%`
    : t(installing ? 'header.updateInstalling' : 'header.update');

  return (
    <button
      type="button"
      data-testid="header-update-btn"
      disabled={busy}
      onClick={onInstall}
      title={t(info.downloadUrl ? 'header.updateDownloadTitle' : 'header.updatePageTitle', {
        version: info.latestVersion,
      })}
      className="inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0071E3] px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-[#0077ED] disabled:opacity-75"
    >
      <Icon className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
      <span>{label}</span>
    </button>
  );
}

function CloudButton({ status, onClick }: { status: CloudSyncStatus; onClick: () => void }) {
  const { t } = useI18n();
  const syncing = status.state === 'syncing';
  const Icon = syncing ? RefreshCw : Cloud;
  const title = syncing
    ? t('header.cloudTitleSyncing')
    : status.state === 'error'
      ? t('header.cloudTitleError')
      : status.signedIn && status.user
        ? t('header.cloudTitleSignedIn', { email: status.user.email })
        : t('header.cloudTitleSignedOut');

  return (
    <button
      type="button"
      data-testid="cloud-sync-trigger"
      onClick={onClick}
      title={title}
      aria-label={t('header.cloudAria')}
      className={`relative ${ICON_BUTTON_CLASS}`}
    >
      <Icon
        className={`h-[15px] w-[15px] ${syncing ? 'animate-spin' : ''} ${
          syncing || status.signedIn ? 'text-[#0071E3] dark:text-[#0A84FF]' : ''
        }`}
      />
      {status.signedIn && (
        <span
          data-testid="cloud-status-dot"
          className={`absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-[#FAF9F7] dark:ring-[#141417] ${
            status.state === 'error' ? 'bg-amber-500' : 'bg-emerald-500'
          }`}
        />
      )}
    </button>
  );
}

interface DashboardHeaderProps {
  settings: AppSettings | undefined;
  themeMode: ThemeMode;
  activeTab: NavTab;
  cloudStatus: CloudSyncStatus;
  updateInfo: UpdateCheckResult | null;
  updateProgress: UpdateProgress | null;
  onSelectTab: (tab: NavTab) => void;
  onChangeSettings: (patch: Partial<AppSettings>) => void;
  onInstallUpdate: () => void;
  onOpenSettings: () => void;
  onOpenCloudSync: () => void;
}

export function DashboardHeader({
  settings,
  themeMode,
  activeTab,
  cloudStatus,
  updateInfo,
  updateProgress,
  onSelectTab,
  onChangeSettings,
  onInstallUpdate,
  onOpenSettings,
  onOpenCloudSync,
}: DashboardHeaderProps) {
  const { locale, t } = useI18n();
  const isMac = isMacPlatform();
  const ThemeIcon = THEME_ICONS[themeMode];

  return (
    <header
      className={`${isMac ? 'app-drag h-[60px]' : 'h-[56px]'} relative z-20 flex shrink-0 items-center`}
      style={{
        paddingLeft: `max(${isMac ? 92 : 24}px, calc(50% - ${CONTENT_HALF_WIDTH}px))`,
        paddingRight: `max(24px, calc(50% - ${CONTENT_HALF_WIDTH}px))`,
      }}
    >
      <div className="flex w-full items-center justify-between gap-2 min-[760px]:grid min-[760px]:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] min-[760px]:gap-3">
        <div
          data-testid="brand-lockup"
          className="flex shrink-0 items-center gap-2 justify-self-start"
        >
          <WoodpeckerLogo size={34} className="shrink-0" />
          <span
            data-testid="brand-title"
            className="text-[16px] font-semibold leading-none tracking-[-0.02em] text-[#18181B] dark:text-[#F5F5F7]"
          >
            Hone
          </span>
          {settings?.demoMode && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="app-no-drag hidden whitespace-nowrap rounded-full bg-black/[0.05] px-2 py-1 text-[11px] font-medium leading-none text-[#6E6E73] transition-colors hover:bg-black/[0.09] hover:text-[#18181B] dark:bg-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-white/[0.16] dark:hover:text-[#F5F5F7] min-[640px]:inline-flex"
            >
              {t('header.demoMode')}
            </button>
          )}
        </div>

        <nav className="app-no-drag liquid-pill flex shrink-0 items-center gap-0.5 justify-self-center rounded-full p-1">
          {NAV_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-current={activeTab === tab ? 'page' : undefined}
              onClick={() => onSelectTab(tab)}
              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13.5px] font-medium transition-colors min-[640px]:px-3.5 min-[1120px]:px-4 min-[1120px]:text-[14px] ${
                activeTab === tab
                  ? 'bg-[#18181B] text-white dark:bg-[#F5F5F7] dark:text-[#111113]'
                  : 'text-[#52525B] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
              }`}
            >
              {t(`header.nav.${tab}`)}
            </button>
          ))}
        </nav>

        <div className="app-no-drag flex shrink-0 items-center gap-0.5 justify-self-end">
          {updateInfo?.hasUpdate && (
            <UpdateButton info={updateInfo} progress={updateProgress} onInstall={onInstallUpdate} />
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            title={t('header.shortcutTitle')}
            className={`${QUIET_BUTTON_CLASS} gap-2 whitespace-nowrap px-2.5 text-[12.5px] font-medium max-[1019px]:hidden`}
          >
            <span>{t('header.shortcutShort')}</span>
            <ShortcutKeycaps
              keys={formatShortcutKeys(settings?.polishShortcut || DEFAULT_SETTINGS.polishShortcut)}
              size="sm"
              variant="pill"
            />
          </button>
          <HeaderMenu
            name="language"
            title={t('header.languageTitle')}
            ariaLabel={t('header.languageAria')}
            triggerClass={`${QUIET_BUTTON_CLASS} gap-1.5 whitespace-nowrap px-2.5 text-[12.5px] font-medium`}
            trigger={
              <>
                <Globe className="h-[15px] w-[15px] shrink-0" />
                <span>{getLocaleOption(locale).shortLabel}</span>
              </>
            }
            options={LOCALE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.nativeLabel,
            }))}
            value={locale}
            onSelect={(language) => onChangeSettings({ language })}
          />
          <HeaderMenu
            name="theme"
            title={t('header.themeTitle', { mode: getThemeLabel(locale, themeMode) })}
            ariaLabel={t('header.themeAria')}
            triggerClass={ICON_BUTTON_CLASS}
            trigger={<ThemeIcon className="h-[15px] w-[15px]" />}
            options={THEME_MODES.map((mode) => ({
              value: mode,
              label: t(`theme.${mode}`),
              icon: THEME_ICONS[mode],
            }))}
            value={themeMode}
            onSelect={(theme) => onChangeSettings({ theme })}
          />
          <CloudButton status={cloudStatus} onClick={onOpenCloudSync} />
          <button
            type="button"
            onClick={onOpenSettings}
            title={t('header.settingsTitle', { shortcut: formatPrimaryShortcut(',') })}
            aria-label={t('header.settingsAria')}
            className={ICON_BUTTON_CLASS}
          >
            <SlidersHorizontal className="h-[15px] w-[15px]" />
          </button>
        </div>
      </div>
    </header>
  );
}
