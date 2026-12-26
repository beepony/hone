import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { honeBridge } from '../../src/services/bridge';

describe('Regression: Dashboard navigation, History, Review, and Settings modal', () => {
  it('navigates across 工作台, 语料库, 复盘 and opens/closes Settings dialog with ARIA semantics', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue({
      variants: [{ tone: 'natural', text: 'Polished sample.', tipZh: '优化' }],
      issueTags: [],
      modelUsed: 'demo-preview',
    });
    vi.spyOn(honeBridge, 'checkForUpdates').mockResolvedValue({
      currentVersion: '0.3.17',
      latestVersion: '0.3.17',
      hasUpdate: false,
      releaseUrl: 'https://github.com/beepony/hone/releases',
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    // Switch to 语料库 (History)
    await user.click(screen.getByRole('button', { name: '语料库' }));
    expect(await screen.findByText('个人写作语料库')).toBeInTheDocument();

    // Switch to 复盘 (Review)
    await user.click(screen.getByRole('button', { name: '复盘' }));
    expect(await screen.findByText('英文表达复盘与成长洞察')).toBeInTheDocument();
    expect(screen.getByTestId('review-tab-reports')).toBeInTheDocument();
    expect(screen.getByTestId('review-tab-bank')).toBeInTheDocument();

    // Switch to 长期表达库 sub-tab and back
    await user.click(screen.getByTestId('review-tab-bank'));
    expect(await screen.findByTestId('expression-bank-panel')).toBeInTheDocument();
    await user.click(screen.getByTestId('review-tab-reports'));

    // Open Settings modal via button
    await user.click(screen.getByRole('button', { name: '偏好与模型设置' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // Close Settings modal via Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Open via Ctrl+, / Cmd+,
    fireEvent.keyDown(window, { key: ',', metaKey: true });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    // Close Settings and open Cloud Sync modal from top header
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await user.click(screen.getByTestId('cloud-sync-trigger'));
    expect(await screen.findByTestId('cloud-sync-dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('cloud-sync-dialog')).not.toBeInTheDocument();
    });
  });
});
