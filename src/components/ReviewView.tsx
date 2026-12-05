import { BarChart3, Check, Copy, Languages, Loader2, Sparkles, Target } from 'lucide-react';
import { useMemo, useState } from 'react';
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
import type { PolishRecord, ReviewReport, ToneKey } from '../types';

interface ReviewViewProps {
  records: PolishRecord[];
  reports: ReviewReport[];
  onReportGenerated: (report: ReviewReport) => void;
}

export function ReviewView({ records, reports, onReportGenerated }: ReviewViewProps) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedExpr, setCopiedExpr] = useState<string | null>(null);
  const { locale, t } = useI18n();

  const stats = useMemo(() => {
    const tagCounts: Record<string, number> = {};
    const toneCounts: Record<string, number> = {};
    const polishRecords = records.filter((r) => !r.recordType || r.recordType === 'polish');
    for (const r of polishRecords) {
      toneCounts[r.adoptedTone] = (toneCounts[r.adoptedTone] || 0) + 1;
      for (const t of r.issueTags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }
    const topTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const topTone = Object.entries(toneCounts).sort((a, b) => b[1] - a[1])[0];
    return { topTags, topTone, polishCount: polishRecords.length };
  }, [records]);

  const { latestReport, reportLocale, hasLocaleMismatch } = useMemo(() => {
    if (reports.length === 0) {
      return { latestReport: null, reportLocale: null, hasLocaleMismatch: false };
    }
    const newest = reports[0];
    const matchingRealReport = reports.find(
      (report) =>
        !isDemoReviewReport(report) &&
        inferReviewReportLocale(report) === locale &&
        report.recordCount >= newest.recordCount
    );
    const selectedRaw = matchingRealReport || newest;
    if (isDemoReviewReport(selectedRaw)) {
      const totalRecords = stats.polishCount || records.length;
      const sampledRecords = selectedRaw.recordCount || totalRecords;
      return {
        latestReport: buildLocalizedDemoReviewReport({
          locale,
          totalRecords,
          sampledRecords,
          id: selectedRaw.id,
          createdAt: selectedRaw.createdAt,
        }),
        reportLocale: locale,
        hasLocaleMismatch: false,
      };
    }
    const detectedLocale = inferReviewReportLocale(selectedRaw);
    return {
      latestReport: selectedRaw,
      reportLocale: detectedLocale,
      hasLocaleMismatch: detectedLocale !== locale,
    };
  }, [reports, locale, stats.polishCount, records.length]);

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      const report = await honeBridge.generateReview();
      onReportGenerated(report);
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

        <button
          type="button"
          disabled={generating || records.length === 0}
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
                  percent: Math.round((stats.topTone[1] / records.length) * 100),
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

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
          {t('review.errorPrefix', { error })}
        </div>
      )}

      {!latestReport ? (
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
          <div className="flex items-center justify-between text-[12.5px] text-[#86868B] dark:text-[#A1A1AA]">
            <span>
              {t('review.latestReport', {
                period: latestReport.periodLabel,
                model: latestReport.modelUsed,
              })}
            </span>
            <span>{formatDateTimeLocalized(locale, latestReport.createdAt)}</span>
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
                onClick={() => void handleGenerate()}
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
              {latestReport.topIssues.map((issue, idx) => (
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

          {/* Personal Phrasebook */}
          <div className="apple-card space-y-3 rounded-2xl bg-white p-5 dark:bg-[#1A1A1E]">
            <h3 className="text-[15.5px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
              {t('review.phrasebookTitle')}
            </h3>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {latestReport.phrasebook.map((item, idx) => (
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
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.expression)}
                    className="shrink-0 rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-white hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.1] dark:hover:text-[#F4F4F5]"
                  >
                    {copiedExpr === item.expression ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Next Week Focus */}
          <div className="apple-card rounded-2xl border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-5 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/10">
            <div className="mb-2 flex items-center gap-1.5 text-[14px] font-semibold text-[#0071E3] dark:text-[#60A5FA]">
              <Target className="h-4 w-4" />
              <span>{t('review.nextFocusTitle')}</span>
            </div>
            <ul className="space-y-1.5 text-[13px] leading-[1.6] text-[#1D1D1F] dark:text-[#E4E4E7]">
              {latestReport.nextFocus.map((f, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-semibold text-[#0071E3] dark:text-[#60A5FA]">{i + 1}.</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
