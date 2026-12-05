import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  GripVertical,
  Info,
  KeyRound,
  Keyboard,
  Loader2,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, DOMESTIC_PROVIDER_IDS, isMacPlatform } from '../constants/presets';
import {
  LOCALE_OPTIONS,
  getLocalizedProviderName,
  getLocalizedProviderNote,
  getThemeLabel,
  normalizeLocale,
} from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import { normalizeThemeMode } from '../theme/ThemeProvider';
import { honeBridge } from '../services/bridge';
import {
  getOrderedActiveProviders,
  moveProviderPriority,
  reorderProviderPriority,
} from '../utils/providerPriority';
import type {
  AppLocale,
  PersistedState,
  ProtocolType,
  ProviderConfig,
  TaskType,
  ThemeMode,
  UpdateCheckResult,
  UpdateProgress,
} from '../types';
import { ClearInputButton } from './ClearInputButton';
import { ShortcutRecorder } from './ShortcutRecorder';

interface SettingsViewProps {
  state: PersistedState;
  onChangeState: (next: PersistedState) => Promise<void>;
  appVersion?: string;
  updateInfo?: UpdateCheckResult | null;
  checkingUpdate?: boolean;
  updateProgress?: UpdateProgress | null;
  onCheckUpdates?: () => Promise<void>;
  onInstallUpdate?: () => Promise<void>;
}

const TASK_ORDER: TaskType[] = [
  'polish_fast',
  'polish_explain',
  'summarize_translate',
  'weekly_review',
];

export function SettingsView({
  state,
  onChangeState,
  appVersion = '',
  updateInfo = null,
  checkingUpdate = false,
  updateProgress = null,
  onCheckUpdates,
  onInstallUpdate,
}: SettingsViewProps) {
  const { locale, t } = useI18n();
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    state.providers[0]?.id || 'deepseek'
  );
  const [providerRegionFilter, setProviderRegionFilter] = useState<'all' | 'domestic' | 'global'>(
    'all'
  );
  const [apiKeyDraft, setApiKeyDraft] = useState<string>('');
  const [isEditingKey, setIsEditingKey] = useState<boolean>(false);
  const initialProvider =
    state.providers.find((p) => p.id === (state.providers[0]?.id || 'deepseek')) ||
    state.providers[0];
  const [modelsDraft, setModelsDraft] = useState<string>(
    initialProvider ? initialProvider.models.join(', ') : ''
  );
  const [testStatus, setTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [savingProvider, setSavingProvider] = useState(false);
  const [justSavedProvider, setJustSavedProvider] = useState(false);
  const [savingCustom, setSavingCustom] = useState(false);
  const [savedNotice, setSavedNotice] = useState<{
    id: number;
    message: string;
    tone: 'success' | 'warning';
  } | null>(null);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const justSavedTimerRef = useRef<number | null>(null);

  const [clearedRoleProfile, setClearedRoleProfile] = useState<string | null>(null);
  const roleUndoTimerRef = useRef<number | null>(null);

  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<ProtocolType>('openai_compatible');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customModels, setCustomModels] = useState('');
  const [draggingPriorityId, setDraggingPriorityId] = useState<string | null>(null);

  const activeProvider =
    state.providers.find((p) => p.id === selectedProviderId) || state.providers[0];
  const orderedActiveProviders = getOrderedActiveProviders(
    state.providers,
    state.providerPriority
  );

  const filteredProviders = state.providers.filter((p) => {
    if (providerRegionFilter === 'domestic') return DOMESTIC_PROVIDER_IDS.has(p.id);
    if (providerRegionFilter === 'global') return !DOMESTIC_PROVIDER_IDS.has(p.id);
    return true;
  });

  useEffect(() => {
    if (activeProvider) {
      setModelsDraft(activeProvider.models.join(', '));
    }
    setIsEditingKey(false);
  }, [activeProvider?.id]);

  useEffect(() => {
    return () => {
      if (roleUndoTimerRef.current !== null) {
        window.clearTimeout(roleUndoTimerRef.current);
      }
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
      if (justSavedTimerRef.current !== null) {
        window.clearTimeout(justSavedTimerRef.current);
      }
    };
  }, []);

  const flashSaved = (message: string, tone: 'success' | 'warning' = 'success') => {
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    setSavedNotice({ id: Date.now(), message, tone });
    savedNoticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(null);
      savedNoticeTimerRef.current = null;
    }, 3200);
  };

  const handleSelectProvider = (p: ProviderConfig) => {
    setSelectedProviderId(p.id);
    setApiKeyDraft('');
    setIsEditingKey(false);
    setModelsDraft(p.models.join(', '));
    setTestStatus(null);
    setJustSavedProvider(false);
  };

  const handleSaveProvider = async () => {
    if (!activeProvider || savingProvider) return;
    setSavingProvider(true);
    setJustSavedProvider(false);
    const startedAt = Date.now();
    try {
      const hasNewKey = Boolean(apiKeyDraft.trim());
      if (hasNewKey) {
        await honeBridge.setProviderApiKey(activeProvider.id, apiKeyDraft.trim());
      }
      const parsedModels = modelsDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const finalModels = parsedModels.length ? parsedModels : activeProvider.models;

      const nextProviders = state.providers.map((p) =>
        p.id === activeProvider.id
          ? {
              ...p,
              models: finalModels,
              hasApiKey: hasNewKey ? true : p.hasApiKey,
              connectionStatus: hasNewKey ? ('untested' as const) : p.connectionStatus,
              lastTestError: hasNewKey ? undefined : p.lastTestError,
            }
          : p
      );

      const nextRoutes = { ...state.routes };
      const savedHasKey =
        hasNewKey || Boolean(activeProvider.hasApiKey) || activeProvider.id === 'ollama';
      (Object.keys(nextRoutes) as TaskType[]).forEach((taskType) => {
        const route = nextRoutes[taskType];
        if (route.providerId === activeProvider.id && !finalModels.includes(route.modelId)) {
          nextRoutes[taskType] = { ...route, modelId: finalModels[0] };
        } else if (savedHasKey && route.providerId !== activeProvider.id) {
          const currentRouteProvider = nextProviders.find((p) => p.id === route.providerId);
          const currentUnusable =
            !currentRouteProvider ||
            currentRouteProvider.connectionStatus === 'error' ||
            (!currentRouteProvider.hasApiKey &&
              currentRouteProvider.id !== 'ollama' &&
              currentRouteProvider.protocol !== 'github_copilot');
          if (currentUnusable && finalModels[0]) {
            nextRoutes[taskType] = {
              ...route,
              providerId: activeProvider.id,
              modelId: finalModels[0],
            };
          }
        }
      });

      const shouldDisableDemo =
        state.settings.demoMode &&
        (hasNewKey || activeProvider.hasApiKey || activeProvider.id === 'ollama');
      const nextSettings = shouldDisableDemo
        ? { ...state.settings, demoMode: false }
        : state.settings;

      await onChangeState({
        ...state,
        providers: nextProviders,
        routes: nextRoutes,
        settings: nextSettings,
      });
      const elapsed = Date.now() - startedAt;
      if (elapsed < 180) {
        await new Promise((resolve) => window.setTimeout(resolve, 180 - elapsed));
      }
      setApiKeyDraft('');
      setIsEditingKey(false);
      setModelsDraft(finalModels.join(', '));
      setJustSavedProvider(true);
      if (justSavedTimerRef.current !== null) {
        window.clearTimeout(justSavedTimerRef.current);
      }
      justSavedTimerRef.current = window.setTimeout(() => {
        setJustSavedProvider(false);
        justSavedTimerRef.current = null;
      }, 1800);
      flashSaved(
        shouldDisableDemo
          ? t('settings.toast.providerSavedDemoOff', {
              name: getLocalizedProviderName(locale, activeProvider.id, activeProvider.name),
            })
          : t('settings.toast.providerSaved', {
              name: getLocalizedProviderName(locale, activeProvider.id, activeProvider.name),
            })
      );
    } finally {
      setSavingProvider(false);
    }
  };

  const handleFetchModels = async () => {
    if (!activeProvider) return;
    setFetchingModels(true);
    setTestStatus(null);
    const res = await honeBridge.fetchModels(activeProvider, apiKeyDraft);
    if (res.ok && res.models.length > 0) {
      const fetchedModels = res.models;
      setModelsDraft(fetchedModels.join(', '));
      const nextProviders = state.providers.map((p) =>
        p.id === activeProvider.id
          ? {
              ...p,
              models: fetchedModels,
              connectionStatus: 'ok' as const,
              lastTestError: undefined,
            }
          : p
      );
      const nextRoutes = { ...state.routes };
      (Object.keys(nextRoutes) as TaskType[]).forEach((taskType) => {
        const route = nextRoutes[taskType];
        if (route.providerId === activeProvider.id && !fetchedModels.includes(route.modelId)) {
          nextRoutes[taskType] = { ...route, modelId: fetchedModels[0] };
        }
      });
      const syncedMessage = t('settings.toast.fetchModelsDone', { message: res.message });
      setTestStatus({
        ok: true,
        message: syncedMessage,
      });
      await onChangeState({
        ...state,
        providers: nextProviders,
        routes: nextRoutes,
      });
      flashSaved(syncedMessage);
    } else {
      setTestStatus({ ok: false, message: res.message });
      await onChangeState({
        ...state,
        providers: state.providers.map((p) =>
          p.id === activeProvider.id
            ? { ...p, connectionStatus: 'error', lastTestError: res.message }
            : p
        ),
      });
    }
    setFetchingModels(false);
  };

  const handleTestProvider = async () => {
    if (!activeProvider) return;
    setTesting(true);
    setTestStatus(null);
    const firstModel =
      modelsDraft.split(',')[0]?.trim() ||
      activeProvider.models[0];
    const res = await honeBridge.testProvider(activeProvider, firstModel, apiKeyDraft);
    setTestStatus({ ok: res.ok, message: res.message });

    const nextProviders = state.providers.map((p) =>
      p.id === activeProvider.id
        ? {
            ...p,
            connectionStatus: res.ok ? ('ok' as const) : ('error' as const),
            lastTestError: res.ok ? undefined : res.message,
          }
        : p
    );

    const nextRoutes = { ...state.routes };
    if (res.ok && firstModel) {
      (Object.keys(nextRoutes) as TaskType[]).forEach((taskType) => {
        const route = nextRoutes[taskType];
        const currentRouteProvider = nextProviders.find((p) => p.id === route.providerId);
        const currentUnusable =
          !currentRouteProvider ||
          currentRouteProvider.connectionStatus === 'error' ||
          (!currentRouteProvider.hasApiKey &&
            currentRouteProvider.id !== 'ollama' &&
            currentRouteProvider.protocol !== 'github_copilot');
        if (currentUnusable) {
          nextRoutes[taskType] = {
            ...route,
            providerId: activeProvider.id,
            modelId: firstModel,
          };
        }
      });
    }

    await onChangeState({
      ...state,
      providers: nextProviders,
      routes: nextRoutes,
    });
    setTesting(false);
  };

  const handleAddCustomProvider = async () => {
    if (savingCustom) return;
    if (!customName.trim() || !customBaseUrl.trim()) {
      flashSaved(t('settings.toast.customFieldsRequired'), 'warning');
      return;
    }
    setSavingCustom(true);
    const startedAt = Date.now();
    try {
      const id = `custom_${Date.now()}`;
      const models = customModels
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const created: ProviderConfig = {
        id,
        name: customName.trim(),
        protocol: customProtocol,
        baseUrl: customBaseUrl.trim(),
        models: models.length ? models : ['default-model'],
        enabled: true,
        note: t('settings.customProviderNote'),
      };
      await onChangeState({ ...state, providers: [...state.providers, created] });
      const elapsed = Date.now() - startedAt;
      if (elapsed < 160) {
        await new Promise((resolve) => window.setTimeout(resolve, 160 - elapsed));
      }
      setAddingCustom(false);
      setCustomName('');
      setCustomBaseUrl('');
      setCustomModels('');
      handleSelectProvider(created);
      flashSaved(t('settings.toast.customAdded', { name: created.name }));
    } finally {
      setSavingCustom(false);
    }
  };

  const handleUpdateRoute = async (taskType: TaskType, providerId: string, modelId?: string) => {
    const provider = state.providers.find((p) => p.id === providerId) || state.providers[0];
    const resolvedModel = modelId || provider.models[0] || '';
    await onChangeState({
      ...state,
      routes: {
        ...state.routes,
        [taskType]: {
          ...state.routes[taskType],
          providerId: provider.id,
          modelId: resolvedModel,
        },
      },
    });
    flashSaved(t('settings.toast.routeUpdated'));
  };

  const handleMovePriority = async (providerId: string, direction: 'up' | 'down') => {
    const currentIds = orderedActiveProviders.map((p) => p.id);
    const nextPriority = moveProviderPriority(currentIds, providerId, direction);
    if (nextPriority.every((id, index) => id === currentIds[index])) return;
    await onChangeState({
      ...state,
      providerPriority: nextPriority,
    });
    flashSaved(t('settings.toast.priorityUpdated'));
  };

  const handleReorderPriority = async (sourceId: string, targetId: string) => {
    const currentIds = orderedActiveProviders.map((p) => p.id);
    const nextPriority = reorderProviderPriority(currentIds, sourceId, targetId);
    if (nextPriority.every((id, index) => id === currentIds[index])) return;
    await onChangeState({
      ...state,
      providerPriority: nextPriority,
    });
    flashSaved(t('settings.toast.priorityUpdated'));
  };

  const handleApplyTopPriorityToAllTasks = async () => {
    const topProvider = orderedActiveProviders[0];
    if (!topProvider) return;
    const nextRoutes = { ...state.routes };
    TASK_ORDER.forEach((taskType) => {
      const route = nextRoutes[taskType];
      const keepModel =
        route.providerId === topProvider.id && topProvider.models.includes(route.modelId);
      nextRoutes[taskType] = {
        ...route,
        providerId: topProvider.id,
        modelId: keepModel ? route.modelId : topProvider.models[0] || '',
      };
    });
    await onChangeState({
      ...state,
      routes: nextRoutes,
      providerPriority: orderedActiveProviders.map((p) => p.id),
    });
    flashSaved(
      t('settings.toast.priorityAppliedAll', {
        name: getLocalizedProviderName(locale, topProvider.id, topProvider.name),
      })
    );
  };

  const activeSwitchClass = isMacPlatform() ? 'bg-[#34C759]' : 'bg-[#0071E3]';
  const currentLanguage = normalizeLocale(state.settings.language);
  const currentTheme = normalizeThemeMode(state.settings.theme);

  const handleLanguageChange = async (nextLocale: AppLocale) => {
    if (nextLocale === currentLanguage) return;
    await onChangeState({
      ...state,
      settings: { ...state.settings, language: nextLocale },
    });
    const opt = LOCALE_OPTIONS.find((item) => item.value === nextLocale);
    flashSaved(t('settings.toast.languageUpdated', { label: opt?.nativeLabel || nextLocale }));
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    if (nextTheme === currentTheme) return;
    await onChangeState({
      ...state,
      settings: { ...state.settings, theme: nextTheme },
    });
    flashSaved(t('settings.toast.themeUpdated', { label: getThemeLabel(locale, nextTheme) }));
  };

  const protocolLabels: Record<ProtocolType, string> = {
    openai_compatible: t('settings.protocol.openai'),
    anthropic: t('settings.protocol.anthropic'),
    gemini: t('settings.protocol.gemini'),
    github_copilot: t('settings.protocol.copilot'),
  };

  const taskLabels: Record<TaskType, { title: string; desc: string }> = {
    polish_fast: {
      title: t('settings.task.polish_fast.title'),
      desc: t('settings.task.polish_fast.desc'),
    },
    polish_explain: {
      title: t('settings.task.polish_explain.title'),
      desc: t('settings.task.polish_explain.desc'),
    },
    summarize_translate: {
      title: t('settings.task.summarize_translate.title'),
      desc: t('settings.task.summarize_translate.desc'),
    },
    weekly_review: {
      title: t('settings.task.weekly_review.title'),
      desc: t('settings.task.weekly_review.desc'),
    },
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Demo Mode & Privacy Toggles */}
      {/* macOS System Settings Style: Shortcuts & General */}
      <div
        data-testid="settings-general-card"
        className="apple-card overflow-hidden rounded-2xl bg-white p-5 dark:bg-[#1C1C1E]"
      >
        <div className="mb-1 flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-[#6E6E73] dark:text-[#A1A1AA]" />
          <h3
            data-testid="settings-section-heading"
            className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {t('settings.generalHeader')}
          </h3>
        </div>

        <div className="divide-y divide-black/[0.055] dark:divide-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                <Globe className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#A1A1AA]" />
                <span>{t('settings.languageLabel')}</span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.languageDesc')}
              </div>
            </div>
            <div
              data-testid="settings-language-selector"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-black/[0.05] p-0.5 dark:bg-white/[0.08]"
            >
              {LOCALE_OPTIONS.map((opt) => {
                const active = currentLanguage === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`settings-lang-${opt.value}`}
                    aria-pressed={active}
                    onClick={() => void handleLanguageChange(opt.value)}
                    className={`rounded-[9px] px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-white text-[#1D1D1F] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('settings.themeLabel')}
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.themeDesc')}
              </div>
            </div>
            <div
              data-testid="settings-theme-selector"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-black/[0.05] p-0.5 dark:bg-white/[0.08]"
            >
              {(
                [
                  { value: 'system', icon: Monitor, label: t('theme.system') },
                  { value: 'light', icon: Sun, label: t('theme.lightShort') },
                  { value: 'dark', icon: Moon, label: t('theme.darkShort') },
                ] as Array<{ value: ThemeMode; icon: typeof Monitor; label: string }>
              ).map(({ value, icon: Icon, label }) => {
                const active = currentTheme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    data-testid={`settings-theme-${value}`}
                    aria-pressed={active}
                    onClick={() => void handleThemeChange(value)}
                    className={`inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-white text-[#1D1D1F] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('settings.polishShortcutLabel')}
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.polishShortcutDesc')}
              </div>
            </div>
            <ShortcutRecorder
              value={state.settings.polishShortcut}
              defaultValue={DEFAULT_SETTINGS.polishShortcut}
              onChange={(nextShortcut) => {
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, polishShortcut: nextShortcut },
                });
                flashSaved(t('settings.toast.polishShortcutUpdated'));
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('settings.summarizeShortcutLabel')}
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.summarizeShortcutDesc')}
              </div>
            </div>
            <ShortcutRecorder
              value={state.settings.summarizeShortcut}
              defaultValue={DEFAULT_SETTINGS.summarizeShortcut}
              onChange={(nextShortcut) => {
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, summarizeShortcut: nextShortcut },
                });
                flashSaved(t('settings.toast.summarizeShortcutUpdated'));
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('settings.demoModeLabel')}
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.demoModeDesc')}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.settings.demoMode}
              aria-label={t('settings.demoModeLabel')}
              onClick={() =>
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, demoMode: !state.settings.demoMode },
                })
              }
              className={`apple-switch ${
                state.settings.demoMode
                  ? activeSwitchClass
                  : 'bg-black/[0.14] dark:bg-white/[0.18]'
              }`}
            >
              <span
                className={`apple-switch-thumb ${
                  state.settings.demoMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pt-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#A1A1AA]" />
                <span>{t('settings.privacyMaskLabel')}</span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.privacyMaskDesc')}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.settings.enablePrivacyMasking}
              aria-label={t('settings.privacyMaskLabel')}
              onClick={() =>
                void onChangeState({
                  ...state,
                  settings: {
                    ...state.settings,
                    enablePrivacyMasking: !state.settings.enablePrivacyMasking,
                  },
                })
              }
              className={`apple-switch ${
                state.settings.enablePrivacyMasking
                  ? activeSwitchClass
                  : 'bg-black/[0.14] dark:bg-white/[0.18]'
              }`}
            >
              <span
                className={`apple-switch-thumb ${
                  state.settings.enablePrivacyMasking ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Provider Config */}
      <div className="apple-card rounded-2xl bg-white p-5 dark:bg-[#1C1C1E]">
        <div className="mb-3">
          <h3
            data-testid="settings-section-heading"
            className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {t('settings.providersTitle')}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('settings.providersDesc')}
          </p>
        </div>

        {addingCustom && (
          <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[#0071E3]/25 bg-[#0071E3]/[0.03] p-3.5 dark:border-[#0A84FF]/35 dark:bg-[#0A84FF]/10 md:grid-cols-2">
            <div className="relative">
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t('settings.customNamePlaceholder')}
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] text-[#1D1D1F] placeholder:text-[#A1A1AA] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A]"
              />
              <ClearInputButton visible={Boolean(customName)} onClick={() => setCustomName('')} />
            </div>
            <select
              value={customProtocol}
              onChange={(e) => setCustomProtocol(e.target.value as ProtocolType)}
              className="rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7]"
            >
              <option value="openai_compatible">{t('settings.protocol.openai')}</option>
              <option value="anthropic">{t('settings.protocol.anthropic')}</option>
              <option value="gemini">{t('settings.protocol.gemini')}</option>
              <option value="github_copilot">{t('settings.protocol.copilot')}</option>
            </select>
            <div className="relative">
              <input
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder={t('settings.customBaseUrlPlaceholder')}
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] text-[#1D1D1F] placeholder:text-[#A1A1AA] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A]"
              />
              <ClearInputButton
                visible={Boolean(customBaseUrl)}
                onClick={() => setCustomBaseUrl('')}
              />
            </div>
            <div className="relative">
              <input
                value={customModels}
                onChange={(e) => setCustomModels(e.target.value)}
                placeholder={t('settings.customModelsPlaceholder')}
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] text-[#1D1D1F] placeholder:text-[#A1A1AA] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A]"
              />
              <ClearInputButton
                visible={Boolean(customModels)}
                onClick={() => setCustomModels('')}
              />
            </div>
            <div className="flex justify-end gap-2 md:col-span-2">
              <button
                type="button"
                onClick={() => setAddingCustom(false)}
                className="rounded-full px-3 py-1.5 text-[12.5px] text-[#6E6E73] hover:bg-black/[0.05] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08]"
              >
                {t('settings.cancel')}
              </button>
              <button
                type="button"
                disabled={savingCustom}
                onClick={() => void handleAddCustomProvider()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.96] disabled:opacity-75"
              >
                {savingCustom && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{savingCustom ? t('settings.saving') : t('settings.saveProviderBtn')}</span>
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
          {/* Provider List — Fixed-height scrollable master column matched to editor card */}
          <div
            data-testid="provider-list-column"
            className="flex flex-col rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-2 dark:border-white/[0.08] dark:bg-[#161618] md:h-[424px]"
          >
            <div
              data-testid="provider-region-filter"
              className="mb-2 grid shrink-0 grid-cols-3 gap-0.5 rounded-lg bg-black/[0.05] p-0.5 dark:bg-white/[0.08]"
            >
              {(
                [
                  { key: 'all', label: t('settings.region.all') },
                  { key: 'domestic', label: t('settings.region.domestic') },
                  { key: 'global', label: t('settings.region.global') },
                ] as const
              ).map((tab) => {
                const isSelected = providerRegionFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setProviderRegionFilter(tab.key)}
                    className={`rounded-md px-1.5 py-1 text-[12px] font-medium whitespace-nowrap transition ${
                      isSelected
                        ? 'bg-white text-[#1D1D1F] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              data-testid="provider-list-scroll"
              className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
            >
              {filteredProviders.map((p) => {
                const active = p.id === activeProvider?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProvider(p)}
                    className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[13px] transition ${
                      active
                        ? 'bg-[#0071E3]/10 font-medium text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#3898FF]'
                        : 'text-[#1D1D1F] hover:bg-black/[0.04] dark:text-[#E5E5EA] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {getLocalizedProviderName(locale, p.id, p.name)}
                    </span>
                    {p.connectionStatus === 'error' ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
                        title={
                          p.lastTestError
                            ? t('settings.status.error', { error: p.lastTestError })
                            : t('settings.status.errorGeneric')
                        }
                      />
                    ) : p.connectionStatus === 'ok' ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                        title={t('settings.status.ok')}
                      />
                    ) : p.hasApiKey ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
                        title={t('settings.status.untested')}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 shrink-0 border-t border-black/[0.06] pt-2 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setAddingCustom((v) => !v)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed px-3 py-1.5 text-[12.5px] font-medium transition ${
                  addingCustom
                    ? 'border-[#0071E3]/50 bg-[#0071E3]/[0.06] text-[#0071E3] dark:border-[#0A84FF]/55 dark:bg-[#0A84FF]/15 dark:text-[#3898FF]'
                    : 'border-black/[0.13] bg-white/70 text-[#6E6E73] hover:border-[#0071E3]/45 hover:bg-[#0071E3]/[0.04] hover:text-[#0071E3] dark:border-white/[0.15] dark:bg-white/[0.04] dark:text-[#A1A1AA] dark:hover:border-[#0A84FF]/50 dark:hover:bg-[#0A84FF]/10 dark:hover:text-[#3898FF]'
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{t('settings.addCustomProvider')}</span>
              </button>
            </div>
          </div>

          {/* Active Provider Editor */}
          {activeProvider && (
            <div
              data-testid="provider-editor-card"
              className="flex flex-col justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/65 p-4 dark:border-white/[0.08] dark:bg-[#161618] md:col-span-2 md:min-h-[424px]"
            >
              <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {getLocalizedProviderName(locale, activeProvider.id, activeProvider.name)}
                  </div>
                  <div className="mt-0.5 text-[12.5px] leading-[1.48] text-[#6E6E73] dark:text-[#A1A1AA]">
                    {getLocalizedProviderNote(locale, activeProvider.id, activeProvider.note)}
                  </div>
                </div>
                <span
                  data-testid="provider-protocol-badge"
                  className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA]"
                >
                  {protocolLabels[activeProvider.protocol] || activeProvider.protocol}
                </span>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="settings-provider-base-url"
                    className="mb-1 block text-[12.5px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]"
                  >
                    Base URL
                  </label>
                  <div className="relative">
                    <input
                      id="settings-provider-base-url"
                      value={activeProvider.baseUrl}
                      onChange={(e) => {
                        const next = state.providers.map((p) =>
                          p.id === activeProvider.id ? { ...p, baseUrl: e.target.value } : p
                        );
                        void onChangeState({ ...state, providers: next });
                      }}
                      className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 font-mono text-[12.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7]"
                    />
                    <ClearInputButton
                      visible={Boolean(activeProvider.baseUrl)}
                      onClick={() => {
                        const next = state.providers.map((p) =>
                          p.id === activeProvider.id ? { ...p, baseUrl: '' } : p
                        );
                        void onChangeState({ ...state, providers: next });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-provider-api-key"
                    className="mb-1 flex items-center gap-1.5 text-[12.5px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>
                      API Key / Token {activeProvider.hasApiKey ? t('settings.apiKeySavedHint') : ''}
                    </span>
                  </label>
                  {activeProvider.hasApiKey && !isEditingKey ? (
                    <div className="flex items-center gap-1.5 rounded-lg border border-black/[0.09] bg-white px-3 py-1.5 dark:border-white/[0.12] dark:bg-[#26262B]">
                      <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] tracking-wider text-[#6E6E73] dark:text-[#A1A1AA]">
                        {activeProvider.apiKeyHint || '••••••••••••••••••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingKey(true);
                          setApiKeyDraft('');
                        }}
                        className="shrink-0 rounded-md px-2 py-0.5 text-[12px] font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.07] dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/15"
                      >
                        {t('settings.changeKey')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          id="settings-provider-api-key"
                          type="password"
                          value={apiKeyDraft}
                          onChange={(e) => setApiKeyDraft(e.target.value)}
                          placeholder={
                            activeProvider.id === 'ollama'
                              ? t('settings.keyPlaceholderOllama')
                              : activeProvider.hasApiKey
                              ? t('settings.keyPlaceholderReplace')
                              : t('settings.keyPlaceholderNew')
                          }
                          className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 text-[12.5px] text-[#1D1D1F] placeholder:text-[#A1A1AA] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A]"
                        />
                        <ClearInputButton
                          visible={Boolean(apiKeyDraft)}
                          onClick={() => setApiKeyDraft('')}
                        />
                      </div>
                      {activeProvider.hasApiKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingKey(false);
                            setApiKeyDraft('');
                          }}
                          className="shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] text-[#6E6E73] transition hover:bg-black/[0.05] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08]"
                        >
                          {t('settings.cancel')}
                        </button>
                      )}
                    </div>
                  )}
                  <p
                    data-testid="settings-apikey-privacy-note"
                    className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('settings.apiKeyPrivacyNote')}</span>
                  </p>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="settings-provider-models"
                      className="text-[12.5px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]"
                    >
                      {t('settings.modelsLabel')}
                    </label>
                    <button
                      type="button"
                      disabled={fetchingModels}
                      onClick={() => void handleFetchModels()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#0071E3] ring-1 ring-black/[0.08] transition hover:bg-[#0071E3]/[0.06] disabled:opacity-50 dark:bg-[#26262B] dark:text-[#3898FF] dark:ring-white/[0.12] dark:hover:bg-[#0A84FF]/15"
                    >
                      <RefreshCw className={`h-3 w-3 ${fetchingModels ? 'animate-spin' : ''}`} />
                      <span>
                        {fetchingModels ? t('settings.fetchingModels') : t('settings.fetchModels')}
                      </span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="settings-provider-models"
                      value={modelsDraft}
                      onChange={(e) => setModelsDraft(e.target.value)}
                      placeholder={t('settings.modelsPlaceholder')}
                      className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 font-mono text-[12.5px] text-[#1D1D1F] placeholder:text-[#A1A1AA] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A]"
                    />
                    <ClearInputButton
                      visible={Boolean(modelsDraft)}
                      onClick={() => setModelsDraft('')}
                    />
                  </div>
                </div>
              </div>
              </div>

              <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestProvider()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] ring-1 ring-black/[0.08] transition hover:bg-black/[0.03] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:ring-white/[0.12] dark:hover:bg-[#323238]"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3]" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-[#0071E3]" />
                  )}
                  <span>{t('settings.testConnection')}</span>
                </button>

                <button
                  type="button"
                  disabled={savingProvider}
                  onClick={() => void handleSaveProvider()}
                  className={`inline-flex min-w-[92px] items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-white transition-all duration-200 active:scale-[0.95] disabled:cursor-wait ${
                    justSavedProvider
                      ? 'bg-emerald-600 shadow-[0_2px_10px_rgba(16,185,129,0.3)] hover:bg-emerald-600'
                      : 'bg-[#0071E3] shadow-[0_1px_2px_rgba(0,113,227,0.25)] hover:bg-[#0077ED]'
                  }`}
                >
                  {savingProvider ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{t('settings.saving')}</span>
                    </>
                  ) : justSavedProvider ? (
                    <>
                      <Check className="save-check-pop h-3.5 w-3.5" />
                      <span>{t('settings.saved')}</span>
                    </>
                  ) : (
                    <span>{t('settings.saveConfig')}</span>
                  )}
                </button>
              </div>

              {testStatus && (
                <p
                  className={`rounded-lg px-3 py-2 text-[12.5px] ${
                    testStatus.ok
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                  }`}
                >
                  {testStatus.message}
                </p>
              )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Task-based Model Routing */}
      <div className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1C1C1E]">
        <div>
          <h3
            data-testid="settings-section-heading"
            className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {t('settings.routingTitle')}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('settings.routingDesc')}
          </p>
        </div>
        <div data-testid="task-routing-list" className="space-y-2.5">
          {TASK_ORDER.map((taskType) => {
            const route = state.routes[taskType];
            const provider =
              state.providers.find((p) => p.id === route.providerId) || state.providers[0];
            return (
              <div
                key={taskType}
                data-testid={`task-route-row-${taskType}`}
                className="flex flex-col gap-2.5 rounded-xl bg-[#F5F5F7]/70 px-3.5 py-2.5 dark:bg-white/[0.05] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {taskLabels[taskType].title}
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                    {taskLabels[taskType].desc}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                  <select
                    aria-label={t('settings.providerSelectAria', {
                      task: taskLabels[taskType].title,
                    })}
                    value={route.providerId}
                    onChange={(e) => void handleUpdateRoute(taskType, e.target.value)}
                    className="min-w-0 flex-1 truncate rounded-lg border border-black/[0.09] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] sm:w-[164px] sm:flex-none"
                  >
                    {state.providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getLocalizedProviderName(locale, p.id, p.name)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t('settings.modelSelectAria', {
                      task: taskLabels[taskType].title,
                    })}
                    value={route.modelId}
                    onChange={(e) =>
                      void handleUpdateRoute(taskType, route.providerId, e.target.value)
                    }
                    className="min-w-0 flex-1 truncate rounded-lg border border-black/[0.09] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] sm:w-[212px] sm:flex-none"
                  >
                    {provider.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>

        <div
          data-testid="provider-priority-section"
          className="border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h4 className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('settings.priorityTitle')}
              </h4>
              <p className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('settings.priorityDesc')}
              </p>
            </div>
            {orderedActiveProviders.length > 0 && (
              <button
                type="button"
                data-testid="apply-top-priority-btn"
                onClick={() => void handleApplyTopPriorityToAllTasks()}
                className="shrink-0 rounded-lg border border-black/[0.09] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#1D1D1F] transition hover:bg-[#F5F5F7] dark:border-white/[0.12] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
              >
                {t('settings.priorityApplyTop')}
              </button>
            )}
          </div>

          {orderedActiveProviders.length === 0 ? (
            <div
              data-testid="provider-priority-empty"
              className="mt-2.5 rounded-xl bg-[#F5F5F7]/70 px-3.5 py-2.5 text-[12.5px] text-[#6E6E73] dark:bg-white/[0.05] dark:text-[#A1A1AA]"
            >
              {t('settings.priorityEmpty')}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2">
              <div data-testid="provider-priority-list" className="space-y-1.5">
                {orderedActiveProviders.map((provider, index) => {
                  const providerLabel = getLocalizedProviderName(
                    locale,
                    provider.id,
                    provider.name
                  );
                  const isFirst = index === 0;
                  const isLast = index === orderedActiveProviders.length - 1;
                  const statusLabel =
                    provider.connectionStatus === 'ok'
                      ? t('settings.priorityStatusOk')
                      : provider.connectionStatus === 'error'
                        ? t('settings.priorityStatusError')
                        : t('settings.priorityStatusConfigured');
                  const dotClass =
                    provider.connectionStatus === 'ok'
                      ? 'bg-[#10B981]'
                      : provider.connectionStatus === 'error'
                        ? 'bg-[#EF4444]'
                        : 'bg-[#0071E3]';
                  return (
                    <div
                      key={provider.id}
                      data-testid={`provider-priority-item-${provider.id}`}
                      draggable={orderedActiveProviders.length > 1}
                      onDragStart={() => setDraggingPriorityId(provider.id)}
                      onDragOver={(e) => {
                        if (draggingPriorityId && draggingPriorityId !== provider.id) {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingPriorityId && draggingPriorityId !== provider.id) {
                          void handleReorderPriority(draggingPriorityId, provider.id);
                        }
                        setDraggingPriorityId(null);
                      }}
                      onDragEnd={() => setDraggingPriorityId(null)}
                      className={`flex items-center justify-between gap-2.5 rounded-xl bg-[#F5F5F7]/70 px-3 py-2 transition dark:bg-white/[0.05] ${
                        draggingPriorityId === provider.id
                          ? 'opacity-60 ring-1 ring-[#0071E3]'
                          : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {orderedActiveProviders.length > 1 && (
                          <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-[#8E8E93]" />
                        )}
                        <span className="inline-flex h-5 min-w-[26px] shrink-0 items-center justify-center rounded-md bg-black/[0.06] px-1.5 font-mono text-[11px] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]">
                          #{index + 1}
                        </span>
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                          title={statusLabel}
                        />
                        <span className="truncate text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {providerLabel}
                        </span>
                        {provider.models[0] && (
                          <span className="hidden truncate rounded-md bg-white/80 px-1.5 py-0.5 font-mono text-[11px] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA] sm:inline-block">
                            {provider.models[0]}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-1 text-[11.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                          {statusLabel}
                        </span>
                        <button
                          type="button"
                          data-testid={`priority-up-${provider.id}`}
                          aria-label={t('settings.priorityMoveUpAria', { name: providerLabel })}
                          disabled={isFirst}
                          onClick={() => void handleMovePriority(provider.id, 'up')}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-black/[0.08] bg-white text-[#1D1D1F] transition hover:bg-[#F5F5F7] disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/[0.1] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`priority-down-${provider.id}`}
                          aria-label={t('settings.priorityMoveDownAria', { name: providerLabel })}
                          disabled={isLast}
                          onClick={() => void handleMovePriority(provider.id, 'down')}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-black/[0.08] bg-white text-[#1D1D1F] transition hover:bg-[#F5F5F7] disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/[0.1] dark:bg-[#26262B] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {orderedActiveProviders.length === 1 && (
                <p className="text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
                  {t('settings.prioritySingleHint')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Work Context (Role Profile) */}
      <div
        data-testid="settings-work-context-card"
        className="apple-card space-y-3.5 rounded-2xl bg-white p-5 dark:bg-[#1C1C1E]"
      >
        <div>
          <h3
            data-testid="settings-section-heading"
            className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {t('settings.profileGlossaryTitle')}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('settings.profileGlossaryDesc')}
          </p>
        </div>

        <div>
          <label
            htmlFor="settings-role-profile"
            className="mb-1 block text-[12.5px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]"
          >
            {t('settings.roleProfileLabel')}
          </label>
          <div className="rounded-xl border border-black/[0.09] bg-[#F5F5F7]/50 px-3 py-2 transition focus-within:border-[#0071E3] focus-within:bg-white dark:border-white/[0.12] dark:bg-white/[0.05] dark:focus-within:border-[#0A84FF] dark:focus-within:bg-[#26262B]">
            <textarea
              id="settings-role-profile"
              rows={2}
              value={state.settings.roleProfile}
              onChange={(e) => {
                if (clearedRoleProfile) setClearedRoleProfile(null);
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, roleProfile: e.target.value },
                });
              }}
              className="w-full resize-none bg-transparent text-[13px] leading-[1.58] text-[#1D1D1F] focus:outline-none dark:text-[#F5F5F7]"
            />
            {(state.settings.roleProfile.length > 0 || clearedRoleProfile) && (
              <div className="mt-1 flex items-center justify-end gap-2">
                {state.settings.roleProfile.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const snapshot = state.settings.roleProfile;
                      setClearedRoleProfile(snapshot);
                      void onChangeState({
                        ...state,
                        settings: { ...state.settings, roleProfile: '' },
                      });
                      if (roleUndoTimerRef.current !== null) {
                        window.clearTimeout(roleUndoTimerRef.current);
                      }
                      roleUndoTimerRef.current = window.setTimeout(() => {
                        setClearedRoleProfile(null);
                        roleUndoTimerRef.current = null;
                      }, 4500);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{t('panel.clear')}</span>
                  </button>
                ) : (
                  clearedRoleProfile && (
                    <div className="inline-flex items-center gap-2 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
                      <span>{t('panel.cleared')}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const restore = clearedRoleProfile;
                          setClearedRoleProfile(null);
                          if (roleUndoTimerRef.current !== null) {
                            window.clearTimeout(roleUndoTimerRef.current);
                            roleUndoTimerRef.current = null;
                          }
                          void onChangeState({
                            ...state,
                            settings: { ...state.settings, roleProfile: restore },
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.08] dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/15"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{t('panel.undo')}</span>
                      </button>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>

        <p
          data-testid="settings-corpus-privacy-note"
          className="flex items-center gap-1.5 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]"
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>{t('settings.corpusPrivacyNote')}</span>
        </p>
      </div>

      {/* Version & Auto-Update */}
      <div
        data-testid="settings-update-card"
        className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1C1C1E]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#6E6E73] dark:text-[#A1A1AA]" />
              <h3
                data-testid="settings-section-heading"
                className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                {t('settings.versionTitle')}
              </h3>
              <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 font-mono text-[12px] font-medium text-[#52525B] dark:bg-white/[0.1] dark:text-[#D4D4D8]">
                v{appVersion || updateInfo?.currentVersion || '—'}
              </span>
              {updateInfo?.hasUpdate && (
                <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 text-[11.5px] font-medium text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#3898FF]">
                  {t('settings.newVersionBadge', { version: updateInfo.latestVersion })}
                </span>
              )}
            </div>
            <p
              data-testid="settings-update-status"
              className={`mt-1 text-[12.5px] ${
                updateInfo?.error
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-[#6E6E73] dark:text-[#A1A1AA]'
              }`}
            >
              {updateInfo?.error
                ? updateInfo.error
                : updateInfo?.hasUpdate
                ? updateInfo.downloadUrl
                  ? t('settings.updateReady', { version: updateInfo.latestVersion })
                  : t('settings.updateBuilding', { version: updateInfo.latestVersion })
                : updateInfo
                ? t('settings.upToDate')
                : t('settings.autoCheckDesc')}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {updateInfo?.releaseUrl && (
              <button
                type="button"
                onClick={() => void honeBridge.openExternal(updateInfo.releaseUrl)}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.045] px-3.5 py-1.5 text-[12.5px] font-medium text-[#52525B] transition hover:bg-black/[0.08] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14] dark:hover:text-[#F5F5F7]"
              >
                <span>{t('settings.changelog')}</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              data-testid="settings-check-update-btn"
              disabled={checkingUpdate}
              onClick={() => void onCheckUpdates?.()}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] ring-1 ring-black/[0.09] transition hover:bg-black/[0.03] disabled:opacity-50 dark:bg-[#26262B] dark:text-[#F5F5F7] dark:ring-white/[0.12] dark:hover:bg-[#323238]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              <span>{checkingUpdate ? t('settings.checking') : t('settings.checkUpdates')}</span>
            </button>

            {updateInfo?.hasUpdate && (
              <button
                type="button"
                data-testid="settings-install-update-btn"
                disabled={
                  updateProgress?.stage === 'downloading' ||
                  updateProgress?.stage === 'installing' ||
                  updateProgress?.stage === 'restarting'
                }
                onClick={() => void onInstallUpdate?.()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12.5px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-70"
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
                    ? t('settings.downloading', { percent: updateProgress.percent ?? 0 })
                    : updateProgress?.stage === 'installing' ||
                      updateProgress?.stage === 'restarting'
                    ? t('settings.installing')
                    : updateInfo.downloadUrl
                    ? t('settings.installNow')
                    : t('settings.openReleasePage')}
                </span>
              </button>
            )}
          </div>
        </div>

        {updateProgress && updateProgress.stage !== 'idle' && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-[12.5px] ${
              updateProgress.stage === 'error'
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                : 'bg-[#0071E3]/[0.06] text-[#1D1D1F] dark:bg-[#0A84FF]/15 dark:text-[#F5F5F7]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span>{updateProgress.message}</span>
              {typeof updateProgress.percent === 'number' &&
                updateProgress.stage === 'downloading' && (
                  <span className="font-mono text-[12px] text-[#0071E3] dark:text-[#3898FF]">
                    {updateProgress.percent}%
                  </span>
                )}
            </div>
            {typeof updateProgress.percent === 'number' &&
              updateProgress.stage === 'downloading' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
                  <div
                    className="h-full rounded-full bg-[#0071E3] transition-all duration-200"
                    style={{ width: `${updateProgress.percent}%` }}
                  />
                </div>
              )}
          </div>
        )}
      </div>

      {savedNotice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
          <div
            key={savedNotice.id}
            role="status"
            aria-live="polite"
            className={`settings-toast-in inline-flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium shadow-[0_12px_32px_rgba(0,0,0,0.18)] backdrop-blur-xl ${
              savedNotice.tone === 'warning'
                ? 'bg-amber-600/95 text-white ring-1 ring-amber-400/40'
                : 'bg-[#18181B]/92 text-white ring-1 ring-white/15 dark:bg-[#2C2C32]/95 dark:ring-white/20'
            }`}
          >
            {savedNotice.tone === 'warning' ? (
              <Info className="h-3.5 w-3.5 shrink-0 text-amber-100" />
            ) : (
              <span className="save-check-pop flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                <Check className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            )}
            <span className="truncate">{savedNotice.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
