import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { SAMPLE_POLISH_INPUT } from '../../src/constants/presets';
import { honeBridge } from '../../src/services/bridge';
import type { ExplanationResult, PolishResult, ToneKey } from '../../src/types';

function makePolishResult(tone: ToneKey, text: string): PolishResult {
  return {
    variants: [{ tone, text, tipZh: `提示(${tone})` }],
    issueTags: ['chinglish', 'word_choice'],
    modelUsed: 'demo-preview',
    recommendedTone: 'natural',
  };
}

const MOCK_EXPLANATION: ExplanationResult = {
  modelUsed: 'demo-preview',
  items: [
    {
      category: 'word_choice',
      originalSpan: 'to chase',
      revisedSpan: 'chasing',
      whyZh: 'spend time doing sth 更自然。',
    },
  ],
  reusablePatterns: [
    {
      pattern: 'spend too much time [doing sth]',
      usageZh: '表达花太多时间做某事',
    },
  ],
};

describe('Regression: Core polish workflow', () => {
  it('switches 4 tones by click and keyboard 1-4, toggles diff, and opens explanation', async () => {
    const user = userEvent.setup();
    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockImplementation(async ({ tone = 'natural' }) =>
        makePolishResult(tone, `Rewritten in ${tone} tone.`)
      );
    const explainSpy = vi
      .spyOn(honeBridge, 'explain')
      .mockResolvedValue(MOCK_EXPLANATION);

    render(<HonePanel variant="playground" />);
    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    const draftCard = screen.getByTestId('draft-input-card');
    await user.clear(textarea);
    await user.type(textarea, 'Please help check the deployment status.');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    const stage = await screen.findByTestId('polish-result-stage');
    expect(stage).toHaveTextContent('natural tone.');

    // Click Formal tone
    const toneBar = screen.getByTestId('polish-tone-bar');
    await user.click(within(toneBar).getByRole('button', { name: /Formal/i }));
    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'formal tone.'
      );
    });

    // Switch to Concise via keyboard shortcut "4"
    fireEvent.keyDown(window, { key: '4' });
    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'concise tone.'
      );
    });
    expect(polishSpy).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'concise' })
    );

    // Toggle diff off & back on
    const diffToggle = screen.getByRole('button', { name: /对比差异/ });
    await user.click(diffToggle);
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
      'Rewritten in concise tone.'
    );
    await user.click(diffToggle);

    // Open & close explanation
    await user.click(screen.getByRole('button', { name: '润色分析和解释' }));
    await waitFor(() => expect(explainSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/spend time doing sth/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '收起润色分析和解释' }));
    expect(screen.queryByText(/spend time doing sth/)).not.toBeInTheDocument();
  });

  it('shows no-polish-needed hint when output matches original text', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(
      makePolishResult('natural', SAMPLE_POLISH_INPUT)
    );

    render(<HonePanel variant="playground" />);
    const draftCard = screen.getByTestId('draft-input-card');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));
    await screen.findByTestId('polish-result-stage');
    expect(screen.getByText('无需润色 · 原文已很自然')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /对比差异/ })).not.toBeInTheDocument();
  });

  it('supports clear & undo draft, copy, save to corpus, and privacy toggle', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(
      makePolishResult('natural', 'Clean natural sentence.')
    );
    const copySpy = vi.spyOn(honeBridge, 'copyText').mockResolvedValue({ ok: true });
    const saveSpy = vi.spyOn(honeBridge, 'saveRecord');
    const onRecordSaved = vi.fn();

    render(<HonePanel variant="playground" onRecordSaved={onRecordSaved} />);
    await screen.findByTestId('polish-result-stage');

    // Privacy toggle
    const privacyBtn = screen.getByRole('button', { name: /隐私/ });
    await user.click(privacyBtn);
    expect(screen.getByRole('button', { name: /不记录/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /不记录/ }));

    // Clear & Undo
    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    await user.click(screen.getByRole('button', { name: '清空' }));
    expect(textarea).toHaveValue('');
    await user.click(screen.getByRole('button', { name: '撤销' }));
    expect(textarea).toHaveValue(SAMPLE_POLISH_INPUT);

    // Save to corpus
    await user.click(screen.getByRole('button', { name: '加入语料库' }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(onRecordSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '已入语料库' })).toBeInTheDocument();

    // Copy polished result
    await user.click(screen.getByRole('button', { name: '复制' }));
    await waitFor(() =>
      expect(copySpy).toHaveBeenCalledWith(
        'Do you ever feel like we spend so much time chasing the future that we forget to live in the present?'
      )
    );
    expect(screen.getByRole('button', { name: '已复制' })).toBeInTheDocument();
  });
});
