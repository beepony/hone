import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  LATEST_RELEASE_API,
  LATEST_RELEASE_WEB,
  RELEASES_ATOM_URL,
  extractAssetsFromExpandedHtml,
  extractTagFromAtom,
  extractTagFromHtml,
  pickPlatformAsset,
  resolveUpdateCheck,
  type UpdaterFetchResponse,
  type UpdaterHttpTransport,
} from '../../electron/updater-core';
import App from '../../src/App';
import { honeBridge } from '../../src/services/bridge';

function makeResponse(
  status: number,
  body: string,
  url = ''
): UpdaterFetchResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

const SAMPLE_EXPANDED_HTML = `
<ul>
  <li><a href="/beepony/hone/releases/download/v0.3.20/Hone-0.3.20-mac-arm64.dmg">mac-arm64</a></li>
  <li><a href="/beepony/hone/releases/download/v0.3.20/Hone-0.3.20-mac-x64.dmg">mac-x64</a></li>
  <li><a href="/beepony/hone/releases/download/v0.3.20/Hone-0.3.20-win-x64-setup.exe">win-x64</a></li>
  <li><a href="/beepony/hone/releases/download/v0.3.20/Hone-0.3.20-win-x64-setup.exe.blockmap">blockmap</a></li>
</ul>
`;

describe('Feature: Cross-platform auto-updater (Windows & macOS, 403-resilient)', () => {
  it('detects v0.3.20 from v0.3.19 on Windows & macOS even when api.github.com returns 403 and Electron net.fetch returns empty res.url', async () => {
    const calledUrls: string[] = [];
    const transport: UpdaterHttpTransport = {
      fetch: async (url, init) => {
        calledUrls.push(`${url}|${init.headers?.Accept || ''}`);
        if (url === LATEST_RELEASE_API) {
          return makeResponse(403, '{"message":"API rate limit exceeded"}', '');
        }
        if (url === LATEST_RELEASE_WEB && init.headers?.Accept === 'application/json') {
          return makeResponse(
            200,
            JSON.stringify({
              id: 465705459,
              tag_name: 'v0.3.20',
              update_url: '/beepony/hone/releases/tag/v0.3.20',
            }),
            '' // Simulate Electron net.fetch returning empty res.url
          );
        }
        if (url.includes('/releases/expanded_assets/v0.3.20')) {
          return makeResponse(200, SAMPLE_EXPANDED_HTML, '');
        }
        return makeResponse(404, 'Not Found', '');
      },
    };

    const winCheck = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'win32',
      arch: 'x64',
      transport,
    });
    expect(winCheck.result.hasUpdate).toBe(true);
    expect(winCheck.result.latestVersion).toBe('0.3.20');
    expect(winCheck.result.error).toBeUndefined();
    expect(winCheck.result.assetName).toBe('Hone-0.3.20-win-x64-setup.exe');
    expect(winCheck.result.downloadUrl).toBe(
      'https://github.com/beepony/hone/releases/download/v0.3.20/Hone-0.3.20-win-x64-setup.exe'
    );
    expect(winCheck.verifiedAsset?.assetName).toBe('Hone-0.3.20-win-x64-setup.exe');
    expect(calledUrls.some((entry) => entry.startsWith(LATEST_RELEASE_API))).toBe(false);

    const macArmCheck = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'darwin',
      arch: 'arm64',
      transport,
    });
    expect(macArmCheck.result.hasUpdate).toBe(true);
    expect(macArmCheck.result.assetName).toBe('Hone-0.3.20-mac-arm64.dmg');
    expect(macArmCheck.verifiedAsset?.assetName).toBe('Hone-0.3.20-mac-arm64.dmg');

    const macX64Check = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'darwin',
      arch: 'x64',
      transport,
    });
    expect(macX64Check.result.hasUpdate).toBe(true);
    expect(macX64Check.result.assetName).toBe('Hone-0.3.20-mac-x64.dmg');
  });

  it('falls back cleanly through redirect -> HTML og:url -> Atom feed when earlier strategies fail', async () => {
    // Fallback to HEAD redirect
    const redirectTransport: UpdaterHttpTransport = {
      fetch: async (url) => {
        if (url.includes('/releases/expanded_assets/v0.3.21')) {
          return makeResponse(503, 'Unavailable', '');
        }
        return makeResponse(502, 'Bad Gateway', '');
      },
      resolveRedirectLocation: async () =>
        'https://github.com/beepony/hone/releases/tag/v0.3.21',
    };
    const redirectResult = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'win32',
      arch: 'x64',
      transport: redirectTransport,
    });
    expect(redirectResult.result.hasUpdate).toBe(true);
    expect(redirectResult.result.latestVersion).toBe('0.3.21');
    expect(redirectResult.result.assetName).toBe('Hone-0.3.21-win-x64-setup.exe');

    // Fallback to HTML body when res.url is empty
    const htmlTransport: UpdaterHttpTransport = {
      fetch: async (url, init) => {
        if (url === LATEST_RELEASE_WEB && init.headers?.Accept === 'application/json') {
          return makeResponse(406, 'Not Acceptable', '');
        }
        if (url === LATEST_RELEASE_WEB && init.headers?.Accept === 'text/html') {
          return makeResponse(
            200,
            '<html><head><meta property="og:url" content="/beepony/hone/releases/tag/v0.3.22"></head></html>',
            ''
          );
        }
        return makeResponse(404, '', '');
      },
      resolveRedirectLocation: async () => null,
    };
    const htmlResult = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'darwin',
      arch: 'arm64',
      transport: htmlTransport,
    });
    expect(htmlResult.result.hasUpdate).toBe(true);
    expect(htmlResult.result.latestVersion).toBe('0.3.22');
    expect(htmlResult.result.assetName).toBe('Hone-0.3.22-mac-arm64.dmg');

    // Fallback to Atom feed
    const atomTransport: UpdaterHttpTransport = {
      fetch: async (url) => {
        if (url === RELEASES_ATOM_URL) {
          return makeResponse(
            200,
            `<feed><entry><link rel="alternate" href="https://github.com/beepony/hone/releases/tag/v0.3.23"/></entry></feed>`,
            ''
          );
        }
        return makeResponse(403, 'Forbidden', '');
      },
      resolveRedirectLocation: async () => null,
    };
    const atomResult = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'win32',
      arch: 'x64',
      transport: atomTransport,
    });
    expect(atomResult.result.hasUpdate).toBe(true);
    expect(atomResult.result.latestVersion).toBe('0.3.23');
    expect(atomResult.result.assetName).toBe('Hone-0.3.23-win-x64-setup.exe');
  });

  it('ignores .blockmap files on Windows and avoids fabricated downloadUrl when only macOS asset is published so far', async () => {
    const assetsWithOnlyBlockmap = [
      {
        name: 'Hone-0.3.21-win-x64-setup.exe.blockmap',
        browser_download_url:
          'https://github.com/beepony/hone/releases/download/v0.3.21/Hone-0.3.21-win-x64-setup.exe.blockmap',
      },
      {
        name: 'Hone-0.3.21-mac-arm64.dmg',
        browser_download_url:
          'https://github.com/beepony/hone/releases/download/v0.3.21/Hone-0.3.21-mac-arm64.dmg',
      },
    ];
    expect(pickPlatformAsset(assetsWithOnlyBlockmap, 'win32', 'x64')).toBeUndefined();
    expect(pickPlatformAsset(assetsWithOnlyBlockmap, 'darwin', 'arm64')?.name).toBe(
      'Hone-0.3.21-mac-arm64.dmg'
    );

    const partialPublishTransport: UpdaterHttpTransport = {
      fetch: async (url, init) => {
        if (url === LATEST_RELEASE_WEB && init.headers?.Accept === 'application/json') {
          return makeResponse(200, JSON.stringify({ tag_name: 'v0.3.21' }), '');
        }
        if (url.includes('/releases/expanded_assets/v0.3.21')) {
          return makeResponse(
            200,
            '<a href="/beepony/hone/releases/download/v0.3.21/Hone-0.3.21-mac-arm64.dmg">mac</a>',
            ''
          );
        }
        return makeResponse(404, '', '');
      },
    };
    const winPartial = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'win32',
      arch: 'x64',
      transport: partialPublishTransport,
    });
    expect(winPartial.result.hasUpdate).toBe(true);
    expect(winPartial.result.latestVersion).toBe('0.3.21');
    expect(winPartial.result.downloadUrl).toBeUndefined();
    expect(winPartial.verifiedAsset).toBeNull();
  });

  it('returns clear Chinese error message when every strategy fails with 403', async () => {
    const blockedTransport: UpdaterHttpTransport = {
      fetch: async () => makeResponse(403, 'Forbidden', ''),
      resolveRedirectLocation: async () => null,
    };
    const res = await resolveUpdateCheck({
      currentVersion: '0.3.19',
      platform: 'win32',
      arch: 'x64',
      transport: blockedTransport,
    });
    expect(res.result.hasUpdate).toBe(false);
    expect(res.result.error).toContain('GitHub 访问频率受限或被拦截');
    expect(res.result.releaseUrl).toBe('https://github.com/beepony/hone/releases');
    expect(res.verifiedAsset).toBeNull();
  });

  it('parses HTML, Atom, and expanded asset helpers accurately', () => {
    expect(
      extractTagFromHtml(
        '<link rel="canonical" href="https://github.com/beepony/hone/releases/tag/v0.3.20" />'
      )
    ).toBe('v0.3.20');
    expect(
      extractTagFromAtom(
        '<feed><entry><id>tag:github.com,2008:Repository/123/v0.3.20</id></entry></feed>'
      )
    ).toBe('v0.3.20');
    const parsed = extractAssetsFromExpandedHtml(SAMPLE_EXPANDED_HTML, 'v0.3.20');
    expect(parsed.map((item) => item.name)).toContain('Hone-0.3.20-win-x64-setup.exe');
    expect(parsed.map((item) => item.name)).toContain('Hone-0.3.20-mac-arm64.dmg');
  });

  it('displays header update button on main page and Settings update controls after checking updates', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'getAppVersion').mockResolvedValue('0.3.19');
    vi.spyOn(honeBridge, 'checkForUpdates').mockResolvedValue({
      currentVersion: '0.3.19',
      latestVersion: '0.3.21',
      hasUpdate: true,
      releaseUrl: 'https://github.com/beepony/hone/releases/tag/v0.3.21',
      assetName: 'Hone-0.3.21-win-x64-setup.exe',
      downloadUrl:
        'https://github.com/beepony/hone/releases/download/v0.3.21/Hone-0.3.21-win-x64-setup.exe',
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    // Open Settings and trigger manual check right away
    await user.click(screen.getByRole('button', { name: '偏好与模型设置' }));
    await screen.findByTestId('settings-update-card');
    await user.click(screen.getByTestId('settings-check-update-btn'));

    expect(await screen.findByText('发现新版本 v0.3.21')).toBeInTheDocument();
    expect(screen.getByTestId('settings-install-update-btn')).toHaveTextContent('一键下载安装');
    expect(screen.getByTestId('header-update-btn')).toHaveTextContent('更新');
    expect(screen.getByTestId('header-update-btn')).toHaveAttribute(
      'title',
      '一键下载并安装 Hone v0.3.21'
    );
  });

  it('auto-retries update check when opening Settings after an initial error', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'getAppVersion').mockResolvedValue('0.3.19');
    const checkSpy = vi
      .spyOn(honeBridge, 'checkForUpdates')
      .mockResolvedValueOnce({
        currentVersion: '0.3.19',
        latestVersion: '0.3.19',
        hasUpdate: false,
        releaseUrl: 'https://github.com/beepony/hone/releases',
        error: '检查更新超时，请检查网络连接或代理设置后重试',
      })
      .mockResolvedValueOnce({
        currentVersion: '0.3.19',
        latestVersion: '0.3.21',
        hasUpdate: true,
        releaseUrl: 'https://github.com/beepony/hone/releases/tag/v0.3.21',
        assetName: 'Hone-0.3.21-mac-arm64.dmg',
        downloadUrl:
          'https://github.com/beepony/hone/releases/download/v0.3.21/Hone-0.3.21-mac-arm64.dmg',
      });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    // Wait for initial 2.5s auto-check to fail
    await waitFor(() => expect(checkSpy).toHaveBeenCalledTimes(1), { timeout: 4500 });

    // Opening Settings should automatically retry once and recover
    await user.click(screen.getByRole('button', { name: '偏好与模型设置' }));
    expect(await screen.findByText('发现新版本 v0.3.21')).toBeInTheDocument();
    expect(screen.getByTestId('header-update-btn')).toBeInTheDocument();
    expect(checkSpy).toHaveBeenCalledTimes(2);
  });
});
