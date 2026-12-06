import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { ReviewView } from '../../src/components/ReviewView';
import { SEED_RECORDS } from '../../src/constants/presets';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { honeBridge } from '../../src/services/bridge';
import {
  filterRecordsByReviewScope,
  inferExpressionCategory,
  mergeExpressionsFromReport,
  normalizeExpressionKey,
  upsertSavedExpression,
} from '../../src/utils/expressionBank';
import type { PolishRecord, ReviewReport, SavedExpression } from '../../src/types';

function makeRecord(overrides: Partial<PolishRecord>): PolishRecord {
  return {
    id: overrides.id || 'rec-1',
    createdAt: overrides.createdAt || '2026-12-06T08:00:00.000Z',
    sourceApp: overrides.sourceApp || 'Slack',
    recordType: overrides.recordType || 'polish',
    originalText: overrides.originalText || 'please help to check this',
    adoptedText: overrides.adoptedText || 'Could you take a quick look at this?',
    adoptedTone: overrides.adoptedTone || 'natural',
    oneLineTip: overrides.oneLineTip || 'More natural request',
    issueTags: overrides.issueTags || ['chinglish'],
    modelUsed: overrides.modelUsed || 'demo',
    isStarred: overrides.isStarred ?? false,
    explanation: overrides.explanation,
  };
}

function makeReport(overrides: Partial<ReviewReport>): ReviewReport {
  return {
    id: overrides.id || 'rep-1',
    createdAt: overrides.createdAt || '2026-12-05T10:00:00.000Z',
    periodLabel: overrides.periodLabel || '近 7 天复盘（5 条语料）',
    recordCount: overrides.recordCount ?? 5,
    modelUsed: overrides.modelUsed || 'DeepSeek · deepseek-chat',
    locale: overrides.locale || 'zh-CN',
    isDemo: overrides.isDemo ?? false,
    scope: overrides.scope || 'recent_7d',
    topIssues: overrides.topIssues || [
      {
        title: '高频中式请求句式',
        count: 3,
        diagnosisZh: '建议用 Could you 开头。',
        examples: [{ original: 'please help to check', revised: 'could you check' }],
      },
    ],
    phrasebook: overrides.phrasebook || [
      {
        scenario: '快速确认',
        expression: 'Could you take a quick look at [issue]?',
        tipZh: '比 please help to 更自然',
      },
    ],
    nextFocus: overrides.nextFocus || ['本周减少 please help to 的使用'],
  };
}

describe('Feature: Review history snapshots & persistent Expression Bank', () => {
  it('normalizes keys, infers categories, deduplicates across reports, and preserves mastery status', () => {
    expect(normalizeExpressionKey('  Could you check [issue]? ')).toBe('could you check [issue]');
    expect(inferExpressionCategory('Could you check [issue]?')).toBe('pattern');
    expect(inferExpressionCategory('circle back')).toBe('vocabulary');
    expect(inferExpressionCategory('Happy to jump on a quick call whenever works')).toBe('phrase');

    const firstReport = makeReport({
      id: 'rep-a',
      phrasebook: [
        {
          scenario: '快速确认',
          expression: 'Could you take a quick look at [issue]?',
          tipZh: '自然委婉',
        },
        {
          scenario: '同步进展',
          expression: 'circle back',
          tipZh: '稍后再跟进',
        },
      ],
    });

    const firstMerge = mergeExpressionsFromReport([], firstReport, '2026-12-01T10:00:00.000Z');
    expect(firstMerge.addedCount).toBe(2);
    expect(firstMerge.reinforcedCount).toBe(0);
    expect(firstMerge.expressions).toHaveLength(2);

    // Mark the first expression as mastered before a second report reinforces it
    const masteredList: SavedExpression[] = firstMerge.expressions.map((item) =>
      item.expression.includes('quick look') ? { ...item, status: 'mastered' } : item
    );

    const secondReport = makeReport({
      id: 'rep-b',
      phrasebook: [
        {
          scenario: '日常协作',
          expression: '  could you take a quick look at [issue]  ',
          tipZh: '再次出现',
        },
        {
          scenario: '邮件延期',
          expression: 'Given the tight timeline, we recommend pushing [item] to [date].',
          tipZh: '正式邮件句式',
        },
      ],
    });

    const secondMerge = mergeExpressionsFromReport(
      masteredList,
      secondReport,
      '2026-12-06T10:00:00.000Z'
    );
    expect(secondMerge.addedCount).toBe(1);
    expect(secondMerge.reinforcedCount).toBe(1);
    expect(secondMerge.expressions).toHaveLength(3);

    const reinforced = secondMerge.expressions.find((item) =>
      item.expression.toLowerCase().includes('quick look')
    );
    expect(reinforced?.seenCount).toBe(2);
    expect(reinforced?.status).toBe('mastered');
  });

  it('filters records accurately by review scope (all, recent_7d, recent_30d, since_last)', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const records: PolishRecord[] = [
      makeRecord({ id: 'r-today', createdAt: '2026-12-06T09:00:00.000Z' }),
      makeRecord({ id: 'r-5d', createdAt: '2026-12-01T15:00:00.000Z' }),
      makeRecord({ id: 'r-20d', createdAt: '2026-11-16T15:00:00.000Z' }),
      makeRecord({ id: 'r-60d', createdAt: '2026-10-01T15:00:00.000Z' }),
      makeRecord({
        id: 'r-translate',
        recordType: 'translate',
        createdAt: '2026-12-06T10:00:00.000Z',
      }),
    ];
    const reports: ReviewReport[] = [
      makeReport({ id: 'rep-prev', createdAt: '2026-12-03T10:00:00.000Z' }),
    ];

    expect(filterRecordsByReviewScope(records, 'all', reports, now).map((r) => r.id)).toEqual([
      'r-today',
      'r-5d',
      'r-20d',
      'r-60d',
    ]);
    expect(filterRecordsByReviewScope(records, 'recent_7d', reports, now).map((r) => r.id)).toEqual([
      'r-today',
      'r-5d',
    ]);
    expect(
      filterRecordsByReviewScope(records, 'recent_30d', reports, now).map((r) => r.id)
    ).toEqual(['r-today', 'r-5d', 'r-20d']);
    expect(
      filterRecordsByReviewScope(records, 'since_last', reports, now).map((r) => r.id)
    ).toEqual(['r-today']);
  });

  it('switches between historical report snapshots and deletes an active snapshot cleanly', async () => {
    const user = userEvent.setup();
    const onDeleteReport = vi.fn();
    const olderReport = makeReport({
      id: 'rep-old',
      createdAt: '2026-11-28T10:00:00.000Z',
      periodLabel: '11 月底复盘',
      recordCount: 6,
      topIssues: [
        {
          title: '旧期问题：被动语态过多',
          count: 4,
          diagnosisZh: '建议多用主动语态。',
          examples: [],
        },
      ],
    });
    const newerReport = makeReport({
      id: 'rep-new',
      createdAt: '2026-12-05T10:00:00.000Z',
      periodLabel: '12 月初复盘',
      recordCount: 10,
      topIssues: [
        {
          title: '最新问题：请求句式偏生硬',
          count: 3,
          diagnosisZh: '建议用 Could you 开头。',
          examples: [],
        },
      ],
    });

    render(
      <I18nProvider locale="zh-CN">
        <ReviewView
          records={SEED_RECORDS}
          reports={[newerReport, olderReport]}
          expressions={[]}
          onReportGenerated={() => {}}
          onDeleteReport={onDeleteReport}
        />
      </I18nProvider>
    );

    // Shows newest report by default and renders history strip with 2 snapshots
    expect(screen.getByText(/最新问题：请求句式偏生硬/)).toBeInTheDocument();
    const strip = screen.getByTestId('report-history-strip');
    const snapshotButtons = within(strip).getAllByTestId('report-history-item');
    expect(snapshotButtons).toHaveLength(2);

    // Click older snapshot and confirm report body switches
    await user.click(snapshotButtons[1]);
    expect(screen.getByText(/旧期问题：被动语态过多/)).toBeInTheDocument();

    // Delete currently viewed older snapshot
    await user.click(screen.getByTestId('delete-report-btn'));
    expect(onDeleteReport).toHaveBeenCalledWith('rep-old');
  });

  it('auto-accumulates expressions on report generation, supports Expression Bank CRUD & filtering, and saves patterns from History', async () => {
    const user = userEvent.setup();
    vi.spyOn(honeBridge, 'checkForUpdates').mockResolvedValue({
      currentVersion: '0.4.12',
      latestVersion: '0.4.12',
      hasUpdate: false,
      releaseUrl: 'https://github.com/beepony/hone/releases',
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    // 1. Go to History -> expand explanation -> save a reusable pattern to Expression Bank
    await user.click(screen.getByRole('button', { name: '语料库' }));
    const expandBtns = await screen.findAllByRole('button', { name: '查看详细解析' });
    await user.click(expandBtns[0]);
    const savePatternBtn = await screen.findByTestId('save-pattern-to-bank-btn');
    await user.click(savePatternBtn);
    expect(savePatternBtn).toHaveTextContent('已收入表达库');

    // 2. Go to Review -> generate a report -> verify auto-accumulated sync notice
    await user.click(screen.getByRole('button', { name: '复盘' }));
    expect(await screen.findByText('英文表达复盘与成长洞察')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '一键生成复盘报告' }));
    const syncBanner = await screen.findByTestId('report-synced-notice');
    expect(syncBanner).toHaveTextContent('已自动沉淀');

    // 3. Switch to Expression Bank tab -> confirm expressions from both History explanation and Review report exist
    await user.click(screen.getByTestId('review-tab-bank'));
    const bankPanel = await screen.findByTestId('expression-bank-panel');
    const initialCards = within(bankPanel).getAllByTestId('expression-bank-card');
    expect(initialCards.length).toBeGreaterThanOrEqual(4);

    // 4. Mark first expression as Mastered and filter by Mastered
    const firstCard = initialCards[0];
    await user.click(within(firstCard).getByTestId('expr-status-mastered'));
    await user.click(screen.getByTestId('bank-filter-status-mastered'));
    await waitFor(() => {
      expect(within(bankPanel).getAllByTestId('expression-bank-card')).toHaveLength(1);
    });

    // 5. Reset status filter and manually add a new expression
    await user.click(screen.getByTestId('bank-filter-status-all'));
    await user.click(screen.getByTestId('add-expression-toggle'));
    await user.type(
      screen.getByTestId('add-expression-input'),
      'Happy to align offline if that is easier.'
    );
    await user.type(screen.getByTestId('add-expression-scenario'), '会后跟进');
    await user.type(screen.getByTestId('add-expression-tip'), '缓和讨论节奏，主动约私下对齐');
    await user.click(screen.getByTestId('add-expression-submit'));

    expect(
      await screen.findByText('Happy to align offline if that is easier.')
    ).toBeInTheDocument();

    // 6. Search filters down to the manually added expression, and delete removes it
    await user.type(screen.getByTestId('expression-search-input'), 'align offline');
    await waitFor(() => {
      expect(within(bankPanel).getAllByTestId('expression-bank-card')).toHaveLength(1);
    });
    await user.click(within(bankPanel).getByTestId('delete-expression-btn'));
    expect(await screen.findByText('当前筛选条件下没有匹配的表达')).toBeInTheDocument();
  });

  it('keeps Expression Bank UI strictly free of stray Hanzi in English and Korean locales', async () => {
    const user = userEvent.setup();
    const { expressions } = upsertSavedExpression([], {
      expression: 'Could you take a quick look at [issue]?',
      scenario: 'Quick follow-up',
      tip: 'Polite and idiomatic',
      sourceType: 'review',
    });

    const { rerender, container } = render(
      <I18nProvider locale="en">
        <ReviewView
          records={SEED_RECORDS}
          reports={[]}
          expressions={expressions}
          onReportGenerated={() => {}}
          onSaveExpression={() => {}}
          onUpdateExpressionStatus={() => {}}
          onDeleteExpression={() => {}}
        />
      </I18nProvider>
    );

    await user.click(screen.getByTestId('review-tab-bank'));
    expect(screen.getByTestId('expression-bank-panel')).toBeInTheDocument();
    expect(container.textContent || '').not.toMatch(/[\u4E00-\u9FFF]/);

    rerender(
      <I18nProvider locale="ko">
        <ReviewView
          records={SEED_RECORDS}
          reports={[]}
          expressions={expressions}
          onReportGenerated={() => {}}
          onSaveExpression={() => {}}
          onUpdateExpressionStatus={() => {}}
          onDeleteExpression={() => {}}
        />
      </I18nProvider>
    );
    expect(screen.getByTestId('expression-bank-panel')).toBeInTheDocument();
    expect(container.textContent || '').not.toMatch(/[\u4E00-\u9FFF]/);
  });
});
