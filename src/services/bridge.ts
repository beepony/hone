import type { HoneDesktopApi } from '../../electron/preload';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
  mergeBuiltInProviders,
  stripLegacyDefaultGlossary,
} from '../constants/presets';
import { translate } from '../i18n';
import { upsertCorpusRecord } from '../utils/records';
import { createEmptyTombstones, normalizeTombstones } from '../utils/cloudSync';
import { hasMeaningfulPopoverSnapshot } from '../utils/popoverSnapshot';
import { SupabaseSyncService, type StoredCloudSyncData } from '../../electron/supabaseSync';
import {
  filterRecordsByReviewScope,
  mergeExpressionsFromReport,
} from '../utils/expressionBank';
import type {
  CapturePayload,
  CloudSyncStatus,
  ExplanationResult,
  PersistedState,
  PolishRecord,
  PolishResult,
  PopoverWorkspaceSnapshot,
  ProviderConfig,
  QuickReplyResult,
  ReviewReport,
  ReviewScope,
  StreamChunkEvent,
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
const CLOUD_STORAGE_KEY = 'hone-cloud-sync-v1';
const webStreamListeners = new Set<(chunk: StreamChunkEvent) => void>();
const webRecordsListeners = new Set<() => void>();
const webCloudStatusListeners = new Set<(status: CloudSyncStatus) => void>();
const webPopoverSnapshotListeners = new Set<(snapshot: PopoverWorkspaceSnapshot) => void>();
let webPopoverSnapshot: PopoverWorkspaceSnapshot | null = null;

export function resetWebPopoverSnapshot() {
  webPopoverSnapshot = null;
}

function emitWebPopoverSnapshot(snapshot: PopoverWorkspaceSnapshot) {
  for (const listener of webPopoverSnapshotListeners) {
    listener(snapshot);
  }
}

function emitWebStreamChunk(chunk: StreamChunkEvent) {
  for (const listener of webStreamListeners) {
    listener(chunk);
  }
}

function emitWebRecordsUpdated() {
  for (const listener of webRecordsListeners) {
    listener();
  }
}

function emitWebCloudStatus(status: CloudSyncStatus) {
  for (const listener of webCloudStatusListeners) {
    listener(status);
  }
}

function readWebCloudStore(): StoredCloudSyncData {
  try {
    const raw = localStorage.getItem(CLOUD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredCloudSyncData>;
      return {
        config: {
          projectUrl: parsed.config?.projectUrl || '',
          anonKey: parsed.config?.anonKey || '',
          autoSync: typeof parsed.config?.autoSync === 'boolean' ? parsed.config.autoSync : true,
        },
        session: parsed.session || null,
        lastSyncedAt: parsed.lastSyncedAt,
        lastError: parsed.lastError,
        lastSummary: parsed.lastSummary,
      };
    }
  } catch {
    // ignore
  }
  return {
    config: { projectUrl: '', anonKey: '', autoSync: true },
    session: null,
  };
}

function writeWebCloudStore(data: StoredCloudSyncData) {
  try {
    localStorage.setItem(CLOUD_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

async function simulateWebStreamText(
  fullText: string,
  emit: (partial: string) => void,
  chunkSize = 10,
  delayMs = 15
) {
  let cursor = 0;
  while (cursor < fullText.length) {
    cursor = Math.min(fullText.length, cursor + chunkSize);
    emit(fullText.slice(0, cursor));
    if (cursor < fullText.length) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

function loadWebState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const needsPrivacyDefaultMigration = !parsed.settings?.privacyMaskingDefaultMigrated;
      const needsLegacyGlossaryCleanup = !parsed.settings?.legacyDefaultGlossaryCleaned;
      const mergedSettings = {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
        ...(needsPrivacyDefaultMigration
          ? { enablePrivacyMasking: false, privacyMaskingDefaultMigrated: true }
          : {}),
        ...(needsLegacyGlossaryCleanup ? { legacyDefaultGlossaryCleaned: true } : {}),
      };
      const { providers: mergedProviders, added: addedBuiltInProviders } =
        mergeBuiltInProviders(parsed.providers);
      const migratedGlossary = needsLegacyGlossaryCleanup
        ? stripLegacyDefaultGlossary(parsed.glossary)
        : parsed.glossary || DEFAULT_GLOSSARY;
      const loaded: PersistedState = {
        providers: mergedProviders,
        routes: { ...DEFAULT_ROUTES, ...(parsed.routes || {}) },
        providerPriority: Array.isArray(parsed.providerPriority)
          ? parsed.providerPriority.filter((id): id is string => typeof id === 'string')
          : undefined,
        glossary: migratedGlossary,
        records: parsed.records || SEED_RECORDS,
        reports: parsed.reports || [],
        expressions: Array.isArray(parsed.expressions) ? parsed.expressions : [],
        syncTombstones: normalizeTombstones(parsed.syncTombstones),
        settings: mergedSettings,
      };
      if (needsPrivacyDefaultMigration || needsLegacyGlossaryCleanup || addedBuiltInProviders) {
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
    expressions: [],
    syncTombstones: createEmptyTombstones(),
    settings: DEFAULT_SETTINGS,
  };
}

function saveWebState(state: PersistedState): PersistedState {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
}

const webCloudSyncService = new SupabaseSyncService({
  store: {
    read: readWebCloudStore,
    write: writeWebCloudStore,
  },
  stateAdapter: {
    loadState: loadWebState,
    saveState: (next) => {
      saveWebState(next);
    },
    notifyRecordsUpdated: emitWebRecordsUpdated,
  },
  onStatusChange: emitWebCloudStatus,
});

const webFallbackApi: HoneDesktopApi = {
  isDesktop: false,
  async getState() {
    return loadWebState();
  },
  async saveState(state) {
    const saved = saveWebState(state);
    emitWebRecordsUpdated();
    return saved;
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
    const locale = loadWebState().settings.language;
    return { ok: true, latencyMs: 280, message: translate(locale, 'bridge.webTestProvider') };
  },
  async fetchModels(provider) {
    await new Promise((r) => setTimeout(r, 200));
    const locale = loadWebState().settings.language;
    return {
      ok: true,
      models: provider.models,
      message: translate(locale, 'bridge.webFetchModels'),
    };
  },
  async polish({ text, sourceApp, tone, tweakInstruction, requestId }) {
    const state = loadWebState();
    const { generateDemoPolish } = await import('../../electron/llm');
    const targetTone = tone || 'natural';
    const res = generateDemoPolish(
      text,
      sourceApp,
      tweakInstruction,
      targetTone,
      state.settings.language
    );
    if (requestId && res.variants[0]?.text) {
      await simulateWebStreamText(res.variants[0].text, (partial) => {
        emitWebStreamChunk({ requestId, mode: 'polish', tone: targetTone, text: partial });
      });
    } else {
      await new Promise((r) => setTimeout(r, 240));
    }
    return res;
  },
  async quickReply({ receivedMessage, replyIntent, sourceApp, tone, tweakInstruction, requestId }) {
    const state = loadWebState();
    const { generateDemoQuickReply } = await import('../../electron/llm');
    const targetTone = tone || 'natural';
    const res = generateDemoQuickReply(
      receivedMessage,
      replyIntent,
      sourceApp,
      tweakInstruction,
      targetTone,
      state.settings.language
    );
    if (requestId && res.variants[0]?.text) {
      await simulateWebStreamText(res.variants[0].text, (partial) => {
        emitWebStreamChunk({ requestId, mode: 'reply', tone: targetTone, text: partial });
      });
    } else {
      await new Promise((r) => setTimeout(r, 240));
    }
    return res;
  },
  async explain({ originalText, adoptedText, adoptedTone }) {
    const state = loadWebState();
    await new Promise((r) => setTimeout(r, 260));
    const { generateDemoExplanation } = await import('../../electron/llm');
    return generateDemoExplanation(
      originalText,
      adoptedText,
      adoptedTone,
      state.settings.language
    );
  },
  async summarize({ text, requestId }) {
    const state = loadWebState();
    const { generateDemoSummarize } = await import('../../electron/llm');
    const res = generateDemoSummarize(text, state.settings.language);
    if (requestId) {
      await simulateWebStreamText(res.tldr, (partialTldr) => {
        emitWebStreamChunk({
          requestId,
          mode: 'summarize',
          tldr: partialTldr,
          keyPoints: [],
          actionItems: [],
        });
      });
      emitWebStreamChunk({
        requestId,
        mode: 'summarize',
        tldr: res.tldr,
        keyPoints: res.keyPoints,
        actionItems: res.actionItems,
      });
    } else {
      await new Promise((r) => setTimeout(r, 260));
    }
    return res;
  },
  async translate({ text, requestId }) {
    const state = loadWebState();
    const { generateDemoTranslate } = await import('../../electron/llm');
    const res = generateDemoTranslate(text, state.settings.language);
    if (requestId) {
      await simulateWebStreamText(
        res.translatedText,
        (partialText) => {
          emitWebStreamChunk({
            requestId,
            mode: 'translate',
            detectedDirection: res.detectedDirection,
            translatedText: partialText,
          });
        },
        18,
        14
      );
    } else {
      await new Promise((r) => setTimeout(r, 240));
    }
    return res;
  },
  async generateReview(options?: { scope?: ReviewScope }) {
    const state = loadWebState();
    const { runWeeklyReview } = await import('../../electron/llm');
    const scope: ReviewScope = options?.scope || 'all';
    const scopedRecords = filterRecordsByReviewScope(state.records, scope, state.reports);
    const report = await runWeeklyReview({
      records: scopedRecords,
      provider: state.providers[0],
      apiKey: '',
      model: 'demo',
      temperature: 0.3,
      roleProfile: state.settings.roleProfile,
      demoMode: true,
      locale: state.settings.language,
      scope,
    });
    state.reports = [report, ...state.reports];
    state.expressions = mergeExpressionsFromReport(state.expressions || [], report).expressions;
    saveWebState(state);
    emitWebRecordsUpdated();
    return report;
  },
  async saveRecord(record: PolishRecord) {
    const state = loadWebState();
    state.records = upsertCorpusRecord(state.records, record);
    const saved = saveWebState(state);
    emitWebRecordsUpdated();
    return saved;
  },
  async replaceText(text: string) {
    await navigator.clipboard?.writeText(text).catch(() => {});
    return { replaced: false, fallbackCopied: true };
  },
  async copyText(text: string) {
    await navigator.clipboard?.writeText(text).catch(() => {});
    return { ok: true };
  },
  async readClipboard() {
    return (await navigator.clipboard?.readText().catch(() => '')) || '';
  },
  async openAccessibilitySettings() {
    return { ok: false };
  },
  async hidePopover() {},
  async resizePopover() {},
  async syncPopoverSnapshot(snapshot: PopoverWorkspaceSnapshot) {
    if (!hasMeaningfulPopoverSnapshot(snapshot)) return;
    webPopoverSnapshot = snapshot;
    emitWebPopoverSnapshot(snapshot);
  },
  async getPopoverSnapshot() {
    return webPopoverSnapshot;
  },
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
    const locale = loadWebState().settings.language;
    return { ok: false, message: translate(locale, 'bridge.webInstallUpdate') };
  },
  async openExternal(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  async cloudGetStatus() {
    return webCloudSyncService.getStatus();
  },
  async cloudConfigure(payload) {
    return webCloudSyncService.configure(payload);
  },
  async cloudTestConnection(payload) {
    return webCloudSyncService.testConnection(payload);
  },
  async cloudSignUp(payload) {
    return webCloudSyncService.signUp(payload);
  },
  async cloudSignIn(payload) {
    return webCloudSyncService.signInWithPassword(payload);
  },
  async cloudSendOtp(payload) {
    return webCloudSyncService.sendOtp(payload);
  },
  async cloudVerifyOtp(payload) {
    return webCloudSyncService.verifyOtp(payload);
  },
  async cloudSignOut() {
    return webCloudSyncService.signOut();
  },
  async cloudSetAutoSync(enabled) {
    return webCloudSyncService.setAutoSync(enabled);
  },
  async cloudSyncNow() {
    return webCloudSyncService.syncNow();
  },
  onCapturedText(_cb: (payload: CapturePayload) => void) {
    return () => {};
  },
  onPopoverSnapshot(cb: (snapshot: PopoverWorkspaceSnapshot) => void) {
    webPopoverSnapshotListeners.add(cb);
    return () => {
      webPopoverSnapshotListeners.delete(cb);
    };
  },
  onNavigateTab(_cb: (tab: string) => void) {
    return () => {};
  },
  onUpdateProgress(_cb: (progress: UpdateProgress) => void) {
    return () => {};
  },
  onRecordsUpdated(cb: () => void) {
    webRecordsListeners.add(cb);
    return () => {
      webRecordsListeners.delete(cb);
    };
  },
  onStreamChunk(cb: (chunk: StreamChunkEvent) => void) {
    webStreamListeners.add(cb);
    return () => {
      webStreamListeners.delete(cb);
    };
  },
  onCloudStatus(cb: (status: CloudSyncStatus) => void) {
    webCloudStatusListeners.add(cb);
    return () => {
      webCloudStatusListeners.delete(cb);
    };
  },
};

export const honeBridge: HoneDesktopApi = window.honeApi || webFallbackApi;

export type {
  ExplanationResult,
  PersistedState,
  PolishResult,
  ProviderConfig,
  QuickReplyResult,
  ReviewReport,
  StreamChunkEvent,
  SummarizeResult,
  ToneKey,
  TranslateResult,
};
