import { formatDateLocalized, localizeRecordForDisplay, translate } from '../i18n';
import type { AppLocale, PolishRecord, PopoverMode } from '../types';

export type RecordTypeFilter = 'all' | PopoverMode;

export interface RecordBlock {
  key: string;
  /** Present on the first block of each day. */
  heading?: { label: string; count: number };
  records: PolishRecord[];
}

const BLOCK_SIZE = 15;
const DAY_MS = 86_400_000;
const localizedCache = new WeakMap<PolishRecord, Map<AppLocale, PolishRecord>>();

function localize(record: PolishRecord, locale: AppLocale): PolishRecord {
  let byLocale = localizedCache.get(record);
  if (!byLocale) localizedCache.set(record, (byLocale = new Map()));
  let localized = byLocale.get(locale);
  if (!localized) byLocale.set(locale, (localized = localizeRecordForDisplay(record, locale)));
  return localized;
}

export function sortRecordsForDisplay(records: PolishRecord[], locale: AppLocale): PolishRecord[] {
  return records
    .map((record) => ({ record, createdAt: Date.parse(record.createdAt) }))
    .sort((left, right) => right.createdAt - left.createdAt)
    .map(({ record }) => localize(record, locale));
}

export function countRecordsByType(records: PolishRecord[]): Record<RecordTypeFilter, number> {
  const counts = { all: records.length, polish: 0, reply: 0, translate: 0, summarize: 0 };
  for (const record of records) counts[record.recordType || 'polish'] += 1;
  return counts;
}

export function filterRecords(
  records: PolishRecord[],
  filter: { query: string; type: RecordTypeFilter; onlyStarred: boolean }
): PolishRecord[] {
  const query = filter.query.trim().toLowerCase();
  return records.filter((record) => {
    if (filter.onlyStarred && !record.isStarred) return false;
    if (filter.type !== 'all' && (record.recordType || 'polish') !== filter.type) return false;
    return (
      !query ||
      record.originalText.toLowerCase().includes(query) ||
      record.adoptedText.toLowerCase().includes(query) ||
      record.oneLineTip.toLowerCase().includes(query) ||
      record.sourceApp.toLowerCase().includes(query)
    );
  });
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDayLabel(day: number, locale: AppLocale, now: Date): string {
  const date = formatDateLocalized(locale, new Date(day));
  const daysAgo = Math.round((startOfDay(now) - day) / DAY_MS);
  if (daysAgo === 0) return translate(locale, 'history.today', { date });
  if (daysAgo === 1) return translate(locale, 'history.yesterday', { date });
  return date;
}

/** Groups sorted records by local day, then splits long days into small render blocks. */
export function buildRecordBlocks(
  records: PolishRecord[],
  locale: AppLocale,
  now = new Date()
): RecordBlock[] {
  const days: Array<{ day: number; records: PolishRecord[] }> = [];
  for (const record of records) {
    const day = startOfDay(new Date(record.createdAt));
    const current = days[days.length - 1];
    if (current?.day === day) current.records.push(record);
    else days.push({ day, records: [record] });
  }

  return days.flatMap(({ day, records: dayRecords }) => {
    const blocks: RecordBlock[] = [];
    for (let start = 0; start < dayRecords.length; start += BLOCK_SIZE) {
      blocks.push({
        key: `${day}-${start}`,
        heading:
          start === 0
            ? { label: formatDayLabel(day, locale, now), count: dayRecords.length }
            : undefined,
        records: dayRecords.slice(start, start + BLOCK_SIZE),
      });
    }
    return blocks;
  });
}
