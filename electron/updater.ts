import { app, net, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UpdateCheckResult, UpdateProgress } from '../src/types';

const GITHUB_REPO = 'beepony/hone';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const LATEST_RELEASE_WEB = `https://github.com/${GITHUB_REPO}/releases/latest`;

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
  const { downloadUrl, assetName, onProgress, onRequestQuit } = params;

  try {
    onProgress({ stage: 'downloading', percent: 0, message: `正在下载 ${assetName}…` });

    const res = await net.fetch(downloadUrl, {
      headers: { 'User-Agent': `Hone/${app.getVersion()}` },
      redirect: 'follow',
    });
    if (!res.ok || !res.body) {
      const msg = `下载失败（HTTP ${res.status}）`;
      onProgress({ stage: 'error', message: msg });
      return { ok: false, message: msg };
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hone-update-'));
    const filePath = path.join(tmpDir, assetName);
    const totalBytes = Number(res.headers.get('content-length') || 0);

    const fileStream = fs.createWriteStream(filePath);
    const reader = res.body.getReader();
    let received = 0;
    let lastPercent = -1;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        fileStream.write(Buffer.from(value));
        received += value.byteLength;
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

    await new Promise<void>((resolve, reject) => {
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
      const scriptContent = `#!/usr/bin/env bash
set -euo pipefail
APP_PID="${process.pid}"
DMG_FILE=${JSON.stringify(filePath)}
TARGET_APP=${JSON.stringify(targetApp)}
LEGACY_APP=${JSON.stringify(legacyApp)}
TMP_DIR=${JSON.stringify(tmpDir)}

for _ in $(seq 1 40); do
  if ! kill -0 "$APP_PID" 2>/dev/null; then
    break
  fi
  sleep 0.25
done

MOUNT_DIR="$(hdiutil attach "$DMG_FILE" -nobrowse | awk -F'\\t' '/\\/Volumes\\// {print $NF; exit}')"
cleanup() {
  if [[ -n "\${MOUNT_DIR:-}" && -d "$MOUNT_DIR" ]]; then
    hdiutil detach "$MOUNT_DIR" -quiet || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR/Hone.app" ]]; then
  rm -rf "$TARGET_APP"
  ditto "$MOUNT_DIR/Hone.app" "$TARGET_APP"
  xattr -cr "$TARGET_APP" || true
  if [[ -n "$LEGACY_APP" && -d "$LEGACY_APP" ]]; then
    rm -rf "$LEGACY_APP"
  fi
  open -a "$TARGET_APP"
fi
`;
      fs.writeFileSync(scriptPath, scriptContent, { mode: 0o755 });
      const child = spawn('/bin/bash', [scriptPath], {
        detached: true,
        stdio: 'ignore',
      });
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
    const msg = err instanceof Error ? err.message : '更新安装失败';
    onProgress({ stage: 'error', message: msg });
    return { ok: false, message: msg };
  }
}
