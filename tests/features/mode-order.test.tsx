import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CapsuleBar } from '../../src/components/CapsuleBar';
import { HistoryView } from '../../src/components/HistoryView';
import { HonePanel } from '../../src/components/HonePanel';
import { SEED_RECORDS } from '../../src/constants/presets';
import { honeBridge } from '../../src/services/bridge';

const EXPECTED_MODE_ORDER = ['润色', '翻译', '快回', '总结'];

describe('Feature: Mode bar order (润色, 翻译, 快回, 总结)', () => {
  it('renders playground mode segmented control in exact order: 润色, 翻译, 快回, 总结', async () => {
    vi.spyOn(honeBridge, 'polish').mockResolvedValue({
      variants: [{ tone: 'natural', text: 'Polished text', tipZh: '优化' }],
      issueTags: [],
      modelUsed: 'test-model',
    });

    render(<HonePanel variant="playground" />);
    const modeBar = screen.getByTestId('mode-segmented-control');
    const labels = within(modeBar)
      .getAllByRole('button')
      .map((btn) => btn.textContent?.trim());

    expect(labels).toEqual(EXPECTED_MODE_ORDER);
  });

  it('renders CapsuleBar actions in exact order: 润色, 翻译, 快回, 总结', () => {
    render(
      <CapsuleBar
        onSelectTone={vi.fn()}
        onSelectReply={vi.fn()}
        onSelectSummarize={vi.fn()}
        onSelectTranslate={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const labels = screen
      .getAllByRole('button')
      .map((btn) => btn.textContent?.trim())
      .filter((label): label is string => Boolean(label));

    expect(labels).toEqual(EXPECTED_MODE_ORDER);
  });

  it('renders HistoryView filter pills in exact order: 全部, 润色, 翻译, 快回, 总结', () => {
    render(
      <HistoryView
        records={SEED_RECORDS}
        onToggleStar={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const filterLabels = ['全部', ...EXPECTED_MODE_ORDER];
    const buttons = filterLabels.map((label) =>
      screen.getByRole('button', { name: new RegExp(`^${label}`) })
    );

    for (let index = 0; index < buttons.length - 1; index += 1) {
      const relation = buttons[index].compareDocumentPosition(buttons[index + 1]);
      expect(Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    }
  });
});
