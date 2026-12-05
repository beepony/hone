import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GITHUB_REPO = 'beepony/hone';

export function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

export function compareSemver(a, b) {
  const pa = normalizeVersion(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let idx = 0; idx < len; idx += 1) {
    const diff = (pa[idx] || 0) - (pb[idx] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function buildMinimalLatestJson(releaseData) {
  const version = normalizeVersion(releaseData?.tag_name);
  if (!version) {
    throw new Error('Release metadata is missing a valid tag_name');
  }
  const tagName = releaseData.tag_name.startsWith('v') ? releaseData.tag_name : `v${version}`;
  const rawAssets = Array.isArray(releaseData.assets) ? releaseData.assets : [];
  const assets = rawAssets
    .filter((asset) => asset && typeof asset.name === 'string' && typeof asset.browser_download_url === 'string')
    .map((asset) => ({
      name: asset.name,
      browser_download_url: asset.browser_download_url,
      size: typeof asset.size === 'number' ? asset.size : 0,
    }));

  return {
    tag_name: tagName,
    html_url: releaseData.html_url || `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tagName)}`,
    published_at: releaseData.published_at || new Date().toISOString(),
    assets,
  };
}

function resolveAsset(assets, matcher, tagName, fallbackName) {
  const found = assets.find((asset) => matcher(asset.name.toLowerCase()));
  if (found) {
    return {
      name: found.name,
      url: found.browser_download_url,
    };
  }
  return {
    name: fallbackName,
    url: `https://github.com/${GITHUB_REPO}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(fallbackName)}`,
  };
}

export function stampWebsiteFiles({ websiteDir, releaseData }) {
  const latest = buildMinimalLatestJson(releaseData);
  const version = normalizeVersion(latest.tag_name);
  const tagName = latest.tag_name;

  const macArm64 = resolveAsset(
    latest.assets,
    (name) => name.endsWith('mac-arm64.dmg') || (name.endsWith('.dmg') && name.includes('arm64')),
    tagName,
    `Hone-${version}-mac-arm64.dmg`
  );
  const macX64 = resolveAsset(
    latest.assets,
    (name) => name.endsWith('mac-x64.dmg') || (name.endsWith('.dmg') && name.includes('x64')),
    tagName,
    `Hone-${version}-mac-x64.dmg`
  );
  const winX64 = resolveAsset(
    latest.assets,
    (name) => name.endsWith('.exe'),
    tagName,
    `Hone-${version}-win-x64-setup.exe`
  );

  fs.writeFileSync(path.join(websiteDir, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`, 'utf8');

  const appJsPath = path.join(websiteDir, 'app.js');
  if (fs.existsSync(appJsPath)) {
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    const updatedAppJs = appJs.replace(
      /const DEFAULT_VERSION = "[^"]+";/,
      `const DEFAULT_VERSION = "${version}";`
    );
    fs.writeFileSync(appJsPath, updatedAppJs, 'utf8');
  }

  const indexHtmlPath = path.join(websiteDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    let html = fs.readFileSync(indexHtmlPath, 'utf8');
    html = html.replace(/(data-version-text>)v[0-9]+\.[0-9]+\.[0-9]+(<\/)/g, `$1v${version}$2`);
    html = html.replace(
      /https:\/\/github\.com\/beepony\/hone\/releases\/download\/v[0-9]+\.[0-9]+\.[0-9]+\/Hone-[0-9]+\.[0-9]+\.[0-9]+-mac-arm64\.dmg/g,
      macArm64.url
    );
    html = html.replace(
      /https:\/\/github\.com\/beepony\/hone\/releases\/download\/v[0-9]+\.[0-9]+\.[0-9]+\/Hone-[0-9]+\.[0-9]+\.[0-9]+-mac-x64\.dmg/g,
      macX64.url
    );
    html = html.replace(
      /https:\/\/github\.com\/beepony\/hone\/releases\/download\/v[0-9]+\.[0-9]+\.[0-9]+\/Hone-[0-9]+\.[0-9]+\.[0-9]+-win-x64-setup\.exe/g,
      winX64.url
    );
    html = html.replace(/Hone-[0-9]+\.[0-9]+\.[0-9]+-mac-arm64\.dmg/g, macArm64.name);
    html = html.replace(/Hone-[0-9]+\.[0-9]+\.[0-9]+-mac-x64\.dmg/g, macX64.name);
    html = html.replace(/Hone-[0-9]+\.[0-9]+\.[0-9]+-win-x64-setup\.exe/g, winX64.name);
    fs.writeFileSync(indexHtmlPath, html, 'utf8');
  }

  return { version, tagName, assetsCount: latest.assets.length };
}

function runCli() {
  const args = process.argv.slice(2);
  let inputPath = '';
  let websiteDir = path.resolve(process.cwd(), 'website');

  for (let idx = 0; idx < args.length; idx += 1) {
    if (args[idx] === '--input' && args[idx + 1]) {
      inputPath = path.resolve(process.cwd(), args[idx + 1]);
      idx += 1;
    } else if (args[idx] === '--website-dir' && args[idx + 1]) {
      websiteDir = path.resolve(process.cwd(), args[idx + 1]);
      idx += 1;
    }
  }

  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error(`Missing release metadata JSON at --input (${inputPath || 'not provided'})`);
  }

  const releaseData = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const summary = stampWebsiteFiles({ websiteDir, releaseData });
  console.log(`Synced website release metadata -> ${summary.tagName} (${summary.assetsCount} assets)`);
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFile)) {
  runCli();
}
