import type { PolishRecord } from '../types';

function isSamePolishContent(first: PolishRecord, second: PolishRecord): boolean {
  const firstType = first.recordType ?? 'polish';
  const secondType = second.recordType ?? 'polish';
  return (
    firstType === 'polish' &&
    secondType === 'polish' &&
    first.originalText === second.originalText &&
    first.adoptedText === second.adoptedText &&
    first.adoptedTone === second.adoptedTone
  );
}

export function upsertCorpusRecord(
  records: PolishRecord[],
  incoming: PolishRecord
): PolishRecord[] {
  let targetIndex = records.findIndex((item) => item.id === incoming.id);

  if (targetIndex === -1 && incoming.explanation) {
    targetIndex = records.findIndex(
      (item) => !item.explanation && isSamePolishContent(item, incoming)
    );
  }

  if (targetIndex === -1) {
    return [
      {
        ...incoming,
        updatedAt: incoming.updatedAt || incoming.createdAt || new Date().toISOString(),
      },
      ...records,
    ];
  }

  const existing = records[targetIndex];
  const merged: PolishRecord = {
    ...existing,
    ...incoming,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: incoming.updatedAt || new Date().toISOString(),
    isStarred: existing.isStarred,
    explanation: incoming.explanation ?? existing.explanation,
  };

  return records.map((item, idx) => (idx === targetIndex ? merged : item));
}
