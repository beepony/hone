import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Database,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDateTimeLocalized } from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import { honeBridge } from '../services/bridge';
import { SUPABASE_SCHEMA_SQL, isSyncableRecord } from '../utils/cloudSync';
import type { CloudSyncStatus, PersistedState } from '../types';

interface CloudSyncDialogProps {
  open: boolean;
  status: CloudSyncStatus;
  state: PersistedState;
  onClose: () => void;
  onStatusUpdated: (status: CloudSyncStatus) => void;
  onSynced: () => Promise<void>;
}

type AuthTab = 'signin' | 'signup' | 'otp';

export function CloudSyncDialog({
  open,
  status,
  state,
  onClose,
  onStatusUpdated,
  onSynced,
}: CloudSyncDialogProps) {
  const { locale, t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [configExpanded, setConfigExpanded] = useState(!status.configured);
  const [projectUrlDraft, setProjectUrlDraft] = useState(status.projectUrl || '');
  const [anonKeyDraft, setAnonKeyDraft] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

  const [authTab, setAuthTab] = useState<AuthTab>('signin');
  const [email, setEmail] = useState(status.user?.email || '');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [busyAction, setBusyAction] = useState<
    null | 'config' | 'test' | 'auth' | 'otp-send' | 'sync' | 'signout'
  >(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setProjectUrlDraft(status.projectUrl || '');
    setAnonKeyDraft('');
    setConfigExpanded(!status.configured);
    if (status.user?.email) {
      setEmail(status.user.email);
    }
    setFeedback(null);
  }, [open, status.configured, status.projectUrl, status.user?.email]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const syncableRecordCount = state.records.filter(isSyncableRecord).length;
  const reportCount = state.reports.length;
  const expressionCount = (state.expressions || []).length;

  const handleCopySql = async () => {
    await honeBridge.copyText(SUPABASE_SCHEMA_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  };

  const handleSaveConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusyAction('config');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudConfigure({
        projectUrl: projectUrlDraft,
        anonKey: anonKeyDraft.trim() || undefined,
        autoSync: status.autoSync,
      });
      onStatusUpdated(res.status);
      setFeedback({ tone: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setAnonKeyDraft('');
        setConfigExpanded(false);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestConnection = async () => {
    setBusyAction('test');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudTestConnection({
        projectUrl: projectUrlDraft.trim() || undefined,
        anonKey: anonKeyDraft.trim() || undefined,
      });
      setFeedback({ tone: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusyAction('auth');
    setFeedback(null);
    try {
      const res =
        authTab === 'signup'
          ? await honeBridge.cloudSignUp({ email, password })
          : await honeBridge.cloudSignIn({ email, password });
      onStatusUpdated(res.status);
      setFeedback({
        tone: res.ok ? (res.needsEmailConfirmation ? 'info' : 'success') : 'error',
        message: res.message,
      });
      if (res.ok && !res.needsEmailConfirmation) {
        setPassword('');
        await onSynced();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendOtp = async () => {
    setBusyAction('otp-send');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudSendOtp({ email });
      onStatusUpdated(res.status);
      setFeedback({ tone: res.ok ? 'info' : 'error', message: res.message });
      if (res.ok) {
        setOtpSent(true);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusyAction('auth');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudVerifyOtp({ email, token: otpCode });
      onStatusUpdated(res.status);
      setFeedback({ tone: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setOtpCode('');
        setOtpSent(false);
        await onSynced();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncNow = async () => {
    setBusyAction('sync');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudSyncNow();
      onStatusUpdated(res.status);
      if (res.ok) {
        await onSynced();
      }
      setFeedback({ tone: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAutoSync = async () => {
    const updated = await honeBridge.cloudSetAutoSync(!status.autoSync);
    onStatusUpdated(updated);
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    setFeedback(null);
    try {
      const res = await honeBridge.cloudSignOut();
      onStatusUpdated(res.status);
      setFeedback({ tone: 'info', message: res.message });
    } finally {
      setBusyAction(null);
    }
  };

  const summaryPulled = status.lastSummary
    ? status.lastSummary.pulledRecords +
      status.lastSummary.pulledReports +
      status.lastSummary.pulledExpressions
    : 0;
  const summaryPushed = status.lastSummary
    ? status.lastSummary.pushedRecords +
      status.lastSummary.pushedReports +
      status.lastSummary.pushedExpressions
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-3 backdrop-blur-sm dark:bg-black/55 sm:p-6"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cloud-sync-dialog-title"
        tabIndex={-1}
        data-testid="cloud-sync-dialog"
        className="flex max-h-[86vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#FAF9F7]/96 shadow-[0_32px_80px_rgba(0,0,0,0.22)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/96 dark:shadow-[0_32px_80px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-3.5 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            {status.signedIn ? (
              <Cloud className="h-4 w-4 text-[#0071E3] dark:text-[#0A84FF]" />
            ) : (
              <CloudOff className="h-4 w-4 text-[#6E6E73] dark:text-[#A1A1AA]" />
            )}
            <span
              id="cloud-sync-dialog-title"
              className="text-[15px] font-semibold tracking-[-0.015em] text-[#18181B] dark:text-[#F5F5F7]"
            >
              {t('cloud.dialogTitle')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cloud.closeAria')}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.05] text-[#52525B] transition hover:bg-black/[0.1] hover:text-[#18181B] dark:bg-white/[0.08] dark:text-[#A1A1AA] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <p className="text-[13px] leading-[1.6] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('cloud.subtitle')}
          </p>

          {feedback && (
            <div
              data-testid="cloud-feedback-banner"
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-[1.5] ${
                feedback.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                  : feedback.tone === 'error'
                  ? 'border-rose-200 bg-rose-50/90 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                  : 'border-blue-200 bg-blue-50/90 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200'
              }`}
            >
              {feedback.tone === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 break-words">{feedback.message}</span>
            </div>
          )}

          {/* Signed-in Sync Dashboard */}
          {status.signedIn && status.user && (
            <div
              data-testid="cloud-signed-in-panel"
              className="apple-card space-y-4 rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <UserCheck className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                      {t('cloud.account.signedInAs')}
                    </div>
                    <div
                      data-testid="cloud-user-email"
                      className="truncate text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]"
                    >
                      {status.user.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="cloud-sync-now-btn"
                    disabled={busyAction !== null || status.state === 'syncing'}
                    onClick={() => void handleSyncNow()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12.5px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        busyAction === 'sync' || status.state === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {busyAction === 'sync' || status.state === 'syncing'
                        ? t('cloud.account.syncingBtn')
                        : t('cloud.account.syncNowBtn')}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="cloud-signout-btn"
                    disabled={busyAction !== null}
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#52525B] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#D4D4D8] dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t('cloud.account.signOutBtn')}</span>
                  </button>
                </div>
              </div>

              {/* Synced Scope Counters */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-[#F5F5F7]/80 px-3 py-2.5 dark:bg-white/[0.05]">
                  <div className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                    {t('cloud.account.scopeRecords')}
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                    {syncableRecordCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5F5F7]/80 px-3 py-2.5 dark:bg-white/[0.05]">
                  <div className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                    {t('cloud.account.scopeReports')}
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                    {reportCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5F5F7]/80 px-3 py-2.5 dark:bg-white/[0.05]">
                  <div className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                    {t('cloud.account.scopeExpressions')}
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                    {expressionCount}
                  </div>
                </div>
              </div>

              {/* Auto-Sync Toggle & Last Synced Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                <div>
                  <div className="text-[13px] font-medium text-[#1D1D1F] dark:text-[#F4F4F5]">
                    {t('cloud.account.autoSyncLabel')}
                  </div>
                  <div className="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                    {t('cloud.account.autoSyncDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={status.autoSync}
                  data-testid="cloud-autosync-toggle"
                  onClick={() => void handleToggleAutoSync()}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    status.autoSync
                      ? 'bg-[#0071E3] dark:bg-[#0A84FF]'
                      : 'bg-black/[0.15] dark:bg-white/[0.16]'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                      status.autoSync ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#86868B] dark:text-[#A1A1AA]">
                <span>
                  {status.lastSyncedAt
                    ? t('cloud.account.lastSynced', {
                        time: formatDateTimeLocalized(locale, status.lastSyncedAt),
                      })
                    : t('cloud.account.neverSynced')}
                </span>
                {status.lastSummary && (
                  <span>
                    {t('cloud.account.summaryNotice', {
                      pulled: summaryPulled,
                      pushed: summaryPushed,
                    })}
                  </span>
                )}
              </div>

              {status.lastError && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  {status.lastError}
                </div>
              )}
            </div>
          )}

          {/* Auth Forms (when configured & signed out) */}
          {status.configured && !status.signedIn && (
            <div
              data-testid="cloud-auth-card"
              className="apple-card space-y-4 rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]"
            >
              <div className="inline-flex rounded-full bg-[#F5F5F7] p-1 dark:bg-white/[0.07]">
                {(
                  [
                    { key: 'signin', label: t('cloud.auth.tabSignIn') },
                    { key: 'signup', label: t('cloud.auth.tabSignUp') },
                    { key: 'otp', label: t('cloud.auth.tabOtp') },
                  ] as Array<{ key: AuthTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    data-testid={`cloud-auth-tab-${tab.key}`}
                    onClick={() => {
                      setAuthTab(tab.key);
                      setFeedback(null);
                    }}
                    className={`rounded-full px-3.5 py-1 text-[12.5px] font-medium transition ${
                      authTab === tab.key
                        ? 'bg-white text-[#1D1D1F] shadow-sm dark:bg-[#2A2A30] dark:text-[#F4F4F5]'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {authTab !== 'otp' ? (
                <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                      {t('cloud.auth.emailLabel')}
                    </label>
                    <input
                      type="email"
                      required
                      data-testid="cloud-email-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('cloud.auth.emailPlaceholder')}
                      className="w-full rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 text-[13px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                      {t('cloud.auth.passwordLabel')}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      data-testid="cloud-password-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('cloud.auth.passwordPlaceholder')}
                      className="w-full rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 text-[13px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="cloud-auth-submit-btn"
                    disabled={busyAction !== null}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-50"
                  >
                    {busyAction === 'auth' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {busyAction === 'auth'
                        ? t('cloud.auth.working')
                        : authTab === 'signup'
                        ? t('cloud.auth.signUpBtn')
                        : t('cloud.auth.signInBtn')}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                      {t('cloud.auth.emailLabel')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        required
                        data-testid="cloud-otp-email-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t('cloud.auth.emailPlaceholder')}
                        className="min-w-0 flex-1 rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 text-[13px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                      />
                      <button
                        type="button"
                        data-testid="cloud-send-otp-btn"
                        disabled={busyAction !== null || !email.trim()}
                        onClick={() => void handleSendOtp()}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1D1D1F] px-3.5 py-2 text-[12.5px] font-medium text-white transition hover:bg-black disabled:opacity-40 dark:bg-[#F4F4F5] dark:text-[#111113]"
                      >
                        {busyAction === 'otp-send' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                        <span>{t('cloud.auth.sendOtpBtn')}</span>
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                      {t('cloud.auth.otpCodeLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      data-testid="cloud-otp-code-input"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder={t('cloud.auth.otpCodePlaceholder')}
                      className="w-full rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 font-mono text-[13px] text-[#1D1D1F] placeholder:font-sans placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="cloud-verify-otp-btn"
                    disabled={busyAction !== null || (!otpSent && !otpCode.trim())}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-50"
                  >
                    {busyAction === 'auth' && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>
                      {busyAction === 'auth' ? t('cloud.auth.working') : t('cloud.auth.verifyOtpBtn')}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Supabase Connection Configuration Card */}
          <div
            data-testid="cloud-config-card"
            className="apple-card space-y-3 rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#0071E3] dark:text-[#0A84FF]" />
                <span className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                  {t('cloud.configTitle')}
                </span>
                {status.configured && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {t('cloud.configConfigured')}
                  </span>
                )}
              </div>
              {status.configured && (
                <button
                  type="button"
                  data-testid="cloud-config-toggle-btn"
                  onClick={() => setConfigExpanded((v) => !v)}
                  className="text-[12px] font-medium text-[#0071E3] transition hover:underline dark:text-[#60A5FA]"
                >
                  {configExpanded ? t('cloud.configHide') : t('cloud.configEdit')}
                </button>
              )}
            </div>

            {!configExpanded && status.configured ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
                <span className="truncate font-mono">{status.projectUrl}</span>
                <button
                  type="button"
                  data-testid="cloud-copy-schema-btn"
                  onClick={() => void handleCopySql()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F5F5F7] px-2.5 py-1 text-[11.5px] font-medium text-[#424245] transition hover:bg-black/[0.08] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14]"
                >
                  {copiedSql ? (
                    <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedSql ? t('cloud.copiedSchemaBtn') : t('cloud.copySchemaBtn')}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                    {t('cloud.projectUrlLabel')}
                  </label>
                  <input
                    type="url"
                    required
                    data-testid="cloud-url-input"
                    value={projectUrlDraft}
                    onChange={(e) => setProjectUrlDraft(e.target.value)}
                    placeholder={t('cloud.projectUrlPlaceholder')}
                    className="w-full rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 font-mono text-[12.5px] text-[#1D1D1F] placeholder:font-sans placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[12px] font-medium text-[#52525B] dark:text-[#D4D4D8]">
                    {t('cloud.anonKeyLabel')}
                  </label>
                  <input
                    type="password"
                    data-testid="cloud-anon-key-input"
                    value={anonKeyDraft}
                    onChange={(e) => setAnonKeyDraft(e.target.value)}
                    placeholder={
                      status.hasAnonKey && status.anonKeyHint
                        ? t('cloud.anonKeySavedHint', { hint: status.anonKeyHint })
                        : t('cloud.anonKeyPlaceholder')
                    }
                    className="w-full rounded-xl border border-black/[0.09] bg-[#F5F5F7]/60 px-3 py-2 font-mono text-[12.5px] text-[#1D1D1F] placeholder:font-sans placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                  />
                </div>

                <p className="text-[12px] leading-[1.55] text-[#6E6E73] dark:text-[#A1A1AA]">
                  {t('cloud.schemaGuide')}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="cloud-copy-schema-btn"
                    onClick={() => void handleCopySql()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] font-medium text-[#424245] transition hover:bg-black/[0.08] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14]"
                  >
                    {copiedSql ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedSql ? t('cloud.copiedSchemaBtn') : t('cloud.copySchemaBtn')}</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="cloud-test-btn"
                      disabled={busyAction !== null}
                      onClick={() => void handleTestConnection()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition hover:bg-[#F5F5F7] disabled:opacity-50 dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:hover:bg-[#2E2E34]"
                    >
                      {busyAction === 'test' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>
                        {busyAction === 'test'
                          ? t('cloud.testingConfig')
                          : t('cloud.testConfigBtn')}
                      </span>
                    </button>

                    <button
                      type="submit"
                      data-testid="cloud-save-config-btn"
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-black disabled:opacity-50 dark:bg-[#F4F4F5] dark:text-[#111113]"
                    >
                      {busyAction === 'config' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{t('cloud.saveConfigBtn')}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Security Boundary Guarantee */}
          <div
            data-testid="cloud-security-notice"
            className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-[12px] leading-[1.55] text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="font-semibold">{t('cloud.securityBadgeTitle')}</div>
              <p className="mt-0.5 opacity-90">{t('cloud.securityBadgeDesc')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
