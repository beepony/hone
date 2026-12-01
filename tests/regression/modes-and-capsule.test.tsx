import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CapsuleBar } from '../../src/components/CapsuleBar';
import { HonePanel } from '../../src/components/HonePanel';
import { honeBridge } from '../../src/services/bridge';

describe('Regression: Translate, Quick Reply, Summarize modes & CapsuleBar', () => {
  it('switches across 翻译, 快回, and 总结 modes and renders expected results', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue({
      variants: [{ tone: 'natural', text: 'Polished sample.', tipZh: '优化' }],
      issueTags: [],
      modelUsed: 'demo-preview',
    });
    const translateSpy = vi.spyOn(honeBridge, 'translate').mockResolvedValue({
      translatedText: '你是否也曾觉得我们花太多时间追逐未来？',
      detectedDirection: 'en_to_zh',
      modelUsed: 'demo-preview',
    });
    const replySpy = vi.spyOn(honeBridge, 'quickReply').mockResolvedValue({
      variants: [{ tone: 'natural', text: 'Got it, I will follow up shortly.', tipZh: '简洁确认' }],
      modelUsed: 'demo-preview',
      recommendedTone: 'natural',
    });
    const summarizeSpy = vi.spyOn(honeBridge, 'summarize').mockResolvedValue({
      tldr: '核心结论一句话',
      keyPoints: ['要点一', '要点二'],
      actionItems: ['行动项一'],
      modelUsed: 'demo-preview',
    });

    render(<HonePanel variant="playground" />);
    await screen.findByTestId('polish-result-stage');

    const modeBar = screen.getByTestId('mode-segmented-control');
    const draftCard = screen.getByTestId('draft-input-card');

    // Translate (manual click required after switching tab)
    await user.click(within(modeBar).getByRole('button', { name: '翻译' }));
    expect(translateSpy).not.toHaveBeenCalled();
    await user.click(within(draftCard).getByRole('button', { name: '翻译' }));
    await waitFor(() => expect(translateSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('你是否也曾觉得我们花太多时间追逐未来？')).toBeInTheDocument();

    // Quick Reply
    await user.click(within(modeBar).getByRole('button', { name: '快回' }));
    await user.click(screen.getByRole('button', { name: '收到确认' }));
    await waitFor(() => expect(replySpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Got it, I will follow up shortly.')).toBeInTheDocument();

    // Summarize (manual click required after switching tab)
    await user.click(within(modeBar).getByRole('button', { name: '总结' }));
    expect(summarizeSpy).not.toHaveBeenCalled();
    await user.click(within(draftCard).getByRole('button', { name: '总结' }));
    await waitFor(() => expect(summarizeSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('核心结论一句话')).toBeInTheDocument();
    expect(screen.getByText('要点一')).toBeInTheDocument();
    expect(screen.getByText('行动项一')).toBeInTheDocument();
  });

  it('handles CapsuleBar clicks, tone dropdown toggle, and keyboard shortcuts', async () => {
    const user = userEvent.setup();
    const onSelectTone = vi.fn();
    const onSelectTranslate = vi.fn();
    const onSelectReply = vi.fn();
    const onSelectSummarize = vi.fn();
    const onClose = vi.fn();
    const onMenuOpenChange = vi.fn();

    render(
      <CapsuleBar
        recommendedTone="formal"
        onSelectTone={onSelectTone}
        onSelectTranslate={onSelectTranslate}
        onSelectReply={onSelectReply}
        onSelectSummarize={onSelectSummarize}
        onClose={onClose}
        onMenuOpenChange={onMenuOpenChange}
      />
    );

    // Open tone menu via ArrowDown keyboard shortcut and pick a tone
    const chevron = screen.getByRole('button', { name: '选择润色口吻' });
    expect(chevron).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(chevron).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: '润色口吻选项' })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /Concise/i }));
    expect(onSelectTone).toHaveBeenCalledWith('concise');

    // Close tone menu via ArrowUp
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(chevron).toHaveAttribute('aria-expanded', 'false');

    // Mode buttons
    await user.click(screen.getByRole('button', { name: '翻译' }));
    expect(onSelectTranslate).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: '快回' }));
    expect(onSelectReply).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: '总结' }));
    expect(onSelectSummarize).toHaveBeenCalledTimes(1);

    // Keyboard shortcuts
    fireEvent.keyDown(window, { key: 't' });
    expect(onSelectTranslate).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'r' });
    expect(onSelectReply).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 's' });
    expect(onSelectSummarize).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: '2' });
    expect(onSelectTone).toHaveBeenCalledWith('polite');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
