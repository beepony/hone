import { BookOpen, Clock, FileText, Languages, Reply, Search, Sparkles, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatDateLocalized,
  getIssueTagLabel,
  getToneMeta,
  localizeRecordForDisplay,
  translate,
} from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import type { AppLocale, PolishRecord, PopoverMode } from '../types';
import { DiffView } from './DiffView';
import { ExplanationCard } from './ExplanationCard';
import { ClearInputButton } from './ClearInputButton';

interface HistoryViewProps {
  records: PolishRecord[];
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: (item: {
    expression: string;
    tip: string;
    scenario?: string;
    sourceRecordId?: string;
  }) => void;
}

type TypeFilter = 'all' | PopoverMode;

const RECORD_TYPE_META: Record<
  PopoverMode,
  { labelKey: 'mode.polish' | 'mode.reply' | 'mode.translate' | 'mode.summarize'; badgeClass: string; icon: typeof Sparkles }
> = {
  polish: {
    labelKey: 'mode.polish',
    badgeClass: 'bg-[#0071E3]/10 text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#60A5FA]',
    icon: Sparkles,
  },
  reply: {
    labelKey: 'mode.reply',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
    icon: Reply,
  },
  translate: {
    labelKey: 'mode.translate',
    badgeClass: 'bg-violet-50 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
    icon: Languages,
  },
  summarize: {
    labelKey: 'mode.summarize',
    badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    icon: FileText,
  },
};

function formatDateGroupLabel(isoDate: string, locale: AppLocale): string {
  const date = new Date(isoDate);
  const now = new Date();
  const todayKey = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetKey = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayKey - targetKey) / 86400000);
  const dateStr = formatDateLocalized(locale, date);
  if (diffDays === 0) return translate(locale, 'history.today', { date: dateStr });
  if (diffDays === 1) return translate(locale, 'history.yesterday', { date: dateStr });
  return dateStr;
}

function getDateDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatTimeHm(isoDate: string): string {
  const d = new Date(isoDate);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function HistoryView({
  records,
  onToggleStar,
  onDelete,
  savedExpressionKeys,
  onSaveExpression,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { locale, t } = useI18n();

  const localizedRecords = useMemo(
    () => records.map((rec) => localizeRecordForDisplay(rec, locale)),
    [records, locale]
  );

  const counts = useMemo(() => {
    const res = { all: records.length, polish: 0, reply: 0, translate: 0, summarize: 0 };
    for (const rec of records) {
      const type: PopoverMode = rec.recordType || 'polish';
      res[type] += 1;
    }
    return res;
  }, [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...localizedRecords]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((rec) => {
        const recType: PopoverMode = rec.recordType || 'polish';
        if (onlyStarred && !rec.isStarred) return false;
        if (typeFilter !== 'all' && recType !== typeFilter) return false;
        if (!q) return true;
        return (
          rec.originalText.toLowerCase().includes(q) ||
          rec.adoptedText.toLowerCase().includes(q) ||
          rec.oneLineTip.toLowerCase().includes(q) ||
          rec.sourceApp.toLowerCase().includes(q)
        );
      });
  }, [localizedRecords, query, typeFilter, onlyStarred]);

  const timelineGroups = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: PolishRecord[] }> = [];
    for (const rec of filtered) {
      const dayKey = getDateDayKey(rec.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.dayKey === dayKey) {
        last.items.push(rec);
      } else {
        groups.push({
          dayKey,
          label: formatDateGroupLabel(rec.createdAt, locale),
          items: [rec],
        });
      }
    }
    return groups;
  }, [filtered, locale]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F4F4F5]">
            {t('history.title')}
          </h2>
          <p className="mt-0.5 text-[13.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
            {t('history.subtitle', { count: records.length })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B] dark:text-[#A1A1AA]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('history.searchPlaceholder')}
              className="w-60 rounded-full border border-black/[0.08] bg-white py-1.5 pr-7 pl-8.5 text-[13px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A] dark:focus:border-[#0A84FF]"
            />
            <ClearInputButton visible={Boolean(query)} onClick={() => setQuery('')} />
          </div>
          <button
            type="button"
            onClick={() => setOnlyStarred((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${
              onlyStarred
                ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/40'
                : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.08] hover:text-[#1D1D1F] dark:bg-[#1E1E22] dark:text-[#A1A1AA] dark:ring-white/[0.12] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${onlyStarred ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span>{t('history.starred')}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { key: 'all', label: t('history.filter.all') },
            { key: 'polish', label: t('mode.polish') },
            { key: 'translate', label: t('mode.translate') },
            { key: 'reply', label: t('mode.reply') },
            { key: 'summarize', label: t('mode.summarize') },
          ] as Array<{ key: TypeFilter; label: string }>
        ).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTypeFilter(key)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12.5px] font-medium transition ${
              typeFilter === key
                ? 'bg-[#1D1D1F] text-white dark:bg-[#F4F4F5] dark:text-[#111113]'
                : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.07] hover:text-[#1D1D1F] dark:bg-[#1E1E22] dark:text-[#A1A1AA] dark:ring-white/[0.1] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>{label}</span>
            <span
              className={`text-[11.5px] ${
                typeFilter === key
                  ? 'text-white/70 dark:text-[#111113]/65'
                  : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            >
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {timelineGroups.length === 0 ? (
        <div className="apple-card rounded-2xl p-10 text-center text-[13.5px] text-[#86868B] dark:text-[#A1A1AA]">
          {t('history.empty')}
        </div>
      ) : (
        <div className="space-y-5">
          {timelineGroups.map((group) => (
            <section key={group.dayKey} className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <Clock className="h-3.5 w-3.5 text-[#71717A] dark:text-[#A1A1AA]" />
                <span className="text-[12.5px] font-semibold text-[#52525B] dark:text-[#D4D4D8]">
                  {group.label}
                </span>
                <span className="text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  ({group.items.length})
                </span>
                <div className="h-px flex-1 bg-black/[0.055] dark:bg-white/[0.08]" />
              </div>

              <div className="relative space-y-3 border-l border-black/[0.07] pl-4 dark:border-white/[0.1]">
                {group.items.map((rec) => {
                  const recType: PopoverMode = rec.recordType || 'polish';
                  const typeMeta = RECORD_TYPE_META[recType];
                  const TypeIcon = typeMeta.icon;
                  const isOpen = expandedId === rec.id;
                  const toneMeta = rec.adoptedTone ? getToneMeta(locale, rec.adoptedTone) : null;

                  return (
                    <div
                      key={rec.id}
                      data-testid="history-record-card"
                      className="apple-card relative rounded-2xl bg-white p-4 dark:bg-[#1A1A1E]"
                    >
                      <span className="absolute top-5 -left-[21px] h-2 w-2 rounded-full bg-[#18181B]/30 ring-4 ring-[#FAF9F7] dark:bg-[#A1A1AA]/55 dark:ring-[#121215]" />

                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${typeMeta.badgeClass}`}
                          >
                            <TypeIcon className="h-3 w-3" />
                            <span>{t(typeMeta.labelKey)}</span>
                          </span>
                          {(recType === 'polish' || recType === 'reply') && toneMeta && (
                            <span className="rounded-full bg-black/[0.045] px-2 py-0.5 text-[11.5px] text-[#52525B] dark:bg-white/[0.08] dark:text-[#D4D4D8]">
                              {toneMeta.label}
                            </span>
                          )}
                          <span className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[11.5px] text-[#6E6E73] dark:bg-white/[0.06] dark:text-[#A1A1AA]">
                            {rec.sourceApp}
                          </span>
                          {recType === 'polish' &&
                            rec.issueTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-[#F5F5F7] px-2 py-0.5 text-[11.5px] text-[#6E6E73] dark:bg-white/[0.06] dark:text-[#A1A1AA]"
                              >
                                {getIssueTagLabel(locale, tag)}
                              </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11.5px] text-[#AEAEB2] dark:text-[#71717A]">
                            {formatTimeHm(rec.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleStar(rec.id)}
                            className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-black/[0.04] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08]"
                            title={t('history.starTitle')}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                rec.isStarred ? 'fill-amber-400 text-amber-500' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(rec.id)}
                            className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#A1A1AA] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                            title={t('history.deleteTitle')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {recType === 'polish' ? (
                        <>
                          <DiffView original={rec.originalText} revised={rec.adoptedText} />
                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <p className="flex items-center gap-2 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3] dark:bg-[#0A84FF]" />
                              <span>{rec.oneLineTip}</span>
                            </p>
                            {rec.explanation && (
                              <button
                                type="button"
                                onClick={() => setExpandedId(isOpen ? null : rec.id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/[0.045] px-2.5 py-1 text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.08] dark:bg-white/[0.08] dark:text-[#F4F4F5] dark:hover:bg-white/[0.14]"
                              >
                                <BookOpen className="h-3 w-3 text-[#0071E3] dark:text-[#0A84FF]" />
                                <span>
                                  {isOpen ? t('history.collapseExplain') : t('history.expandExplain')}
                                </span>
                              </button>
                            )}
                          </div>
                          {isOpen && rec.explanation && (
                            <ExplanationCard
                              explanation={rec.explanation}
                              savedExpressionKeys={savedExpressionKeys}
                              onSaveExpression={
                                onSaveExpression
                                  ? (item) =>
                                      onSaveExpression({
                                        ...item,
                                        scenario: rec.sourceApp,
                                        sourceRecordId: rec.id,
                                      })
                                  : undefined
                              }
                            />
                          )}
                        </>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="rounded-xl bg-[#F5F5F7]/75 px-3 py-2 text-[13px] leading-[1.6] text-[#6E6E73] dark:bg-white/[0.05] dark:text-[#A1A1AA]">
                            <div className="mb-0.5 text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                              {t('history.originalLabel')}
                            </div>
                            <p className="line-clamp-3 whitespace-pre-wrap">{rec.originalText}</p>
                          </div>
                          <div className="whitespace-pre-wrap text-[14.5px] leading-[1.68] text-[#1D1D1F] dark:text-[#F4F4F5]">
                            {rec.adoptedText}
                          </div>
                          {rec.oneLineTip && (recType === 'translate' || recType === 'reply') && (
                            <div className="text-[12px] text-[#86868B] dark:text-[#A1A1AA]">
                              {rec.oneLineTip}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
