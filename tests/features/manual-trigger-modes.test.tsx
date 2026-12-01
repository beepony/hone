import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { honeBridge } from '../../src/services/bridge';

describe('Feature: Manual trigger for 翻译 and 总结 tabs', () => {
  it('does not auto-translate when switching to 翻译 tab until clicking the 翻译 action button', async () => {
    const user = userEvent.setup();
    const translateSpy = vi.spyOn(honeBridge, 'translate').mockResolvedValue({
      translatedText: '手动点击后生成的译文',
      detectedDirection: 'en_to_zh',
      modelUsed: 'test-model',
    });

    render(<HonePanel variant="playground" />);
    const modeBar = screen.getByTestId('mode-segmented-control');
    const draftCard = screen.getByTestId('draft-input-card');

    await user.click(within(modeBar).getByRole('button', { name: '翻译' }));

    expect(translateSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/点击上方「翻译」按钮生成译文/)).toBeInTheDocument();

    await user.click(within(draftCard).getByRole('button', { name: '翻译' }));

    await waitFor(() => expect(translateSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('手动点击后生成的译文')).toBeInTheDocument();
  });

  it('does not auto-summarize when switching to 总结 tab until clicking the 总结 action button', async () => {
    const user = userEvent.setup();
    const summarizeSpy = vi.spyOn(honeBridge, 'summarize').mockResolvedValue({
      tldr: '手动触发后的核心结论',
      keyPoints: ['要点 A'],
      actionItems: ['待办 1'],
      modelUsed: 'test-model',
    });
    const translateSpy = vi.spyOn(honeBridge, 'translate').mockResolvedValue({
      translatedText: '从总结卡片展开的全文译文',
      detectedDirection: 'en_to_zh',
      modelUsed: 'test-model',
    });

    render(<HonePanel variant="playground" />);
    const modeBar = screen.getByTestId('mode-segmented-control');
    const draftCard = screen.getByTestId('draft-input-card');

    await user.click(within(modeBar).getByRole('button', { name: '总结' }));

    expect(summarizeSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/点击上方「总结」按钮提炼核心结论与行动项/)).toBeInTheDocument();

    await user.click(within(draftCard).getByRole('button', { name: '总结' }));

    await waitFor(() => expect(summarizeSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('手动触发后的核心结论')).toBeInTheDocument();

    // Explicit 展开全文翻译 button in summary card triggers translation directly
    await user.click(screen.getByRole('button', { name: '展开全文翻译' }));
    await waitFor(() => expect(translateSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('从总结卡片展开的全文译文')).toBeInTheDocument();
  });
});
