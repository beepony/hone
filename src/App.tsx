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
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloudSyncDialog } from './components/CloudSyncDialog';
import { HistoryView } from './components/HistoryView';
import { HonePanel } from './components/HonePanel';
import { ReviewView } from './components/ReviewView';
import { SettingsView } from './components/SettingsView';
import { ShortcutKeycaps } from './components/ShortcutKeycaps';
import { WoodpeckerLogo } from './components/WoodpeckerLogo';
import {
  DEFAULT_SETTINGS,
  formatPrimaryShortcut,
  formatShortcutKeys,
  isMacPlatform,
} from './constants/presets';
import {
  LOCALE_OPTIONS,
  getLocaleOption,
  getThemeLabel,
  normalizeLocale,
  translate,
  type MessageKey,
} from './i18n';
import { I18nProvider } from './i18n/I18nProvider';
import { ThemeProvider, normalizeThemeMode } from './theme/ThemeProvider';
import { honeBridge } from './services/bridge';
import { isSyncableRecord, normalizeTombstones } from './utils/cloudSync';
import { hasMeaningfulPopoverSnapshot } from './utils/popoverSnapshot';
import {
  mergeExpressionsFromReport,
  normalizeExpressionKey,
  updateSavedExpressionStatus,
  upsertSavedExpression,
  type UpsertExpressionInput,
} from './utils/expressionBank';
import type {
  AppLocale,
  CloudSyncStatus,
  ExpressionStatus,
  PersistedState,
  ReviewReport,
  ThemeMode,
  UpdateCheckResult,
  UpdateProgress,
} from './types';

type NavTab = 'playground' | 'history' | 'review';

const DASHBOARD_CONTENT_MAX_WIDTH = 1120;
const DASHBOARD_CONTENT_HALF_WIDTH = DASHBOARD_CONTENT_MAX_WIDTH / 2;

export function App() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') === 'popover' ? 'popover' : 'dashboard';

  useEffect(() => {
    if (view === 'popover') {
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    }
  }, [view]);

  const [activeTab, setActiveTab] = useState<NavTab>('playground');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cloudSyncOpen, setCloudSyncOpen] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>({
    configured: false,
    projectUrl: '',
    hasAnonKey: false,
    autoSync: true,
    signedIn: false,
    user: null,
    state: 'idle',
  });
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [state, setState] = useState<PersistedState | null>(null);
  const [appVersion, setAppVersion] = useState<string>('');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const settingsDialogRef = useRef<HTMLDivElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusedRef = useRef<HTMLElement | null>(null);
  const checkingUpdateRef = useRef<boolean>(false);
  const prevSettingsOpenRef = useRef<boolean>(false);
  const languageMenuRef = useRef<HTMLDivElement | null>(null);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const locale = normalizeLocale(state?.settings.language);
  const themeMode = normalizeThemeMode(state?.settings.theme);
  const currentLocaleOption = getLocaleOption(locale);
  const savedExpressionKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of state?.expressions || []) {
      keys.add(normalizeExpressionKey(item.expression));
    }
    return keys;
  }, [state?.expressions]);
  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params),
    [locale]
  );

  const refreshState = useCallback(async () => {
    const loaded = await honeBridge.getState();
    setState(loaded);
  }, []);

  const handleCheckUpdates = useCallback(async () => {
    if (checkingUpdateRef.current) return;
    checkingUpdateRef.current = true;
    setCheckingUpdate(true);
    try {
      const res = await honeBridge.checkForUpdates();
      setUpdateInfo(res);
      if (res.currentVersion) {
        setAppVersion(res.currentVersion);
      }
    } finally {
      checkingUpdateRef.current = false;
      setCheckingUpdate(false);
    }
  }, []);

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (!updateInfo.downloadUrl || !updateInfo.assetName) {
      await honeBridge.openExternal(updateInfo.releaseUrl);
      return;
    }
    setUpdateProgress({
      stage: 'downloading',
      percent: 0,
      message: t('header.preparingDownload'),
    });
    await honeBridge.installUpdate({
      downloadUrl: updateInfo.downloadUrl,
      assetName: updateInfo.assetName,
    });
  }, [t, updateInfo]);

  useEffect(() => {
    void refreshState();
    const unsub = honeBridge.onNavigateTab((tab) => {
      if (tab === 'settings') {
        setSettingsOpen(true);
      } else if (tab === 'playground' || tab === 'history' || tab === 'review') {
        setSettingsOpen(false);
        setActiveTab(tab);
      }
    });
    const unsubRecords = honeBridge.onRecordsUpdated(() => {
      void refreshState();
    });
    const unsubPopoverSnapshot = honeBridge.onPopoverSnapshot((snapshot) => {
      if (view === 'dashboard' && hasMeaningfulPopoverSnapshot(snapshot)) {
        setActiveTab('playground');
      }
    });
    return () => {
      unsub();
      unsubRecords();
      unsubPopoverSnapshot();
    };
  }, [refreshState, view]);

  useEffect(() => {
    if (view !== 'dashboard') return;
    void honeBridge.getAppVersion().then((v) => setAppVersion(v));
    void honeBridge.cloudGetStatus().then((status) => setCloudStatus(status));
    const updateTimer = window.setTimeout(() => {
      void handleCheckUpdates();
    }, 2500);
    const periodicUpdateTimer = window.setInterval(() => {
      void handleCheckUpdates();
    }, 6 * 60 * 60 * 1000);
    const unsubProgress = honeBridge.onUpdateProgress((progress) => {
      setUpdateProgress(progress);
    });
    const unsubCloud = honeBridge.onCloudStatus((status) => {
      setCloudStatus(status);
    });
    return () => {
      window.clearTimeout(updateTimer);
      window.clearInterval(periodicUpdateTimer);
      unsubProgress();
      unsubCloud();
    };
  }, [view, handleCheckUpdates]);

  useEffect(() => {
    const justOpened = settingsOpen && !prevSettingsOpenRef.current;
    prevSettingsOpenRef.current = settingsOpen;
    if (view !== 'dashboard' || !justOpened) return;
    if (updateInfo?.error) {
      void handleCheckUpdates();
    }
  }, [view, settingsOpen, updateInfo?.error, handleCheckUpdates]);

  useEffect(() => {
    if (view !== 'dashboard') return;
    if (!settingsOpen) {
      const restoreTarget = previousFocusedRef.current || settingsTriggerRef.current;
      if (previousFocusedRef.current && restoreTarget && document.contains(restoreTarget)) {
        restoreTarget.focus();
      }
      previousFocusedRef.current = null;
      return;
    }

    previousFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialogEl = settingsDialogRef.current;
    if (!dialogEl) return;

    const getFocusable = () =>
      Array.from(
        dialogEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

    const focusables = getFocusable();
    (focusables[0] || dialogEl).focus();

    const handleTrapKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    dialogEl.addEventListener('keydown', handleTrapKeyDown);
    return () => dialogEl.removeEventListener('keydown', handleTrapKeyDown);
  }, [view, settingsOpen]);

  useEffect(() => {
    if (view !== 'dashboard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setLanguageMenuOpen(false);
        setThemeMenuOpen(false);
        setCloudSyncOpen(false);
        setSettingsOpen((open) => !open);
      } else if (e.key === 'Escape') {
        if (languageMenuOpen || themeMenuOpen) {
          e.preventDefault();
          setLanguageMenuOpen(false);
          setThemeMenuOpen(false);
        } else if (cloudSyncOpen) {
          e.preventDefault();
          setCloudSyncOpen(false);
        } else if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, settingsOpen, cloudSyncOpen, languageMenuOpen, themeMenuOpen]);

  useEffect(() => {
    if (!languageMenuOpen && !themeMenuOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (languageMenuOpen && languageMenuRef.current && !languageMenuRef.current.contains(target)) {
        setLanguageMenuOpen(false);
      }
      if (themeMenuOpen && themeMenuRef.current && !themeMenuRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [languageMenuOpen, themeMenuOpen]);

  if (view === 'popover') {
    const handlePopoverSaveExpression = async (item: {
      expression: string;
      tip: string;
      scenario?: string;
    }) => {
      const latest = await honeBridge.getState();
      const { expressions } = upsertSavedExpression(latest.expressions || [], {
        expression: item.expression,
        tip: item.tip,
        scenario: item.scenario,
        sourceType: 'explanation',
      });
      const saved = await honeBridge.saveState({ ...latest, expressions });
      setState(saved);
    };
    return (
      <ThemeProvider theme={themeMode}>
        <I18nProvider locale={locale}>
          <div className="h-screen w-screen bg-transparent p-2.5">
            <HonePanel
              variant="popover"
              onRecordSaved={() => void refreshState()}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={(item) => void handlePopoverSaveExpression(item)}
            />
          </div>
        </I18nProvider>
      </ThemeProvider>
    );
  }

  const handleSaveState = async (next: PersistedState) => {
    const saved = await honeBridge.saveState(next);
    setState(saved);
  };

  const handleSelectLanguage = async (nextLocale: AppLocale) => {
    setLanguageMenuOpen(false);
    if (!state || nextLocale === locale) return;
    await handleSaveState({
      ...state,
      settings: { ...state.settings, language: nextLocale },
    });
  };

  const handleSelectTheme = async (nextTheme: ThemeMode) => {
    setThemeMenuOpen(false);
    if (!state || nextTheme === themeMode) return;
    await handleSaveState({
      ...state,
      settings: { ...state.settings, theme: nextTheme },
    });
  };

  const handleToggleStar = async (id: string) => {
    if (!state) return;
    const nowIso = new Date().toISOString();
    await handleSaveState({
      ...state,
      records: state.records.map((r) =>
        r.id === id ? { ...r, isStarred: !r.isStarred, updatedAt: nowIso } : r
      ),
    });
  };

  const handleDeleteRecord = async (id: string) => {
    if (!state) return;
    const target = state.records.find((r) => r.id === id);
    const tombstones = normalizeTombstones(state.syncTombstones);
    if (target && isSyncableRecord(target)) {
      tombstones.records[id] = new Date().toISOString();
    }
    await handleSaveState({
      ...state,
      records: state.records.filter((r) => r.id !== id),
      syncTombstones: tombstones,
    });
  };

  const handleReportGenerated = (report: ReviewReport) => {
    setState((prev) => {
      if (!prev) return prev;
      if (prev.reports.some((r) => r.id === report.id)) {
        return prev;
      }
      const { expressions } = mergeExpressionsFromReport(prev.expressions || [], report);
      return {
        ...prev,
        reports: [report, ...prev.reports],
        expressions,
      };
    });
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!state) return;
    const tombstones = normalizeTombstones(state.syncTombstones);
    tombstones.reports[reportId] = new Date().toISOString();
    await handleSaveState({
      ...state,
      reports: state.reports.filter((r) => r.id !== reportId),
      syncTombstones: tombstones,
    });
  };

  const handleSaveExpression = async (input: UpsertExpressionInput) => {
    if (!state) return;
    const { expressions, saved } = upsertSavedExpression(state.expressions || [], input);
    const tombstones = normalizeTombstones(state.syncTombstones);
    delete tombstones.expressions[saved.id];
    await handleSaveState({
      ...state,
      expressions,
      syncTombstones: tombstones,
    });
  };

  const handleUpdateExpressionStatus = async (id: string, status: ExpressionStatus) => {
    if (!state) return;
    await handleSaveState({
      ...state,
      expressions: updateSavedExpressionStatus(state.expressions || [], id, status),
    });
  };

  const handleDeleteExpression = async (id: string) => {
    if (!state) return;
    const tombstones = normalizeTombstones(state.syncTombstones);
    tombstones.expressions[id] = new Date().toISOString();
    await handleSaveState({
      ...state,
      expressions: (state.expressions || []).filter((item) => item.id !== id),
      syncTombstones: tombstones,
    });
  };

  const polishKeys = formatShortcutKeys(
    state?.settings.polishShortcut || DEFAULT_SETTINGS.polishShortcut
  );
  const settingsShortcutLabel = formatPrimaryShortcut(',');
  const isMac = isMacPlatform();
  const ActiveThemeIcon = themeMode === 'dark' ? Moon : themeMode === 'light' ? Sun : Monitor;

  return (
    <ThemeProvider theme={themeMode}>
      <I18nProvider locale={locale}>
        <div className="apple-canvas relative flex h-screen w-screen flex-col overflow-hidden">
      {/* 2026 Liquid Glass Floating Top Bar — No Sidebar, Pure Canvas */}
      <header
        className={`${isMac ? 'app-drag h-[60px]' : 'h-[56px]'} relative z-20 flex shrink-0 items-center`}
        style={{
          paddingLeft: isMac
            ? `max(92px, calc(50% - ${DASHBOARD_CONTENT_HALF_WIDTH}px))`
            : `max(24px, calc(50% - ${DASHBOARD_CONTENT_HALF_WIDTH}px))`,
          paddingRight: `max(24px, calc(50% - ${DASHBOARD_CONTENT_HALF_WIDTH}px))`,
        }}
      >
        <div className="flex w-full items-center justify-between gap-2 min-[760px]:grid min-[760px]:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] min-[760px]:gap-3">
          {/* Brand Lockup — woodpecker logo anchored left of Hone wordmark, aligned with workspace */}
          <div
            data-testid="brand-lockup"
            className="flex shrink-0 items-center gap-2 justify-self-start"
          >
            <WoodpeckerLogo size={34} className="shrink-0" />
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <span
                  data-testid="brand-title"
                  className="text-[16px] font-semibold leading-none tracking-[-0.02em] text-[#18181B] dark:text-[#F5F5F7]"
                >
                  Hone
                </span>
                {state?.settings.demoMode && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="app-no-drag hidden whitespace-nowrap rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium leading-none text-[#6E6E73] transition hover:bg-black/[0.09] hover:text-[#18181B] dark:bg-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-white/[0.16] dark:hover:text-[#F5F5F7] min-[640px]:inline-flex"
                  >
                    {t('header.demoMode')}
                  </button>
                )}
              </div>
              <span className="hidden text-[11px] font-normal leading-none tracking-[0.005em] text-[#71717A] dark:text-[#8E8E93] min-[640px]:block">
                Words shape worlds
              </span>
            </div>
          </div>

          {/* Centered Liquid Glass Floating Pill Navigation */}
          <nav className="app-no-drag liquid-pill flex shrink-0 items-center gap-0.5 justify-self-center rounded-full p-1">
            {(
              [
                { key: 'playground', label: t('header.nav.playground') },
                { key: 'history', label: t('header.nav.history') },
                { key: 'review', label: t('header.nav.review') },
              ] as Array<{ key: NavTab; label: string }>
            ).map(({ key, label }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13.5px] font-medium transition-all min-[640px]:px-3.5 min-[1120px]:px-4 min-[1120px]:text-[14px] ${
                    active
                      ? 'bg-[#18181B] text-white shadow-sm dark:bg-[#F5F5F7] dark:text-[#111113]'
                      : 'text-[#52525B] hover:bg-black/[0.045] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Quiet Controls: Update + Shortcut Pill + Language + Theme + Settings */}
          <div className="app-no-drag flex shrink-0 items-center gap-1.5 justify-self-end">
            {updateInfo?.hasUpdate && (
              <button
                type="button"
                data-testid="header-update-btn"
                disabled={
                  updateProgress?.stage === 'downloading' ||
                  updateProgress?.stage === 'installing' ||
                  updateProgress?.stage === 'restarting'
                }
                onClick={() => void handleInstallUpdate()}
                title={
                  updateInfo.downloadUrl
                    ? t('header.updateDownloadTitle', { version: updateInfo.latestVersion })
                    : t('header.updatePageTitle', { version: updateInfo.latestVersion })
                }
                className="inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0071E3] px-3 text-[12.5px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-75"
              >
                {updateProgress?.stage === 'downloading' ||
                updateProgress?.stage === 'installing' ||
                updateProgress?.stage === 'restarting' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                )}
                <span>
                  {updateProgress?.stage === 'downloading'
                    ? `${updateProgress.percent ?? 0}%`
                    : updateProgress?.stage === 'installing' ||
                      updateProgress?.stage === 'restarting'
                    ? t('header.updateInstalling')
                    : t('header.update')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t('header.shortcutTitle')}
              className="hidden h-[34px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-black/[0.11] bg-white/95 pl-2.5 pr-2 text-[12.5px] font-medium text-[#3F3F46] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition hover:border-black/[0.2] hover:bg-white hover:text-[#18181B] hover:shadow-[0_2px_6px_rgba(0,0,0,0.07)] dark:border-white/[0.12] dark:bg-[#1C1C1E]/95 dark:text-[#D4D4D8] dark:hover:border-white/[0.22] dark:hover:bg-[#26262B] dark:hover:text-[#F5F5F7] min-[1020px]:inline-flex"
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3] shadow-[0_0_0_2px_rgba(0,113,227,0.16)]" />
                <span className="hidden lg:inline">
                  {t('header.shortcutShort')}
                  <span className="hidden xl:inline">{t('header.shortcutLong')}</span>
                </span>
              </span>
              <ShortcutKeycaps keys={polishKeys} size="sm" variant="pill" />
            </button>

            {/* Language Switcher */}
            <div ref={languageMenuRef} className="relative">
              <button
                type="button"
                data-testid="language-switcher"
                onClick={() => {
                  setThemeMenuOpen(false);
                  setLanguageMenuOpen((open) => !open);
                }}
                title={t('header.languageTitle')}
                aria-label={t('header.languageAria')}
                aria-haspopup="menu"
                aria-expanded={languageMenuOpen}
                className="inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/[0.1] bg-white/90 px-2.5 text-[12.5px] font-medium text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-black/[0.18] hover:bg-white hover:text-[#18181B] dark:border-white/[0.12] dark:bg-[#1C1C1E]/90 dark:text-[#D4D4D8] dark:hover:border-white/[0.22] dark:hover:bg-[#26262B] dark:hover:text-[#F5F5F7]"
              >
                <Globe className="h-[15px] w-[15px] shrink-0" />
                <span>{currentLocaleOption.shortLabel}</span>
              </button>

              {languageMenuOpen && (
                <div
                  role="menu"
                  data-testid="language-menu"
                  aria-label={t('header.languageAria')}
                  className="apple-popover absolute right-0 top-[calc(100%+6px)] z-40 w-[154px] rounded-2xl p-1.5"
                >
                  {LOCALE_OPTIONS.map((opt) => {
                    const active = opt.value === locale;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        data-testid={`language-option-${opt.value}`}
                        onClick={() => void handleSelectLanguage(opt.value)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition ${
                          active
                            ? 'bg-[#0071E3]/10 font-medium text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#3898FF]'
                            : 'text-[#1D1D1F] hover:bg-black/[0.045] dark:text-[#E5E5EA] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span>{opt.nativeLabel}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Theme Switcher */}
            <div ref={themeMenuRef} className="relative">
              <button
                type="button"
                data-testid="theme-switcher"
                onClick={() => {
                  setLanguageMenuOpen(false);
                  setThemeMenuOpen((open) => !open);
                }}
                title={t('header.themeTitle', { mode: getThemeLabel(locale, themeMode) })}
                aria-label={t('header.themeAria')}
                aria-haspopup="menu"
                aria-expanded={themeMenuOpen}
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-black/[0.1] bg-white/90 text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-black/[0.18] hover:bg-white hover:text-[#18181B] dark:border-white/[0.12] dark:bg-[#1C1C1E]/90 dark:text-[#D4D4D8] dark:hover:border-white/[0.22] dark:hover:bg-[#26262B] dark:hover:text-[#F5F5F7]"
              >
                <ActiveThemeIcon className="h-[15px] w-[15px]" />
              </button>

              {themeMenuOpen && (
                <div
                  role="menu"
                  data-testid="theme-menu"
                  aria-label={t('header.themeAria')}
                  className="apple-popover absolute right-0 top-[calc(100%+6px)] z-40 w-[150px] rounded-2xl p-1.5"
                >
                  {(
                    [
                      { value: 'system', icon: Monitor, label: t('theme.system') },
                      { value: 'light', icon: Sun, label: t('theme.light') },
                      { value: 'dark', icon: Moon, label: t('theme.dark') },
                    ] as Array<{ value: ThemeMode; icon: typeof Monitor; label: string }>
                  ).map(({ value, icon: Icon, label }) => {
                    const active = themeMode === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        data-testid={`theme-option-${value}`}
                        onClick={() => void handleSelectTheme(value)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition ${
                          active
                            ? 'bg-[#0071E3]/10 font-medium text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#3898FF]'
                            : 'text-[#1D1D1F] hover:bg-black/[0.045] dark:text-[#E5E5EA] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{label}</span>
                        </span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cloud Account & Sync Trigger */}
            <button
              type="button"
              data-testid="cloud-sync-trigger"
              onClick={() => {
                setLanguageMenuOpen(false);
                setThemeMenuOpen(false);
                setSettingsOpen(false);
                setCloudSyncOpen(true);
              }}
              title={
                cloudStatus.state === 'syncing'
                  ? t('header.cloudTitleSyncing')
                  : cloudStatus.state === 'error'
                  ? t('header.cloudTitleError')
                  : cloudStatus.signedIn && cloudStatus.user
                  ? t('header.cloudTitleSignedIn', { email: cloudStatus.user.email })
                  : t('header.cloudTitleSignedOut')
              }
              aria-label={t('header.cloudAria')}
              className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-black/[0.1] bg-white/90 text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-black/[0.18] hover:bg-white hover:text-[#18181B] dark:border-white/[0.12] dark:bg-[#1C1C1E]/90 dark:text-[#D4D4D8] dark:hover:border-white/[0.22] dark:hover:bg-[#26262B] dark:hover:text-[#F5F5F7]"
            >
              {cloudStatus.state === 'syncing' ? (
                <RefreshCw className="h-[15px] w-[15px] animate-spin text-[#0071E3] dark:text-[#0A84FF]" />
              ) : (
                <Cloud
                  className={`h-[15px] w-[15px] ${
                    cloudStatus.signedIn ? 'text-[#0071E3] dark:text-[#0A84FF]' : ''
                  }`}
                />
              )}
              {cloudStatus.signedIn && (
                <span
                  data-testid="cloud-status-dot"
                  className={`absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#1C1C1E] ${
                    cloudStatus.state === 'error'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>

            <button
              ref={settingsTriggerRef}
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t('header.settingsTitle', { shortcut: settingsShortcutLabel })}
              aria-label={t('header.settingsAria')}
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-black/[0.1] bg-white/90 text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-black/[0.18] hover:bg-white hover:text-[#18181B] dark:border-white/[0.12] dark:bg-[#1C1C1E]/90 dark:text-[#D4D4D8] dark:hover:border-white/[0.22] dark:hover:bg-[#26262B] dark:hover:text-[#F5F5F7]"
            >
              <SlidersHorizontal className="h-[15px] w-[15px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Spacious Single-Canvas Content */}
      <main className="flex-1 overflow-y-auto px-4 pt-3 pb-7 sm:px-6">
        <div
          data-testid="dashboard-playground-container"
          className={
            activeTab === 'playground'
              ? 'mx-auto flex h-full w-full max-w-[1120px] flex-col'
              : 'hidden'
          }
        >
          <div className="min-h-0 flex-1">
            <HonePanel
              variant="playground"
              isActive={activeTab === 'playground' && !settingsOpen}
              onRecordSaved={() => void refreshState()}
              onOpenSettings={() => setSettingsOpen(true)}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={(item) =>
                void handleSaveExpression({
                  expression: item.expression,
                  tip: item.tip,
                  scenario: item.scenario,
                  sourceType: 'explanation',
                })
              }
            />
          </div>

          {/* Whisper-Quiet Growth Pulse */}
          <div className="mt-3 flex items-center justify-between px-1 text-[12px] text-[#71717A] dark:text-[#8E8E93]">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="transition hover:text-[#18181B] dark:hover:text-[#F5F5F7]"
            >
              {t('header.footerCorpus', { count: state?.records.length ?? 0 })}
            </button>
            <span>{t('header.footerHint', { shortcut: settingsShortcutLabel })}</span>
          </div>
        </div>

        {activeTab === 'history' && state && (
          <div
            data-testid="dashboard-history-container"
            className="mx-auto w-full max-w-[1120px] pt-2"
          >
            <HistoryView
              records={state.records}
              onToggleStar={(id) => void handleToggleStar(id)}
              onDelete={(id) => void handleDeleteRecord(id)}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={(item) =>
                void handleSaveExpression({
                  expression: item.expression,
                  tip: item.tip,
                  scenario: item.scenario,
                  sourceRecordId: item.sourceRecordId,
                  sourceType: 'explanation',
                })
              }
            />
          </div>
        )}

        {activeTab === 'review' && state && (
          <div
            data-testid="dashboard-review-container"
            className="mx-auto w-full max-w-[1120px] pt-2"
          >
            <ReviewView
              records={state.records}
              reports={state.reports}
              expressions={state.expressions || []}
              onReportGenerated={handleReportGenerated}
              onDeleteReport={(id) => void handleDeleteReport(id)}
              onSaveExpression={(input) => void handleSaveExpression(input)}
              onUpdateExpressionStatus={(id, status) =>
                void handleUpdateExpressionStatus(id, status)
              }
              onDeleteExpression={(id) => void handleDeleteExpression(id)}
            />
          </div>
        )}
      </main>

      {/* Frosted macOS Settings Sheet Overlay (⌘,) */}
      {settingsOpen && state && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-3 backdrop-blur-sm dark:bg-black/55 sm:p-6"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            ref={settingsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-dialog-title"
            tabIndex={-1}
            data-testid="settings-dialog"
            className="flex max-h-[86vh] w-full max-w-[880px] flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#FAF9F7]/96 shadow-[0_32px_80px_rgba(0,0,0,0.22)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/96 dark:shadow-[0_32px_80px_rgba(0,0,0,0.65)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-3.5 dark:border-white/[0.08]">
              <span
                id="settings-dialog-title"
                className="text-[15px] font-semibold tracking-[-0.015em] text-[#18181B] dark:text-[#F5F5F7]"
              >
                {t('header.settingsDialogTitle')}
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label={t('header.closeSettingsAria')}
                title={t('header.closeSettingsTitle')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.05] text-[#52525B] transition hover:bg-black/[0.1] hover:text-[#18181B] dark:bg-white/[0.08] dark:text-[#A1A1AA] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <SettingsView
                state={state}
                onChangeState={handleSaveState}
                appVersion={appVersion}
                updateInfo={updateInfo}
                checkingUpdate={checkingUpdate}
                updateProgress={updateProgress}
                onCheckUpdates={handleCheckUpdates}
                onInstallUpdate={handleInstallUpdate}
              />
            </div>
          </div>
        </div>
      )}

      {state && (
        <CloudSyncDialog
          open={cloudSyncOpen}
          status={cloudStatus}
          state={state}
          onClose={() => setCloudSyncOpen(false)}
          onStatusUpdated={setCloudStatus}
          onSynced={refreshState}
        />
      )}
        </div>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
