import { Search, Star } from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { PolishRecord } from '../types';
import {
  buildRecordBlocks,
  countRecordsByType,
  filterRecords,
  sortRecordsForDisplay,
  type RecordTypeFilter,
} from '../utils/corpusList';
import { ClearInputButton } from './ClearInputButton';
import { LazyBlock } from './LazyBlock';
import { RecordCard, type SaveExplanationExpression } from './RecordCard';

interface HistoryViewProps {
  records: PolishRecord[];
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: SaveExplanationExpression;
}

const FILTERS = [
  { key: 'all', labelKey: 'history.filter.all' },
  { key: 'polish', labelKey: 'mode.polish' },
  { key: 'translate', labelKey: 'mode.translate' },
  { key: 'reply', labelKey: 'mode.reply' },
  { key: 'summarize', labelKey: 'mode.summarize' },
] as const;

const ESTIMATED_RECORD_HEIGHT = 148;
const ESTIMATED_HEADING_HEIGHT = 48;

export function HistoryView({
  records,
  onToggleStar,
  onDelete,
  savedExpressionKeys,
  onSaveExpression,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<RecordTypeFilter>('all');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { locale, t } = useI18n();
  const deferredQuery = useDeferredValue(query);

  const counts = useMemo(() => countRecordsByType(records), [records]);
  const sorted = useMemo(() => sortRecordsForDisplay(records, locale), [records, locale]);
  const blocks = useMemo(
    () =>
      buildRecordBlocks(
        filterRecords(sorted, { query: deferredQuery, type: typeFilter, onlyStarred }),
        locale
      ),
    [sorted, deferredQuery, typeFilter, onlyStarred, locale]
  );
  const toggleExpanded = useCallback(
    (id: string) => setExpandedId((current) => (current === id ? null : id)),
    []
  );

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
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('history.searchPlaceholder')}
              aria-label={t('history.searchPlaceholder')}
              className="w-60 rounded-full border border-black/[0.08] bg-white py-1.5 pr-7 pl-8.5 text-[13px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:border-[#0071E3] focus:outline-none dark:border-white/[0.12] dark:bg-[#1E1E22] dark:text-[#F4F4F5] dark:placeholder:text-[#8E8E93] dark:focus:border-[#0A84FF]"
            />
            <ClearInputButton visible={Boolean(query)} onClick={() => setQuery('')} />
          </div>
          <button
            type="button"
            aria-pressed={onlyStarred}
            onClick={() => setOnlyStarred((value) => !value)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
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

      <div className="-ml-3 flex flex-wrap gap-0.5">
        {FILTERS.map(({ key, labelKey }) => {
          const active = typeFilter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setTypeFilter(key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-black/[0.07] text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F4F4F5]'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span>{t(labelKey)}</span>
              <span className="text-[12px] tabular-nums opacity-65">{counts[key]}</span>
            </button>
          );
        })}
      </div>

      {blocks.length === 0 ? (
        <p className="py-20 text-center text-[13.5px] text-[#71717A] dark:text-[#A1A1AA]">
          {t('history.empty')}
        </p>
      ) : (
        <div>
          {blocks.map(({ key, heading, records: blockRecords }, index) => (
            <LazyBlock
              key={key}
              initiallyVisible={index === 0}
              estimatedHeight={
                blockRecords.length * ESTIMATED_RECORD_HEIGHT +
                (heading ? ESTIMATED_HEADING_HEIGHT : 0)
              }
            >
              {() => (
                <section>
                  {heading && (
                    <h3 className="px-1 pt-4 pb-2 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F4F4F5]">
                      {heading.label}
                      <span className="ml-2 font-normal tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                        {heading.count}
                      </span>
                    </h3>
                  )}
                  <div
                    className={`divide-y divide-black/[0.06] border-x border-black/[0.06] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#1A1A1E] ${
                      heading ? 'rounded-t-2xl border-t' : 'border-t'
                    } ${blocks[index + 1]?.heading || index === blocks.length - 1 ? 'rounded-b-2xl border-b' : ''}`}
                  >
                    {blockRecords.map((record) => (
                      <RecordCard
                        key={record.id}
                        record={record}
                        expanded={expandedId === record.id}
                        onToggleExpanded={toggleExpanded}
                        onToggleStar={onToggleStar}
                        onDelete={onDelete}
                        savedExpressionKeys={savedExpressionKeys}
                        onSaveExpression={onSaveExpression}
                      />
                    ))}
                  </div>
                </section>
              )}
            </LazyBlock>
          ))}
        </div>
      )}
    </div>
  );
}
