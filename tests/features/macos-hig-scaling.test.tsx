import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';

describe('Feature: Cross-platform golden UI proportions (macOS HIG + Windows Fluent)', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');

  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window.navigator, 'platform', {
      value: 'MacIntel',
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalPlatform) {
      Object.defineProperty(window.navigator, 'platform', originalPlatform);
    }
  });

  it('uses golden proportions for header brand lockup, top navigation pill, right controls, and mode bar', async () => {
    render(<App />);
    await screen.findByTestId('polish-result-stage');

    const header = document.querySelector('header');
    expect(header?.className).toContain('h-[60px]');

    const brandLockup = screen.getByTestId('brand-lockup');
    const logoSvg = brandLockup.querySelector('svg');
    expect(logoSvg?.getAttribute('width')).toBe('34');
    expect(logoSvg?.getAttribute('height')).toBe('34');

    const brandTitle = screen.getByTestId('brand-title');
    expect(brandTitle.className).toContain('text-[16px]');

    const navButtons = Array.from(document.querySelectorAll('header nav button'));
    expect(navButtons.map((btn) => btn.textContent?.trim())).toEqual(['工作台', '语料库', '复盘']);
    for (const btn of navButtons) {
      expect(btn.className).toContain('text-[13.5px]');
      expect(btn.className).toContain('min-[1120px]:text-[14px]');
      expect(btn.className).toContain('py-1.5');
    }

    const settingsBtn = screen.getByRole('button', { name: '偏好与模型设置' });
    expect(settingsBtn.className).toContain('h-[34px]');
    expect(settingsBtn.className).toContain('w-[34px]');

    const modeButtons = Array.from(
      screen.getByTestId('mode-segmented-control').querySelectorAll('button')
    );
    expect(modeButtons.map((btn) => btn.textContent?.trim())).toEqual([
      '润色',
      '翻译',
      '快回',
      '总结',
    ]);
    for (const btn of modeButtons) {
      expect(btn.className).toContain('text-[13.5px]');
      expect(btn.className).toContain('px-3.5');
      expect(btn.className).toContain('py-1.5');
    }
  });

  it('applies balanced page titles and dialog typography across History, Review, and Settings', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId('polish-result-stage');

    await user.click(screen.getByRole('button', { name: '语料库' }));
    const historyHeading = await screen.findByRole('heading', { name: '个人写作语料库' });
    expect(historyHeading.className).toContain('text-[22px]');

    await user.click(screen.getByRole('button', { name: '复盘' }));
    const reviewHeading = await screen.findByRole('heading', { name: '英文表达复盘与成长洞察' });
    expect(reviewHeading.className).toContain('text-[22px]');

    await user.click(screen.getByRole('button', { name: '偏好与模型设置' }));
    const dialog = await screen.findByTestId('settings-dialog');
    const dialogTitle = dialog.querySelector('#settings-dialog-title');
    expect(dialogTitle?.className).toContain('text-[15px]');
  });

  it('sets cross-platform golden default dashboard window size and vertically centered traffic lights in electron/main.ts', () => {
    const mainTs = fs.readFileSync(path.resolve(process.cwd(), 'electron/main.ts'), 'utf8');
    expect(mainTs).toMatch(/function createDashboardWindow[\s\S]*?getDefaultDashboardWindowSize/);
    expect(mainTs).toMatch(/function createDashboardWindow[\s\S]*?minWidth:\s*MIN_DASHBOARD_WIDTH/);
    expect(mainTs).toMatch(/function createDashboardWindow[\s\S]*?minHeight:\s*MIN_DASHBOARD_HEIGHT/);
    expect(mainTs).toContain('trafficLightPosition: { x: 20, y: 24 }');
  });
});
