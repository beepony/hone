import { app, net, shell } from 'electron';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UpdateCheckResult, UpdateProgress } from '../src/types';

const GITHUB_REPO = 'beepony/hone';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const LATEST_RELEASE_WEB = `https://github.com/${GITHUB_REPO}/releases/latest`;
const TRUSTED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;
const MAX_UPDATE_BYTES = 350 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;

interface VerifiedUpdateAsset {
  version: string;
  assetName: string;
  downloadUrl: string;
}

let lastVerifiedUpdate: VerifiedUpdateAsset | null = null;

function isTrustedGitHubDownloadHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'github.com' ||
    host === 'objects.githubusercontent.com' ||
    host === 'release-assets.githubusercontent.com' ||
    host.endsWith('.githubusercontent.com')
  );
}

function validateTrustedDownloadUrl(rawUrl: string, allowRedirectHost = false): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('更新下载地址格式无效');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('为保障安全，更新仅允许通过 HTTPS 下载');
  }
  if (!allowRedirectHost) {
    if (!parsed.href.startsWith(TRUSTED_DOWNLOAD_PREFIX)) {
      throw new Error('更新下载地址不在官方 GitHub Release 白名单内');
    }
  } else if (!isTrustedGitHubDownloadHost(parsed.hostname)) {
    throw new Error(`拒绝从非可信域名下载更新：${parsed.hostname}`);
  }
  return parsed.href;
}

function sanitizeUpdateAssetName(rawName: string): string {
  const base = path.basename(rawName || '').trim();
  if (!base || base !== rawName.trim() || !/^Hone-[0-9A-Za-z._-]+\.(dmg|exe)$/i.test(base)) {
    throw new Error('更新包文件名不合法，已中止安装');
  }
  return base;
}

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

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function pickPlatformAsset(assets: GitHubReleaseAsset[]): GitHubReleaseAsset | undefined {
  if (process.platform === 'darwin') {
    const archSuffix = process.arch === 'arm64' ? 'mac-arm64.dmg' : 'mac-x64.dmg';
    return (
      assets.find((a) => a.name.toLowerCase().endsWith(archSuffix)) ||
      assets.find((a) => a.name.toLowerCase().endsWith('.dmg'))
    );
  }
  if (process.platform === 'win32') {
    return (
      assets.find((a) => a.name.toLowerCase().endsWith('.exe')) ||
      assets.find((a) => a.name.toLowerCase().includes('win'))
    );
  }
  return undefined;
}

function buildExpectedAsset(version: string, tagName: string): {
  assetName?: string;
  downloadUrl?: string;
} {
  let assetName: string | undefined;
  if (process.platform === 'darwin') {
    assetName =
      process.arch === 'arm64'
        ? `Hone-${version}-mac-arm64.dmg`
        : `Hone-${version}-mac-x64.dmg`;
  } else if (process.platform === 'win32') {
    assetName = `Hone-${version}-win-x64-setup.exe`;
  }
  if (!assetName) return {};
  return {
    assetName,
    downloadUrl: `https://github.com/${GITHUB_REPO}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(assetName)}`,
  };
}

async function checkForUpdatesViaWeb(currentVersion: string): Promise<UpdateCheckResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await net.fetch(LATEST_RELEASE_WEB, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'text/html',
        'User-Agent': `Hone/${currentVersion}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const finalUrl = res.url || '';
    const tagMatch = finalUrl.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!tagMatch?.[1]) return null;

    const tagName = decodeURIComponent(tagMatch[1]);
    const latestVersion = normalizeVersion(tagName);
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const { assetName, downloadUrl } = buildExpectedAsset(latestVersion, tagName);
    if (hasUpdate && assetName && downloadUrl) {
      lastVerifiedUpdate = { version: latestVersion, assetName, downloadUrl };
    }

    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: finalUrl,
      assetName,
      downloadUrl,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  let apiError = '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await net.fetch(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Hone/${currentVersion}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as GitHubReleaseResponse;
      const latestVersion = normalizeVersion(data.tag_name || currentVersion);
      const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
      const asset = pickPlatformAsset(data.assets || []);
      if (hasUpdate && asset?.name && asset?.browser_download_url) {
        try {
          lastVerifiedUpdate = {
            version: latestVersion,
            assetName: sanitizeUpdateAssetName(asset.name),
            downloadUrl: validateTrustedDownloadUrl(asset.browser_download_url),
          };
        } catch {
          lastVerifiedUpdate = null;
        }
      }

      return {
        currentVersion,
        latestVersion,
        hasUpdate,
        releaseUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases`,
        releaseNotes: data.body || '',
        assetName: asset?.name,
        downloadUrl: asset?.browser_download_url,
      };
    }
    apiError = `检查更新失败（HTTP ${res.status}）`;
  } catch (err) {
    apiError = err instanceof Error ? err.message : '网络请求失败';
  }

  const webFallback = await checkForUpdatesViaWeb(currentVersion);
  if (webFallback) {
    return webFallback;
  }

  return {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
    error: apiError || '检查更新失败',
  };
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
      child.unref();

      onProgress({ stage: 'restarting', percent: 100, message: '正在应用更新并重启 Hone…' });
      setTimeout(() => onRequestQuit(), 350);
      return { ok: true, message: '正在安装更新并重启' };
    }

    if (process.platform === 'win32') {
      const child = spawn(filePath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      onProgress({ stage: 'restarting', percent: 100, message: '已启动安装程序，正在退出旧版本…' });
      setTimeout(() => onRequestQuit(), 350);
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
