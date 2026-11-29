import { contextBridge, ipcRenderer } from 'electron';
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
} from '../src/types';

export interface RetouchDesktopApi {
  isDesktop: boolean;
  getState: () => Promise<PersistedState>;
  saveState: (state: PersistedState) => Promise<PersistedState>;
  setProviderApiKey: (providerId: string, apiKey: string) => Promise<{ ok: boolean }>;
  revealProviderApiKey: (providerId: string) => Promise<{ apiKey: string }>;
  testProvider: (provider: ProviderConfig, model: string, tempApiKey?: string) => Promise<{ ok: boolean; latencyMs: number; message: string }>;
  fetchModels: (provider: ProviderConfig, tempApiKey?: string) => Promise<{ ok: boolean; models: string[]; message: string }>;
  polish: (payload: { text: string; sourceApp: string; tweakInstruction?: string }) => Promise<PolishResult>;
  explain: (payload: { originalText: string; adoptedText: string; adoptedTone: ToneKey }) => Promise<ExplanationResult>;
  summarize: (payload: { text: string }) => Promise<SummarizeResult>;
  translate: (payload: { text: string }) => Promise<TranslateResult>;
  generateReview: () => Promise<ReviewReport>;
  saveRecord: (record: PolishRecord) => Promise<PersistedState>;
  replaceText: (text: string) => Promise<{ replaced: boolean; fallbackCopied: boolean }>;
  copyText: (text: string) => Promise<{ ok: boolean }>;
  hidePopover: () => Promise<void>;
  resizePopover: (width: number, height: number) => Promise<void>;
  openDashboard: (tab?: string) => Promise<void>;
  onCapturedText: (cb: (payload: CapturePayload) => void) => () => void;
  onNavigateTab: (cb: (tab: string) => void) => () => void;
}

const api: RetouchDesktopApi = {
  isDesktop: true,
  getState: () => ipcRenderer.invoke('retouch:get-state'),
  saveState: (state) => ipcRenderer.invoke('retouch:save-state', state),
  setProviderApiKey: (providerId, apiKey) =>
    ipcRenderer.invoke('retouch:set-api-key', { providerId, apiKey }),
  revealProviderApiKey: (providerId) =>
    ipcRenderer.invoke('retouch:reveal-api-key', { providerId }),
  testProvider: (provider, model, tempApiKey) =>
    ipcRenderer.invoke('retouch:test-provider', { provider, model, tempApiKey }),
  fetchModels: (provider, tempApiKey) =>
    ipcRenderer.invoke('retouch:fetch-models', { provider, tempApiKey }),
  polish: (payload) => ipcRenderer.invoke('retouch:polish', payload),
  explain: (payload) => ipcRenderer.invoke('retouch:explain', payload),
  summarize: (payload) => ipcRenderer.invoke('retouch:summarize', payload),
  translate: (payload) => ipcRenderer.invoke('retouch:translate', payload),
  generateReview: () => ipcRenderer.invoke('retouch:generate-review'),
  saveRecord: (record) => ipcRenderer.invoke('retouch:save-record', record),
  replaceText: (text) => ipcRenderer.invoke('retouch:replace-text', text),
  copyText: (text) => ipcRenderer.invoke('retouch:copy-text', text),
  hidePopover: () => ipcRenderer.invoke('retouch:hide-popover'),
  resizePopover: (width, height) =>
    ipcRenderer.invoke('retouch:resize-popover', { width, height }),
  openDashboard: (tab) => ipcRenderer.invoke('retouch:open-dashboard', tab),
  onCapturedText: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: CapturePayload) => cb(payload);
    ipcRenderer.on('retouch:captured', handler);
    return () => ipcRenderer.removeListener('retouch:captured', handler);
  },
  onNavigateTab: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, tab: string) => cb(tab);
    ipcRenderer.on('retouch:navigate-tab', handler);
    return () => ipcRenderer.removeListener('retouch:navigate-tab', handler);
  },
};

contextBridge.exposeInMainWorld('retouchApi', api);
