import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { HonePanel } from '../../src/components/HonePanel';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { honeBridge } from '../../src/services/bridge';
import type { ExplanationResult, PolishRecord, PolishResult } from '../../src/types';
import { upsertCorpusRecord } from '../../src/utils/records';

const MOCK_POLISH_RESULT: PolishResult = {
  variants: [
    {
      tone: 'natural',
      text: 'Could you share the latest deployment status when you have a moment?',
      tipZh: '用 Could you share 替代直译表达，更自然礼貌。',
    },
  ],
  issueTags: ['chinglish', 'tone_too_blunt'],
  modelUsed: 'demo-preview',
  recommendedTone: 'natural',
};

const MOCK_EXPLANATION: ExplanationResult = {
  modelUsed: 'demo-preview',
  items: [
    {
      category: 'word_choice',
      originalSpan: 'please tell me',
      revisedSpan: 'Could you share',
      whyZh: '在职场沟通中用 Could you share 更委婉自然。',
    },
  ],
  reusablePatterns: [
    {
      pattern: 'Could you share [update] when you have a moment?',
      usageZh: '礼貌跟进进度时复用',
    },
  ],
};

describe('Feature: Update saved corpus record with newly generated explanation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('upsertCorpusRecord updates matching record in place without duplicates and preserves star/timestamp', () => {
    const initial: PolishRecord = {
      id: 'rec-100',
      createdAt: '2026-12-01T10:00:00.000Z',
      sourceApp: 'Slack',
      recordType: 'polish',
      originalText: 'Please tell me the deployment status.',
      adoptedText: 'Could you share the latest deployment status?',
      adoptedTone: 'natural',
      oneLineTip: 'Tip',
      issueTags: ['chinglish'],
      modelUsed: 'demo-preview',
      isStarred: true,
    };

    const updatedById = upsertCorpusRecord([initial], {
      ...initial,
      createdAt: '2026-12-03T12:00:00.000Z',
      isStarred: false,
      explanation: MOCK_EXPLANATION,
    });

    expect(updatedById).toHaveLength(1);
    expect(updatedById[0].id).toBe('rec-100');
    expect(updatedById[0].createdAt).toBe('2026-12-01T10:00:00.000Z');
    expect(updatedById[0].isStarred).toBe(true);
    expect(updatedById[0].explanation).toEqual(MOCK_EXPLANATION);

    // Cross-session content match when existing record lacks explanation
    const updatedByContent = upsertCorpusRecord([initial], {
      ...initial,
      id: 'rec-new-session',
      isStarred: false,
      explanation: MOCK_EXPLANATION,
    });

    expect(updatedByContent).toHaveLength(1);
    expect(updatedByContent[0].id).toBe('rec-100');
    expect(updatedByContent[0].isStarred).toBe(true);
    expect(updatedByContent[0].explanation).toEqual(MOCK_EXPLANATION);
  });

  it('allows updating an already-saved corpus entry after generating explanation without creating duplicates', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(MOCK_POLISH_RESULT);
    vi.spyOn(honeBridge, 'explain').mockResolvedValue(MOCK_EXPLANATION);

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    const textarea = screen.getByPlaceholderText('输入或粘贴需要润色的原文…');
    const draftCard = screen.getByTestId('draft-input-card');
    await user.clear(textarea);
    await user.type(textarea, 'Please tell me the deployment status.');
    await user.click(within(draftCard).getByRole('button', { name: '润色' }));

    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'when you have a moment?'
      );
    });

    // 1. Save before generating explanation
    await user.click(screen.getByRole('button', { name: '加入语料库' }));
    expect(await screen.findByText('已加入个人语料库')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '已入语料库' })).toBeInTheDocument();

    // Clicking again while still without explanation reports already saved
    await user.click(screen.getByRole('button', { name: '已入语料库' }));
    expect(await screen.findByText('该条内容已在语料库中')).toBeInTheDocument();

    const stateBeforeExplain = await honeBridge.getState();
    const savedBeforeExplain = stateBeforeExplain.records.filter(
      (item) => item.originalText === 'Please tell me the deployment status.'
    );
    expect(savedBeforeExplain).toHaveLength(1);
    expect(savedBeforeExplain[0].explanation).toBeUndefined();

    // 2. Generate explanation -> save button transitions to "连同解析更新"
    await user.click(screen.getByRole('button', { name: '润色分析和解释' }));
    expect(await screen.findByText(/在职场沟通中用 Could you share/)).toBeInTheDocument();
    const updateBtn = screen.getByRole('button', { name: '连同解析更新' });
    expect(updateBtn).toBeInTheDocument();

    // 3. Click "连同解析更新" -> updates existing record in place with explanation
    await user.click(updateBtn);
    expect(await screen.findByText('已将润色解析更新至语料库')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '已入语料库' })).toBeInTheDocument();

    // Clicking again after explanation is synced reports already saved
    await user.click(screen.getByRole('button', { name: '已入语料库' }));
    expect(await screen.findByText('该条内容已在语料库中')).toBeInTheDocument();

    // Verify persisted state has only 1 entry and it now contains explanation
    const stateAfterUpdate = await honeBridge.getState();
    const savedAfterUpdate = stateAfterUpdate.records.filter(
      (item) => item.originalText === 'Please tell me the deployment status.'
    );
    expect(savedAfterUpdate).toHaveLength(1);
    expect(savedAfterUpdate[0].id).toBe(savedBeforeExplain[0].id);
    expect(savedAfterUpdate[0].explanation).toEqual(MOCK_EXPLANATION);

    // 4. Switch to HistoryView (语料库) and verify explanation can be expanded
    await user.click(screen.getByRole('button', { name: '语料库' }));
    const historyContainer = await screen.findByTestId('dashboard-history-container');
    expect(within(historyContainer).getAllByText('用 Could you share 替代直译表达，更自然礼貌。')).toHaveLength(1);
    const expandBtns = within(historyContainer).getAllByRole('button', { name: '查看详细解析' });
    await user.click(expandBtns[0]);
    expect(await within(historyContainer).findByText(/在职场沟通中用 Could you share/)).toBeInTheDocument();
  });

  it('also syncs newly generated explanation when user copies again after auto-saving without explanation', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(MOCK_POLISH_RESULT);
    vi.spyOn(honeBridge, 'explain').mockResolvedValue(MOCK_EXPLANATION);
    vi.spyOn(honeBridge, 'copyText').mockResolvedValue({ ok: true });
    const saveSpy = vi.spyOn(honeBridge, 'saveRecord');

    render(
      <I18nProvider locale="en">
        <HonePanel variant="playground" />
      </I18nProvider>
    );
    await screen.findByTestId('polish-result-stage');

    const textarea = screen.getByPlaceholderText('Type or paste text to polish…');
    const draftCard = screen.getByTestId('draft-input-card');
    await user.clear(textarea);
    await user.type(textarea, 'Please tell me the deployment status.');
    await user.click(within(draftCard).getByRole('button', { name: 'Polish' }));

    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'when you have a moment?'
      );
    });

    // Copy first -> auto-saves without explanation
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0].explanation).toBeUndefined();
    const firstId = saveSpy.mock.calls[0][0].id;

    // Generate explanation -> English update button appears
    await user.click(screen.getByRole('button', { name: 'Explain Changes' }));
    expect(await screen.findByRole('button', { name: 'Update with Notes' })).toBeInTheDocument();

    // Copy again -> reuses the same record id and attaches explanation
    await user.click(screen.getByRole('button', { name: /^(Copied|Copy)$/ }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));
    expect(saveSpy.mock.calls[1][0].id).toBe(firstId);
    expect(saveSpy.mock.calls[1][0].explanation).toEqual(MOCK_EXPLANATION);
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();
  });
});
