import { FileText, Languages, Reply, Sparkles, Star, Trash2 } from 'lucide-react';
import { memo } from 'react';
import { getIssueTagLabel, getToneMeta } from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import type { PolishRecord, PopoverMode } from '../types';
import type { UpsertExpressionInput } from '../utils/expressionBank';
import { DiffView } from './DiffView';
import { ExplanationCard } from './ExplanationCard';

export type SaveExplanationExpression = (item: Omit<UpsertExpressionInput, 'sourceType'>) => void;

interface RecordCardProps {
  record: PolishRecord;
  expanded: boolean;
  onToggleExpanded: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: SaveExplanationExpression;
}

const RECORD_TYPE_META = {
  polish: {
    labelKey: 'mode.polish',
    colorClass: 'text-[#0071E3] dark:text-[#60A5FA]',
    icon: Sparkles,
  },
  reply: {
    labelKey: 'mode.reply',
    colorClass: 'text-emerald-700 dark:text-emerald-300',
    icon: Reply,
  },
  translate: {
    labelKey: 'mode.translate',
    colorClass: 'text-violet-700 dark:text-violet-300',
    icon: Languages,
  },
  summarize: {
    labelKey: 'mode.summarize',
    colorClass: 'text-amber-700 dark:text-amber-300',
    icon: FileText,
  },
} as const;

const ICON_BUTTON_CLASS =
  'rounded-lg p-1.5 text-[#86868B] transition-[opacity,color,background-color] focus-visible:opacity-100 group-hover:opacity-100 dark:text-[#A1A1AA]';

function formatTimeHm(isoDate: string): string {
  const date = new Date(isoDate);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export const RecordCard = memo(function RecordCard({
  record,
  expanded,
  onToggleExpanded,
  onToggleStar,
  onDelete,
  savedExpressionKeys,
  onSaveExpression,
}: RecordCardProps) {
  const { locale, t } = useI18n();
  const recordType: PopoverMode = record.recordType || 'polish';
  const { labelKey, colorClass, icon: TypeIcon } = RECORD_TYPE_META[recordType];
  const isPolish = recordType === 'polish';
  const showTone = (isPolish || recordType === 'reply') && record.adoptedTone;

  return (
    <article data-testid="history-record-card" className="group px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
          <span className={`inline-flex items-center gap-1 font-medium ${colorClass}`}>
            <TypeIcon className="h-3 w-3" />
            <span>{t(labelKey)}</span>
          </span>
          {showTone && <span>{getToneMeta(locale, record.adoptedTone).label}</span>}
          <span>{record.sourceApp}</span>
          {isPolish &&
            record.issueTags.map((tag) => <span key={tag}>{getIssueTagLabel(locale, tag)}</span>)}
        </div>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => onDelete(record.id)}
            className={`${ICON_BUTTON_CLASS} opacity-0 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400`}
            title={t('history.deleteTitle')}
            aria-label={t('history.deleteTitle')}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleStar(record.id)}
            className={`${ICON_BUTTON_CLASS} ${
              record.isStarred ? '' : 'opacity-0'
            } hover:bg-black/[0.04] dark:hover:bg-white/[0.08]`}
            title={t('history.starTitle')}
            aria-label={t('history.starTitle')}
            aria-pressed={record.isStarred}
          >
            <Star
              className={`h-3.5 w-3.5 ${record.isStarred ? 'fill-amber-400 text-amber-500' : ''}`}
            />
          </button>
          <time
            dateTime={record.createdAt}
            className="ml-1.5 text-[12px] tabular-nums text-[#8E8E93] dark:text-[#8E8E93]"
          >
            {formatTimeHm(record.createdAt)}
          </time>
        </div>
      </div>

      {isPolish ? (
        <DiffView original={record.originalText} revised={record.adoptedText} />
      ) : (
        <div className="space-y-1.5">
          <p
            aria-label={t('history.originalLabel')}
            className="line-clamp-2 whitespace-pre-wrap text-[13px] leading-[1.6] text-[#71717A] dark:text-[#A1A1AA]"
          >
            {record.originalText}
          </p>
          <p className="whitespace-pre-wrap text-[15px] leading-[1.68] text-[#1D1D1F] dark:text-[#F4F4F5]">
            {record.adoptedText}
          </p>
        </div>
      )}

      {recordType !== 'summarize' && (record.oneLineTip || record.explanation) && (
        <div className="mt-2 flex items-baseline justify-between gap-3 text-[12.5px] text-[#6E6E73] dark:text-[#A1A1AA]">
          <p>{record.oneLineTip}</p>
          {isPolish && record.explanation && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => onToggleExpanded(record.id)}
              className="shrink-0 rounded font-medium text-[#0071E3] hover:underline dark:text-[#3898FF]"
            >
              {expanded ? t('history.collapseExplain') : t('history.expandExplain')}
            </button>
          )}
        </div>
      )}
      {isPolish && expanded && record.explanation && (
        <ExplanationCard
          explanation={record.explanation}
          savedExpressionKeys={savedExpressionKeys}
          onSaveExpression={
            onSaveExpression &&
            ((item) =>
              onSaveExpression({ ...item, scenario: record.sourceApp, sourceRecordId: record.id }))
          }
        />
      )}
    </article>
  );
});
