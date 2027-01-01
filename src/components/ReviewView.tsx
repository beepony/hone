import {
  BarChart3,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  Check,
  Copy,
  History,
  Languages,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildLocalizedDemoReviewReport,
  formatDateTimeLocalized,
  getIssueTagLabel,
  getLocaleOption,
  getToneMeta,
  inferReviewReportLocale,
  isDemoReviewReport,
} from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import { honeBridge } from '../services/bridge';
import {
  filterRecordsByReviewScope,
  mergeExpressionsFromReport,
  normalizeExpressionKey,
  type UpsertExpressionInput,
} from '../utils/expressionBank';
import type {
  AppLocale,
  ExpressionCategory,
  ExpressionStatus,
  PolishRecord,
  ReviewReport,
  ReviewScope,
  SavedExpression,
  ToneKey,
} from '../types';
import { ClearInputButton } from './ClearInputButton';

interface ReviewViewProps {
  records: PolishRecord[];
  reports: ReviewReport[];
  expressions?: SavedExpression[];
  onReportGenerated?: (report: ReviewReport) => void;
  onDeleteReport?: (reportId: string) => void;
  onSaveExpression?: (input: UpsertExpressionInput) => void;
  onUpdateExpressionStatus?: (id: string, status: ExpressionStatus) => void;
  onDeleteExpression?: (id: string) => void;
}

type ReviewSubTab = 'reports' | 'bank';
type StatusFilter = 'all' | ExpressionStatus;
type CategoryFilter = 'all' | ExpressionCategory;

const REVIEW_SCOPES: ReviewScope[] = ['all', 'recent_7d', 'recent_30d', 'since_last'];
const EXPRESSION_STATUSES: ExpressionStatus[] = ['new', 'practicing', 'mastered'];
const EXPRESSION_CATEGORIES: ExpressionCategory[] = ['pattern', 'phrase', 'vocabulary'];

function formatShortSnapshotDate(locale: AppLocale, iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const localeTag =
    locale === 'zh-CN' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : locale === 'ko' ? 'ko-KR' : 'en-US';
  return date.toLocaleDateString(localeTag, { month: 'short', day: 'numeric' });
}

export function ReviewView({
  records,
  reports,
  expressions = [],
  onReportGenerated,
  onDeleteReport,
  onSaveExpression,
  onUpdateExpressionStatus,
  onDeleteExpression,
}: ReviewViewProps) {
  const [subTab, setSubTab] = useState<ReviewSubTab>('reports');
  const [scope, setScope] = useState<ReviewScope>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedExpr, setCopiedExpr] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<{ added: number; reinforced: number } | null>(null);

  // Expression Bank filters & inline form
  const [bankQuery, setBankQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [draftExpression, setDraftExpression] = useState('');
  const [draftScenario, setDraftScenario] = useState('');
  const [draftTip, setDraftTip] = useState('');
  const [draftCategory, setDraftCategory] = useState<ExpressionCategory>('phrase');

  const { locale, t } = useI18n();

  const sortedReports = useMemo(
    () =>
      [...reports].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [reports]
  );

  useEffect(() => {
    if (selectedReportId && !sortedReports.some((r) => r.id === selectedReportId)) {
      setSelectedReportId(null);
    }
  }, [selectedReportId, sortedReports]);

  const stats = useMemo(() => {
    const tagCounts: Record<string, number> = {};
    const toneCounts: Record<string, number> = {};
    const polishRecords = records.filter((r) => !r.recordType || r.recordType === 'polish');
    for (const r of polishRecords) {
      toneCounts[r.adoptedTone] = (toneCounts[r.adoptedTone] || 0) + 1;
      for (const tag of r.issueTags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      }
    }
    const topTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const topTone = Object.entries(toneCounts).sort((a, b) => b[1] - a[1])[0];
    return { topTags, topTone, polishCount: polishRecords.length };
  }, [records]);

  const scopedCounts = useMemo(() => {
    const now = new Date();
    return {
      all: filterRecordsByReviewScope(records, 'all', sortedReports, now).length,
      recent_7d: filterRecordsByReviewScope(records, 'recent_7d', sortedReports, now).length,
      recent_30d: filterRecordsByReviewScope(records, 'recent_30d', sortedReports, now).length,
      since_last: filterRecordsByReviewScope(records, 'since_last', sortedReports, now).length,
    };
  }, [records, sortedReports]);

  const activeScopeCount = scopedCounts[scope];

  const savedExpressionKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of expressions) {
      keys.add(normalizeExpressionKey(item.expression));
    }
    return keys;
  }, [expressions]);

  const { activeReport, activeRawId, reportLocale, hasLocaleMismatch } = useMemo(() => {
    if (sortedReports.length === 0) {
      return {
        activeReport: null,
        activeRawId: null,
        reportLocale: null,
        hasLocaleMismatch: false,
      };
    }
    const explicit = selectedReportId
      ? sortedReports.find((r) => r.id === selectedReportId)
      : undefined;
    const newest = sortedReports[0];
    const matchingRealReport = !explicit
      ? sortedReports.find(
          (report) =>
            !isDemoReviewReport(report) &&
            inferReviewReportLocale(report) === locale &&
            report.recordCount >= newest.recordCount
        )
      : undefined;
    const selectedRaw = explicit || matchingRealReport || newest;
    if (isDemoReviewReport(selectedRaw)) {
      const totalRecords = stats.polishCount || records.length;
      const sampledRecords = selectedRaw.recordCount || totalRecords;
      return {
        activeReport: buildLocalizedDemoReviewReport({
          locale,
          totalRecords,
          sampledRecords,
          id: selectedRaw.id,
          createdAt: selectedRaw.createdAt,
          scope: selectedRaw.scope || 'all',
        }),
        activeRawId: selectedRaw.id,
        reportLocale: locale,
        hasLocaleMismatch: false,
      };
    }
    const detectedLocale = inferReviewReportLocale(selectedRaw);
    return {
      activeReport: selectedRaw,
      activeRawId: selectedRaw.id,
      reportLocale: detectedLocale,
      hasLocaleMismatch: detectedLocale !== locale,
    };
  }, [sortedReports, selectedReportId, locale, stats.polishCount, records.length]);

  const bankStats = useMemo(() => {
    const counts = { all: expressions.length, new: 0, practicing: 0, mastered: 0 };
    for (const item of expressions) {
      counts[item.status] += 1;
    }
    return counts;
  }, [expressions]);

  const filteredExpressions = useMemo(() => {
    const q = bankQuery.trim().toLowerCase();
    return [...expressions]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.expression.toLowerCase().includes(q) ||
          item.scenario.toLowerCase().includes(q) ||
          item.tip.toLowerCase().includes(q)
        );
      });
  }, [expressions, bankQuery, statusFilter, categoryFilter]);

  const handleGenerate = async (overrideScope?: ReviewScope) => {
    setError(null);
    setGenerating(true);
    const targetScope = overrideScope || scope;
    const expressionsBefore = expressions;
    try {
      const report =
        targetScope === 'all'
          ? await honeBridge.generateReview()
          : await honeBridge.generateReview({ scope: targetScope });
      const mergePreview = mergeExpressionsFromReport(expressionsBefore, report);
      if (mergePreview.addedCount > 0 || mergePreview.reinforcedCount > 0) {
        setSyncNotice({
          added: mergePreview.addedCount,
          reinforced: mergePreview.reinforcedCount,
        });
      } else {
        setSyncNotice(null);
      }
      setSelectedReportId(report.id);
      setSubTab('reports');
      onReportGenerated?.(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (text: string) => {
    await honeBridge.copyText(text);
    setCopiedExpr(text);
    setTimeout(() => setCopiedExpr(null), 1600);
  };

  const handleAddManualExpression = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = draftExpression.trim();
    if (!cleaned || !onSaveExpression) return;
    onSaveExpression({
      expression: cleaned,
      scenario: draftScenario.trim(),
      tip: draftTip.trim(),
      category: draftCategory,
      sourceType: 'manual',
    });
    setDraftExpression('');
    setDraftScenario('');
    setDraftTip('');
    setDraftCategory('phrase');
    setAddFormOpen(false);
  };

  const canGenerate = !generating && activeScopeCount > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F4F4F5]">
            {t('review.title')}
          </h2>
          <p className="mt-0.5 text-[13.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('review.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('review.scope.all')}
            data-testid="review-scope-select"
            value={scope}
            onChange={(e) => setScope(e.target.value as ReviewScope)}
            className="h-[36px] rounded-full border border-black/[0.09] bg-white px-3 text-[12.5px] font-medium text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:focus:border-[#0A84FF]"
          >
            {REVIEW_SCOPES.map((item) => (
              <option key={item} value={item}>
                {t(`review.scope.${item}`)} ({scopedCounts[item]})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!canGenerate}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-40"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{generating ? t('review.generating') : t('review.generateBtn')}</span>
          </button>
        </div>
      </div>

      {activeScopeCount === 0 && records.length > 0 && (
        <div
          data-testid="review-scope-empty-hint"
          className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-4 py-2.5 text-[12.5px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-200"
        >
          {t('review.scopeEmptyHint')}
        </div>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="apple-card rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]">
          <div className="text-[12.5px] text-[#86868B] dark:text-[#A1A1AA]">
            {t('review.statTotalLabel')}
          </div>
          <div className="mt-1 text-[26px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F4F4F5]">
            {records.length}
          </div>
          <div className="mt-1 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('review.statTotalDesc')}
          </div>
        </div>

        <div className="apple-card rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]">
          <div className="text-[12.5px] text-[#86868B] dark:text-[#A1A1AA]">
            {t('review.statToneLabel')}
          </div>
          <div className="mt-1 text-[22px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F4F4F5]">
            {stats.topTone
              ? getToneMeta(locale, stats.topTone[0] as ToneKey)?.label || stats.topTone[0]
              : '—'}
          </div>
          <div className="mt-1 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {stats.topTone
              ? t('review.statToneShare', {
                  percent: Math.round((stats.topTone[1] / Math.max(1, stats.polishCount)) * 100),
                })
              : t('review.statNoData')}
          </div>
        </div>

        <div className="apple-card rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]">
          <div className="text-[12.5px] text-[#86868B] dark:text-[#A1A1AA]">
            {t('review.statIssuesLabel')}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {stats.topTags.length > 0 ? (
              stats.topTags.map(([tag, count]) => (
                <span
                  key={tag}
                  className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[12px] font-medium text-[#424245] dark:bg-white/[0.08] dark:text-[#D4D4D8]"
                >
                  {getIssueTagLabel(locale, tag)} · {count}
                </span>
              ))
            ) : (
              <span className="text-[12.5px] text-[#AEAEB2] dark:text-[#71717A]">
                {t('review.statIssuesEmpty')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Sub-view Switcher: Review Reports vs Persistent Expression Bank */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          data-testid="review-subtab-switcher"
          className="inline-flex items-center gap-1 rounded-full border border-black/[0.07] bg-white/90 p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/[0.1] dark:bg-[#1A1A1E]"
        >
          <button
            type="button"
            data-testid="review-tab-reports"
            onClick={() => setSubTab('reports')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
              subTab === 'reports'
                ? 'bg-[#1D1D1F] text-white shadow-sm dark:bg-[#F4F4F5] dark:text-[#111113]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>{t('review.subtab.reports')}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                subTab === 'reports'
                  ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#111113]'
                  : 'bg-black/[0.05] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA]'
              }`}
            >
              {sortedReports.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="review-tab-bank"
            onClick={() => setSubTab('bank')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
              subTab === 'bank'
                ? 'bg-[#1D1D1F] text-white shadow-sm dark:bg-[#F4F4F5] dark:text-[#111113]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <BookMarked className="h-3.5 w-3.5" />
            <span>{t('review.subtab.bank')}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                subTab === 'bank'
                  ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#111113]'
                  : 'bg-black/[0.05] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA]'
              }`}
            >
              {expressions.length}
            </span>
          </button>
        </div>

        {expressions.length > 0 && (
          <span className="text-[12.5px] font-medium text-emerald-700 dark:text-emerald-400">
            {t('review.bank.masteredProgress', {
              mastered: bankStats.mastered,
              total: bankStats.all,
            })}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
          {t('review.errorPrefix', { error })}
        </div>
      )}

      {subTab === 'reports' ? (
        !activeReport ? (
          <div className="apple-card flex flex-col items-center justify-center rounded-2xl bg-white py-14 text-center dark:bg-[#1A1A1E]">
            <BarChart3 className="h-9 w-9 text-[#0071E3]/70 dark:text-[#0A84FF]/80" />
            <p className="mt-3 text-[14.5px] font-medium text-[#1D1D1F] dark:text-[#F4F4F5]">
              {t('review.emptyTitle')}
            </p>
            <p className="mt-1 max-w-md text-[13px] text-[#6E6E73] dark:text-[#A1A1AA]">
              {t('review.emptyDesc')}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Historical Report Snapshots Selector */}
            {sortedReports.length > 1 && (
              <div
                data-testid="report-history-strip"
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-black/[0.06] bg-white/85 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-[#1A1A1E]"
              >
                <span className="shrink-0 text-[12px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]">
                  {t('review.historyLabel', { count: sortedReports.length })}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {sortedReports.map((rep, idx) => {
                    const isSelected = rep.id === activeRawId;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        data-testid="report-history-item"
                        data-report-id={rep.id}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedReportId(rep.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                          isSelected
                            ? 'bg-[#0071E3] text-white shadow-sm dark:bg-[#0A84FF]'
                            : 'bg-[#F5F5F7] text-[#424245] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:text-[#D4D4D8] dark:hover:bg-white/[0.12]'
                        }`}
                      >
                        <span>#{sortedReports.length - idx}</span>
                        <span>{formatShortSnapshotDate(locale, rep.createdAt)}</span>
                        <span
                          className={`text-[11px] ${
                            isSelected ? 'text-white/85' : 'text-[#86868B] dark:text-[#A1A1AA]'
                          }`}
                        >
                          · {t('review.historyRecordsBadge', { count: rep.recordCount })}
                        </span>
                        {idx === 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10.5px] ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[#0071E3]/10 text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#60A5FA]'
                            }`}
                          >
                            {t('review.historyLatestBadge')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {syncNotice && (
              <div
                data-testid="report-synced-notice"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/85 px-4 py-2.5 text-[12.5px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-200"
              >
                <span>
                  {t('review.reportSyncedNotice', {
                    added: syncNotice.added,
                    reinforced: syncNotice.reinforced,
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('bank')}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[12px] font-medium text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#111113] dark:hover:bg-emerald-400"
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  <span>{t('review.viewExpressionBank')}</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#86868B] dark:text-[#A1A1AA]">
              <span>
                {t('review.latestReport', {
                  period: activeReport.periodLabel,
                  model: activeReport.modelUsed,
                })}
              </span>
              <div className="flex items-center gap-2">
                <span>{formatDateTimeLocalized(locale, activeReport.createdAt)}</span>
                {onDeleteReport && activeRawId && (
                  <button
                    type="button"
                    data-testid="delete-report-btn"
                    onClick={() => onDeleteReport(activeRawId)}
                    title={t('review.deleteReportTitle')}
                    aria-label={t('review.deleteReportTitle')}
                    className="rounded-lg p-1 text-[#86868B] transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#A1A1AA] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {hasLocaleMismatch && reportLocale && (
              <div
                data-testid="review-locale-mismatch"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/85 px-4 py-2.5 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-200"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Languages className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span>
                    {t('review.mismatchNotice', {
                      reportLang: getLocaleOption(reportLocale).nativeLabel,
                      currentLang: getLocaleOption(locale).nativeLabel,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={generating || records.length === 0}
                  onClick={() => void handleGenerate('all')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1 text-[12.5px] font-medium text-white transition hover:bg-amber-700 disabled:opacity-40 dark:bg-amber-500 dark:text-[#111113] dark:hover:bg-amber-400"
                >
                  {generating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {t('review.regenerateInLocale', {
                      currentLang: getLocaleOption(locale).nativeLabel,
                    })}
                  </span>
                </button>
              </div>
            )}

            {/* Top Issues */}
            <div className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1A1A1E]">
              <h3 className="text-[15.5px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                {t('review.topIssuesTitle')}
              </h3>
              <div className="space-y-3">
                {activeReport.topIssues.map((issue, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-black/[0.06] bg-[#F5F5F7]/65 p-4 dark:border-white/[0.08] dark:bg-white/[0.04]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                        {idx + 1}. {issue.title}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#D4D4D8]">
                        {t('review.issueCount', { count: issue.count })}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-[1.62] text-[#424245] dark:text-[#D4D4D8]">
                      {issue.diagnosisZh}
                    </p>
                    {issue.examples.map((ex, eIdx) => (
                      <div
                        key={eIdx}
                        className="mt-2.5 space-y-1 rounded-lg bg-white px-3 py-2 text-[13px] dark:bg-[#1E1E22]"
                      >
                        <p className="text-rose-600/90 line-through dark:text-rose-300/90">
                          {ex.original}
                        </p>
                        <p className="font-medium text-emerald-700 dark:text-emerald-300">
                          → {ex.revised}
                        </p>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* Report Phrasebook */}
            <div className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1A1A1E]">
              <h3 className="text-[15.5px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                {t('review.phrasebookTitle')}
              </h3>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {activeReport.phrasebook.map((item, idx) => {
                  const isSaved = savedExpressionKeys.has(normalizeExpressionKey(item.expression));
                  return (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/55 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
                    >
                      <div className="min-w-0">
                        <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[11.5px] font-medium text-[#0071E3] dark:bg-[#0A84FF]/15 dark:text-[#60A5FA]">
                          {item.scenario}
                        </span>
                        <p className="mt-1.5 text-[13.5px] font-medium text-[#1D1D1F] dark:text-[#F4F4F5]">
                          {item.expression}
                        </p>
                        <p className="mt-1 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">
                          {item.tipZh}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.expression)}
                          title={t('review.bank.copyTitle')}
                          className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-white hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.1] dark:hover:text-[#F4F4F5]"
                        >
                          {copiedExpr === item.expression ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {onSaveExpression && (
                          <button
                            type="button"
                            data-testid="save-report-phrase-btn"
                            onClick={() =>
                              onSaveExpression({
                                expression: item.expression,
                                scenario: item.scenario,
                                tip: item.tipZh,
                                sourceType: 'review',
                                sourceReportId: activeReport.id,
                              })
                            }
                            title={isSaved ? t('review.savedInBank') : t('review.saveToBank')}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                              isSaved
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-white text-[#52525B] hover:text-[#0071E3] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:text-[#60A5FA]'
                            }`}
                          >
                            {isSaved ? (
                              <BookmarkCheck className="h-3 w-3" />
                            ) : (
                              <Bookmark className="h-3 w-3" />
                            )}
                            <span>{isSaved ? t('review.savedInBank') : t('review.saveToBank')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Next Week Focus */}
            <div className="apple-card rounded-2xl border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-5 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/10">
              <div className="mb-2 flex items-center gap-1.5 text-[14px] font-semibold text-[#0071E3] dark:text-[#60A5FA]">
                <Target className="h-4 w-4" />
                <span>{t('review.nextFocusTitle')}</span>
              </div>
              <ul className="space-y-1.5 text-[13px] leading-[1.6] text-[#1D1D1F] dark:text-[#E4E4E7]">
                {activeReport.nextFocus.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="font-semibold text-[#0071E3] dark:text-[#60A5FA]">
                      {i + 1}.
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )
      ) : (
        /* Persistent Personal Expression Bank */
        <div data-testid="expression-bank-panel" className="space-y-4">
          <div className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1A1A1E]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                  {t('review.bank.title')}
                </h3>
                <p className="mt-0.5 text-[13px] text-[#6E6E73] dark:text-[#A1A1AA]">
                  {t('review.bank.subtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B] dark:text-[#A1A1AA]" />
                  <input
                    data-testid="expression-search-input"
                    value={bankQuery}
                    onChange={(e) => setBankQuery(e.target.value)}
                    placeholder={t('review.bank.searchPlaceholder')}
                    className="w-56 rounded-full border border-black/[0.08] bg-[#F5F5F7]/70 py-1.5 pr-7 pl-8.5 text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#242429] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A] dark:focus:border-[#0A84FF]"
                  />
                  <ClearInputButton visible={Boolean(bankQuery)} onClick={() => setBankQuery('')} />
                </div>

                {onSaveExpression && (
                  <button
                    type="button"
                    data-testid="add-expression-toggle"
                    onClick={() => setAddFormOpen((open) => !open)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-black dark:bg-[#F4F4F5] dark:text-[#111113] dark:hover:bg-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{addFormOpen ? t('review.bank.addCancel') : t('review.bank.addBtn')}</span>
                  </button>
                )}
              </div>
            </div>

            {addFormOpen && onSaveExpression && (
              <form
                data-testid="add-expression-form"
                onSubmit={handleAddManualExpression}
                className="space-y-2.5 rounded-xl border border-black/[0.07] bg-[#F5F5F7]/75 p-3.5 dark:border-white/[0.1] dark:bg-white/[0.04]"
              >
                <input
                  data-testid="add-expression-input"
                  value={draftExpression}
                  onChange={(e) => setDraftExpression(e.target.value)}
                  placeholder={t('review.bank.exprPlaceholder')}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-[13px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    data-testid="add-expression-scenario"
                    value={draftScenario}
                    onChange={(e) => setDraftScenario(e.target.value)}
                    placeholder={t('review.bank.scenarioPlaceholder')}
                    className="rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                  />
                  <select
                    data-testid="add-expression-category"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as ExpressionCategory)}
                    className="rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[12.5px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5]"
                  >
                    {EXPRESSION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`review.bank.category.${cat}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  data-testid="add-expression-tip"
                  value={draftTip}
                  onChange={(e) => setDraftTip(e.target.value)}
                  placeholder={t('review.bank.tipPlaceholder')}
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddFormOpen(false)}
                    className="rounded-full px-3 py-1.5 text-[12.5px] font-medium text-[#6E6E73] transition hover:bg-black/[0.05] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08]"
                  >
                    {t('review.bank.addCancel')}
                  </button>
                  <button
                    type="submit"
                    data-testid="add-expression-submit"
                    disabled={!draftExpression.trim()}
                    className="rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#0077ED] disabled:opacity-40"
                  >
                    {t('review.bank.addSave')}
                  </button>
                </div>
              </form>
            )}

            {/* Status & Category Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {(['all', ...EXPRESSION_STATUSES] as StatusFilter[]).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    data-testid={`bank-filter-status-${statusKey}`}
                    onClick={() => setStatusFilter(statusKey)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                      statusFilter === statusKey
                        ? 'bg-[#1D1D1F] text-white dark:bg-[#F4F4F5] dark:text-[#111113]'
                        : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.07] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span>{t(`review.bank.status.${statusKey}`)}</span>
                    <span
                      className={`text-[11px] ${
                        statusFilter === statusKey
                          ? 'text-white/75 dark:text-[#111113]/65'
                          : 'text-[#86868B] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {bankStats[statusKey]}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', ...EXPRESSION_CATEGORIES] as CategoryFilter[]).map((catKey) => (
                  <button
                    key={catKey}
                    type="button"
                    data-testid={`bank-filter-cat-${catKey}`}
                    onClick={() => setCategoryFilter(catKey)}
                    className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition ${
                      categoryFilter === catKey
                        ? 'bg-[#0071E3]/12 text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#60A5FA]'
                        : 'bg-transparent text-[#6E6E73] hover:bg-black/[0.04] dark:text-[#A1A1AA] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    {t(`review.bank.category.${catKey}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {expressions.length === 0 ? (
            <div className="apple-card flex flex-col items-center justify-center rounded-2xl bg-white py-14 text-center dark:bg-[#1A1A1E]">
              <BookMarked className="h-9 w-9 text-[#0071E3]/70 dark:text-[#0A84FF]/80" />
              <p className="mt-3 text-[14.5px] font-medium text-[#1D1D1F] dark:text-[#F4F4F5]">
                {t('review.bank.emptyTitle')}
              </p>
              <p className="mt-1 max-w-md text-[13px] text-[#6E6E73] dark:text-[#A1A1AA]">
                {t('review.bank.emptyDesc')}
              </p>
            </div>
          ) : filteredExpressions.length === 0 ? (
            <div className="apple-card rounded-2xl bg-white py-10 text-center text-[13.5px] text-[#86868B] dark:bg-[#1A1A1E] dark:text-[#A1A1AA]">
              {t('review.bank.noMatch')}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredExpressions.map((item) => (
                <div
                  key={item.id}
                  data-testid="expression-bank-card"
                  className="apple-card flex flex-col justify-between gap-3 rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[#0071E3]/10 px-2 py-0.5 text-[11px] font-medium text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#60A5FA]">
                          {t(`review.bank.category.${item.category}`)}
                        </span>
                        {item.scenario && (
                          <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[11px] font-medium text-[#424245] dark:bg-white/[0.08] dark:text-[#D4D4D8]">
                            {item.scenario}
                          </span>
                        )}
                        {item.seenCount > 1 && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                            {t('review.bank.seenCount', { count: item.seenCount })}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#86868B] dark:text-[#A1A1AA]">
                        {t(`review.bank.source.${item.sourceType}`)}
                      </span>
                    </div>

                    <p
                      className={`text-[14px] font-medium leading-[1.55] text-[#1D1D1F] dark:text-[#F4F4F5] ${
                        item.category === 'pattern' ? 'font-mono text-[13px]' : ''
                      }`}
                    >
                      {item.expression}
                    </p>

                    {item.tip && (
                      <p className="text-[12.5px] leading-[1.55] text-[#6E6E73] dark:text-[#A1A1AA]">
                        {item.tip}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.05] pt-2.5 dark:border-white/[0.07]">
                    <div className="flex items-center gap-1">
                      {EXPRESSION_STATUSES.map((st) => {
                        const active = item.status === st;
                        const activeClasses =
                          st === 'mastered'
                            ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#111113]'
                            : st === 'practicing'
                            ? 'bg-[#0071E3] text-white dark:bg-[#0A84FF]'
                            : 'bg-[#1D1D1F] text-white dark:bg-[#F4F4F5] dark:text-[#111113]';
                        return (
                          <button
                            key={st}
                            type="button"
                            data-testid={`expr-status-${st}`}
                            disabled={!onUpdateExpressionStatus}
                            onClick={() => onUpdateExpressionStatus?.(item.id, st)}
                            className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition ${
                              active
                                ? activeClasses
                                : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.07] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                            }`}
                          >
                            {t(`review.bank.status.${st}`)}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.expression)}
                        title={t('review.bank.copyTitle')}
                        className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F4F4F5]"
                      >
                        {copiedExpr === item.expression ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {onDeleteExpression && (
                        <button
                          type="button"
                          data-testid="delete-expression-btn"
                          onClick={() => onDeleteExpression(item.id)}
                          title={t('review.bank.deleteTitle')}
                          aria-label={t('review.bank.deleteTitle')}
                          className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#A1A1AA] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
