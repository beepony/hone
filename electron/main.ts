import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  screen,
  shell,
  Tray,
} from 'electron';
import path from 'node:path';
import type {
  PersistedState,
  PolishRecord,
  PopoverMode,
  ProviderConfig,
  TaskType,
  ToneKey,
} from '../src/types';
import {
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
  saveState,
  setProviderApiKey,
  updateProviderConnectionStatus,
} from './storage';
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

function createDashboardWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 1020,
    height: 740,
    minWidth: 820,
    minHeight: 600,
    title: 'Hone',
    icon: getAppIconPath(),
    backgroundColor: '#FAF9F7',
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
    width: 418,
    height: 68,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadURL(getWindowUrl('popover'));
  win.on('blur', () => {
    // Keep popover lightweight; hide when clicking outside unless pinned (handled cleanly)
  });
  return win;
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
  positionPopoverNearCursor(
    popoverWindow,
    isCapsule ? 418 : 584,
    isCapsule ? 68 : 556
  );
  popoverWindow.show();
  popoverWindow.focus();
  popoverWindow.webContents.send('hone:captured', {
    text: captured.text,
    sourceApp: captured.sourceApp,
    mode,
    stage: isCapsule ? 'capsule' : 'expanded',
  });
}

function registerShortcuts(initialState?: PersistedState) {
  globalShortcut.unregisterAll();
  const state = initialState ?? loadState();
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
  updateTrayMenu(state);
}

function updateTrayMenu(initialState?: PersistedState) {
  if (!tray) return;
  const state = initialState ?? loadState();
  const polishKey = formatTrayShortcut(
    state.settings.polishShortcut || 'CommandOrControl+Shift+R'
  );
  const summarizeKey = formatTrayShortcut(
    state.settings.summarizeShortcut || 'CommandOrControl+Shift+T'
  );
  const menu = Menu.buildFromTemplate([
    { label: `呼出润色浮窗 (${polishKey})`, click: () => void triggerPopover('polish') },
    { label: `长邮件总结与翻译 (${summarizeKey})`, click: () => void triggerPopover('summarize') },
    { type: 'separator' },
    {
      label: '打开工作台与复盘',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: 'separator' },
    {
      label: '退出 Hone',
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

function createTray(initialState?: PersistedState) {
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
      if (!mainWindow) return;
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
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

interface ProviderCandidate {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
}

function buildProviderCandidates(state: PersistedState, task: TaskType): ProviderCandidate[] {
  const route = state.routes[task];
  const primaryId = route.providerId;

  const runnable: Array<{ candidate: ProviderCandidate; tier: number }> = [];

  for (const provider of state.providers) {
    if (provider.enabled === false) continue;
    const apiKey = getProviderApiKey(provider.id);
    const isKeylessLocal =
      provider.id === 'ollama' || provider.protocol === 'github_copilot';
    const isPrimary = provider.id === primaryId;

    const canRun =
      Boolean(apiKey) ||
      (isKeylessLocal && (isPrimary || provider.connectionStatus === 'ok'));
    if (!canRun) continue;

    const model =
      isPrimary && route.modelId
        ? route.modelId
        : provider.models[0] || route.modelId;
    if (!model) continue;

    let tier: number;
    if (isPrimary && provider.connectionStatus !== 'error') {
      tier = 0;
    } else if (provider.connectionStatus === 'ok') {
      tier = 1;
    } else if (provider.connectionStatus !== 'error') {
      tier = 2;
    } else if (isPrimary) {
      tier = 3;
    } else {
      tier = 4;
    }

    runnable.push({
      candidate: {
        provider,
        apiKey,
        model,
        temperature: route.temperature,
      },
      tier,
    });
  }

  runnable.sort((a, b) => a.tier - b.tier);
  return runnable.map((item) => item.candidate);
}

function notifyStateChanged() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('hone:records-updated');
  }
}

async function executeWithProviderFallback<T>(
  state: PersistedState,
  task: TaskType,
  runner: (candidate: ProviderCandidate) => Promise<T>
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

  const errors: string[] = [];
  for (const candidate of candidates) {
    try {
      const result = await runner(candidate);
      if (candidate.provider.connectionStatus !== 'ok') {
        updateProviderConnectionStatus(candidate.provider.id, 'ok');
        notifyStateChanged();
      }
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${candidate.provider.name}: ${message}`);
      updateProviderConnectionStatus(candidate.provider.id, 'error', message);
      notifyStateChanged();
    }
  }

  throw new Error(`所有已配置模型均调用失败（${errors.join('；')}）`);
}

function registerIpc() {
  ipcMain.handle('hone:get-state', () => loadState());

  ipcMain.handle('hone:save-state', (_e, nextState: PersistedState) => {
    saveState(nextState);
    registerShortcuts();
    return loadState();
  });

  ipcMain.handle(
    'hone:set-api-key',
    (_e, { providerId, apiKey }: { providerId: string; apiKey: string }) => {
      setProviderApiKey(providerId, apiKey);
      return { ok: true };
    }
  );

  ipcMain.handle(
    'hone:test-provider',
    async (
      _e,
      {
        provider,
        model,
        tempApiKey,
      }: { provider: ProviderConfig; model: string; tempApiKey?: string }
    ) => {
      const key = tempApiKey?.trim() || getProviderApiKey(provider.id);
      return testProviderConnection({ provider, apiKey: key, model });
    }
  );

  ipcMain.handle(
    'hone:fetch-models',
    async (
      _e,
      { provider, tempApiKey }: { provider: ProviderConfig; tempApiKey?: string }
    ) => {
      const key = tempApiKey?.trim() || getProviderApiKey(provider.id);
      return fetchProviderModels({ provider, apiKey: key });
    }
  );

  ipcMain.handle(
    'hone:polish',
    async (
      event,
      payload: {
        text: string;
        sourceApp: string;
        tone?: ToneKey;
        tweakInstruction?: string;
        requestId?: string;
      }
    ) => {
      const state = loadState();
      const targetTone: ToneKey = payload.tone || 'natural';
      return executeWithProviderFallback(state, 'polish_fast', (candidate) =>
        runPolish({
          text: payload.text,
          sourceApp: payload.sourceApp,
          tone: targetTone,
          tweakInstruction: payload.tweakInstruction,
          provider: candidate.provider,
          apiKey: candidate.apiKey,
          model: candidate.model,
          temperature: candidate.temperature,
          roleProfile: state.settings.roleProfile,
          glossary: state.glossary,
          enableMasking: state.settings.enablePrivacyMasking,
          demoMode: state.settings.demoMode,
          onStream: payload.requestId
            ? (text) => {
                if (!event.sender.isDestroyed()) {
                  event.sender.send('hone:stream-chunk', {
                    requestId: payload.requestId,
                    mode: 'polish',
                    tone: targetTone,
                    text,
                  });
                }
              }
            : undefined,
        })
      );
    }
  );

  ipcMain.handle(
    'hone:quick-reply',
    async (
      event,
      payload: {
        receivedMessage: string;
        replyIntent: string;
        sourceApp: string;
        tone?: ToneKey;
        tweakInstruction?: string;
        requestId?: string;
      }
    ) => {
      const state = loadState();
      const targetTone: ToneKey = payload.tone || 'natural';
      return executeWithProviderFallback(state, 'polish_fast', (candidate) =>
        runQuickReply({
          receivedMessage: payload.receivedMessage,
          replyIntent: payload.replyIntent,
          sourceApp: payload.sourceApp,
          tone: targetTone,
          tweakInstruction: payload.tweakInstruction,
          provider: candidate.provider,
          apiKey: candidate.apiKey,
          model: candidate.model,
          temperature: candidate.temperature,
          roleProfile: state.settings.roleProfile,
          glossary: state.glossary,
          enableMasking: state.settings.enablePrivacyMasking,
          demoMode: state.settings.demoMode,
          onStream: payload.requestId
            ? (text) => {
                if (!event.sender.isDestroyed()) {
                  event.sender.send('hone:stream-chunk', {
                    requestId: payload.requestId,
                    mode: 'reply',
                    tone: targetTone,
                    text,
                  });
                }
              }
            : undefined,
        })
      );
    }
  );

  ipcMain.handle(
    'hone:explain',
    async (
      _e,
      payload: { originalText: string; adoptedText: string; adoptedTone: ToneKey }
    ) => {
      const state = loadState();
      return executeWithProviderFallback(state, 'polish_explain', (candidate) =>
        runExplain({
          originalText: payload.originalText,
          adoptedText: payload.adoptedText,
          adoptedTone: payload.adoptedTone,
          provider: candidate.provider,
          apiKey: candidate.apiKey,
          model: candidate.model,
          temperature: candidate.temperature,
          roleProfile: state.settings.roleProfile,
          enableMasking: state.settings.enablePrivacyMasking,
          demoMode: state.settings.demoMode,
        })
      );
    }
  );

  ipcMain.handle(
    'hone:summarize',
    async (event, payload: { text: string; requestId?: string }) => {
      const state = loadState();
      return executeWithProviderFallback(state, 'summarize_translate', (candidate) =>
        runSummarize({
          text: payload.text,
          provider: candidate.provider,
          apiKey: candidate.apiKey,
          model: candidate.model,
          temperature: candidate.temperature,
          roleProfile: state.settings.roleProfile,
          glossary: state.glossary,
          enableMasking: state.settings.enablePrivacyMasking,
          demoMode: state.settings.demoMode,
          onStream: payload.requestId
            ? (partial) => {
                if (!event.sender.isDestroyed()) {
                  event.sender.send('hone:stream-chunk', {
                    requestId: payload.requestId,
                    mode: 'summarize',
                    tldr: partial.tldr,
                    keyPoints: partial.keyPoints,
                    actionItems: partial.actionItems,
                  });
                }
              }
            : undefined,
        })
      );
    }
  );

  ipcMain.handle(
    'hone:translate',
    async (event, payload: { text: string; requestId?: string }) => {
      const state = loadState();
      return executeWithProviderFallback(state, 'summarize_translate', (candidate) =>
        runTranslate({
          text: payload.text,
          provider: candidate.provider,
          apiKey: candidate.apiKey,
          model: candidate.model,
          temperature: candidate.temperature,
          roleProfile: state.settings.roleProfile,
          glossary: state.glossary,
          enableMasking: state.settings.enablePrivacyMasking,
          demoMode: state.settings.demoMode,
          onStream: payload.requestId
            ? (partial) => {
                if (!event.sender.isDestroyed()) {
                  event.sender.send('hone:stream-chunk', {
                    requestId: payload.requestId,
                    mode: 'translate',
                    detectedDirection: partial.detectedDirection,
                    translatedText: partial.translatedText,
                  });
                }
              }
            : undefined,
        })
      );
    }
  );

  ipcMain.handle('hone:generate-review', async () => {
    const state = loadState();
    const report = await executeWithProviderFallback(state, 'weekly_review', (candidate) =>
      runWeeklyReview({
        records: state.records,
        provider: candidate.provider,
        apiKey: candidate.apiKey,
        model: candidate.model,
        temperature: candidate.temperature,
        roleProfile: state.settings.roleProfile,
        demoMode: state.settings.demoMode,
      })
    );
    const nextState: PersistedState = {
      ...state,
      reports: [report, ...state.reports],
    };
    saveState(nextState);
    return report;
  });

  ipcMain.handle('hone:save-record', (_e, record: PolishRecord) => {
    const state = loadState();
    const nextState: PersistedState = {
      ...state,
      records: [record, ...state.records],
    };
    saveState(nextState);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hone:records-updated');
    }
    return loadState();
  });

  ipcMain.handle('hone:replace-text', async (_e, text: string) => {
    return replaceSelectedText(text, () => {
      popoverWindow?.hide();
    });
  });

  ipcMain.handle('hone:copy-text', (_e, text: string) => {
    clipboard.writeText(text);
    return { ok: true };
  });

  ipcMain.handle('hone:hide-popover', () => {
    popoverWindow?.hide();
  });

  ipcMain.handle(
    'hone:resize-popover',
    (_e, { width, height }: { width: number; height: number }) => {
      if (!popoverWindow || popoverWindow.isDestroyed()) return;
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

  ipcMain.handle('hone:open-dashboard', (_e, tab?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      mainWindow = createDashboardWindow();
    }
    mainWindow.show();
    mainWindow.focus();
    if (tab) {
      mainWindow.webContents.send('hone:navigate-tab', tab);
    }
  });

  ipcMain.handle('hone:get-app-version', () => app.getVersion());

  ipcMain.handle('hone:check-updates', () => checkForUpdates());

  ipcMain.handle(
    'hone:install-update',
    (_e, payload: { downloadUrl: string; assetName: string }) =>
      downloadAndInstallUpdate({
        downloadUrl: payload.downloadUrl,
        assetName: payload.assetName,
        onProgress: (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('hone:update-progress', progress);
          }
        },
        onRequestQuit: () => {
          isQuitting = true;
          app.quit();
        },
      })
  );

  ipcMain.handle('hone:open-external', async (_e, url: string) => {
    await shell.openExternal(url);
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    setLlmFetch((input, init) => net.fetch(input, init));
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.hone.desktop');
      Menu.setApplicationMenu(null);
    }
    if (process.platform === 'darwin' && app.dock) {
      const dockImg = nativeImage.createFromPath(getAppIconPath());
      if (!dockImg.isEmpty()) {
        app.dock.setIcon(dockImg);
      }
    }
    registerIpc();
    mainWindow = createDashboardWindow();
    const initialState = loadState();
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
    });

    app.on('activate', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  disposeOsBridge();
  if (popoverWindow && !popoverWindow.isDestroyed()) {
    popoverWindow.destroy();
    popoverWindow = null;
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
