import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { SAMPLE_POLISH_INPUT } from '../../src/constants/presets';
import { honeBridge } from '../../src/services/bridge';
import type { PolishResult, ToneKey } from '../../src/types';

function makePolishResult(tone: ToneKey, text: string, tipZh = '优化表达'): PolishResult {
  return {
    variants: [{ tone, text, tipZh }],
    issueTags: ['word_choice'],
    modelUsed: 'test-model',
    recommendedTone: 'natural',
  };
}

describe('Feature: Draft isolation before clicking 润色', () => {
  it('does not display newly typed draft text in the 4-tone output before clicking 润色', async () => {
    const user = userEvent.setup();
    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockImplementation(async ({ text, tone = 'natural' }) => {
        if (text === SAMPLE_POLISH_INPUT) {
          return makePolishResult(
            tone,
            'Do you ever feel we spend too much time chasing the future and forget to live in the present?'
          );
        }
        return makePolishResult(tone, `Polished(${tone}): ${text}`);
      });

    render(<HonePanel variant="playground" />);

    const resultStage = await screen.findByTestId('polish-result-stage');
    expect(resultStage).toHaveTextContent('chasing');
    expect(polishSpy).not.toHaveBeenCalled();

    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    await user.clear(textarea);
    const unsubmittedDraft = 'UNIQUE_UNSUBMITTED_DRAFT_9942';
    await user.type(textarea, unsubmittedDraft);

    expect(textarea).toHaveValue(unsubmittedDraft);
    expect(polishSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('polish-result-stage')).not.toHaveTextContent(unsubmittedDraft);
    expect(screen.getByTestId('polish-result-stage')).toHaveTextContent('chasing');
  });

  it('keeps switching among the 4 tones scoped to the previously polished text until 润色 is clicked', async () => {
    const user = userEvent.setup();
    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockImplementation(async ({ text, tone = 'natural' }) =>
        makePolishResult(tone, `Polished(${tone}): ${text}`)
      );

    render(<HonePanel variant="playground" />);
    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    const draftCard = screen.getByTestId('draft-input-card');

    // Polish a custom sentence first
    await user.clear(textarea);
    await user.type(textarea, 'FIRST_POLISHED_SENTENCE');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));
    await waitFor(() => expect(polishSpy).toHaveBeenCalledTimes(1));
    await screen.findByTestId('polish-result-stage');

    // Edit draft without clicking 润色
    await user.clear(textarea);
    const unsubmittedDraft = 'DRAFT_NOT_CLICKED_POLISH_7781';
    await user.type(textarea, unsubmittedDraft);

    const toneBar = screen.getByTestId('polish-tone-bar');
    await user.click(within(toneBar).getByRole('button', { name: /Polite/i }));

    await waitFor(() => {
      expect(polishSpy).toHaveBeenCalledTimes(2);
    });
    expect(polishSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'FIRST_POLISHED_SENTENCE', tone: 'polite' })
    );
    expect(screen.getByTestId('polish-result-stage')).not.toHaveTextContent(unsubmittedDraft);

    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    await waitFor(() => {
      expect(polishSpy).toHaveBeenCalledTimes(3);
    });
    expect(polishSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: unsubmittedDraft, tone: 'natural' })
    );
    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        `Polished(natural): ${unsubmittedDraft}`
      );
    });
  });

  it('does not leak extra typing performed while a polish request is in flight', async () => {
    const user = userEvent.setup();
    let resolvePolish: ((value: PolishResult) => void) | null = null;

    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockImplementationOnce(
        ({ text, tone = 'natural' }) =>
          new Promise<PolishResult>((resolve) => {
            resolvePolish = () => resolve(makePolishResult(tone, `Polished: ${text}`));
          })
      );

    render(<HonePanel variant="playground" />);
    expect(screen.getByTestId('polish-result-stage')).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    await user.clear(textarea);
    await user.type(textarea, 'Submitted sentence');

    const draftCard = screen.getByTestId('draft-input-card');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    await waitFor(() => expect(polishSpy).toHaveBeenCalledTimes(1));
    await user.type(textarea, ' MID_FLIGHT_EXTRA_881');

    resolvePolish?.(makePolishResult('natural', 'Polished: Submitted sentence'));

    const stage = await screen.findByTestId('polish-result-stage');
    expect(stage).toHaveTextContent('Polished: Submitted sentence');
    expect(stage).not.toHaveTextContent('MID_FLIGHT_EXTRA_881');
  });

  it('does not render the 4-tone section while typing in an empty popover draft before clicking 润色', async () => {
    const user = userEvent.setup();
    let capturedCallback:
      | ((payload: {
          text: string;
          sourceApp: string;
          mode: 'polish' | 'reply' | 'summarize' | 'translate';
          stage?: 'capsule' | 'expanded';
        }) => void)
      | null = null;

    vi.spyOn(honeBridge, 'onCapturedText').mockImplementation((cb) => {
      capturedCallback = cb;
      return () => {};
    });
    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockResolvedValue(makePolishResult('natural', 'Could you check this for me?'));

    render(<HonePanel variant="popover" initialText="" />);
    await waitFor(() => expect(capturedCallback).not.toBeNull());
    capturedCallback?.({
      text: '',
      sourceApp: 'Slack',
      mode: 'polish',
      stage: 'expanded',
    });

    const textarea = await screen.findByPlaceholderText('输入或粘贴需要润色的原文…');
    await user.type(textarea, 'Please help check this');

    expect(polishSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('polish-tone-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('polish-result-stage')).not.toBeInTheDocument();

    const draftCard = screen.getByTestId('draft-input-card');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    await waitFor(() => expect(polishSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('polish-result-stage')).toHaveTextContent(
      'Could you check this for me?'
    );
  });
});
