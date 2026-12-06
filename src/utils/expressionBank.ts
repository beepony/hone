import type {
  ExpressionCategory,
  ExpressionSourceType,
  ExpressionStatus,
  PolishRecord,
  ReviewReport,
  ReviewScope,
  SavedExpression,
} from '../types';

export interface UpsertExpressionInput {
  expression: string;
  scenario?: string;
  tip?: string;
  category?: ExpressionCategory;
  sourceType: ExpressionSourceType;
  sourceReportId?: string;
  sourceRecordId?: string;
}

export function normalizeExpressionKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?。！？]+$/g, '')
    .trim();
}

export function inferExpressionCategory(expression: string): ExpressionCategory {
  const trimmed = expression.trim();
  if (/\[[^\]]+\]|\.\.\.|…|__+/.test(trimmed)) {
    return 'pattern';
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= 2 && !/[?!]/.test(trimmed)) {
    return 'vocabulary';
  }
  return 'phrase';
}

export function upsertSavedExpression(
  existing: SavedExpression[],
  input: UpsertExpressionInput,
  nowIso = new Date().toISOString()
): { expressions: SavedExpression[]; saved: SavedExpression; isNew: boolean } {
  const cleanedExpression = input.expression.trim();
  const key = normalizeExpressionKey(cleanedExpression);
  const matchIndex = existing.findIndex(
    (item) => normalizeExpressionKey(item.expression) === key
  );

  if (matchIndex >= 0) {
    const prev = existing[matchIndex];
    const updated: SavedExpression = {
      ...prev,
      scenario: prev.scenario.trim() ? prev.scenario : (input.scenario || '').trim(),
      tip: prev.tip.trim() ? prev.tip : (input.tip || '').trim(),
      category: prev.category || input.category || inferExpressionCategory(cleanedExpression),
      seenCount: Math.max(1, prev.seenCount) + 1,
      updatedAt: nowIso,
      sourceReportId: input.sourceReportId || prev.sourceReportId,
      sourceRecordId: input.sourceRecordId || prev.sourceRecordId,
    };
    const next = [...existing];
    next[matchIndex] = updated;
    return { expressions: next, saved: updated, isNew: false };
  }

  const created: SavedExpression = {
    id: `expr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    expression: cleanedExpression,
    scenario: (input.scenario || '').trim(),
    tip: (input.tip || '').trim(),
    category: input.category || inferExpressionCategory(cleanedExpression),
    status: 'new',
    sourceType: input.sourceType,
    sourceReportId: input.sourceReportId,
    sourceRecordId: input.sourceRecordId,
    seenCount: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    expressions: [created, ...existing],
    saved: created,
    isNew: true,
  };
}

export function mergeExpressionsFromReport(
  existing: SavedExpression[],
  report: ReviewReport,
  nowIso = new Date().toISOString()
): { expressions: SavedExpression[]; addedCount: number; reinforcedCount: number } {
  let current = [...existing];
  let addedCount = 0;
  let reinforcedCount = 0;

  const seenInReport = new Set<string>();
  for (const item of report.phrasebook || []) {
    const cleaned = (item.expression || '').trim();
    if (!cleaned) continue;
    const key = normalizeExpressionKey(cleaned);
    if (!key || seenInReport.has(key)) continue;
    seenInReport.add(key);

    const result = upsertSavedExpression(
      current,
      {
        expression: cleaned,
        scenario: item.scenario,
        tip: item.tipZh,
        sourceType: 'review',
        sourceReportId: report.id,
      },
      nowIso
    );
    current = result.expressions;
    if (result.isNew) {
      addedCount += 1;
    } else {
      reinforcedCount += 1;
    }
  }

  return { expressions: current, addedCount, reinforcedCount };
}

export function updateSavedExpressionStatus(
  existing: SavedExpression[],
  id: string,
  status: ExpressionStatus,
  nowIso = new Date().toISOString()
): SavedExpression[] {
  return existing.map((item) =>
    item.id === id ? { ...item, status, updatedAt: nowIso } : item
  );
}

export function filterRecordsByReviewScope(
  records: PolishRecord[],
  scope: ReviewScope,
  reports: ReviewReport[],
  now = new Date()
): PolishRecord[] {
  const polishOnly = [...records]
    .filter((rec) => !rec.recordType || rec.recordType === 'polish')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (scope === 'all') {
    return polishOnly;
  }

  const nowMs = now.getTime();
  if (scope === 'recent_7d') {
    const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000;
    return polishOnly.filter((rec) => new Date(rec.createdAt).getTime() >= cutoff);
  }

  if (scope === 'recent_30d') {
    const cutoff = nowMs - 30 * 24 * 60 * 60 * 1000;
    return polishOnly.filter((rec) => new Date(rec.createdAt).getTime() >= cutoff);
  }

  // 'since_last'
  if (reports.length === 0) {
    return polishOnly;
  }
  const latestReportMs = reports.reduce((maxMs, rep) => {
    const repMs = new Date(rep.createdAt).getTime();
    return Number.isFinite(repMs) && repMs > maxMs ? repMs : maxMs;
  }, 0);
  if (!latestReportMs) return polishOnly;
  return polishOnly.filter((rec) => new Date(rec.createdAt).getTime() > latestReportMs);
}
