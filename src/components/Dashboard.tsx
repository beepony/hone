import { useCallback, useEffect, useState } from 'react';
import { formatPrimaryShortcut } from '../constants/presets';
import {
  mutateCorpus,
  saveExplanationExpression,
  saveExpression,
  type useAppState,
} from '../hooks/useAppState';
import { useUpdates } from '../hooks/useUpdates';
import { useI18n } from '../i18n/I18nProvider';
import { honeBridge } from '../services/bridge';
import { hasMeaningfulPopoverSnapshot } from '../utils/popoverSnapshot';
import { pickChangedConfig } from '../utils/stateSync';
import type { AppSettings, CloudSyncStatus, PersistedState, ThemeMode } from '../types';
import { CloudSyncDialog } from './CloudSyncDialog';
import { DashboardHeader, type NavTab } from './DashboardHeader';
import { HistoryView } from './HistoryView';
import { HonePanel } from './HonePanel';
import { ReviewView } from './ReviewView';
import { SettingsDialog } from './SettingsDialog';

const INITIAL_CLOUD_STATUS: CloudSyncStatus = {
  configured: false,
  projectUrl: '',
  hasAnonKey: false,
  autoSync: true,
  signedIn: false,
  user: null,
  state: 'idle',
};

const toggleStar = (id: string) => mutateCorpus({ type: 'toggle-star', id });
const deleteRecord = (id: string) => mutateCorpus({ type: 'delete-record', id });

export function Dashboard({
  state,
  refreshState,
  savedExpressionKeys,
  themeMode,
}: ReturnType<typeof useAppState> & { themeMode: ThemeMode }) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<NavTab>('playground');
  const [openDialog, setOpenDialog] = useState<'settings' | 'cloud' | null>(null);
  const [cloudStatus, setCloudStatus] = useState(INITIAL_CLOUD_STATUS);
  const { checkUpdates, installUpdate, ...updates } = useUpdates(t('header.preparingDownload'));

  const closeDialog = useCallback(() => setOpenDialog(null), []);
  const openSettings = useCallback(() => setOpenDialog('settings'), []);

  useEffect(() => {
    void honeBridge.cloudGetStatus().then(setCloudStatus);
    const unsubscribers = [
      honeBridge.onCloudStatus(setCloudStatus),
      honeBridge.onNavigateTab((tab) => {
        if (tab === 'settings') {
          setOpenDialog('settings');
        } else if (tab === 'playground' || tab === 'history' || tab === 'review') {
          setOpenDialog(null);
          setActiveTab(tab);
        }
      }),
      honeBridge.onPopoverSnapshot((snapshot) => {
        if (hasMeaningfulPopoverSnapshot(snapshot)) setActiveTab('playground');
      }),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);

  useEffect(() => {
    const toggleSettings = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== ',') return;
      event.preventDefault();
      setOpenDialog((current) => (current === 'settings' ? null : 'settings'));
    };
    window.addEventListener('keydown', toggleSettings);
    return () => window.removeEventListener('keydown', toggleSettings);
  }, []);

  const lastCheckFailed = Boolean(updates.updateInfo?.error);
  useEffect(() => {
    if (openDialog === 'settings' && lastCheckFailed) void checkUpdates();
  }, [openDialog]);

  const changeState = async (next: PersistedState) => {
    if (state) await honeBridge.updateConfig(pickChangedConfig(state, next));
  };
  const changeSettings = (patch: Partial<AppSettings>) => {
    if (state) void honeBridge.updateConfig({ settings: { ...state.settings, ...patch } });
  };

  return (
    <div className="apple-canvas relative flex h-screen w-screen flex-col overflow-hidden">
      <DashboardHeader
        settings={state?.settings}
        themeMode={themeMode}
        activeTab={activeTab}
        cloudStatus={cloudStatus}
        updateInfo={updates.updateInfo}
        updateProgress={updates.updateProgress}
        onSelectTab={setActiveTab}
        onChangeSettings={changeSettings}
        onInstallUpdate={() => void installUpdate()}
        onOpenSettings={openSettings}
        onOpenCloudSync={() => setOpenDialog('cloud')}
      />

      <main className="flex-1 overflow-y-auto px-4 pb-7 pt-3 sm:px-6">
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
              isActive={activeTab === 'playground' && openDialog !== 'settings'}
              onOpenSettings={openSettings}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={saveExplanationExpression}
            />
          </div>
          <div className="mt-3 flex items-center justify-between px-1 text-[12px] text-[#71717A] dark:text-[#8E8E93]">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="transition-colors hover:text-[#18181B] dark:hover:text-[#F5F5F7]"
            >
              {t('header.footerCorpus', { count: state?.records.length ?? 0 })}
            </button>
            <span>{t('header.footerHint', { shortcut: formatPrimaryShortcut(',') })}</span>
          </div>
        </div>

        {activeTab === 'history' && state && (
          <div
            data-testid="dashboard-history-container"
            className="mx-auto w-full max-w-[1120px] pt-2"
          >
            <HistoryView
              records={state.records}
              onToggleStar={toggleStar}
              onDelete={deleteRecord}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={saveExplanationExpression}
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
              onDeleteReport={(id) => mutateCorpus({ type: 'delete-report', id })}
              onSaveExpression={saveExpression}
              onUpdateExpressionStatus={(id, status) =>
                mutateCorpus({ type: 'set-expression-status', id, status })
              }
              onDeleteExpression={(id) => mutateCorpus({ type: 'delete-expression', id })}
            />
          </div>
        )}
      </main>

      {openDialog === 'settings' && state && (
        <SettingsDialog
          state={state}
          onChangeState={changeState}
          {...updates}
          onCheckUpdates={checkUpdates}
          onInstallUpdate={installUpdate}
          onClose={closeDialog}
        />
      )}
      {openDialog === 'cloud' && state && (
        <CloudSyncDialog
          open
          status={cloudStatus}
          state={state}
          onClose={closeDialog}
          onStatusUpdated={setCloudStatus}
          onSynced={refreshState}
        />
      )}
    </div>
  );
}
