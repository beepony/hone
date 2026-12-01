import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { honeBridge } from '../../src/services/bridge';
import type { PolishResult } from '../../src/types';

function makePolishResult(text: string): PolishResult {
  return {
    variants: [{ tone: 'natural', text, tipZh: '优化表达' }],
    issueTags: ['word_choice'],
    modelUsed: 'test-model',
    recommendedTone: 'natural',
  };
}

describe('Feature: Stable draft box & 4-tone bar layout during polish loading', () => {
  it('uses fixed viewport-clamped shrink-0 sizing on the draft input card instead of flex-grow', async () => {
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(
      makePolishResult('Polished initial text')
    );

    render(<HonePanel variant="playground" />);
    await screen.findByTestId('polish-result-stage');

    const draftCard = screen.getByTestId('draft-input-card');
    expect(draftCard.className).toContain('shrink-0');
    expect(draftCard.className).toContain('h-[clamp(164px,22vh,220px)]');
    expect(draftCard.className).not.toContain('flex-[1_1_0%]');
  });

  it('keeps the 4-tone bar mounted continuously before, during, and after clicking 润色', async () => {
    const user = userEvent.setup();
    let resolvePolish: ((value: PolishResult) => void) | null = null;

    vi.spyOn(honeBridge, 'polish')
      .mockResolvedValueOnce(makePolishResult('Polished initial text'))
      .mockImplementationOnce(
        () =>
          new Promise<PolishResult>((resolve) => {
            resolvePolish = resolve;
          })
      );

    render(<HonePanel variant="playground" />);
    await screen.findByTestId('polish-result-stage');

    const draftCard = screen.getByTestId('draft-input-card');
    const toneBarBefore = screen.getByTestId('polish-tone-bar');
    expect(toneBarBefore).toBeInTheDocument();

    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    expect(screen.getByText(/正在实时生成/)).toBeInTheDocument();
    expect(screen.getByTestId('polish-tone-bar')).toBeInTheDocument();
    expect(draftCard.className).toContain('shrink-0');

    resolvePolish?.(makePolishResult('Polished refreshed text'));

    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'Polished refreshed text'
      );
    });
    expect(screen.getByTestId('polish-tone-bar')).toBeInTheDocument();
  });
});
