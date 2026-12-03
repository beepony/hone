import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';

describe('Feature: Widened dashboard max-width for widescreen / fullscreen windows', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalPlatform) {
      Object.defineProperty(window.navigator, 'platform', originalPlatform);
    }
  });

  it('widens Playground, History, and Review containers to 1120px and aligns header padding', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, 'platform', {
      value: 'Win32',
      configurable: true,
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    const header = document.querySelector('header');
    expect(header).not.toBeNull();
    expect(header?.style.paddingLeft).toMatch(/^max\(24px,\s*(calc\()?50% - 560px\)?\)$/);
    expect(header?.style.paddingRight).toMatch(/^max\(24px,\s*(calc\()?50% - 560px\)?\)$/);

    const playgroundContainer = screen.getByTestId('dashboard-playground-container');
    expect(playgroundContainer.className).toContain('max-w-[1120px]');
    expect(playgroundContainer.className).toContain('w-full');

    await user.click(screen.getByRole('button', { name: '语料库' }));
    const historyContainer = await screen.findByTestId('dashboard-history-container');
    expect(historyContainer.className).toContain('max-w-[1120px]');
    expect(historyContainer.className).toContain('w-full');

    await user.click(screen.getByRole('button', { name: '复盘' }));
    const reviewContainer = await screen.findByTestId('dashboard-review-container');
    expect(reviewContainer.className).toContain('max-w-[1120px]');
    expect(reviewContainer.className).toContain('w-full');
  });

  it('preserves macOS traffic-light clearance on header left padding and widens Settings modal to 880px', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, 'platform', {
      value: 'MacIntel',
      configurable: true,
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    const header = document.querySelector('header');
    expect(header?.style.paddingLeft).toMatch(/^max\(92px,\s*(calc\()?50% - 560px\)?\)$/);
    expect(header?.style.paddingRight).toMatch(/^max\(24px,\s*(calc\()?50% - 560px\)?\)$/);

    await user.click(screen.getByTitle('模型与设置'));
    const settingsDialog = await screen.findByTestId('settings-dialog');
    expect(settingsDialog.className).toContain('max-w-[880px]');
  });
});
