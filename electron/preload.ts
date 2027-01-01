import { contextBridge, ipcRenderer } from 'electron';
import type { ConfigPatch, CorpusMutation, StateChange } from '../src/utils/stateSync';
import type {
  CapturePayload,
  CloudAuthActionResult,
  CloudSyncRunResult,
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
} from '../src/types';

export interface HoneDesktopApi {
  isDesktop: boolean;
  getState: () => Promise<PersistedState>;
  mutateCorpus: (mutation: CorpusMutation) => Promise<void>;
  updateConfig: (patch: ConfigPatch) => Promise<void>;
  cancelRequest: (requestId: string) => Promise<void>;
  setProviderApiKey: (providerId: string, apiKey: string) => Promise<{ ok: boolean }>;
  testProvider: (provider: ProviderConfig, model: string, tempApiKey?: string) => Promise<{ ok: boolean; latencyMs: number; message: string }>;
  fetchModels: (provider: ProviderConfig, tempApiKey?: string) => Promise<{ ok: boolean; models: string[]; message: string }>;
  polish: (payload: { text: string; sourceApp: string; tone?: ToneKey; tweakInstruction?: string; requestId?: string }) => Promise<PolishResult>;
  quickReply: (payload: { receivedMessage: string; replyIntent: string; sourceApp: string; tone?: ToneKey; tweakInstruction?: string; requestId?: string }) => Promise<QuickReplyResult>;
  explain: (payload: { originalText: string; adoptedText: string; adoptedTone: ToneKey }) => Promise<ExplanationResult>;
  summarize: (payload: { text: string; requestId?: string }) => Promise<SummarizeResult>;
  translate: (payload: { text: string; requestId?: string }) => Promise<TranslateResult>;
  generateReview: (options?: { scope?: ReviewScope }) => Promise<ReviewReport>;
  saveRecord: (record: PolishRecord) => Promise<void>;
  replaceText: (text: string) => Promise<{ replaced: boolean; fallbackCopied: boolean }>;
  copyText: (text: string) => Promise<{ ok: boolean }>;
  readClipboard: () => Promise<string>;
  openAccessibilitySettings: () => Promise<{ ok: boolean }>;
  hidePopover: () => Promise<void>;
  resizePopover: (width: number, height: number) => Promise<void>;
  syncPopoverSnapshot: (snapshot: PopoverWorkspaceSnapshot) => Promise<void>;
  getPopoverSnapshot: () => Promise<PopoverWorkspaceSnapshot | null>;
  openDashboard: (tab?: string) => Promise<void>;
  getAppVersion: () => Promise<string>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  installUpdate: (payload: { downloadUrl: string; assetName: string }) => Promise<{ ok: boolean; message: string }>;
  openExternal: (url: string) => Promise<void>;
  cloudGetStatus: () => Promise<CloudSyncStatus>;
  cloudConfigure: (payload: { projectUrl: string; anonKey?: string; autoSync?: boolean }) => Promise<CloudAuthActionResult>;
  cloudTestConnection: (payload?: { projectUrl?: string; anonKey?: string }) => Promise<{ ok: boolean; message: string; schemaReady?: boolean }>;
  cloudSignUp: (payload: { email: string; password: string }) => Promise<CloudAuthActionResult>;
  cloudSignIn: (payload: { email: string; password: string }) => Promise<CloudAuthActionResult>;
  cloudSendOtp: (payload: { email: string }) => Promise<CloudAuthActionResult>;
  cloudVerifyOtp: (payload: { email: string; token: string }) => Promise<CloudAuthActionResult>;
  cloudSignOut: () => Promise<CloudAuthActionResult>;
  cloudSetAutoSync: (enabled: boolean) => Promise<CloudSyncStatus>;
  cloudSyncNow: () => Promise<CloudSyncRunResult>;
  onCapturedText: (cb: (payload: CapturePayload) => void) => () => void;
  onPopoverSnapshot: (cb: (snapshot: PopoverWorkspaceSnapshot) => void) => () => void;
  onNavigateTab: (cb: (tab: string) => void) => () => void;
  onUpdateProgress: (cb: (progress: UpdateProgress) => void) => () => void;
  onStateChange: (cb: (change: StateChange) => void) => () => void;
  onStreamChunk: (cb: (chunk: StreamChunkEvent) => void) => () => void;
  onCloudStatus: (cb: (status: CloudSyncStatus) => void) => () => void;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: HoneDesktopApi = {
  isDesktop: true,
  getState: () => ipcRenderer.invoke('hone:get-state'),
  mutateCorpus: (mutation) => ipcRenderer.invoke('hone:mutate-corpus', mutation),
  updateConfig: (patch) => ipcRenderer.invoke('hone:update-config', patch),
  cancelRequest: (requestId) => ipcRenderer.invoke('hone:cancel-request', requestId),
  setProviderApiKey: (providerId, apiKey) =>
    ipcRenderer.invoke('hone:set-api-key', { providerId, apiKey }),
  testProvider: (provider, model, tempApiKey) =>
    ipcRenderer.invoke('hone:test-provider', { provider, model, tempApiKey }),
  fetchModels: (provider, tempApiKey) =>
    ipcRenderer.invoke('hone:fetch-models', { provider, tempApiKey }),
  polish: (payload) => ipcRenderer.invoke('hone:polish', payload),
  quickReply: (payload) => ipcRenderer.invoke('hone:quick-reply', payload),
  explain: (payload) => ipcRenderer.invoke('hone:explain', payload),
  summarize: (payload) => ipcRenderer.invoke('hone:summarize', payload),
  translate: (payload) => ipcRenderer.invoke('hone:translate', payload),
  generateReview: (options) => ipcRenderer.invoke('hone:generate-review', options),
  saveRecord: (record) => ipcRenderer.invoke('hone:save-record', record),
  replaceText: (text) => ipcRenderer.invoke('hone:replace-text', text),
  copyText: (text) => ipcRenderer.invoke('hone:copy-text', text),
  readClipboard: () => ipcRenderer.invoke('hone:read-clipboard'),
  openAccessibilitySettings: () => ipcRenderer.invoke('hone:open-accessibility-settings'),
  hidePopover: () => ipcRenderer.invoke('hone:hide-popover'),
  resizePopover: (width, height) =>
    ipcRenderer.invoke('hone:resize-popover', { width, height }),
  syncPopoverSnapshot: (snapshot) =>
    ipcRenderer.invoke('hone:sync-popover-snapshot', snapshot),
  getPopoverSnapshot: () => ipcRenderer.invoke('hone:get-popover-snapshot'),
  openDashboard: (tab) => ipcRenderer.invoke('hone:open-dashboard', tab),
  getAppVersion: () => ipcRenderer.invoke('hone:get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('hone:check-updates'),
  installUpdate: (payload) => ipcRenderer.invoke('hone:install-update', payload),
  openExternal: (url) => ipcRenderer.invoke('hone:open-external', url),
  cloudGetStatus: () => ipcRenderer.invoke('hone:cloud-status'),
  cloudConfigure: (payload) => ipcRenderer.invoke('hone:cloud-configure', payload),
  cloudTestConnection: (payload) => ipcRenderer.invoke('hone:cloud-test', payload),
  cloudSignUp: (payload) => ipcRenderer.invoke('hone:cloud-signup', payload),
  cloudSignIn: (payload) => ipcRenderer.invoke('hone:cloud-signin', payload),
  cloudSendOtp: (payload) => ipcRenderer.invoke('hone:cloud-send-otp', payload),
  cloudVerifyOtp: (payload) => ipcRenderer.invoke('hone:cloud-verify-otp', payload),
  cloudSignOut: () => ipcRenderer.invoke('hone:cloud-signout'),
  cloudSetAutoSync: (enabled) => ipcRenderer.invoke('hone:cloud-set-autosync', enabled),
  cloudSyncNow: () => ipcRenderer.invoke('hone:cloud-sync-now'),
  onCapturedText: (cb) => subscribe('hone:captured', cb),
  onPopoverSnapshot: (cb) => subscribe('hone:popover-snapshot', cb),
  onNavigateTab: (cb) => subscribe('hone:navigate-tab', cb),
  onUpdateProgress: (cb) => subscribe('hone:update-progress', cb),
  onStateChange: (cb) => subscribe('hone:state-change', cb),
  onStreamChunk: (cb) => subscribe('hone:stream-chunk', cb),
  onCloudStatus: (cb) => subscribe('hone:cloud-status', cb),
};

contextBridge.exposeInMainWorld('honeApi', api);
