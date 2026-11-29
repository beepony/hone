import type { HoneDesktopApi } from '../../electron/preload';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
} from '../constants/presets';
import type {
  CapturePayload,
  ExplanationResult,
  PersistedState,
  PolishRecord,
  PolishResult,
  ProviderConfig,
  ReviewReport,
  SummarizeResult,
  ToneKey,
  TranslateResult,
  UpdateCheckResult,
  UpdateProgress,
} from '../types';

declare global {
  interface Window {
    honeApi?: HoneDesktopApi;
  }
}

const STORAGE_KEY = 'hone_web_state_v1';
const LEGACY_STORAGE_KEY = 'retouch_web_state_v1';

function loadWebState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const needsPrivacyDefaultMigration = !parsed.settings?.privacyMaskingDefaultMigrated;
      const mergedSettings = {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
        ...(needsPrivacyDefaultMigration
          ? { enablePrivacyMasking: false, privacyMaskingDefaultMigrated: true }
          : {}),
      };
      const loaded: PersistedState = {
        providers: parsed.providers || DEFAULT_PROVIDERS,
        routes: { ...DEFAULT_ROUTES, ...(parsed.routes || {}) },
        glossary: parsed.glossary || DEFAULT_GLOSSARY,
        records: parsed.records || SEED_RECORDS,
        reports: parsed.reports || [],
        settings: mergedSettings,
      };
      if (needsPrivacyDefaultMigration) {
        saveWebState(loaded);
      }
      return loaded;
    }
  } catch {
    // ignore
  }
  return {
    providers: DEFAULT_PROVIDERS,
    routes: DEFAULT_ROUTES,
    glossary: DEFAULT_GLOSSARY,
    records: SEED_RECORDS,
    reports: [],
    settings: DEFAULT_SETTINGS,
  };
}

function saveWebState(state: PersistedState): PersistedState {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
}

const webFallbackApi: HoneDesktopApi = {
  isDesktop: false,
  async getState() {
    return loadWebState();
  },
  async saveState(state) {
    return saveWebState(state);
  },
  async setProviderApiKey(providerId, apiKey) {
    const state = loadWebState();
    const trimmed = apiKey.trim();
    const hint = !trimmed
      ? undefined
      : trimmed.length <= 8
      ? '••••••••••••'
      : `${trimmed.slice(0, Math.min(3, trimmed.length - 4))}••••••••••••${trimmed.slice(-4)}`;
    state.providers = state.providers.map((p) =>
      p.id === providerId ? { ...p, hasApiKey: Boolean(trimmed), apiKeyHint: hint } : p
    );
    saveWebState(state);
    return { ok: true };
  },
  async testProvider() {
    await new Promise((r) => setTimeout(r, 300));
    return { ok: true, latencyMs: 280, message: '浏览器预览模式：请在桌面端中测试真实 API 连通性' };
  },
  async fetchModels(provider) {
    await new Promise((r) => setTimeout(r, 200));
    return {
      ok: true,
      models: provider.models,
      message: '浏览器预览模式：请在桌面端中实时拉取模型列表',
    };
  },
  async polish({ text, sourceApp, tone, tweakInstruction }) {
    await new Promise((r) => setTimeout(r, 320));
    const { generateDemoPolish } = await import('../../electron/llm');
    return generateDemoPolish(text, sourceApp, tweakInstruction, tone || 'natural');
  },
  async explain({ originalText, adoptedText, adoptedTone }) {
    await new Promise((r) => setTimeout(r, 260));
    const { generateDemoExplanation } = await import('../../electron/llm');
    return generateDemoExplanation(originalText, adoptedText, adoptedTone);
  },
  async summarize({ text }) {
    await new Promise((r) => setTimeout(r, 340));
    const { generateDemoSummarize } = await import('../../electron/llm');
    return generateDemoSummarize(text);
  },
  async translate({ text }) {
    await new Promise((r) => setTimeout(r, 320));
    const { generateDemoTranslate } = await import('../../electron/llm');
    return generateDemoTranslate(text);
  },
  async generateReview() {
    const state = loadWebState();
    const { runWeeklyReview } = await import('../../electron/llm');
    const report = await runWeeklyReview({
      records: state.records,
      provider: state.providers[0],
      apiKey: '',
      model: 'demo',
      temperature: 0.3,
      roleProfile: state.settings.roleProfile,
      demoMode: true,
    });
    state.reports = [report, ...state.reports];
    saveWebState(state);
    return report;
  },
  async saveRecord(record: PolishRecord) {
    const state = loadWebState();
    state.records = [record, ...state.records];
    return saveWebState(state);
  },
  async replaceText(text: string) {
    await navigator.clipboard?.writeText(text).catch(() => {});
    return { replaced: false, fallbackCopied: true };
  },
  async copyText(text: string) {
    await navigator.clipboard?.writeText(text).catch(() => {});
    return { ok: true };
  },
  async hidePopover() {},
  async resizePopover() {},
  async openDashboard() {},
  async getAppVersion() {
    return '0.1.8';
  },
  async checkForUpdates(): Promise<UpdateCheckResult> {
    return {
      currentVersion: '0.1.8',
      latestVersion: '0.1.8',
      hasUpdate: false,
      releaseUrl: 'https://github.com/beepony/hone/releases',
    };
  },
  async installUpdate() {
    return { ok: false, message: '浏览器预览模式不支持自动安装，请在桌面端更新' };
  },
  async openExternal(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  onCapturedText(_cb: (payload: CapturePayload) => void) {
    return () => {};
  },
  onNavigateTab(_cb: (tab: string) => void) {
    return () => {};
  },
  onUpdateProgress(_cb: (progress: UpdateProgress) => void) {
    return () => {};
  },
  onRecordsUpdated(_cb: () => void) {
    return () => {};
  },
};

export const honeBridge: HoneDesktopApi = window.honeApi || webFallbackApi;

export type {
  ExplanationResult,
  PersistedState,
  PolishResult,
  ProviderConfig,
  ReviewReport,
  SummarizeResult,
  ToneKey,
  TranslateResult,
};
