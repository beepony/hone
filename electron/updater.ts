import { app, net, shell } from 'electron';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UpdateCheckResult, UpdateProgress } from '../src/types';
import {
  compareSemver,
  resolveUpdateCheck,
  sanitizeUpdateAssetName,
  validateTrustedDownloadUrl,
  type UpdaterHttpTransport,
  type VerifiedUpdateAsset,
} from './updater-core';

export { compareSemver };

const MAX_UPDATE_BYTES = 350 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;

let lastVerifiedUpdate: VerifiedUpdateAsset | null = null;

const MAC_UPDATE_SCRIPT = `#!/usr/bin/env bash
set -euo pipefail
APP_PID="$1"
DMG_FILE="$2"
TARGET_APP="$3"
LEGACY_APP="$4"
TMP_DIR="$5"
BACKUP_APP=""
MOUNT_DIR=""

cleanup() {
  if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR" ]]; then
    hdiutil detach "$MOUNT_DIR" -quiet || true
  fi
  if [[ -n "$BACKUP_APP" && -d "$BACKUP_APP" && ! -d "$TARGET_APP" ]]; then
    mv "$BACKUP_APP" "$TARGET_APP" || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

for _ in $(seq 1 40); do
  if ! kill -0 "$APP_PID" 2>/dev/null; then
    break
  fi
  sleep 0.25
done

MOUNT_DIR="$(hdiutil attach "$DMG_FILE" -nobrowse | awk -F'\t' '/\\/Volumes\\// {print $NF; exit}')"
if [[ -z "$MOUNT_DIR" || ! -d "$MOUNT_DIR/Hone.app" ]]; then
  exit 1
fi

STAGED_APP="$TMP_DIR/Hone.app"
ditto "$MOUNT_DIR/Hone.app" "$STAGED_APP"
xattr -cr "$STAGED_APP" >/dev/null 2>&1 || true

SIGN_IDENTITY="Hone Local Sign"
if security find-identity -p codesigning 2>/dev/null | grep -Fq "\\"$SIGN_IDENTITY\\""; then
  codesign --force --deep --sign "$SIGN_IDENTITY" "$STAGED_APP" >/dev/null 2>&1 || true
fi

if [[ -d "$TARGET_APP" ]]; then
  BACKUP_APP="\${TARGET_APP}.backup.\$\$"
  mv "$TARGET_APP" "$BACKUP_APP"
fi

if mv "$STAGED_APP" "$TARGET_APP"; then
  if [[ -n "$BACKUP_APP" && -d "$BACKUP_APP" ]]; then
    rm -rf "$BACKUP_APP"
    BACKUP_APP=""
  fi
  if [[ -n "$LEGACY_APP" && "$LEGACY_APP" != "$TARGET_APP" && -d "$LEGACY_APP" ]]; then
    rm -rf "$LEGACY_APP"
  fi
  open -a "$TARGET_APP"
else
  if [[ -n "$BACKUP_APP" && -d "$BACKUP_APP" ]]; then
    mv "$BACKUP_APP" "$TARGET_APP" || true
    BACKUP_APP=""
  fi
  exit 1
fi
`;

function resolveRedirectViaNetRequest(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const req = net.request({
      url,
      method: 'HEAD',
      redirect: 'manual',
    });

    const timer = setTimeout(() => {
      try {
        req.abort();
      } catch {
        // ignore abort error
      }
      finish(null);
    }, timeoutMs);

    for (const [key, value] of Object.entries(headers)) {
      req.setHeader(key, value);
    }

    req.on('redirect', (_statusCode, _method, redirectUrl) => {
      try {
        req.abort();
      } catch {
        // ignore abort error
      }
      finish(redirectUrl || null);
    });

    req.on('response', (res) => {
      const locHeader = res.headers.location;
      const location = Array.isArray(locHeader) ? locHeader[0] : locHeader;
      finish(typeof location === 'string' && location ? location : null);
    });

    req.on('error', () => finish(null));
    req.end();
  });
}

const electronTransport: UpdaterHttpTransport = {
  fetch: (url, init) => net.fetch(url, init),
  resolveRedirectLocation: resolveRedirectViaNetRequest,
};

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  const { result, verifiedAsset } = await resolveUpdateCheck({
    currentVersion,
    platform: process.platform,
    arch: process.arch,
    transport: electronTransport,
  });
  lastVerifiedUpdate = verifiedAsset;
  return result;
}

function resolveCurrentMacAppBundlePath(): string | undefined {
  if (app.isPackaged) {
    const resolved = path.resolve(process.execPath, '../../..');
    if (resolved.endsWith('.app')) {
      return resolved;
    }
  }
  return undefined;
}

export async function downloadAndInstallUpdate(params: {
  downloadUrl: string;
  assetName: string;
  onProgress: (progress: UpdateProgress) => void;
  onRequestQuit: () => void;
}): Promise<{ ok: boolean; message: string }> {
  const { onProgress, onRequestQuit } = params;
  let tmpDir = '';

  try {
    const verified = lastVerifiedUpdate;
    if (!verified) {
      throw new Error('请先执行检查更新以获取官方版本信息');
    }
    if (params.downloadUrl && params.downloadUrl !== verified.downloadUrl) {
      throw new Error('更新请求地址与已校验的官方发布信息不匹配');
    }
    const safeDownloadUrl = validateTrustedDownloadUrl(verified.downloadUrl);
    const safeAssetName = sanitizeUpdateAssetName(verified.assetName);

    onProgress({ stage: 'downloading', percent: 0, message: `正在下载 ${safeAssetName}…` });

    const controller = new AbortController();
    const downloadTimer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
    const res = await net.fetch(safeDownloadUrl, {
      headers: { 'User-Agent': `Hone/${app.getVersion()}` },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      clearTimeout(downloadTimer);
      const msg = `下载失败（HTTP ${res.status}）`;
      onProgress({ stage: 'error', message: msg });
      return { ok: false, message: msg };
    }
    if (res.url) {
      validateTrustedDownloadUrl(res.url, true);
    }

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hone-update-'));
    const filePath = path.resolve(tmpDir, safeAssetName);
    if (!filePath.startsWith(path.resolve(tmpDir) + path.sep)) {
      clearTimeout(downloadTimer);
      throw new Error('检测到非法更新路径，已中止下载');
    }
    const totalBytes = Number(res.headers.get('content-length') || 0);
    if (totalBytes > MAX_UPDATE_BYTES) {
      clearTimeout(downloadTimer);
      throw new Error('更新包体积超过安全限制，已中止下载');
    }

    const fileStream = fs.createWriteStream(filePath, { mode: 0o600 });
    let streamError: Error | null = null;
    fileStream.on('error', (err) => {
      streamError = err;
    });
    const reader = res.body.getReader();
    let received = 0;
    let lastPercent = -1;

    try {
      while (true) {
        if (streamError) throw streamError;
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          if (received > MAX_UPDATE_BYTES) {
            controller.abort();
            throw new Error('更新包体积超过安全限制，已中止下载');
          }
          const canContinue = fileStream.write(Buffer.from(value));
          if (!canContinue) {
            await once(fileStream, 'drain');
          }
          if (totalBytes > 0) {
            const percent = Math.min(99, Math.round((received / totalBytes) * 100));
            if (percent !== lastPercent) {
              lastPercent = percent;
              onProgress({
                stage: 'downloading',
                percent,
                message: `正在下载更新 ${percent}%…`,
              });
            }
          }
        }
      }
    } finally {
      clearTimeout(downloadTimer);
    }

    await new Promise<void>((resolve, reject) => {
      if (streamError) {
        reject(streamError);
        return;
      }
      fileStream.on('finish', () => resolve());
      fileStream.on('error', reject);
      fileStream.end();
    });

    if (received <= 0) {
      throw new Error('下载的更新包为空，请稍后重试');
    }

    onProgress({ stage: 'installing', percent: 100, message: '下载完成，正在安装并重启…' });

    if (process.platform === 'darwin') {
      if (!app.isPackaged) {
        await shell.openPath(filePath);
        onProgress({ stage: 'idle', message: '开发模式已打开 DMG 安装包' });
        return { ok: true, message: '开发模式已打开 DMG 安装包' };
      }

      const currentApp = resolveCurrentMacAppBundlePath();
      const targetApp = currentApp
        ? path.join(path.dirname(currentApp), 'Hone.app')
        : '/Applications/Hone.app';
      const legacyApp = currentApp && currentApp !== targetApp ? currentApp : '';
      const scriptPath = path.join(tmpDir, 'apply-update.sh');
      fs.writeFileSync(scriptPath, MAC_UPDATE_SCRIPT, { mode: 0o700 });
      const child = spawn(
        '/bin/bash',
        [scriptPath, String(process.pid), filePath, targetApp, legacyApp, tmpDir],
        {
          detached: true,
          stdio: 'ignore',
        }
      );
      child.on('error', () => {
        // detached script error is handled out-of-process
      });
      child.unref();

      onProgress({ stage: 'restarting', percent: 100, message: '正在应用更新并重启 Hone…' });
      setTimeout(() => onRequestQuit(), 350);
      return { ok: true, message: '正在安装更新并重启' };
    }

    if (process.platform === 'win32') {
      const openError = await shell.openPath(filePath);
      if (openError) {
        throw new Error(`启动 Windows 安装程序失败：${openError}`);
      }
      onProgress({ stage: 'restarting', percent: 100, message: '已启动安装程序，正在退出旧版本…' });
      setTimeout(() => onRequestQuit(), 500);
      return { ok: true, message: '已启动更新安装程序' };
    }

    await shell.openPath(filePath);
    return { ok: true, message: '已下载安装包' };
  } catch (err) {
    if (tmpDir && fs.existsSync(tmpDir)) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
    const msg = err instanceof Error ? err.message : '更新安装失败';
    onProgress({ stage: 'error', message: msg });
    return { ok: false, message: msg };
  }
}
