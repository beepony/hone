import type { ExpressionStatus, PersistedState, PolishRecord } from '../types';
import { isSyncableRecord, normalizeTombstones } from './cloudSync';
import {
  updateSavedExpressionStatus,
  upsertSavedExpression,
  type UpsertExpressionInput,
} from './expressionBank';

export type CorpusMutation =
  | { type: 'toggle-star'; id: string }
  | { type: 'delete-record'; id: string }
  | { type: 'delete-report'; id: string }
  | { type: 'save-expression'; input: UpsertExpressionInput }
  | { type: 'set-expression-status'; id: string; status: ExpressionStatus }
  | { type: 'delete-expression'; id: string };

export type ConfigPatch = Partial<
  Pick<PersistedState, 'providers' | 'routes' | 'providerPriority' | 'glossary' | 'settings'>
>;

/** Applies a single user intent to the latest state, so a stale window can never overwrite newer data. */
export function applyCorpusMutation(
  state: PersistedState,
  mutation: CorpusMutation,
  nowIso = new Date().toISOString()
): PersistedState {
  const expressions = state.expressions || [];
  const tombstones = normalizeTombstones(state.syncTombstones);

  switch (mutation.type) {
    case 'toggle-star':
      return {
        ...state,
        records: state.records.map((record) =>
          record.id === mutation.id
            ? { ...record, isStarred: !record.isStarred, updatedAt: nowIso }
            : record
        ),
      };
    case 'delete-record': {
      const target = state.records.find((record) => record.id === mutation.id);
      if (!target) return state;
      if (isSyncableRecord(target)) tombstones.records[mutation.id] = nowIso;
      return {
        ...state,
        records: state.records.filter((record) => record.id !== mutation.id),
        syncTombstones: tombstones,
      };
    }
    case 'delete-report':
      tombstones.reports[mutation.id] = nowIso;
      return {
        ...state,
        reports: state.reports.filter((report) => report.id !== mutation.id),
        syncTombstones: tombstones,
      };
    case 'save-expression': {
      const result = upsertSavedExpression(expressions, mutation.input, nowIso);
      delete tombstones.expressions[result.saved.id];
      return { ...state, expressions: result.expressions, syncTombstones: tombstones };
    }
    case 'set-expression-status':
      return {
        ...state,
        expressions: updateSavedExpressionStatus(expressions, mutation.id, mutation.status, nowIso),
      };
    case 'delete-expression':
      tombstones.expressions[mutation.id] = nowIso;
      return {
        ...state,
        expressions: expressions.filter((item) => item.id !== mutation.id),
        syncTombstones: tombstones,
      };
  }
}

const CONFIG_KEYS = ['providers', 'routes', 'providerPriority', 'glossary', 'settings'] as const;

/** Merges only configuration keys; corpus data in the patch is ignored on purpose. */
export function applyConfigPatch(state: PersistedState, patch: ConfigPatch): PersistedState {
  const next: PersistedState = { ...state };
  for (const key of CONFIG_KEYS) {
    if (key in patch) Object.assign(next, { [key]: patch[key] });
  }
  return next;
}

/** Difference between two states. Small enough to broadcast to every window after each write. */
export interface StateChange {
  patch?: Partial<PersistedState>;
  records?: { upserted: PolishRecord[]; removedIds: string[] };
}

const STATE_KEYS = [
  ...CONFIG_KEYS,
  'records',
  'reports',
  'expressions',
  'syncTombstones',
] as const;

/** Relies on states being immutable: an unchanged reference means unchanged data. */
export function diffState(prev: PersistedState, next: PersistedState): StateChange | null {
  const patch: Partial<PersistedState> = {};
  let records: StateChange['records'];
  for (const key of STATE_KEYS) {
    if (prev[key] === next[key]) continue;
    if (key === 'records') {
      records = diffRecords(prev.records, next.records);
      if (!records) patch.records = next.records;
    } else {
      Object.assign(patch, { [key]: next[key] });
    }
  }
  const hasPatch = Object.keys(patch).length > 0;
  if (!hasPatch && !records) return null;
  return { ...(hasPatch ? { patch } : {}), ...(records ? { records } : {}) };
}

/** Returns undefined when the change is not expressible as upserts and removals. */
function diffRecords(prev: PolishRecord[], next: PolishRecord[]): StateChange['records'] {
  const previousById = new Map(prev.map((record) => [record.id, record]));
  const nextIds = new Set(next.map((record) => record.id));
  const change = {
    upserted: next.filter((record) => previousById.get(record.id) !== record),
    removedIds: prev.filter((record) => !nextIds.has(record.id)).map((record) => record.id),
  };
  const replayed = applyRecordChange(prev, change);
  const isExact =
    replayed.length === next.length && replayed.every((record, index) => record === next[index]);
  return isExact ? change : undefined;
}

function applyRecordChange(
  records: PolishRecord[],
  { upserted, removedIds }: NonNullable<StateChange['records']>
): PolishRecord[] {
  const pending = new Map(upserted.map((record) => [record.id, record]));
  const removed = new Set(removedIds);
  const kept: PolishRecord[] = [];
  for (const record of records) {
    if (removed.has(record.id)) continue;
    kept.push(pending.get(record.id) ?? record);
    pending.delete(record.id);
  }
  return [...pending.values(), ...kept];
}

export function applyStateChange(state: PersistedState, change: StateChange): PersistedState {
  return {
    ...state,
    ...change.patch,
    ...(change.records ? { records: applyRecordChange(state.records, change.records) } : {}),
  };
}

export function hasCorpusChange({ patch, records }: StateChange): boolean {
  return Boolean(
    records || patch?.records || patch?.reports || patch?.expressions || patch?.syncTombstones
  );
}

/** Configuration keys whose reference differs, i.e. what the user actually edited. */
export function pickChangedConfig(prev: PersistedState, next: PersistedState): ConfigPatch {
  const patch: ConfigPatch = {};
  for (const key of CONFIG_KEYS) {
    if (prev[key] !== next[key]) Object.assign(patch, { [key]: next[key] });
  }
  return patch;
}
