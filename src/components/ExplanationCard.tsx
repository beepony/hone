import { Bookmark, BookmarkCheck, BookOpen, Check, Copy, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { getExplanationCategoryMeta } from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import { normalizeExpressionKey } from '../utils/expressionBank';
import type { ExplanationResult } from '../types';
import { honeBridge } from '../services/bridge';

interface ExplanationCardProps {
  explanation?: ExplanationResult;
  loading?: boolean;
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: (item: { expression: string; tip: string }) => void;
}

export function ExplanationCard({
  explanation,
  loading,
  savedExpressionKeys,
  onSaveExpression,
}: ExplanationCardProps) {
  const [copiedPattern, setCopiedPattern] = useState<string | null>(null);
  const [justSavedKeys, setJustSavedKeys] = useState<Set<string>>(new Set());
  const { locale, t } = useI18n();

  if (loading) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/70 px-3.5 py-3 text-[13px] text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#A1A1AA]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3] dark:text-[#0A84FF]" />
        <span>{t('expCard.loading')}</span>
      </div>
    );
  }

  if (!explanation) return null;

  const handleCopyPattern = async (pattern: string) => {
    await honeBridge.copyText(pattern);
    setCopiedPattern(pattern);
    setTimeout(() => setCopiedPattern(null), 1600);
  };

  const handleSavePattern = (pattern: string, usageZh: string) => {
    if (!onSaveExpression) return;
    const key = normalizeExpressionKey(pattern);
    onSaveExpression({ expression: pattern, tip: usageZh });
    setJustSavedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  return (
    <div className="mt-3 space-y-2.5 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/75 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#1D1D1F] dark:text-[#F4F4F5]">
          <BookOpen className="h-3.5 w-3.5 text-[#0071E3] dark:text-[#0A84FF]" />
          <span>{t('expCard.title')}</span>
        </div>
        <span className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">{explanation.modelUsed}</span>
      </div>

      <div className="space-y-2">
        {explanation.items.map((item, idx) => {
          const badge = getExplanationCategoryMeta(locale, item.category);
          return (
            <div
              key={idx}
              className="rounded-lg border border-black/[0.05] bg-white/95 px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#1E1E22]"
            >
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11.5px] font-medium ${badge.color}`}
                >
                  {badge.label}
                </span>
                {item.originalSpan && (
                  <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[12.5px] text-rose-600 line-through dark:bg-rose-500/20 dark:text-rose-300">
                    {item.originalSpan}
                  </span>
                )}
                {item.originalSpan && item.revisedSpan && (
                  <span className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">→</span>
                )}
                {item.revisedSpan && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[12.5px] font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {item.revisedSpan}
                  </span>
                )}
              </div>
              <p className="text-[13px] leading-[1.6] text-[#424245] dark:text-[#D4D4D8]">
                {item.whyZh}
              </p>
            </div>
          );
        })}
      </div>

      {explanation.reusablePatterns.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[12px] font-medium text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('expCard.patternsTitle')}
          </div>
          {explanation.reusablePatterns.map((p, idx) => {
            const patternKey = normalizeExpressionKey(p.pattern);
            const isSaved =
              Boolean(savedExpressionKeys?.has(patternKey)) || justSavedKeys.has(patternKey);
            return (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 rounded-lg border border-black/[0.05] bg-white/90 px-3 py-2 dark:border-white/[0.08] dark:bg-[#1E1E22]"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[12.5px] text-[#1D1D1F] dark:text-[#F4F4F5]">
                    {p.pattern}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#6E6E73] dark:text-[#A1A1AA]">{p.usageZh}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {onSaveExpression && (
                    <button
                      type="button"
                      data-testid="save-pattern-to-bank-btn"
                      onClick={() => handleSavePattern(p.pattern, p.usageZh)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition ${
                        isSaved
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F4F4F5]'
                      }`}
                      title={isSaved ? t('expCard.savedPattern') : t('expCard.savePattern')}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {isSaved ? t('expCard.savedPattern') : t('expCard.savePattern')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyPattern(p.pattern)}
                    className="shrink-0 rounded-md p-1 text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F4F4F5]"
                    title={t('expCard.copyPatternTitle')}
                  >
                    {copiedPattern === p.pattern ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
