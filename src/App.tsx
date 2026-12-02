import { ArrowDownToLine, Loader2, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { honeBridge } from './services/bridge';
import type { PersistedState, ReviewReport, UpdateCheckResult, UpdateProgress } from './types';

type NavTab = 'playground' | 'history' | 'review';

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
    setUpdateProgress({ stage: 'downloading', percent: 0, message: '准备下载更新…' });
    await honeBridge.installUpdate({
      downloadUrl: updateInfo.downloadUrl,
      assetName: updateInfo.assetName,
    });
  }, [updateInfo]);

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
    return () => {
      unsub();
      unsubRecords();
    };
  }, [refreshState]);

  useEffect(() => {
    if (view !== 'dashboard') return;
    void honeBridge.getAppVersion().then((v) => setAppVersion(v));
    const updateTimer = window.setTimeout(() => {
      void handleCheckUpdates();
    }, 2500);
    const periodicUpdateTimer = window.setInterval(() => {
      void handleCheckUpdates();
    }, 6 * 60 * 60 * 1000);
    const unsubProgress = honeBridge.onUpdateProgress((progress) => {
      setUpdateProgress(progress);
    });
    return () => {
      window.clearTimeout(updateTimer);
      window.clearInterval(periodicUpdateTimer);
      unsubProgress();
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
        setSettingsOpen((open) => !open);
      } else if (e.key === 'Escape' && settingsOpen) {
        e.preventDefault();
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, settingsOpen]);

  if (view === 'popover') {
    return (
      <div className="h-screen w-screen bg-transparent p-2.5">
        <HonePanel variant="popover" onRecordSaved={() => void refreshState()} />
      </div>
    );
  }

  const handleSaveState = async (next: PersistedState) => {
    const saved = await honeBridge.saveState(next);
    setState(saved);
  };

  const handleToggleStar = async (id: string) => {
    if (!state) return;
    await handleSaveState({
      ...state,
      records: state.records.map((r) => (r.id === id ? { ...r, isStarred: !r.isStarred } : r)),
    });
  };

  const handleDeleteRecord = async (id: string) => {
    if (!state) return;
    await handleSaveState({
      ...state,
      records: state.records.filter((r) => r.id !== id),
    });
  };

  const handleReportGenerated = (report: ReviewReport) => {
    if (!state) return;
    setState({ ...state, reports: [report, ...state.reports] });
  };

  const polishKeys = formatShortcutKeys(
    state?.settings.polishShortcut || DEFAULT_SETTINGS.polishShortcut
  );
  const settingsShortcutLabel = formatPrimaryShortcut(',');
  const isMac = isMacPlatform();

  return (
    <div className="apple-canvas relative flex h-screen w-screen flex-col overflow-hidden">
      {/* 2026 Liquid Glass Floating Top Bar — No Sidebar, Pure Canvas */}
      <header
        className={`${isMac ? 'app-drag ' : ''}relative z-20 flex h-16 shrink-0 items-center`}
        style={{
          paddingLeft: isMac
            ? 'max(92px, calc(50% - 410px))'
            : 'max(24px, calc(50% - 410px))',
          paddingRight: 'max(24px, calc(50% - 410px))',
        }}
      >
        <div className="grid w-full grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-3">
          {/* Brand Lockup — woodpecker logo anchored left of Hone wordmark, aligned with workspace */}
          <div className="flex shrink-0 items-center gap-2 justify-self-start">
            <WoodpeckerLogo size={30} className="shrink-0" />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[14.5px] font-semibold leading-none tracking-[-0.02em] text-[#18181B]">
                  Hone
                </span>
                {state?.settings.demoMode && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="app-no-drag rounded-full bg-black/[0.045] px-2 py-0.5 text-[10.5px] font-medium leading-none text-[#71717A] transition hover:bg-black/[0.08] hover:text-[#18181B]"
                  >
                    体验模式
                  </button>
                )}
              </div>
              <span className="text-[10.5px] font-normal leading-none tracking-[0.01em] text-[#A1A1AA]">
                Words shape worlds
              </span>
            </div>
          </div>

          {/* Centered Liquid Glass Floating Pill Navigation */}
          <nav className="app-no-drag liquid-pill flex shrink-0 items-center gap-0.5 justify-self-center rounded-full p-1">
            {(
              [
                { key: 'playground', label: '工作台' },
                { key: 'history', label: '语料库' },
                { key: 'review', label: '复盘' },
              ] as Array<{ key: NavTab; label: string }>
            ).map(({ key, label }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-medium transition-all ${
                    active
                      ? 'bg-[#18181B] text-white shadow-sm'
                      : 'text-[#52525B] hover:bg-black/[0.045] hover:text-[#18181B]'
                  }`}
                >
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Quiet Controls: Live Shortcut Pill + Settings Sheet Trigger */}
          <div className="app-no-drag flex shrink-0 items-center gap-2 justify-self-end">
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
                    ? `一键下载并安装 Hone v${updateInfo.latestVersion}`
                    : `前往下载 Hone v${updateInfo.latestVersion}`
                }
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0071E3] px-3 text-[12px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-75"
              >
                {updateProgress?.stage === 'downloading' ||
                updateProgress?.stage === 'installing' ||
                updateProgress?.stage === 'restarting' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ArrowDownToLine className="h-3 w-3" />
                )}
                <span>
                  {updateProgress?.stage === 'downloading'
                    ? `${updateProgress.percent ?? 0}%`
                    : updateProgress?.stage === 'installing' ||
                      updateProgress?.stage === 'restarting'
                    ? '安装中'
                    : '更新'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="当前全局划词快捷键（点击自定义）"
              className="hidden h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-black/[0.11] bg-white/95 pl-2.5 pr-2 text-[12px] font-medium text-[#3F3F46] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition hover:border-black/[0.2] hover:bg-white hover:text-[#18181B] hover:shadow-[0_2px_6px_rgba(0,0,0,0.07)] sm:inline-flex"
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3] shadow-[0_0_0_2px_rgba(0,113,227,0.16)]" />
                <span className="hidden lg:inline">
                  划词<span className="hidden xl:inline">快捷键</span>
                </span>
              </span>
              <ShortcutKeycaps keys={polishKeys} size="sm" variant="pill" />
            </button>

            <button
              ref={settingsTriggerRef}
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={`偏好与模型设置 (${settingsShortcutLabel})`}
              aria-label="偏好与模型设置"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/[0.1] bg-white/90 text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-black/[0.18] hover:bg-white hover:text-[#18181B]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Spacious Single-Canvas Content */}
      <main className="flex-1 overflow-y-auto px-6 pt-3 pb-8">
        <div
          className={
            activeTab === 'playground'
              ? 'mx-auto flex h-full max-w-[820px] flex-col'
              : 'hidden'
          }
        >
          <div className="min-h-0 flex-1">
            <HonePanel
              variant="playground"
              isActive={activeTab === 'playground' && !settingsOpen}
              onRecordSaved={() => void refreshState()}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </div>

          {/* Whisper-Quiet Growth Pulse */}
          <div className="mt-3 flex items-center justify-between px-1 text-[11.5px] text-[#71717A]">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="transition hover:text-[#18181B]"
            >
              已沉淀 {state?.records.length ?? 0} 条真实写作语料
            </button>
              <span>按 {settingsShortcutLabel} 打开设置 · 按 1–4 瞬切口吻</span>
          </div>
        </div>

        {activeTab === 'history' && state && (
          <div className="mx-auto max-w-[820px] pt-2">
            <HistoryView
              records={state.records}
              onToggleStar={(id) => void handleToggleStar(id)}
              onDelete={(id) => void handleDeleteRecord(id)}
            />
          </div>
        )}

        {activeTab === 'review' && state && (
          <div className="mx-auto max-w-[820px] pt-2">
            <ReviewView
              records={state.records}
              reports={state.reports}
              onReportGenerated={handleReportGenerated}
            />
          </div>
        )}
      </main>

      {/* Frosted macOS Settings Sheet Overlay (⌘,) */}
      {settingsOpen && state && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-6 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            ref={settingsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-dialog-title"
            tabIndex={-1}
            className="flex max-h-[86vh] w-full max-w-[780px] flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#FAF9F7]/96 shadow-[0_32px_80px_rgba(0,0,0,0.22)] backdrop-blur-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4">
              <span
                id="settings-dialog-title"
                className="text-[14px] font-semibold tracking-[-0.015em] text-[#18181B]"
              >
                偏好与模型设置
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭设置"
                title="关闭设置 (Esc)"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.05] text-[#52525B] transition hover:bg-black/[0.1] hover:text-[#18181B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">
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
    </div>
  );
}

export default App;
