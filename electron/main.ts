import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  screen,
  shell,
  systemPreferences,
  Tray,
} from 'electron';
import path from 'node:path';
import { getLocalizedProviderName, normalizeLocale, translate } from '../src/i18n';
import { normalizeThemeMode } from '../src/theme/ThemeProvider';
import {
  buildOrderedFallbackCandidates,
  type FallbackCandidate,
} from '../src/utils/providerPriority';
import {
  getDefaultDashboardWindowSize,
  MIN_DASHBOARD_HEIGHT,
  MIN_DASHBOARD_WIDTH,
} from '../src/utils/windowLayout';
import { upsertCorpusRecord } from '../src/utils/records';
import {
  filterRecordsByReviewScope,
  mergeExpressionsFromReport,
} from '../src/utils/expressionBank';
import { hasMeaningfulPopoverSnapshot } from '../src/utils/popoverSnapshot';
import {
  applyConfigPatch,
  applyCorpusMutation,
  diffState,
  hasCorpusChange,
  type ConfigPatch,
  type CorpusMutation,
} from '../src/utils/stateSync';
import type {
  AppLocale,
  PersistedState,
  PolishRecord,
  PopoverMode,
  PopoverWorkspaceSnapshot,
  ProviderConfig,
  ReviewScope,
  StreamChunkEvent,
  TaskType,
  ThemeMode,
  ToneKey,
} from '../src/types';
import {
  RequestCancelledError,
  fetchProviderModels,
  runExplain,
  runPolish,
  runQuickReply,
  runSummarize,
  runTranslate,
  runWeeklyReview,
  setLlmFetch,
  testProviderConnection,
} from './llm';
import {
  captureSelectedText,
  disposeOsBridge,
  replaceSelectedText,
  warmOsBridge,
} from './osBridge';
import {
  getProviderApiKey,
  loadState,
  readCloudAuthStore,
  saveState,
  setProviderApiKey,
  writeCloudAuthStore,
} from './storage';
import type { HoneDesktopApi } from './preload';
import { SupabaseSyncService } from './supabaseSync';
import { checkForUpdates, downloadAndInstallUpdate } from './updater';

const isDev = !app.isPackaged;
const DEV_SERVER_URL = 'http://localhost:5173';

let mainWindow: BrowserWindow | null = null;
let popoverWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let trayMenu: Menu | null = null;
let trayRestImage: Electron.NativeImage | null = null;
let trayPeckImage: Electron.NativeImage | null = null;
let trayPeckTimers: ReturnType<typeof setTimeout>[] = [];
let isQuitting = false;
let popoverStage: 'capsule' | 'expanded' = 'capsule';
let popoverJustShownAt = 0;
let isReplacingText = false;
let popoverContextMenuOpen = false;
let latestPopoverSnapshot: PopoverWorkspaceSnapshot | null = null;

function getWindowUrl(view: 'dashboard' | 'popover'): string {
  if (isDev) {
    return `${DEV_SERVER_URL}/?view=${view}`;
  }
  return `file://${path.join(__dirname, '../dist/index.html')}?view=${view}`;
}

function getAppIconPath(): string {
  return path.join(
    __dirname,
    process.platform === 'win32' ? '../build/icon.ico' : '../build/icon.png'
  );
}

function formatTrayShortcut(accelerator: string): string {
  const isMac = process.platform === 'darwin';
  const parts = accelerator
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'commandorcontrol' || lower === 'cmdorctrl') return isMac ? '⌘' : 'Ctrl';
      if (lower === 'command' || lower === 'cmd' || lower === 'meta') return isMac ? '⌘' : 'Win';
      if (lower === 'control' || lower === 'ctrl') return isMac ? '⌃' : 'Ctrl';
      if (lower === 'shift') return isMac ? '⇧' : 'Shift';
      if (lower === 'alt' || lower === 'option') return isMac ? '⌥' : 'Alt';
      return part.length === 1 ? part.toUpperCase() : part;
    });
  return isMac ? parts.join('') : parts.join('+');
}

const LIGHT_WINDOW_BG = '#FAF9F7';
const DARK_WINDOW_BG = '#111113';

function applyNativeTheme(theme?: ThemeMode): void {
  const normalized = normalizeThemeMode(theme);
  nativeTheme.themeSource = normalized;
  const bg = nativeTheme.shouldUseDarkColors ? DARK_WINDOW_BG : LIGHT_WINDOW_BG;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(bg);
  }
}

function updateMacApplicationMenu(locale?: AppLocale): void {
  if (process.platform !== 'darwin') return;
  const normalized = normalizeLocale(locale);
  const macMenu = Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: translate(normalized, 'menu.settings'),
          accelerator: 'CommandOrControl+,',
          click: () => showDashboard('settings'),
        },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]);
  Menu.setApplicationMenu(macMenu);
}

function sendTo(win: BrowserWindow | null, channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function showDashboard(tab?: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createDashboardWindow();
  }
  const win = mainWindow;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (!tab) return;
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () => sendTo(win, 'hone:navigate-tab', tab));
  } else {
    sendTo(win, 'hone:navigate-tab', tab);
  }
}

function createDashboardWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin';
  const workArea = screen.getPrimaryDisplay()?.workAreaSize;
  const { width, height } = getDefaultDashboardWindowSize({ isMac, workArea });
  const win = new BrowserWindow({
    width,
    height,
    minWidth: MIN_DASHBOARD_WIDTH,
    minHeight: MIN_DASHBOARD_HEIGHT,
    center: true,
    show: false,
    title: 'Hone',
    ...(isMac ? {} : { icon: getAppIconPath() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? DARK_WINDOW_BG : LIGHT_WINDOW_BG,
    autoHideMenuBar: !isMac,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    ...(isMac ? { trafficLightPosition: { x: 20, y: 24 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!isMac) {
    win.setMenuBarVisibility(false);
  }

  win.loadURL(getWindowUrl('dashboard'));
  hardenWindowNavigation(win);
  attachContextMenu(win);
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
      if (process.platform === 'win32') {
        win.moveTop();
      }
    }
  });
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
  return win;
}

function createPopoverWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 484,
    height: 68,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    ...(process.platform === 'darwin' ? {} : { icon: getAppIconPath() }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === 'darwin') {
    win.setAlwaysOnTop(true, 'floating');
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }

  win.loadURL(getWindowUrl('popover'));
  hardenWindowNavigation(win);
  attachContextMenu(win);
  win.on('blur', () => {
    if (isReplacingText || popoverContextMenuOpen) return;
    if (Date.now() - popoverJustShownAt < 220) return;
    if (popoverStage === 'capsule' && !win.isDestroyed() && win.isVisible()) {
      win.hide();
    }
  });
  return win;
}

function attachContextMenu(win: BrowserWindow): void {
  win.webContents.on('context-menu', (_event, params) => {
    const locale = normalizeLocale(loadState().settings.language);
    const template: Electron.MenuItemConstructorOptions[] = [];
    const hasSelection = Boolean(params.selectionText && params.selectionText.trim().length > 0);

    if (params.isEditable) {
      template.push(
        { role: 'undo', label: translate(locale, 'menu.undo'), enabled: params.editFlags.canUndo },
        { role: 'redo', label: translate(locale, 'menu.redo'), enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', label: translate(locale, 'menu.cut'), enabled: params.editFlags.canCut },
        { role: 'copy', label: translate(locale, 'menu.copy'), enabled: params.editFlags.canCopy },
        { role: 'paste', label: translate(locale, 'menu.paste'), enabled: params.editFlags.canPaste },
        { type: 'separator' },
        {
          role: 'selectAll',
          label: translate(locale, 'menu.selectAll'),
          enabled: params.editFlags.canSelectAll,
        }
      );
    } else if (hasSelection) {
      template.push(
        { role: 'copy', label: translate(locale, 'menu.copy'), enabled: params.editFlags.canCopy },
        {
          role: 'selectAll',
          label: translate(locale, 'menu.selectAll'),
          enabled: params.editFlags.canSelectAll,
        }
      );
    }

    if (template.length === 0) return;

    const isPopover = win === popoverWindow;
    if (isPopover) popoverContextMenuOpen = true;
    const menu = Menu.buildFromTemplate(template);
    menu.popup({
      window: win,
      callback: () => {
        if (isPopover) popoverContextMenuOpen = false;
      },
    });
  });
}

function isTrustedAppUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (isDev) {
    return rawUrl.startsWith(DEV_SERVER_URL);
  }
  return rawUrl.startsWith('file://');
}

function hardenWindowNavigation(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isTrustedAppUrl(targetUrl)) {
      event.preventDefault();
    }
  });
}

function assertTrustedIpcSender(event: Electron.IpcMainInvokeEvent): void {
  const sender = event.sender;
  const isKnownWindow =
    (mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents) ||
    (popoverWindow && !popoverWindow.isDestroyed() && sender === popoverWindow.webContents);
  if (!isKnownWindow) {
    throw new Error(translate(normalizeLocale(loadState().settings.language), 'ipc.unknownWindow'));
  }
  const frame = event.senderFrame;
  if (!frame || frame !== sender.mainFrame || !isTrustedAppUrl(frame.url)) {
    throw new Error(translate(normalizeLocale(loadState().settings.language), 'ipc.untrustedFrame'));
  }
}

function handleTrustedIpc<Args extends unknown[], Ret>(
  channel: string,
  handler: (event: Electron.IpcMainInvokeEvent, ...args: Args) => Ret | Promise<Ret>
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedIpcSender(event);
    return handler(event, ...(args as Args));
  });
}

function resolveTrustedProviderForCheck(
  incoming: ProviderConfig,
  tempApiKey?: string
): { provider: ProviderConfig; apiKey: string } {
  const state = loadState();
  const saved = state.providers.find((p) => p.id === incoming.id);
  const trimmedTempKey = tempApiKey?.trim() || '';
  const normalizedIncomingUrl = (incoming.baseUrl || '').trim().replace(/\/+$/, '');
  const normalizedSavedUrl = (saved?.baseUrl || '').trim().replace(/\/+$/, '');

  if (saved && normalizedIncomingUrl === normalizedSavedUrl) {
    return {
      provider: {
        ...saved,
        models: incoming.models?.length ? incoming.models : saved.models,
      },
      apiKey: trimmedTempKey || getProviderApiKey(saved.id),
    };
  }

  // If testing a modified or unsaved baseUrl, NEVER auto-attach the saved API key
  return {
    provider: incoming,
    apiKey: trimmedTempKey,
  };
}

function positionPopoverNearCursor(win: BrowserWindow, width: number, height: number) {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x: waX, y: waY, width: waW, height: waH } = display.workArea;

  win.setSize(width, height, false);

  let x = Math.round(cursor.x - width / 2);
  let y = Math.round(cursor.y - height - 14);

  if (x < waX + 12) x = waX + 12;
  if (x + width > waX + waW - 12) x = waX + waW - width - 12;
  if (y < waY + 12) y = Math.min(waY + waH - height - 12, cursor.y + 18);

  win.setPosition(x, y, false);
}

async function triggerPopover(mode: PopoverMode) {
  if (!popoverWindow || popoverWindow.isDestroyed()) {
    popoverWindow = createPopoverWindow();
  }
  if (popoverWindow.webContents.isLoading()) {
    await new Promise<void>((resolve) => {
      popoverWindow?.webContents.once('did-finish-load', () => resolve());
    });
  }

  const captured = await captureSelectedText();
  const isCapsule = mode === 'polish';
  popoverStage = isCapsule ? 'capsule' : 'expanded';
  positionPopoverNearCursor(
    popoverWindow,
    isCapsule ? 484 : 584,
    isCapsule ? 68 : 556
  );
  if (process.platform === 'darwin') {
    popoverWindow.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
    popoverWindow.setAlwaysOnTop(true, 'floating');
  }
  popoverJustShownAt = Date.now();
  popoverWindow.show();
  popoverWindow.focus();
  popoverWindow.webContents.send('hone:captured', {
    text: captured.text,
    sourceApp: captured.sourceApp,
    mode,
    stage: isCapsule ? 'capsule' : 'expanded',
    captureError: captured.captureError,
  });
}

function registerShortcuts(state: PersistedState) {
  globalShortcut.unregisterAll();
  const polishKey = state.settings.polishShortcut || 'CommandOrControl+Shift+R';
  const summarizeKey = state.settings.summarizeShortcut || 'CommandOrControl+Shift+T';

  try {
    globalShortcut.register(polishKey, () => {
      void triggerPopover('polish');
    });
  } catch {
    // Ignore if shortcut is already taken by another app
  }

  try {
    globalShortcut.register(summarizeKey, () => {
      void triggerPopover('summarize');
    });
  } catch {
    // Ignore if shortcut is already taken
  }
}

function updateTrayMenu(state: PersistedState) {
  if (!tray) return;
  const locale = normalizeLocale(state.settings.language);
  const polishKey = formatTrayShortcut(
    state.settings.polishShortcut || 'CommandOrControl+Shift+R'
  );
  const summarizeKey = formatTrayShortcut(
    state.settings.summarizeShortcut || 'CommandOrControl+Shift+T'
  );
  const menu = Menu.buildFromTemplate([
    {
      label: translate(locale, 'menu.trayPolish', { shortcut: polishKey }),
      click: () => void triggerPopover('polish'),
    },
    {
      label: translate(locale, 'menu.traySummarize', { shortcut: summarizeKey }),
      click: () => void triggerPopover('summarize'),
    },
    { type: 'separator' },
    {
      label: translate(locale, 'menu.trayDashboard'),
      click: () => showDashboard(),
    },
    { type: 'separator' },
    {
      label: translate(locale, 'menu.trayQuit'),
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  trayMenu = menu;
  if (process.platform !== 'darwin') {
    tray.setContextMenu(menu);
  }
}

function clearTrayPeckTimers() {
  for (const timer of trayPeckTimers) {
    clearTimeout(timer);
  }
  trayPeckTimers = [];
}

function playTrayPeckAnimation(onDone?: () => void) {
  clearTrayPeckTimers();
  if (!tray || !trayRestImage || !trayPeckImage || trayPeckImage.isEmpty()) {
    onDone?.();
    return;
  }

  tray.setImage(trayPeckImage);

  trayPeckTimers.push(
    setTimeout(() => {
      if (tray && trayRestImage) tray.setImage(trayRestImage);
    }, 90),
    setTimeout(() => {
      if (tray && trayPeckImage) tray.setImage(trayPeckImage);
    }, 175),
    setTimeout(() => {
      if (tray && trayRestImage) tray.setImage(trayRestImage);
    }, 265),
    setTimeout(() => {
      trayPeckTimers = [];
      onDone?.();
    }, 285)
  );
}

function createTray(initialState: PersistedState) {
  const trayIconPath =
    process.platform === 'darwin'
      ? path.join(__dirname, '../build/trayTemplate.png')
      : getAppIconPath();
  const trayPeckPath =
    process.platform === 'darwin'
      ? path.join(__dirname, '../build/trayPeckTemplate.png')
      : path.join(__dirname, '../build/trayPeck.png');
  const img = nativeImage.createFromPath(trayIconPath);
  const peckImg = nativeImage.createFromPath(trayPeckPath);
  if (process.platform === 'darwin') {
    img.setTemplateImage(true);
    peckImg.setTemplateImage(true);
  }
  trayRestImage = img;
  trayPeckImage = peckImg;

  tray = new Tray(img);
  tray.setToolTip('Hone — Words shape worlds');
  updateTrayMenu(initialState);

  if (process.platform === 'darwin') {
    const openMenuAfterPeck = () => {
      playTrayPeckAnimation(() => {
        if (tray && trayMenu) {
          tray.popUpContextMenu(trayMenu);
        }
      });
    };
    tray.on('click', openMenuAfterPeck);
    tray.on('right-click', openMenuAfterPeck);
  } else {
    tray.on('click', () => {
      playTrayPeckAnimation();
      showDashboard();
    });
  }
}

function resolveRoute(state: PersistedState, task: TaskType) {
  const route = state.routes[task];
  const provider =
    state.providers.find((p) => p.id === route.providerId) || state.providers[0];
  const apiKey = getProviderApiKey(provider.id);
  return { route, provider, apiKey };
}

function buildProviderCandidates(state: PersistedState, task: TaskType): FallbackCandidate[] {
  return buildOrderedFallbackCandidates({
    providers: state.providers,
    route: state.routes[task],
    providerPriority: state.providerPriority,
    getApiKey: getProviderApiKey,
  });
}

/**
 * Single entry point for state writes: persists, applies side effects only for
 * settings that changed, and sends each window just the difference.
 */
function commitState(next: PersistedState, { scheduleSync = true } = {}): void {
  const prev = loadState();
  if (next === prev) return;
  const saved = saveState(next);
  const change = diffState(prev, saved);
  if (!change) return;
  applySettingsEffects(prev.settings, saved);
  sendTo(mainWindow, 'hone:state-change', change);
  const { settings, expressions } = change.patch ?? {};
  if (settings || expressions) {
    sendTo(popoverWindow, 'hone:state-change', {
      patch: { ...(settings && { settings }), ...(expressions && { expressions }) },
    });
  }
  if (scheduleSync && hasCorpusChange(change)) cloudSyncService.scheduleAutoSync();
}

function applySettingsEffects(prev: PersistedState['settings'], state: PersistedState): void {
  const { settings } = state;
  const languageChanged = prev.language !== settings.language;
  const shortcutsChanged =
    prev.polishShortcut !== settings.polishShortcut ||
    prev.summarizeShortcut !== settings.summarizeShortcut;
  if (prev.theme !== settings.theme) applyNativeTheme(settings.theme);
  if (languageChanged) updateMacApplicationMenu(settings.language);
  if (shortcutsChanged) registerShortcuts(state);
  if (languageChanged || shortcutsChanged) updateTrayMenu(state);
}

function setProviderStatus(
  providerId: string,
  connectionStatus: 'ok' | 'error',
  lastTestError?: string
): void {
  const state = loadState();
  const current = state.providers.find((provider) => provider.id === providerId);
  if (!current) return;
  if (
    current.connectionStatus === connectionStatus &&
    current.lastTestError === lastTestError
  ) {
    return;
  }
  commitState({
    ...state,
    providers: state.providers.map((provider) =>
      provider === current ? { ...provider, connectionStatus, lastTestError } : provider
    ),
  });
}

const cloudSyncService = new SupabaseSyncService({
  store: {
    read: readCloudAuthStore,
    write: writeCloudAuthStore,
  },
  stateAdapter: {
    loadState,
    saveState: (next) => commitState(next, { scheduleSync: false }),
  },
  defaultConfig: {
    projectUrl: process.env.HONE_SUPABASE_URL || '',
    anonKey: process.env.HONE_SUPABASE_ANON_KEY || '',
    autoSync: true,
  },
  onStatusChange: (status) => sendTo(mainWindow, 'hone:cloud-status', status),
});

async function executeWithProviderFallback<T>(
  state: PersistedState,
  task: TaskType,
  runner: (candidate: FallbackCandidate) => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const candidates = buildProviderCandidates(state, task);
  if (state.settings.demoMode || candidates.length === 0) {
    const { route, provider, apiKey } = resolveRoute(state, task);
    return runner({
      provider,
      apiKey,
      model: route.modelId || provider.models[0] || '',
      temperature: route.temperature,
    });
  }

  const locale = normalizeLocale(state.settings.language);
  const errors: string[] = [];
  for (const candidate of candidates) {
    try {
      const result = await runner(candidate);
      setProviderStatus(candidate.provider.id, 'ok');
      return result;
    } catch (err) {
      if (signal?.aborted) throw err;
      const message = err instanceof Error ? err.message : String(err);
      const providerName = getLocalizedProviderName(
        locale,
        candidate.provider.id,
        candidate.provider.name
      );
      errors.push(`${providerName}: ${message}`);
      setProviderStatus(candidate.provider.id, 'error', message);
    }
  }

  throw new Error(
    translate(locale, 'llm.allProvidersFailed', {
      errors: errors.join(locale === 'zh-CN' ? '；' : '; '),
    })
  );
}

type PolishPayload = Parameters<HoneDesktopApi['polish']>[0];
type QuickReplyPayload = Parameters<HoneDesktopApi['quickReply']>[0];
type ExplainPayload = Parameters<HoneDesktopApi['explain']>[0];
type TextPayload = Parameters<HoneDesktopApi['translate']>[0];

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type StreamEmitter = (chunk: DistributiveOmit<StreamChunkEvent, 'requestId'>) => void;

const activeRequests = new Map<string, AbortController>();

function createTaskContext(
  { settings, glossary }: PersistedState,
  { provider, apiKey, model, temperature }: FallbackCandidate,
  signal?: AbortSignal
) {
  return {
    provider,
    apiKey,
    model,
    temperature,
    signal,
    glossary,
    roleProfile: settings.roleProfile,
    enableMasking: settings.enablePrivacyMasking,
    demoMode: settings.demoMode,
    locale: settings.language,
  };
}

/** Runs one AI task with provider fallback, cancellation and optional streaming. */
async function runTask<T>(
  event: Electron.IpcMainInvokeEvent,
  task: TaskType,
  requestId: string | undefined,
  run: (context: ReturnType<typeof createTaskContext>, emit?: StreamEmitter) => Promise<T>
): Promise<T | null> {
  const state = loadState();
  const controller = new AbortController();
  const emit: StreamEmitter | undefined = requestId
    ? (chunk) => {
        if (!event.sender.isDestroyed() && !controller.signal.aborted) {
          event.sender.send('hone:stream-chunk', { requestId, ...chunk });
        }
      }
    : undefined;
  if (requestId) activeRequests.set(requestId, controller);
  try {
    return await executeWithProviderFallback(
      state,
      task,
      (candidate) => run(createTaskContext(state, candidate, controller.signal), emit),
      controller.signal
    );
  } catch (err) {
    if (err instanceof RequestCancelledError) return null;
    throw err;
  } finally {
    if (requestId) activeRequests.delete(requestId);
  }
}

function registerIpc() {
  handleTrustedIpc('hone:get-state', (event) => {
    const state = loadState();
    const isPopover = event.sender === popoverWindow?.webContents;
    return isPopover ? { ...state, records: [], reports: [] } : state;
  });

  handleTrustedIpc('hone:update-config', (_e, patch: ConfigPatch) =>
    commitState(applyConfigPatch(loadState(), patch))
  );

  handleTrustedIpc('hone:mutate-corpus', (_e, mutation: CorpusMutation) =>
    commitState(applyCorpusMutation(loadState(), mutation))
  );

  handleTrustedIpc('hone:cancel-request', (_e, requestId: string) => {
    activeRequests.get(requestId)?.abort();
  });

  handleTrustedIpc(
    'hone:set-api-key',
    (_e, { providerId, apiKey }: { providerId: string; apiKey: string }) => {
      setProviderApiKey(providerId, apiKey);
      return { ok: true };
    }
  );

  handleTrustedIpc(
    'hone:test-provider',
    async (
      _e,
      {
        provider,
        model,
        tempApiKey,
      }: { provider: ProviderConfig; model: string; tempApiKey?: string }
    ) => {
      const resolved = resolveTrustedProviderForCheck(provider, tempApiKey);
      return testProviderConnection({
        provider: resolved.provider,
        apiKey: resolved.apiKey,
        model,
        locale: loadState().settings.language,
      });
    }
  );

  handleTrustedIpc(
    'hone:fetch-models',
    async (
      _e,
      { provider, tempApiKey }: { provider: ProviderConfig; tempApiKey?: string }
    ) => {
      const resolved = resolveTrustedProviderForCheck(provider, tempApiKey);
      return fetchProviderModels({
        provider: resolved.provider,
        apiKey: resolved.apiKey,
        locale: loadState().settings.language,
      });
    }
  );

  handleTrustedIpc('hone:polish', (event, payload: PolishPayload) => {
    const tone: ToneKey = payload.tone || 'natural';
    return runTask(event, 'polish_fast', payload.requestId, (context, emit) =>
      runPolish({
        ...context,
        text: payload.text,
        sourceApp: payload.sourceApp,
        tone,
        tweakInstruction: payload.tweakInstruction,
        onStream: emit && ((text) => emit({ mode: 'polish', tone, text })),
      })
    );
  });

  handleTrustedIpc('hone:quick-reply', (event, payload: QuickReplyPayload) => {
    const tone: ToneKey = payload.tone || 'natural';
    return runTask(event, 'polish_fast', payload.requestId, (context, emit) =>
      runQuickReply({
        ...context,
        receivedMessage: payload.receivedMessage,
        replyIntent: payload.replyIntent,
        sourceApp: payload.sourceApp,
        tone,
        tweakInstruction: payload.tweakInstruction,
        onStream: emit && ((text) => emit({ mode: 'reply', tone, text })),
      })
    );
  });

  handleTrustedIpc('hone:explain', (event, payload: ExplainPayload) =>
    runTask(event, 'polish_explain', undefined, (context) =>
      runExplain({
        ...context,
        originalText: payload.originalText,
        adoptedText: payload.adoptedText,
        adoptedTone: payload.adoptedTone,
      })
    )
  );

  handleTrustedIpc('hone:summarize', (event, payload: TextPayload) =>
    runTask(event, 'summarize_translate', payload.requestId, (context, emit) =>
      runSummarize({
        ...context,
        text: payload.text,
        onStream: emit && ((partial) => emit({ mode: 'summarize', ...partial })),
      })
    )
  );

  handleTrustedIpc('hone:translate', (event, payload: TextPayload) =>
    runTask(event, 'summarize_translate', payload.requestId, (context, emit) =>
      runTranslate({
        ...context,
        text: payload.text,
        onStream: emit && ((partial) => emit({ mode: 'translate', ...partial })),
      })
    )
  );

  handleTrustedIpc('hone:generate-review', async (_e, options?: { scope?: ReviewScope }) => {
    const state = loadState();
    const scope: ReviewScope = options?.scope || 'all';
    const scopedRecords = filterRecordsByReviewScope(state.records, scope, state.reports);
    const report = await executeWithProviderFallback(state, 'weekly_review', (candidate) =>
      runWeeklyReview({
        ...createTaskContext(state, candidate),
        records: scopedRecords,
        scope,
      })
    );
    const latestState = loadState();
    const { expressions: mergedExpressions } = mergeExpressionsFromReport(
      latestState.expressions || [],
      report
    );
    commitState({
      ...latestState,
      reports: [report, ...latestState.reports],
      expressions: mergedExpressions,
    });
    return report;
  });

  handleTrustedIpc('hone:save-record', (_e, record: PolishRecord) => {
    const state = loadState();
    commitState({ ...state, records: upsertCorpusRecord(state.records, record) });
  });

  handleTrustedIpc('hone:replace-text', async (_e, text: string) => {
    isReplacingText = true;
    try {
      return await replaceSelectedText(text, () => {
        popoverWindow?.hide();
      });
    } finally {
      isReplacingText = false;
    }
  });

  handleTrustedIpc('hone:copy-text', async (_e, text: string) => {
    await clipboard.writeText(text);
    return { ok: true };
  });

  handleTrustedIpc('hone:read-clipboard', async () => {
    return clipboard.readText();
  });

  handleTrustedIpc('hone:open-accessibility-settings', async () => {
    if (process.platform === 'darwin') {
      try {
        systemPreferences.isTrustedAccessibilityClient(true);
      } catch {
        // ignore
      }
      await shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
      );
      return { ok: true };
    }
    return { ok: false };
  });

  handleTrustedIpc('hone:hide-popover', () => {
    popoverWindow?.hide();
  });

  handleTrustedIpc('hone:sync-popover-snapshot', (_e, snapshot: PopoverWorkspaceSnapshot) => {
    if (!hasMeaningfulPopoverSnapshot(snapshot)) return;
    latestPopoverSnapshot = snapshot;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send('hone:popover-snapshot', snapshot);
    }
  });

  handleTrustedIpc('hone:get-popover-snapshot', () => latestPopoverSnapshot);

  handleTrustedIpc(
    'hone:resize-popover',
    (_e, { width, height }: { width: number; height: number }) => {
      if (!popoverWindow || popoverWindow.isDestroyed()) return;
      if (width >= 500) {
        popoverStage = 'expanded';
      } else if (width <= 496) {
        popoverStage = 'capsule';
      }
      const bounds = popoverWindow.getBounds();
      const display = screen.getDisplayMatching(bounds);
      const { x: waX, y: waY, width: waW, height: waH } = display.workArea;

      let x = bounds.x;
      let y = bounds.y;
      if (x + width > waX + waW - 12) x = Math.max(waX + 12, waX + waW - width - 12);
      if (y + height > waY + waH - 12) y = Math.max(waY + 12, waY + waH - height - 12);

      popoverWindow.setBounds({ x, y, width, height }, true);
    }
  );

  handleTrustedIpc('hone:open-dashboard', (_e, tab?: string) => showDashboard(tab));

  handleTrustedIpc('hone:get-app-version', () => app.getVersion());

  handleTrustedIpc('hone:check-updates', () =>
    checkForUpdates(loadState().settings.language)
  );

  handleTrustedIpc(
    'hone:install-update',
    (_e, payload: { downloadUrl: string; assetName: string }) =>
      downloadAndInstallUpdate({
        downloadUrl: payload.downloadUrl,
        assetName: payload.assetName,
        locale: loadState().settings.language,
        onProgress: (progress) => sendTo(mainWindow, 'hone:update-progress', progress),
        onRequestQuit: () => {
          isQuitting = true;
          app.quit();
        },
      })
  );

  handleTrustedIpc('hone:open-external', async (_e, rawUrl: string) => {
    const locale = normalizeLocale(loadState().settings.language);
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error(translate(locale, 'ipc.invalidUrl'));
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(translate(locale, 'ipc.disallowedProtocol', { protocol: parsed.protocol }));
    }
    await shell.openExternal(parsed.href);
  });

  handleTrustedIpc('hone:cloud-status', () => cloudSyncService.getStatus());

  handleTrustedIpc(
    'hone:cloud-configure',
    (_e, payload: { projectUrl: string; anonKey?: string; autoSync?: boolean }) =>
      cloudSyncService.configure(payload)
  );

  handleTrustedIpc(
    'hone:cloud-test',
    (_e, payload?: { projectUrl?: string; anonKey?: string }) =>
      cloudSyncService.testConnection(payload)
  );

  handleTrustedIpc(
    'hone:cloud-signup',
    (_e, payload: { email: string; password: string }) => cloudSyncService.signUp(payload)
  );

  handleTrustedIpc(
    'hone:cloud-signin',
    (_e, payload: { email: string; password: string }) =>
      cloudSyncService.signInWithPassword(payload)
  );

  handleTrustedIpc('hone:cloud-send-otp', (_e, payload: { email: string }) =>
    cloudSyncService.sendOtp(payload)
  );

  handleTrustedIpc('hone:cloud-verify-otp', (_e, payload: { email: string; token: string }) =>
    cloudSyncService.verifyOtp(payload)
  );

  handleTrustedIpc('hone:cloud-signout', () => cloudSyncService.signOut());

  handleTrustedIpc('hone:cloud-set-autosync', (_e, enabled: boolean) =>
    cloudSyncService.setAutoSync(Boolean(enabled))
  );

  handleTrustedIpc('hone:cloud-sync-now', () => cloudSyncService.syncNow());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showDashboard();
  });

  app.whenReady().then(() => {
    setLlmFetch((input, init) => net.fetch(input, init));
    cloudSyncService.setFetch(async (input, init) => {
      const res = await net.fetch(input, init);
      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        text: () => res.text(),
      };
    });
    const initialState = loadState();
    applyNativeTheme(initialState.settings.theme);
    nativeTheme.on('updated', () => {
      const bg = nativeTheme.shouldUseDarkColors ? DARK_WINDOW_BG : LIGHT_WINDOW_BG;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(bg);
      }
    });
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.hone.desktop');
      Menu.setApplicationMenu(null);
    }
    if (process.platform === 'darwin') {
      updateMacApplicationMenu(initialState.settings.language);
    }
    if (isDev && process.platform === 'darwin' && app.dock) {
      const dockImg = nativeImage.createFromPath(getAppIconPath());
      if (!dockImg.isEmpty()) {
        app.dock.setIcon(dockImg);
      }
    }
    registerIpc();
    mainWindow = createDashboardWindow();
    createTray(initialState);
    registerShortcuts(initialState);

    mainWindow.once('ready-to-show', () => {
      setTimeout(() => {
        if (!isQuitting && (!popoverWindow || popoverWindow.isDestroyed())) {
          popoverWindow = createPopoverWindow();
        }
        if (!isQuitting) {
          warmOsBridge();
        }
      }, 1500);

      setTimeout(() => {
        if (!isQuitting) {
          cloudSyncService.scheduleAutoSync(200);
        }
      }, 3000);
    });

    app.on('activate', () => showDashboard());
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  cloudSyncService.dispose();
  disposeOsBridge();
  if (popoverWindow && !popoverWindow.isDestroyed()) {
    popoverWindow.destroy();
    popoverWindow = null;
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
