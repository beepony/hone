import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildMinimalLatestJson,
  compareSemver,
  stampWebsiteFiles,
} from '../../scripts/sync-website-release.mjs';

const websiteDir = path.resolve(process.cwd(), 'website');

describe('Static Website (GitHub Pages)', () => {
  it('includes all required static assets and nojekyll marker', () => {
    for (const file of ['index.html', 'styles.css', 'app.js', 'favicon.svg', 'icon.png', '.nojekyll']) {
      expect(fs.existsSync(path.join(websiteDir, file)), `missing website/${file}`).toBe(true);
    }
  });

  it('features the Hone slogan, balanced Bento layout, corpus/review showcase, and release download links', () => {
    const html = fs.readFileSync(path.join(websiteDir, 'index.html'), 'utf8');
    const js = fs.readFileSync(path.join(websiteDir, 'app.js'), 'utf8');

    expect(html).toContain('Words shape worlds');
    expect(html).toContain('id="growth"');
    expect(html).toContain('个人写作语料库');
    expect(html).toContain('周期复盘与成长洞察');
    expect(html).toContain('https://github.com/beepony/hone/releases/download/');

    const bentoMatch = html.match(/<div class="bento-grid">([\s\S]*?)<\/div>\s*<\/div>\s*<\/section>/);
    expect(bentoMatch).toBeTruthy();
    const cards = Array.from((bentoMatch?.[1] || '').matchAll(/<article class="([^"]+)"/g)).map((m) =>
      m[1].includes('span-2') ? 2 : 1
    );
    expect(cards).toEqual([2, 1, 1, 2]);

    expect(js).toContain('./latest.json');
    expect(js).toContain('beepony/hone');
    expect(js).toContain('compareSemver');
    expect(js).toContain('Promise.all');
  });

  it('describes manual corpus saving and local key storage as the app actually behaves', () => {
    const readText = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    const html = readText('website/index.html');
    const siteSource = [html, readText('website/app.js'), readText('website/styles.css')].join('\n');

    for (const removed of ['demoPrivacyBtn', 'privacyNoSave', 'privacy-chip', '单次隐私不记录']) {
      expect(siteSource).not.toContain(removed);
    }
    expect(html).toContain('点击才加入语料库');
    expect(html).toContain('Key 仅存本机');
    expect(html).not.toContain('钥匙串');
    expect(readText('README.md')).not.toContain('钥匙串');
    expect(readText('README.en.md')).not.toMatch(/keychain/i);
  });

  it('links to the GitHub Pages website in both Chinese and English READMEs', () => {
    const readmeZh = fs.readFileSync(path.resolve(process.cwd(), 'README.md'), 'utf8');
    const readmeEn = fs.readFileSync(path.resolve(process.cwd(), 'README.en.md'), 'utf8');

    expect(readmeZh).toContain('https://beepony.github.io/hone/');
    expect(readmeEn).toContain('https://beepony.github.io/hone/');
  });

  it('triggers GitHub Pages deployment automatically after desktop release workflow completes', () => {
    const pagesWorkflow = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/pages.yml'),
      'utf8'
    );
    const releaseWorkflow = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/release.yml'),
      'utf8'
    );

    const releaseNameMatch = releaseWorkflow.match(/^name:\s*(.+)$/m);
    expect(releaseNameMatch).toBeTruthy();
    const releaseWorkflowName = releaseNameMatch?.[1].trim() || '';

    expect(pagesWorkflow).toContain('workflow_run:');
    expect(pagesWorkflow).toContain(releaseWorkflowName);
    expect(pagesWorkflow).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(pagesWorkflow).toContain('ref: main');
    expect(pagesWorkflow).toContain('node scripts/sync-website-release.mjs');
  });

  it('stamps latest release version and asset URLs across latest.json, index.html, and app.js', () => {
    expect(compareSemver('v0.4.7', '0.4.6')).toBeGreaterThan(0);
    expect(compareSemver('0.4.6', '0.4.6')).toBe(0);
    expect(compareSemver('0.3.21', '0.4.6')).toBeLessThan(0);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hone-website-sync-'));
    try {
      fs.copyFileSync(path.join(websiteDir, 'index.html'), path.join(tmpDir, 'index.html'));
      fs.copyFileSync(path.join(websiteDir, 'app.js'), path.join(tmpDir, 'app.js'));

      const mockRelease = {
        tag_name: 'v0.9.1',
        html_url: 'https://github.com/beepony/hone/releases/tag/v0.9.1',
        published_at: '2026-12-06T00:00:00Z',
        assets: [
          {
            name: 'Hone-0.9.1-mac-arm64.dmg',
            browser_download_url:
              'https://github.com/beepony/hone/releases/download/v0.9.1/Hone-0.9.1-mac-arm64.dmg',
            size: 112_000_000,
          },
          {
            name: 'Hone-0.9.1-mac-x64.dmg',
            browser_download_url:
              'https://github.com/beepony/hone/releases/download/v0.9.1/Hone-0.9.1-mac-x64.dmg',
            size: 118_000_000,
          },
          {
            name: 'Hone-0.9.1-win-x64-setup.exe',
            browser_download_url:
              'https://github.com/beepony/hone/releases/download/v0.9.1/Hone-0.9.1-win-x64-setup.exe',
            size: 95_000_000,
          },
        ],
      };

      const minimal = buildMinimalLatestJson(mockRelease);
      expect(minimal.tag_name).toBe('v0.9.1');
      expect(minimal.assets).toHaveLength(3);

      const summary = stampWebsiteFiles({ websiteDir: tmpDir, releaseData: mockRelease });
      expect(summary).toEqual({ version: '0.9.1', tagName: 'v0.9.1', assetsCount: 3 });

      const stampedHtml = fs.readFileSync(path.join(tmpDir, 'index.html'), 'utf8');
      const stampedJs = fs.readFileSync(path.join(tmpDir, 'app.js'), 'utf8');
      const stampedJson = JSON.parse(fs.readFileSync(path.join(tmpDir, 'latest.json'), 'utf8'));

      expect(stampedHtml).toContain('v0.9.1');
      expect(stampedHtml).toContain('Hone-0.9.1-mac-arm64.dmg');
      expect(stampedHtml).toContain('Hone-0.9.1-mac-x64.dmg');
      expect(stampedHtml).toContain('Hone-0.9.1-win-x64-setup.exe');
      expect(stampedJs).toContain('const DEFAULT_VERSION = "0.9.1";');
      expect(stampedJson.tag_name).toBe('v0.9.1');
      expect(stampedJson.assets).toHaveLength(3);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
