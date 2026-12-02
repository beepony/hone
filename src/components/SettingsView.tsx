import {
  ArrowDownToLine,
  Check,
  ExternalLink,
  Info,
  KeyRound,
  Keyboard,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, DOMESTIC_PROVIDER_IDS, isMacPlatform } from '../constants/presets';
import { honeBridge } from '../services/bridge';
import type {
  PersistedState,
  ProtocolType,
  ProviderConfig,
  TaskType,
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

const TASK_LABELS: Record<TaskType, { title: string; desc: string }> = {
  polish_fast: { title: '实时润色', desc: '优先低延迟模型（如 DeepSeek Chat / Claude Sonnet）' },
  polish_explain: { title: '详细纠错解析', desc: '拆解语法、用词、句式与语气原因' },
  summarize_translate: { title: '长邮件总结与翻译', desc: '优先长上下文与中文表达好的模型（如 Kimi / Gemini / DeepSeek）' },
  weekly_review: { title: '周期复盘报告', desc: '可选强推理模型（如 Claude Opus / DeepSeek Reasoner）' },
};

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

  const [newTerm, setNewTerm] = useState('');
  const [newTermNote, setNewTermNote] = useState('');
  const [clearedRoleProfile, setClearedRoleProfile] = useState<string | null>(null);
  const roleUndoTimerRef = useRef<number | null>(null);

  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<ProtocolType>('openai_compatible');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customModels, setCustomModels] = useState('');

  const activeProvider =
    state.providers.find((p) => p.id === selectedProviderId) || state.providers[0];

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
          ? `${activeProvider.name} 已保存，已自动关闭体验模式并启用真实模型`
          : `${activeProvider.name} 配置已安全保存`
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
      setModelsDraft(res.models.join(', '));
      setTestStatus({ ok: true, message: `${res.message}，点击「保存配置」即可生效` });
      await onChangeState({
        ...state,
        providers: state.providers.map((p) =>
          p.id === activeProvider.id
            ? { ...p, connectionStatus: 'ok', lastTestError: undefined }
            : p
        ),
      });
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
      flashSaved('请先填写提供商名称和 Base URL', 'warning');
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
        note: '自定义接入模型提供商',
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
      flashSaved(`已新增并保存 ${created.name}`);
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
    flashSaved('场景路由已更新');
  };

  const handleAddGlossary = async () => {
    if (!newTerm.trim()) return;
    const next = [
      ...state.glossary,
      {
        id: `g-${Date.now()}`,
        term: newTerm.trim(),
        note: newTermNote.trim() || '保持原词',
        enabled: true,
      },
    ];
    await onChangeState({ ...state, glossary: next });
    setNewTerm('');
    setNewTermNote('');
  };

  const handleDeleteGlossary = async (id: string) => {
    await onChangeState({
      ...state,
      glossary: state.glossary.filter((g) => g.id !== id),
    });
  };

  const activeSwitchClass = isMacPlatform() ? 'bg-[#34C759]' : 'bg-[#0071E3]';

  return (
    <div className="space-y-5 pb-8">
      <p className="text-[12.5px] text-[#6E6E73]">
        API Key 仅保存在本机受限目录（仅当前用户可读），所有语料仅保存在本机
      </p>

      {/* Demo Mode & Privacy Toggles */}
      {/* macOS System Settings Style: Shortcuts & General */}
      <div className="apple-card overflow-hidden rounded-2xl bg-white">
        <div className="border-b border-black/[0.055] px-5 py-3">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-[#86868B] uppercase">
            <Keyboard className="h-3.5 w-3.5" />
            <span>全局快捷键与常规偏好</span>
          </div>
        </div>

        <div className="divide-y divide-black/[0.055] px-5">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="text-[13.5px] font-medium text-[#1D1D1F]">划词润色快捷键</div>
              <div className="text-[12px] text-[#86868B]">
                在任意软件选中文字后按下，呼出润色悬浮窗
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
                flashSaved('润色快捷键已更新并生效');
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="text-[13.5px] font-medium text-[#1D1D1F]">长邮件总结与翻译快捷键</div>
              <div className="text-[12px] text-[#86868B]">
                选中长邮件或文档后按下，直达总结与翻译模式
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
                flashSaved('总结翻译快捷键已更新并生效');
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="text-[13.5px] font-medium text-[#1D1D1F]">体验模式（内置示例）</div>
              <div className="text-[12px] text-[#86868B]">
                关闭后将使用下方配置的真实大模型 API
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.settings.demoMode}
              aria-label="体验模式（内置示例）"
              onClick={() =>
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, demoMode: !state.settings.demoMode },
                })
              }
              className={`apple-switch ${
                state.settings.demoMode ? activeSwitchClass : 'bg-black/[0.14]'
              }`}
            >
              <span
                className={`apple-switch-thumb ${
                  state.settings.demoMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#1D1D1F]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#86868B]" />
                <span>发送前自动脱敏（默认关闭）</span>
              </div>
              <div className="text-[12px] text-[#86868B]">
                开启后会自动掩码邮箱、IP 与 Token；日常需分享邮箱/IP 时建议保持关闭
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.settings.enablePrivacyMasking}
              aria-label="发送前自动脱敏"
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
                state.settings.enablePrivacyMasking ? activeSwitchClass : 'bg-black/[0.14]'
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
      <div className="apple-card rounded-2xl bg-white p-5">
        <div className="mb-3">
          <h3 className="text-[15px] font-semibold text-[#1D1D1F]">模型提供商管理</h3>
          <p className="mt-0.5 text-[12px] text-[#6E6E73]">
            内置 12 家常用模型服务（含硅基流动 / 火山引擎 / 阿里云百炼 / 智谱 BigModel 等国内免代理高速节点），支持无限扩展
          </p>
        </div>

        {addingCustom && (
          <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[#0071E3]/25 bg-[#0071E3]/[0.03] p-3.5 md:grid-cols-2">
            <div className="relative">
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="厂商名称（如：公司内部网关 / OpenRouter）"
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
              />
              <ClearInputButton visible={Boolean(customName)} onClick={() => setCustomName('')} />
            </div>
            <select
              value={customProtocol}
              onChange={(e) => setCustomProtocol(e.target.value as ProtocolType)}
              className="rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
            >
              <option value="openai_compatible">OpenAI 兼容协议</option>
              <option value="anthropic">Anthropic 原生协议</option>
              <option value="gemini">Google Gemini 原生协议</option>
              <option value="github_copilot">GitHub Copilot 桥接</option>
            </select>
            <div className="relative">
              <input
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="Base URL（如 https://api.example.com/v1）"
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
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
                placeholder="模型列表（逗号分隔，如 qwen-max, deepseek-v3）"
                className="w-full rounded-lg border border-black/[0.1] bg-white py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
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
                className="rounded-full px-3 py-1 text-[12px] text-[#6E6E73] hover:bg-black/[0.05]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingCustom}
                onClick={() => void handleAddCustomProvider()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1 text-[12px] font-medium text-white transition-all duration-150 hover:bg-[#0077ED] active:scale-[0.96] disabled:opacity-75"
              >
                {savingCustom && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{savingCustom ? '保存中…' : '保存提供商'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
          {/* Provider List — Fixed-height scrollable master column matched to editor card */}
          <div
            data-testid="provider-list-column"
            className="flex flex-col rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-2 md:h-[388px]"
          >
            <div
              data-testid="provider-region-filter"
              className="mb-2 grid shrink-0 grid-cols-3 gap-0.5 rounded-lg bg-black/[0.05] p-0.5"
            >
              {(
                [
                  { key: 'all', label: '全部' },
                  { key: 'domestic', label: '国内直连' },
                  { key: 'global', label: '国际/本地' },
                ] as const
              ).map((tab) => {
                const isSelected = providerRegionFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setProviderRegionFilter(tab.key)}
                    className={`rounded-md px-1.5 py-1 text-[11px] font-medium whitespace-nowrap transition ${
                      isSelected
                        ? 'bg-white text-[#1D1D1F] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
                    className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[12.5px] transition ${
                      active
                        ? 'bg-[#0071E3]/10 font-medium text-[#0071E3]'
                        : 'text-[#1D1D1F] hover:bg-black/[0.04]'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {p.connectionStatus === 'error' ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
                        title={p.lastTestError ? `无法连通：${p.lastTestError}` : '无法连通'}
                      />
                    ) : p.connectionStatus === 'ok' ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                        title="连通正常"
                      />
                    ) : p.hasApiKey ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
                        title="已配置密钥，尚未测试连通性"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 shrink-0 border-t border-black/[0.06] pt-2">
              <button
                type="button"
                onClick={() => setAddingCustom((v) => !v)}
                className={`flex w-full items-center justify-center gap-1 rounded-lg border border-dashed px-3 py-1.5 text-[12px] font-medium transition ${
                  addingCustom
                    ? 'border-[#0071E3]/50 bg-[#0071E3]/[0.06] text-[#0071E3]'
                    : 'border-black/[0.13] bg-white/70 text-[#6E6E73] hover:border-[#0071E3]/45 hover:bg-[#0071E3]/[0.04] hover:text-[#0071E3]'
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">新增自定义模型</span>
              </button>
            </div>
          </div>

          {/* Active Provider Editor */}
          {activeProvider && (
            <div
              data-testid="provider-editor-card"
              className="flex flex-col justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/65 p-4 md:col-span-2 md:min-h-[388px]"
            >
              <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-semibold text-[#1D1D1F]">
                    {activeProvider.name}
                  </div>
                  <div className="mt-0.5 text-[12px] leading-[1.45] text-[#6E6E73]">
                    {activeProvider.note}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73]">
                  {activeProvider.protocol}
                </span>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#6E6E73]">
                    Base URL
                  </label>
                  <div className="relative">
                    <input
                      value={activeProvider.baseUrl}
                      onChange={(e) => {
                        const next = state.providers.map((p) =>
                          p.id === activeProvider.id ? { ...p, baseUrl: e.target.value } : p
                        );
                        void onChangeState({ ...state, providers: next });
                      }}
                      className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 font-mono text-[12px] focus:border-[#0071E3] focus:outline-none"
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
                  <label className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[#6E6E73]">
                    <KeyRound className="h-3 w-3" />
                    <span>
                      API Key / Token {activeProvider.hasApiKey ? '（已加密保存，仅支持只写更换）' : ''}
                    </span>
                  </label>
                  {activeProvider.hasApiKey && !isEditingKey ? (
                    <div className="flex items-center gap-1.5 rounded-lg border border-black/[0.09] bg-white px-3 py-1.5">
                      <span className="min-w-0 flex-1 truncate font-mono text-[12px] tracking-wider text-[#6E6E73]">
                        {activeProvider.apiKeyHint || '••••••••••••••••••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingKey(true);
                          setApiKeyDraft('');
                        }}
                        className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.07]"
                      >
                        更换
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type="password"
                          value={apiKeyDraft}
                          onChange={(e) => setApiKeyDraft(e.target.value)}
                          placeholder={
                            activeProvider.id === 'ollama'
                              ? '本地 Ollama 无需填写 Key'
                              : activeProvider.hasApiKey
                              ? '输入新的 API Key（保存后替换原密钥）'
                              : '输入 API Key（仅保存在本机，只写不回显）'
                          }
                          className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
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
                          className="shrink-0 rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#6E6E73] transition hover:bg-black/[0.05]"
                        >
                          取消
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-[11.5px] font-medium text-[#6E6E73]">
                      可用模型列表（逗号分隔，可手动编辑或自动拉取）
                    </label>
                    <button
                      type="button"
                      disabled={fetchingModels}
                      onClick={() => void handleFetchModels()}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#0071E3] ring-1 ring-black/[0.08] transition hover:bg-[#0071E3]/[0.06] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${fetchingModels ? 'animate-spin' : ''}`} />
                      <span>{fetchingModels ? '拉取中...' : '拉取最新模型'}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      value={modelsDraft}
                      onChange={(e) => setModelsDraft(e.target.value)}
                      placeholder="例如：deepseek-v4-flash, deepseek-v4-pro"
                      className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pr-7 pl-3 font-mono text-[12px] focus:border-[#0071E3] focus:outline-none"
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
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] ring-1 ring-black/[0.08] transition hover:bg-black/[0.03]"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3]" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-[#0071E3]" />
                  )}
                  <span>测试连通性</span>
                </button>

                <button
                  type="button"
                  disabled={savingProvider}
                  onClick={() => void handleSaveProvider()}
                  className={`inline-flex min-w-[88px] items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium text-white transition-all duration-200 active:scale-[0.95] disabled:cursor-wait ${
                    justSavedProvider
                      ? 'bg-emerald-600 shadow-[0_2px_10px_rgba(16,185,129,0.3)] hover:bg-emerald-600'
                      : 'bg-[#0071E3] shadow-[0_1px_2px_rgba(0,113,227,0.25)] hover:bg-[#0077ED]'
                  }`}
                >
                  {savingProvider ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>保存中…</span>
                    </>
                  ) : justSavedProvider ? (
                    <>
                      <Check className="save-check-pop h-3.5 w-3.5" />
                      <span>已保存</span>
                    </>
                  ) : (
                    <span>保存配置</span>
                  )}
                </button>
              </div>

              {testStatus && (
                <p
                  className={`rounded-lg px-3 py-2 text-[12px] ${
                    testStatus.ok
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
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
      <div className="apple-card space-y-3 rounded-2xl bg-white p-5">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1D1D1F]">分场景模型路由</h3>
          <p className="mt-0.5 text-[12px] text-[#6E6E73]">
            当首选模型不可用或被拦截时，将自动降级切换到其他已配置且可用的模型。
          </p>
        </div>
        <div data-testid="task-routing-list" className="space-y-2.5">
          {(Object.keys(TASK_LABELS) as TaskType[]).map((taskType) => {
            const route = state.routes[taskType];
            const provider =
              state.providers.find((p) => p.id === route.providerId) || state.providers[0];
            return (
              <div
                key={taskType}
                data-testid={`task-route-row-${taskType}`}
                className="flex flex-col gap-2.5 rounded-xl bg-[#F5F5F7]/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-[#1D1D1F]">
                    {TASK_LABELS[taskType].title}
                  </div>
                  <div className="text-[11.5px] text-[#6E6E73]">{TASK_LABELS[taskType].desc}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <select
                    aria-label={`${TASK_LABELS[taskType].title}提供商`}
                    value={route.providerId}
                    onChange={(e) => void handleUpdateRoute(taskType, e.target.value)}
                    className="w-[164px] truncate rounded-lg border border-black/[0.09] bg-white px-2.5 py-1.5 text-[12px] focus:border-[#0071E3] focus:outline-none"
                  >
                    {state.providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`${TASK_LABELS[taskType].title}模型`}
                    value={route.modelId}
                    onChange={(e) =>
                      void handleUpdateRoute(taskType, route.providerId, e.target.value)
                    }
                    className="w-[208px] truncate rounded-lg border border-black/[0.09] bg-white px-2.5 py-1.5 font-mono text-[12px] focus:border-[#0071E3] focus:outline-none"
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
      </div>

      {/* Role Profile & Glossary */}
      <div className="apple-card space-y-4 rounded-2xl bg-white p-5">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1D1D1F]">职业语境与 IT/运维术语保护表</h3>
          <p className="text-[12px] text-[#6E6E73]">
            润色、总结与翻译时将自动结合你的工作背景并保护以下专业术语不被误译
          </p>
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium text-[#6E6E73]">个人工作背景</label>
          <div className="rounded-xl border border-black/[0.09] bg-[#F5F5F7]/50 px-3 py-2 transition focus-within:border-[#0071E3] focus-within:bg-white">
            <textarea
              rows={2}
              value={state.settings.roleProfile}
              onChange={(e) => {
                if (clearedRoleProfile) setClearedRoleProfile(null);
                void onChangeState({
                  ...state,
                  settings: { ...state.settings, roleProfile: e.target.value },
                });
              }}
              className="w-full resize-none bg-transparent text-[12.5px] leading-[1.55] focus:outline-none"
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
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[#71717A] transition hover:bg-black/[0.05] hover:text-[#18181B]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>清空</span>
                  </button>
                ) : (
                  clearedRoleProfile && (
                    <div className="inline-flex items-center gap-2 text-[11px] text-[#86868B]">
                      <span>已清空</span>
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
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.08]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>撤销</span>
                      </button>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {state.glossary.map((g) => (
              <span
                key={g.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.07] bg-[#F5F5F7] px-3 py-1 text-[12px] text-[#1D1D1F]"
              >
                <span className="font-medium">{g.term}</span>
                {g.note && <span className="text-[11px] text-[#86868B]">· {g.note}</span>}
                <button
                  type="button"
                  onClick={() => void handleDeleteGlossary(g.id)}
                  className="text-[#86868B] hover:text-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <div className="relative">
              <input
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="新增术语（如 K8s / ServiceNow）"
                className="rounded-lg border border-black/[0.09] py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
              />
              <ClearInputButton visible={Boolean(newTerm)} onClick={() => setNewTerm('')} />
            </div>
            <div className="relative">
              <input
                value={newTermNote}
                onChange={(e) => setNewTermNote(e.target.value)}
                placeholder="备注（可选）"
                className="rounded-lg border border-black/[0.09] py-1.5 pr-7 pl-3 text-[12.5px] focus:border-[#0071E3] focus:outline-none"
              />
              <ClearInputButton visible={Boolean(newTermNote)} onClick={() => setNewTermNote('')} />
            </div>
            <button
              type="button"
              onClick={() => void handleAddGlossary()}
              className="rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-black"
            >
              添加术语
            </button>
          </div>
        </div>
      </div>

      {/* Version & Auto-Update */}
      <div data-testid="settings-update-card" className="apple-card space-y-3 rounded-2xl bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#6E6E73]" />
              <h3 className="text-[15px] font-semibold text-[#1D1D1F]">版本与更新</h3>
              <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[#52525B]">
                v{appVersion || updateInfo?.currentVersion || '—'}
              </span>
              {updateInfo?.hasUpdate && (
                <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0071E3]">
                  发现新版本 v{updateInfo.latestVersion}
                </span>
              )}
            </div>
            <p
              data-testid="settings-update-status"
              className={`mt-1 text-[12px] ${
                updateInfo?.error ? 'text-rose-600' : 'text-[#6E6E73]'
              }`}
            >
              {updateInfo?.error
                ? updateInfo.error
                : updateInfo?.hasUpdate
                ? updateInfo.downloadUrl
                  ? `最新版本 v${updateInfo.latestVersion} 已发布，点击即可一键下载并安装`
                  : `最新版本 v${updateInfo.latestVersion} 已发布，当前平台安装包正在发布中，可前往发布页查看`
                : updateInfo
                ? '当前已是最新版本'
                : '自动检查 GitHub Releases 最新版本'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {updateInfo?.releaseUrl && (
              <button
                type="button"
                onClick={() => void honeBridge.openExternal(updateInfo.releaseUrl)}
                className="inline-flex items-center gap-1 rounded-full bg-black/[0.045] px-3 py-1.5 text-[12px] font-medium text-[#52525B] transition hover:bg-black/[0.08] hover:text-[#1D1D1F]"
              >
                <span>更新日志</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              data-testid="settings-check-update-btn"
              disabled={checkingUpdate}
              onClick={() => void onCheckUpdates?.()}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] ring-1 ring-black/[0.09] transition hover:bg-black/[0.03] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              <span>{checkingUpdate ? '检查中…' : '检查更新'}</span>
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
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-70"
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
                    ? `下载中 ${updateProgress.percent ?? 0}%`
                    : updateProgress?.stage === 'installing' ||
                      updateProgress?.stage === 'restarting'
                    ? '正在安装…'
                    : updateInfo.downloadUrl
                    ? '一键下载安装'
                    : '前往发布页'}
                </span>
              </button>
            )}
          </div>
        </div>

        {updateProgress && updateProgress.stage !== 'idle' && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-[12px] ${
              updateProgress.stage === 'error'
                ? 'bg-rose-50 text-rose-700'
                : 'bg-[#0071E3]/[0.06] text-[#1D1D1F]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span>{updateProgress.message}</span>
              {typeof updateProgress.percent === 'number' &&
                updateProgress.stage === 'downloading' && (
                  <span className="font-mono text-[11.5px] text-[#0071E3]">
                    {updateProgress.percent}%
                  </span>
                )}
            </div>
            {typeof updateProgress.percent === 'number' &&
              updateProgress.stage === 'downloading' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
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
            className={`settings-toast-in inline-flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium shadow-[0_12px_32px_rgba(0,0,0,0.18)] backdrop-blur-xl ${
              savedNotice.tone === 'warning'
                ? 'bg-amber-600/95 text-white ring-1 ring-amber-400/40'
                : 'bg-[#18181B]/92 text-white ring-1 ring-white/15'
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
