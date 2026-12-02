import path from 'node:path';
import { normalizeLocale, translate } from '../src/i18n';
import type { AppLocale, UpdateCheckResult } from '../src/types';

export const GITHUB_REPO = 'beepony/hone';
export const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const LATEST_RELEASE_WEB = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const RELEASES_ATOM_URL = `https://github.com/${GITHUB_REPO}/releases.atom`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const TRUSTED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;

export interface VerifiedUpdateAsset {
  version: string;
  assetName: string;
  downloadUrl: string;
}

export interface GitHubReleaseAsset {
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

interface GitHubWebLatestJsonResponse {
  tag_name?: string;
  update_url?: string;
}

export interface UpdaterFetchResponse {
  ok: boolean;
  status: number;
  url?: string;
  text: () => Promise<string>;
  json: () => Promise<unknown>;
}

export interface UpdaterHttpTransport {
  fetch: (
    url: string,
    init: {
      method?: string;
      headers?: Record<string, string>;
      redirect?: 'follow' | 'manual';
      signal?: AbortSignal;
    }
  ) => Promise<UpdaterFetchResponse>;
  resolveRedirectLocation?: (
    url: string,
    headers: Record<string, string>,
    timeoutMs: number
  ) => Promise<string | null>;
}

export interface ResolveUpdateCheckOutput {
  result: UpdateCheckResult;
  verifiedAsset: VerifiedUpdateAsset | null;
}

export function isTrustedGitHubDownloadHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'github.com' ||
    host === 'objects.githubusercontent.com' ||
    host === 'release-assets.githubusercontent.com' ||
    host.endsWith('.githubusercontent.com')
  );
}

export function validateTrustedDownloadUrl(
  rawUrl: string,
  allowRedirectHost = false,
  locale: AppLocale = 'zh-CN'
): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(translate(locale, 'updater.invalidDownloadUrl'));
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(translate(locale, 'updater.httpsOnly'));
  }
  if (!allowRedirectHost) {
    if (!parsed.href.startsWith(TRUSTED_DOWNLOAD_PREFIX)) {
      throw new Error(translate(locale, 'updater.untrustedPrefix'));
    }
  } else if (!isTrustedGitHubDownloadHost(parsed.hostname)) {
    throw new Error(translate(locale, 'updater.untrustedHost', { host: parsed.hostname }));
  }
  return parsed.href;
}

export function sanitizeUpdateAssetName(rawName: string, locale: AppLocale = 'zh-CN'): string {
  const base = path.basename(rawName || '').trim();
  if (!base || base !== rawName.trim() || !/^Hone-[0-9A-Za-z._-]+\.(dmg|exe)$/i.test(base)) {
    throw new Error(translate(locale, 'updater.invalidAssetName'));
  }
  return base;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function compareSemver(leftVersion: string, rightVersion: string): number {
  const leftParts = normalizeVersion(leftVersion)
    .split('.')
    .map((segment) => parseInt(segment, 10) || 0);
  const rightParts = normalizeVersion(rightVersion)
    .split('.')
    .map((segment) => parseInt(segment, 10) || 0);
  const maxLength = Math.max(leftParts.length, rightParts.length, 3);
  for (let index = 0; index < maxLength; index += 1) {
    const diff = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function extractTagFromUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  const match = rawUrl.match(/\/releases\/tag\/([^/?#"'<>]+)/i);
  if (!match?.[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || null;
  } catch {
    return match[1].trim() || null;
  }
}

export function extractTagFromHtml(html: string): string | null {
  if (!html) return null;
  const patterns = [
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const tag = extractTagFromUrl(match[1]);
      if (tag) return tag;
    }
  }
  const repoEscaped = GITHUB_REPO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directMatch = html.match(
    new RegExp(`/${repoEscaped}/releases/tag/(v?\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)`, 'i')
  );
  return directMatch?.[1] ? decodeURIComponent(directMatch[1]).trim() : null;
}

export function extractTagFromAtom(xml: string): string | null {
  if (!xml) return null;
  const entryMatch = xml.match(/<entry\b[\s\S]*?<\/entry>/i);
  const scope = entryMatch ? entryMatch[0] : xml;

  const linkMatch = scope.match(/<link[^>]+href=["']([^"']*\/releases\/tag\/[^"']+)["']/i);
  if (linkMatch?.[1]) {
    const tag = extractTagFromUrl(linkMatch[1]);
    if (tag) return tag;
  }

  const idMatch = scope.match(/<id>[^<]*\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)<\/id>/i);
  if (idMatch?.[1]) {
    return idMatch[1].trim();
  }

  return null;
}

export function extractAssetsFromExpandedHtml(
  html: string,
  tagName: string
): GitHubReleaseAsset[] {
  if (!html || !tagName) return [];
  const repoEscaped = GITHUB_REPO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `href=["'](/${repoEscaped}/releases/download/[^"']+)["']`,
    'gi'
  );
  const seen = new Set<string>();
  const assets: GitHubReleaseAsset[] = [];

  for (const match of html.matchAll(pattern)) {
    const relPath = match[1];
    if (!relPath || seen.has(relPath)) continue;
    seen.add(relPath);

    const segments = relPath.split('/').filter(Boolean);
    const rawFileName = segments[segments.length - 1] || '';
    let decodedName = rawFileName;
    try {
      decodedName = decodeURIComponent(rawFileName);
    } catch {
      decodedName = rawFileName;
    }
    if (!decodedName) continue;

    assets.push({
      name: decodedName,
      browser_download_url: `https://github.com${relPath}`,
    });
  }

  return assets;
}

export function pickPlatformAsset(
  assets: GitHubReleaseAsset[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): GitHubReleaseAsset | undefined {
  if (platform === 'darwin') {
    const archSuffix = arch === 'arm64' ? 'mac-arm64.dmg' : 'mac-x64.dmg';
    return (
      assets.find((asset) => asset.name.toLowerCase().endsWith(archSuffix)) ||
      assets.find((asset) => asset.name.toLowerCase().endsWith('.dmg'))
    );
  }
  if (platform === 'win32') {
    const archToken = arch === 'arm64' ? 'win-arm64' : 'win-x64';
    return (
      assets.find((asset) => {
        const lower = asset.name.toLowerCase();
        return lower.includes(archToken) && lower.endsWith('.exe');
      }) ||
      assets.find((asset) => {
        const lower = asset.name.toLowerCase();
        return lower.includes('win') && lower.endsWith('.exe');
      }) ||
      assets.find((asset) => asset.name.toLowerCase().endsWith('.exe'))
    );
  }
  return undefined;
}

export function buildExpectedAsset(
  version: string,
  tagName: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): {
  assetName?: string;
  downloadUrl?: string;
} {
  let assetName: string | undefined;
  if (platform === 'darwin') {
    assetName =
      arch === 'arm64' ? `Hone-${version}-mac-arm64.dmg` : `Hone-${version}-mac-x64.dmg`;
  } else if (platform === 'win32') {
    assetName = `Hone-${version}-win-x64-setup.exe`;
  }
  if (!assetName) return {};
  return {
    assetName,
    downloadUrl: `https://github.com/${GITHUB_REPO}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(assetName)}`,
  };
}

function buildReleaseTagUrl(tagName: string): string {
  return `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tagName)}`;
}

async function fetchWithTimeout(
  transport: UpdaterHttpTransport,
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    redirect?: 'follow' | 'manual';
  },
  timeoutMs: number
): Promise<UpdaterFetchResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await transport.fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchExpandedReleaseAssets(
  tagName: string,
  currentVersion: string,
  transport: UpdaterHttpTransport,
  timeoutMs: number
): Promise<GitHubReleaseAsset[] | null> {
  const expandedUrl = `https://github.com/${GITHUB_REPO}/releases/expanded_assets/${encodeURIComponent(tagName)}`;
  try {
    const res = await fetchWithTimeout(
      transport,
      expandedUrl,
      {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'text/html',
          'User-Agent': `Hone/${currentVersion}`,
        },
      },
      timeoutMs
    );
    if (!res.ok) return null;
    const html = await res.text();
    const assets = extractAssetsFromExpandedHtml(html, tagName);
    return assets.length > 0 ? assets : null;
  } catch {
    return null;
  }
}

function buildVerifiedResult(params: {
  currentVersion: string;
  tagName: string;
  releaseUrl: string;
  releaseNotes?: string;
  asset?: { name?: string; browser_download_url?: string };
}): ResolveUpdateCheckOutput {
  const latestVersion = normalizeVersion(params.tagName);
  const hasUpdate = compareSemver(latestVersion, params.currentVersion) > 0;

  let verifiedAsset: VerifiedUpdateAsset | null = null;
  let assetName: string | undefined;
  let downloadUrl: string | undefined;

  if (hasUpdate && params.asset?.name && params.asset?.browser_download_url) {
    try {
      const safeName = sanitizeUpdateAssetName(params.asset.name);
      const safeUrl = validateTrustedDownloadUrl(params.asset.browser_download_url);
      verifiedAsset = {
        version: latestVersion,
        assetName: safeName,
        downloadUrl: safeUrl,
      };
      assetName = safeName;
      downloadUrl = safeUrl;
    } catch {
      verifiedAsset = null;
    }
  }

  return {
    result: {
      currentVersion: params.currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: params.releaseUrl,
      releaseNotes: params.releaseNotes,
      assetName,
      downloadUrl,
    },
    verifiedAsset,
  };
}

async function finalizeWebResolvedTag(params: {
  tagName: string;
  releaseUrl?: string;
  currentVersion: string;
  platform: NodeJS.Platform;
  arch: string;
  transport: UpdaterHttpTransport;
  timeoutMs: number;
}): Promise<ResolveUpdateCheckOutput> {
  const latestVersion = normalizeVersion(params.tagName);
  const hasUpdate = compareSemver(latestVersion, params.currentVersion) > 0;
  const releaseUrl = params.releaseUrl || buildReleaseTagUrl(params.tagName);

  if (!hasUpdate) {
    return buildVerifiedResult({
      currentVersion: params.currentVersion,
      tagName: params.tagName,
      releaseUrl,
    });
  }

  const expandedAssets = await fetchExpandedReleaseAssets(
    params.tagName,
    params.currentVersion,
    params.transport,
    params.timeoutMs
  );

  if (expandedAssets) {
    const matched = pickPlatformAsset(expandedAssets, params.platform, params.arch);
    return buildVerifiedResult({
      currentVersion: params.currentVersion,
      tagName: params.tagName,
      releaseUrl,
      asset: matched,
    });
  }

  const fallback = buildExpectedAsset(latestVersion, params.tagName, params.platform, params.arch);
  return buildVerifiedResult({
    currentVersion: params.currentVersion,
    tagName: params.tagName,
    releaseUrl,
    asset:
      fallback.assetName && fallback.downloadUrl
        ? { name: fallback.assetName, browser_download_url: fallback.downloadUrl }
        : undefined,
  });
}

export function formatUpdateCheckError(errors: string[], locale: AppLocale = 'zh-CN'): string {
  const combined = errors.join(' | ');
  if (/HTTP 403|HTTP 429|rate limit/i.test(combined)) {
    return translate(locale, 'updater.rateLimited');
  }
  if (/abort|timeout|timed out/i.test(combined)) {
    return translate(locale, 'updater.checkTimeout');
  }
  const firstMeaningful = errors.find((msg) => msg.trim().length > 0);
  if (firstMeaningful) {
    return translate(locale, 'updater.checkFailedReason', { reason: firstMeaningful });
  }
  return translate(locale, 'updater.checkFailedGeneric');
}

export async function resolveUpdateCheck(options: {
  currentVersion: string;
  platform?: NodeJS.Platform;
  arch?: string;
  transport: UpdaterHttpTransport;
  timeoutMs?: number;
  locale?: AppLocale;
}): Promise<ResolveUpdateCheckOutput> {
  const {
    currentVersion,
    platform = process.platform,
    arch = process.arch,
    transport,
    timeoutMs = 10000,
  } = options;
  const locale = normalizeLocale(options.locale);
  const userAgent = `Hone/${currentVersion}`;
  const errors: string[] = [];

  try {
    const res = await fetchWithTimeout(
      transport,
      LATEST_RELEASE_WEB,
      {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'application/json',
          'User-Agent': userAgent,
        },
      },
      timeoutMs
    );
    if (res.ok) {
      const bodyText = await res.text();
      let tagName: string | null = null;
      try {
        const parsed = JSON.parse(bodyText) as GitHubWebLatestJsonResponse;
        if (typeof parsed?.tag_name === 'string' && parsed.tag_name.trim()) {
          tagName = parsed.tag_name.trim();
        } else if (typeof parsed?.update_url === 'string') {
          tagName = extractTagFromUrl(parsed.update_url);
        }
      } catch {
        tagName = extractTagFromUrl(res.url || '') || extractTagFromHtml(bodyText);
      }
      if (tagName) {
        return finalizeWebResolvedTag({
          tagName,
          currentVersion,
          platform,
          arch,
          transport,
          timeoutMs,
        });
      }
      errors.push(translate(locale, 'updater.parseTagFailed'));
    } else {
      errors.push(`Web JSON HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : translate(locale, 'updater.webJsonFailed'));
  }

  if (transport.resolveRedirectLocation) {
    try {
      const redirectUrl = await transport.resolveRedirectLocation(
        LATEST_RELEASE_WEB,
        { 'User-Agent': userAgent },
        timeoutMs
      );
      const tagName = redirectUrl ? extractTagFromUrl(redirectUrl) : null;
      if (tagName) {
        return finalizeWebResolvedTag({
          tagName,
          releaseUrl: redirectUrl || undefined,
          currentVersion,
          platform,
          arch,
          transport,
          timeoutMs,
        });
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : translate(locale, 'updater.redirectFailed'));
    }
  }

  try {
    const res = await fetchWithTimeout(
      transport,
      LATEST_RELEASE_WEB,
      {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'text/html',
          'User-Agent': userAgent,
        },
      },
      timeoutMs
    );
    if (res.ok) {
      const html = await res.text();
      const tagName = extractTagFromUrl(res.url || '') || extractTagFromHtml(html);
      if (tagName) {
        return finalizeWebResolvedTag({
          tagName,
          currentVersion,
          platform,
          arch,
          transport,
          timeoutMs,
        });
      }
    } else {
      errors.push(`Web HTML HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : translate(locale, 'updater.webHtmlFailed'));
  }

  try {
    const res = await fetchWithTimeout(
      transport,
      RELEASES_ATOM_URL,
      {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
          'User-Agent': userAgent,
        },
      },
      timeoutMs
    );
    if (res.ok) {
      const xml = await res.text();
      const tagName = extractTagFromAtom(xml);
      if (tagName) {
        return finalizeWebResolvedTag({
          tagName,
          currentVersion,
          platform,
          arch,
          transport,
          timeoutMs,
        });
      }
    } else {
      errors.push(`Atom HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : translate(locale, 'updater.atomFailed'));
  }

  try {
    const res = await fetchWithTimeout(
      transport,
      LATEST_RELEASE_API,
      {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': userAgent,
        },
      },
      timeoutMs
    );
    if (res.ok) {
      const data = (await res.json()) as GitHubReleaseResponse;
      const tagName = (data.tag_name || '').trim();
      if (tagName) {
        const asset = pickPlatformAsset(data.assets || [], platform, arch);
        return buildVerifiedResult({
          currentVersion,
          tagName,
          releaseUrl: data.html_url || buildReleaseTagUrl(tagName),
          releaseNotes: data.body || '',
          asset,
        });
      }
    } else {
      errors.push(`HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : translate(locale, 'updater.networkFailed'));
  }

  return {
    result: {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseUrl: RELEASES_PAGE_URL,
      error: formatUpdateCheckError(errors, locale),
    },
    verifiedAsset: null,
  };
}
