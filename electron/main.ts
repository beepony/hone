import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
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
  runSummarize,
  runTranslate,
  runWeeklyReview,
  testProviderConnection,
} from './llm';
import { captureSelectedText, replaceSelectedText } from './osBridge';
import { getProviderApiKey, loadState, saveState, setProviderApiKey } from './storage';
import { checkForUpdates, downloadAndInstallUpdate } from './updater';

const isDev = !app.isPackaged;
const DEV_SERVER_URL = 'http://localhost:5173';

let mainWindow: BrowserWindow | null = null;
let popoverWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function getWindowUrl(view: 'dashboard' | 'popover'): string {
  if (isDev) {
    return `${DEV_SERVER_URL}/?view=${view}`;
  }
  return `file://${path.join(__dirname, '../dist/index.html')}?view=${view}`;
}

function getAppIconPath(): string {
  return path.join(__dirname, '../build/icon.png');
}

function createDashboardWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1020,
    height: 740,
    minWidth: 820,
    minHeight: 600,
    title: 'Retouch',
    icon: getAppIconPath(),
    backgroundColor: '#FAF9F7',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 20, y: 24 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadURL(getWindowUrl('dashboard'));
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
    width: 344,
    height: 68,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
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

  const captured = await captureSelectedText();
  const isCapsule = mode === 'polish';
  positionPopoverNearCursor(
    popoverWindow,
    isCapsule ? 344 : 584,
    isCapsule ? 68 : 556
  );
  popoverWindow.show();
  popoverWindow.focus();
  popoverWindow.webContents.send('retouch:captured', {
    text: captured.text,
    sourceApp: captured.sourceApp,
    mode,
    stage: isCapsule ? 'capsule' : 'expanded',
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const state = loadState();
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
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const state = loadState();
  const polishKey = state.settings.polishShortcut || 'CommandOrControl+Shift+R';
  const summarizeKey = state.settings.summarizeShortcut || 'CommandOrControl+Shift+T';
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
      label: '退出 Retouch',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 204 200" fill="none"><line x1="185" y1="18" x2="185" y2="184" stroke="#000000" stroke-width="10" stroke-linecap="round"/><path fill="#000000" fill-rule="evenodd" d="M27.0 186.1 C27.0 186.1 29.9 187.3 32.1 187.8 C34.3 188.4 34.1 188.5 36.9 188.6 C39.8 188.7 41.6 188.8 45.1 188.4 C48.7 188.0 47.7 188.5 53.2 186.9 C58.7 185.2 61.7 184.6 70.2 180.8 C78.7 177.0 92.0 169.6 92.0 169.6 L98.2 177.0 C98.2 177.0 94.0 177.9 91.4 179.1 C88.9 180.3 86.7 182.5 86.7 182.5 C86.7 182.5 89.6 181.4 93.7 180.8 C97.8 180.2 100.3 180.0 105.3 179.9 C110.3 179.7 111.9 179.9 116.5 180.2 C121.1 180.6 126.1 181.5 126.1 181.5 C126.1 181.5 121.3 178.7 117.6 177.6 C113.9 176.5 112.5 179.6 109.3 176.4 C106.1 173.1 103.0 163.0 103.0 163.0 C103.0 163.0 111.5 157.3 116.9 152.4 C122.3 147.5 124.3 144.9 127.8 140.8 C131.2 136.7 130.6 137.1 132.7 133.7 C134.8 130.3 135.3 129.9 137.1 125.5 C139.0 121.1 140.0 118.5 141.1 113.7 C142.2 108.8 142.3 108.1 142.3 103.3 C142.3 98.5 142.1 96.5 141.1 91.7 C140.1 86.8 140.5 87.3 137.7 81.4 C134.8 75.4 130.3 68.9 128.0 64.5 C125.8 60.1 127.4 62.9 127.4 61.2 C127.4 59.6 127.2 59.2 128.0 57.2 C128.8 55.1 129.7 53.6 131.1 52.0 C132.4 50.4 126.0 52.2 134.3 49.7 C142.6 47.3 160.6 43.1 168.7 40.9 C176.9 38.6 171.4 39.6 171.4 39.6 L171.2 37.9 C171.2 37.9 143.7 33.7 135.1 31.4 C126.5 29.0 133.8 29.2 132.1 27.4 C130.5 25.6 129.6 24.8 127.6 23.2 C125.5 21.7 125.3 21.5 122.8 20.4 C120.3 19.3 118.9 18.9 116.4 18.3 C113.9 17.6 114.1 17.7 111.5 17.5 C108.8 17.4 109.6 17.0 104.5 17.5 C99.3 18.0 93.3 19.3 88.1 19.7 C82.8 20.1 84.2 20.0 80.6 19.3 C77.1 18.7 75.6 18.5 72.0 16.7 C68.4 15.0 64.4 11.4 64.4 11.4 C64.4 11.4 64.6 14.5 65.7 17.3 C66.8 20.0 67.1 20.8 69.3 23.9 C71.6 27.0 73.2 28.7 76.0 31.4 C78.8 34.0 80.4 32.9 82.0 36.0 C83.5 39.1 81.5 39.5 83.0 45.5 C84.5 51.6 87.5 57.8 88.7 63.3 C89.9 68.8 89.2 67.1 88.5 70.4 C87.7 73.7 87.6 74.6 85.3 78.4 C82.9 82.3 80.7 83.7 77.9 87.8 C75.1 91.9 75.2 91.3 72.4 97.0 C69.5 102.6 67.7 106.0 64.9 113.6 C62.1 121.1 61.4 124.2 59.6 131.3 C57.8 138.5 57.7 139.8 56.7 146.0 C55.8 152.2 56.2 154.5 55.1 159.6 C54.1 164.6 53.6 165.4 51.9 169.0 C50.2 172.5 49.6 173.3 47.5 175.8 C45.4 178.4 45.0 178.7 42.4 180.6 C39.7 182.4 38.9 183.0 35.5 184.2 C32.1 185.4 27.0 186.1 27.0 186.1 Z M123.4 24.9 C123.4 24.9 118.7 23.4 115.2 23.4 C111.7 23.3 110.7 23.4 107.4 24.8 C104.2 26.1 103.1 26.9 100.4 29.3 C97.6 31.8 97.5 34.9 95.0 36.0 C92.6 37.0 91.8 35.3 89.1 34.2 C86.5 33.1 85.6 32.8 82.8 31.0 C80.0 29.2 79.0 28.4 76.4 26.0 C73.7 23.6 71.0 20.0 71.0 20.0 C71.0 20.0 75.7 21.9 78.3 22.6 C80.9 23.3 79.9 23.2 82.7 23.4 C85.5 23.5 86.1 23.7 91.0 23.2 C96.0 22.7 100.4 21.6 105.1 21.1 C109.9 20.7 109.5 20.9 112.6 21.3 C115.6 21.7 116.6 22.0 119.0 22.9 C121.4 23.7 123.4 24.9 123.4 24.9 Z M127.9 28.4 C129.6 30.0 131.8 33.6 131.8 33.6 C131.8 33.6 129.6 34.1 126.9 36.4 C124.1 38.6 119.2 43.9 119.2 43.9 L126.6 47.5 C126.6 47.5 120.4 49.8 117.5 51.2 C114.6 52.7 114.9 52.7 113.3 54.3 C111.7 55.9 111.1 56.8 110.3 58.7 C109.4 60.6 109.5 61.0 109.5 62.9 C109.5 64.8 109.7 65.4 110.5 67.2 C111.2 69.0 109.8 68.0 113.0 71.0 C116.1 74.0 121.5 77.9 124.7 80.8 C127.9 83.6 126.2 82.0 127.6 84.0 C128.9 86.0 129.9 87.4 131.0 89.8 C132.2 92.1 132.8 94.6 132.8 94.6 C132.8 94.6 133.5 93.2 133.7 90.1 C133.8 87.0 133.3 80.6 133.3 80.6 C133.3 80.6 136.2 86.6 137.1 90.5 C138.0 94.4 137.7 94.7 137.3 98.3 C136.9 102.0 136.6 103.4 135.4 107.1 C134.2 110.8 134.0 111.4 131.8 115.2 C129.5 119.0 128.1 120.9 125.1 124.4 C122.0 127.9 117.8 131.1 117.8 131.1 C117.8 131.1 120.8 126.0 122.0 121.5 C123.3 117.0 123.3 114.6 123.4 110.6 C123.5 106.7 123.7 107.3 122.6 103.3 C121.5 99.3 119.7 96.9 118.5 92.5 C117.3 88.0 117.8 86.1 117.1 83.1 C116.3 80.1 116.1 80.6 115.0 78.9 C113.8 77.2 113.7 76.8 111.9 75.4 C110.2 74.0 109.0 73.4 107.2 72.6 C105.3 71.8 104.6 72.9 103.4 71.9 C102.2 70.9 102.8 69.9 101.8 68.2 C100.8 66.5 101.2 66.3 98.8 64.0 C96.4 61.7 93.6 61.8 90.9 57.7 C88.2 53.5 86.6 45.1 86.6 45.1 C86.6 45.1 89.2 48.4 91.8 50.2 C94.4 52.0 95.3 52.5 98.3 53.3 C101.3 54.0 102.2 54.0 105.5 53.6 C108.7 53.2 113.1 51.6 113.1 51.6 C113.1 51.6 107.9 51.1 105.7 50.6 C103.5 50.1 104.5 50.3 103.2 49.5 C102.0 48.6 101.3 48.6 100.0 46.8 C98.7 45.0 97.8 43.4 97.1 41.2 C96.5 39.1 96.8 38.6 96.9 37.1 C97.1 35.6 96.5 36.3 97.9 34.5 C99.3 32.6 100.6 30.6 103.4 28.6 C106.3 26.5 108.2 26.0 110.9 25.1 C113.6 24.3 113.6 24.6 115.6 24.5 C117.7 24.5 118.4 24.6 120.3 24.9 C122.2 25.3 122.6 25.3 124.3 26.1 C126.0 26.8 126.3 26.7 127.9 28.4 Z M112.2 39.4 C113.4 40.3 114.7 41.0 116.3 41.5 C117.9 41.9 118.2 41.5 119.3 41.3 C120.4 41.0 120.4 41.4 121.3 40.3 C122.2 39.3 123.1 38.0 123.6 36.5 C124.1 35.1 123.9 34.9 123.5 33.7 C123.2 32.4 122.9 31.9 122.1 30.9 C121.2 29.9 120.5 29.6 119.6 29.1 C118.6 28.7 118.6 28.8 117.6 28.7 C116.6 28.7 116.0 28.6 114.9 29.0 C113.7 29.3 113.3 29.6 112.4 30.5 C111.5 31.3 111.3 32.1 110.9 33.0 C110.5 33.9 110.6 33.6 110.6 34.6 C110.7 35.6 110.7 36.3 111.0 37.4 C111.4 38.4 111.0 38.5 112.2 39.4 Z M117.1 31.6 C117.1 31.6 117.6 33.5 117.5 34.2 C117.4 35.0 117.2 34.8 116.6 35.0 C116.0 35.1 115.5 35.3 114.8 34.9 C114.2 34.6 113.9 34.0 113.7 33.4 C113.5 32.7 113.8 32.5 114.1 32.0 C114.4 31.5 114.5 31.3 115.1 31.2 C115.8 31.2 117.1 31.6 117.1 31.6 Z M109.6 78.1 C111.1 79.6 112.2 80.4 113.3 83.1 C114.4 85.8 114.5 87.8 114.6 90.4 C114.8 93.0 114.5 92.8 114.0 95.0 C113.5 97.2 113.9 97.2 112.3 100.3 C110.7 103.5 109.9 105.5 106.8 109.5 C103.6 113.5 102.8 114.5 98.0 118.6 C93.3 122.7 90.9 124.5 85.3 128.2 C79.6 131.8 77.7 132.7 72.5 135.2 C67.3 137.7 61.7 139.4 61.7 139.4 C61.7 139.4 60.2 136.4 62.9 134.0 C65.7 131.6 68.8 131.7 74.2 128.6 C79.6 125.4 82.6 123.3 87.6 119.6 C92.5 115.9 93.7 114.6 96.9 111.8 C100.0 109.0 99.7 109.3 101.8 106.8 C104.0 104.4 106.6 100.7 106.6 100.7 C106.6 100.7 101.5 105.9 97.3 109.5 C93.0 113.1 91.5 114.1 87.2 116.9 C82.8 119.8 82.5 120.1 77.4 122.5 C72.4 124.8 64.3 127.8 64.3 127.8 C64.3 127.8 64.1 123.9 66.3 121.8 C68.4 119.6 70.7 120.0 74.0 118.1 C77.4 116.2 78.7 115.1 81.5 113.1 C84.2 111.1 83.5 111.8 86.4 108.9 C89.3 106.1 94.6 100.0 94.6 100.0 C94.6 100.0 89.3 104.8 83.5 108.2 C77.8 111.5 68.6 115.0 68.6 115.0 C68.6 115.0 72.1 105.3 75.2 99.1 C78.4 92.8 79.7 90.9 82.8 86.7 C85.9 82.4 87.1 81.8 89.3 79.8 C91.5 77.8 91.1 78.4 92.7 77.5 C94.4 76.7 94.5 76.3 97.0 75.8 C99.4 75.4 101.8 75.4 103.9 75.5 C106.0 75.5 105.3 75.6 106.6 76.2 C107.9 76.8 108.2 76.6 109.6 78.1 Z M118.6 94.7 C118.6 94.7 120.1 98.0 120.9 101.0 C121.6 104.0 121.8 105.0 122.0 108.2 C122.2 111.3 122.2 112.3 121.8 115.3 C121.5 118.3 121.3 119.3 120.5 121.9 C119.8 124.4 119.6 124.8 118.4 127.0 C117.2 129.3 116.8 130.1 115.0 132.2 C113.2 134.3 112.6 134.9 110.0 136.6 C107.5 138.2 103.3 139.8 103.3 139.8 C103.3 139.8 106.6 133.8 108.9 128.9 C111.2 124.0 111.8 122.7 113.6 117.5 C115.5 112.3 116.0 110.5 117.1 105.5 C118.2 100.4 118.6 94.7 118.6 94.7 Z M138.6 98.5 C138.6 98.5 138.9 104.6 138.3 109.3 C137.6 113.9 137.2 115.1 135.6 119.6 C133.9 124.1 133.3 125.3 130.8 129.7 C128.3 134.1 127.6 135.2 124.1 139.4 C120.7 143.7 119.2 145.2 115.2 149.0 C111.1 152.7 110.3 153.3 105.8 156.6 C101.4 159.8 100.5 160.4 94.8 163.8 C89.1 167.2 80.0 172.0 80.0 172.0 C80.0 172.0 88.0 163.1 92.9 156.4 C97.8 149.7 98.7 145.5 102.3 141.6 C105.9 137.7 106.2 140.1 109.1 138.7 C111.9 137.2 112.5 136.8 115.2 134.8 C117.9 132.9 118.3 132.8 121.3 129.9 C124.2 127.1 126.2 125.0 128.7 121.9 C131.2 118.8 131.2 118.5 132.7 116.0 C134.2 113.5 134.1 114.5 135.4 110.6 C136.7 106.8 138.6 98.5 138.6 98.5 Z M44.5 183.2 C44.5 183.2 47.7 180.8 49.8 178.5 C51.9 176.2 52.4 175.2 54.0 172.6 C55.5 169.9 55.8 169.5 56.9 166.5 C58.0 163.5 56.3 161.2 59.0 159.0 C61.7 156.7 69.1 156.2 69.1 156.2 C69.1 156.2 68.6 158.3 67.5 160.6 C66.5 162.8 66.0 163.9 64.3 166.5 C62.6 169.1 62.5 169.6 59.9 172.4 C57.3 175.2 55.4 176.9 52.5 179.1 C49.5 181.2 46.4 182.2 46.4 182.2 C46.4 182.2 46.1 182.9 48.1 181.9 C50.1 180.9 52.4 179.9 55.5 177.5 C58.6 175.2 59.4 174.5 62.2 171.3 C65.0 168.0 66.0 166.3 68.1 162.7 C70.2 159.1 68.9 157.7 71.6 154.9 C74.4 152.1 80.6 150.0 80.6 150.0 C80.6 150.0 79.7 153.3 78.4 156.2 C77.1 159.1 77.1 159.7 74.8 163.1 C72.5 166.4 71.6 167.8 67.9 171.2 C64.2 174.6 61.6 176.3 58.0 178.5 C54.4 180.7 54.5 180.3 51.5 181.3 C48.5 182.4 44.5 183.2 44.5 183.2 Z M99.5 165.2 L104.8 176.4 C104.8 176.4 104.7 178.3 102.7 176.4 C100.6 174.5 95.6 167.8 95.6 167.8 L99.5 165.2 Z"/></svg>`;
  const img = nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(iconSvg).toString('base64')}`
  );
  img.setTemplateImage(true);

  tray = new Tray(img);
  tray.setToolTip('Retouch — 英文润色与表达成长助手');
  updateTrayMenu();
}

function resolveRoute(state: PersistedState, task: TaskType) {
  const route = state.routes[task];
  const provider =
    state.providers.find((p) => p.id === route.providerId) || state.providers[0];
  const apiKey = getProviderApiKey(provider.id);
  return { route, provider, apiKey };
}

function registerIpc() {
  ipcMain.handle('retouch:get-state', () => loadState());

  ipcMain.handle('retouch:save-state', (_e, nextState: PersistedState) => {
    saveState(nextState);
    registerShortcuts();
    return loadState();
  });

  ipcMain.handle(
    'retouch:set-api-key',
    (_e, { providerId, apiKey }: { providerId: string; apiKey: string }) => {
      setProviderApiKey(providerId, apiKey);
      return { ok: true };
    }
  );

  ipcMain.handle(
    'retouch:test-provider',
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
    'retouch:fetch-models',
    async (
      _e,
      { provider, tempApiKey }: { provider: ProviderConfig; tempApiKey?: string }
    ) => {
      const key = tempApiKey?.trim() || getProviderApiKey(provider.id);
      return fetchProviderModels({ provider, apiKey: key });
    }
  );

  ipcMain.handle(
    'retouch:polish',
    async (
      _e,
      payload: { text: string; sourceApp: string; tone?: ToneKey; tweakInstruction?: string }
    ) => {
      const state = loadState();
      const { route, provider, apiKey } = resolveRoute(state, 'polish_fast');
      return runPolish({
        text: payload.text,
        sourceApp: payload.sourceApp,
        tone: payload.tone || 'natural',
        tweakInstruction: payload.tweakInstruction,
        provider,
        apiKey,
        model: route.modelId,
        temperature: route.temperature,
        roleProfile: state.settings.roleProfile,
        glossary: state.glossary,
        enableMasking: state.settings.enablePrivacyMasking,
        demoMode: state.settings.demoMode,
      });
    }
  );

  ipcMain.handle(
    'retouch:explain',
    async (
      _e,
      payload: { originalText: string; adoptedText: string; adoptedTone: ToneKey }
    ) => {
      const state = loadState();
      const { route, provider, apiKey } = resolveRoute(state, 'polish_explain');
      return runExplain({
        originalText: payload.originalText,
        adoptedText: payload.adoptedText,
        adoptedTone: payload.adoptedTone,
        provider,
        apiKey,
        model: route.modelId,
        temperature: route.temperature,
        roleProfile: state.settings.roleProfile,
        enableMasking: state.settings.enablePrivacyMasking,
        demoMode: state.settings.demoMode,
      });
    }
  );

  ipcMain.handle('retouch:summarize', async (_e, payload: { text: string }) => {
    const state = loadState();
    const { route, provider, apiKey } = resolveRoute(state, 'summarize_translate');
    return runSummarize({
      text: payload.text,
      provider,
      apiKey,
      model: route.modelId,
      temperature: route.temperature,
      roleProfile: state.settings.roleProfile,
      glossary: state.glossary,
      enableMasking: state.settings.enablePrivacyMasking,
      demoMode: state.settings.demoMode,
    });
  });

  ipcMain.handle('retouch:translate', async (_e, payload: { text: string }) => {
    const state = loadState();
    const { route, provider, apiKey } = resolveRoute(state, 'summarize_translate');
    return runTranslate({
      text: payload.text,
      provider,
      apiKey,
      model: route.modelId,
      temperature: route.temperature,
      roleProfile: state.settings.roleProfile,
      glossary: state.glossary,
      enableMasking: state.settings.enablePrivacyMasking,
      demoMode: state.settings.demoMode,
    });
  });

  ipcMain.handle('retouch:generate-review', async () => {
    const state = loadState();
    const { route, provider, apiKey } = resolveRoute(state, 'weekly_review');
    const report = await runWeeklyReview({
      records: state.records,
      provider,
      apiKey,
      model: route.modelId,
      temperature: route.temperature,
      roleProfile: state.settings.roleProfile,
      demoMode: state.settings.demoMode,
    });
    const nextState: PersistedState = {
      ...state,
      reports: [report, ...state.reports],
    };
    saveState(nextState);
    return report;
  });

  ipcMain.handle('retouch:save-record', (_e, record: PolishRecord) => {
    const state = loadState();
    const nextState: PersistedState = {
      ...state,
      records: [record, ...state.records],
    };
    saveState(nextState);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('retouch:records-updated');
    }
    return loadState();
  });

  ipcMain.handle('retouch:replace-text', async (_e, text: string) => {
    return replaceSelectedText(text, () => {
      popoverWindow?.hide();
    });
  });

  ipcMain.handle('retouch:copy-text', (_e, text: string) => {
    clipboard.writeText(text);
    return { ok: true };
  });

  ipcMain.handle('retouch:hide-popover', () => {
    popoverWindow?.hide();
  });

  ipcMain.handle(
    'retouch:resize-popover',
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

  ipcMain.handle('retouch:open-dashboard', (_e, tab?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      mainWindow = createDashboardWindow();
    }
    mainWindow.show();
    mainWindow.focus();
    if (tab) {
      mainWindow.webContents.send('retouch:navigate-tab', tab);
    }
  });

  ipcMain.handle('retouch:get-app-version', () => app.getVersion());

  ipcMain.handle('retouch:check-updates', () => checkForUpdates());

  ipcMain.handle(
    'retouch:install-update',
    (_e, payload: { downloadUrl: string; assetName: string }) =>
      downloadAndInstallUpdate({
        downloadUrl: payload.downloadUrl,
        assetName: payload.assetName,
        onProgress: (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('retouch:update-progress', progress);
          }
        },
        onRequestQuit: () => {
          isQuitting = true;
          app.quit();
        },
      })
  );

  ipcMain.handle('retouch:open-external', async (_e, url: string) => {
    await shell.openExternal(url);
  });
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) {
    const dockImg = nativeImage.createFromPath(getAppIconPath());
    if (!dockImg.isEmpty()) {
      app.dock.setIcon(dockImg);
    }
  }
  registerIpc();
  mainWindow = createDashboardWindow();
  popoverWindow = createPopoverWindow();
  createTray();
  registerShortcuts();

  app.on('activate', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (popoverWindow && !popoverWindow.isDestroyed()) {
    popoverWindow.destroy();
    popoverWindow = null;
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
