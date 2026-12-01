import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { SAMPLE_POLISH_INPUT, SAMPLE_POLISH_RESULT } from '../../src/constants/presets';
import { honeBridge } from '../../src/services/bridge';

describe('Feature: Static local sample preset (zero API calls on startup)', () => {
  it('renders the sample draft and all 4 preset tones locally without calling polish or explain APIs', async () => {
    const user = userEvent.setup();
    const polishSpy = vi.spyOn(honeBridge, 'polish');
    const explainSpy = vi.spyOn(honeBridge, 'explain');

    render(<HonePanel variant="playground" />);

    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    expect(textarea).toHaveValue(SAMPLE_POLISH_INPUT);
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('chasing');
    expect(polishSpy).not.toHaveBeenCalled();

    const toneBar = screen.getByTestId('polish-tone-bar');

    // Switch across Polite, Formal, Concise, and back to Natural — still 0 API calls
    await user.click(within(toneBar).getByRole('button', { name: /Polite/i }));
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('wondering');

    await user.click(within(toneBar).getByRole('button', { name: /Formal/i }));
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('reflect on');

    fireEvent.keyDown(window, { key: '4' });
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('tomorrow');

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('chasing');

    // Opening explanation on the static sample also stays local (0 explain API calls)
    await user.click(screen.getByRole('button', { name: '润色分析和解释' }));
    expect(screen.getByText(/固定接动名词/)).toBeInTheDocument();

    // Switching to 快回 and back to 润色 without editing still makes 0 API calls
    const modeBar = screen.getByTestId('mode-segmented-control');
    await user.click(within(modeBar).getByRole('button', { name: '快回' }));
    await user.click(within(modeBar).getByRole('button', { name: '润色' }));

    expect(polishSpy).not.toHaveBeenCalled();
    expect(explainSpy).not.toHaveBeenCalled();
    expect(screen.getAllByText(SAMPLE_POLISH_RESULT.modelUsed).length).toBeGreaterThan(0);
  });

  it('invokes live polish API only when the user explicitly clicks 润色', async () => {
    const user = userEvent.setup();
    const polishSpy = vi.spyOn(honeBridge, 'polish').mockResolvedValue({
      variants: [{ tone: 'natural', text: 'Live API polished output.', tipZh: '实时润色' }],
      issueTags: ['word_choice'],
      modelUsed: 'deepseek-chat',
      recommendedTone: 'natural',
    });

    render(<HonePanel variant="playground" />);
    expect(polishSpy).not.toHaveBeenCalled();

    const draftCard = screen.getByTestId('draft-input-card');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    await waitFor(() => expect(polishSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('polish-result-stage')).toHaveTextContent(
      'Live API polished output.'
    );
    expect(screen.getByText('deepseek-chat')).toBeInTheDocument();
  });
});
