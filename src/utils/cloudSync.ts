import type {
  CloudSyncSummary,
  PolishRecord,
  ReviewReport,
  SavedExpression,
  SyncTombstones,
} from '../types';

export interface RemoteSyncRow<T> {
  id: string;
  payload: T;
  updated_at: string;
  deleted_at: string | null;
}

export interface PushSyncRow<T> {
  user_id: string;
  id: string;
  payload: T;
  updated_at: string;
  deleted_at: string | null;
}

export const BUILTIN_SEED_RECORD_IDS = new Set(['seed-1', 'seed-2']);

export const SUPABASE_SCHEMA_SQL = `-- Hone Cloud Sync Schema (Supabase Postgres + Row Level Security)
-- Paste into Supabase Dashboard -> SQL Editor -> Run

create table if not exists public.hone_records (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.hone_reports (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.hone_expressions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create index if not exists idx_hone_records_user_updated
  on public.hone_records (user_id, updated_at desc);

create index if not exists idx_hone_reports_user_updated
  on public.hone_reports (user_id, updated_at desc);

create index if not exists idx_hone_expressions_user_updated
  on public.hone_expressions (user_id, updated_at desc);

alter table public.hone_records enable row level security;
alter table public.hone_reports enable row level security;
alter table public.hone_expressions enable row level security;

drop policy if exists "hone_records_own_all" on public.hone_records;
create policy "hone_records_own_all"
  on public.hone_records
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "hone_reports_own_all" on public.hone_reports;
create policy "hone_reports_own_all"
  on public.hone_reports
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "hone_expressions_own_all" on public.hone_expressions;
create policy "hone_expressions_own_all"
  on public.hone_expressions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);`;

export function createEmptyTombstones(): SyncTombstones {
  return { records: {}, reports: {}, expressions: {} };
}

export function normalizeTombstones(input?: Partial<SyncTombstones>): SyncTombstones {
  return {
    records: input?.records && typeof input.records === 'object' ? { ...input.records } : {},
    reports: input?.reports && typeof input.reports === 'object' ? { ...input.reports } : {},
    expressions:
      input?.expressions && typeof input.expressions === 'object' ? { ...input.expressions } : {},
  };
}

export function isSyncableRecord(record: PolishRecord): boolean {
  return !BUILTIN_SEED_RECORD_IDS.has(record.id);
}

export function normalizeSupabaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function validateSupabaseProjectUrl(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'empty_url' | 'invalid_url' | 'insecure_protocol';
} {
  const normalized = normalizeSupabaseUrl(raw);
  if (!normalized) {
    return { valid: false, normalized: '', errorCode: 'empty_url' };
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { valid: false, normalized, errorCode: 'invalid_url' };
  }
  const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(isLocalHost && parsed.protocol === 'http:')) {
    return { valid: false, normalized, errorCode: 'insecure_protocol' };
  }
  return { valid: true, normalized: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const base64 = padded + '='.repeat(padLen);
    let decoded: string;
    if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(base64, 'base64').toString('utf-8');
    } else if (typeof atob === 'function') {
      decoded = atob(base64);
    } else {
      return null;
    }
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function validateSupabaseAnonKey(raw: string): {
  valid: boolean;
  trimmed: string;
  errorCode?: 'empty_key' | 'service_role_forbidden';
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, trimmed: '', errorCode: 'empty_key' };
  }
  if (trimmed.startsWith('sb_secret_')) {
    return { valid: false, trimmed, errorCode: 'service_role_forbidden' };
  }
  const jwtParts = trimmed.split('.');
  if (jwtParts.length === 3) {
    const payload = decodeBase64UrlJson(jwtParts[1]);
    if (payload?.role === 'service_role') {
      return { valid: false, trimmed, errorCode: 'service_role_forbidden' };
    }
  }
  return { valid: true, trimmed };
}

export function formatAnonKeyHint(key: string): string | undefined {
  const trimmed = key.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

function parseTimeMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function resolveItemUpdatedAt(item: { createdAt?: string; updatedAt?: string }): string {
  return item.updatedAt || item.createdAt || new Date(0).toISOString();
}

export interface MergeCollectionResult<T> {
  mergedItems: T[];
  mergedTombstones: Record<string, string>;
  rowsToPush: PushSyncRow<T>[];
  pulledCount: number;
  pushedCount: number;
}

export function mergeCloudCollection<T extends { id: string; createdAt?: string; updatedAt?: string }>(
  params: {
    userId: string;
    localItems: T[];
    localTombstones: Record<string, string>;
    remoteRows: RemoteSyncRow<T>[];
    isSyncable?: (item: T) => boolean;
    mergeConflict?: (winner: T, loser: T) => T;
    sortMerged?: (a: T, b: T) => number;
  }
): MergeCollectionResult<T> {
  const {
    userId,
    localItems,
    localTombstones,
    remoteRows,
    isSyncable = () => true,
    mergeConflict,
    sortMerged,
  } = params;

  const localOnlyItems: T[] = [];
  const localMap = new Map<string, T>();
  for (const item of localItems) {
    if (!isSyncable(item)) {
      localOnlyItems.push(item);
    } else {
      localMap.set(item.id, item);
    }
  }

  const remoteMap = new Map<string, RemoteSyncRow<T>>();
  for (const row of remoteRows) {
    if (row?.id) {
      remoteMap.set(row.id, row);
    }
  }

  const allIds = new Set<string>([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...Object.keys(localTombstones),
  ]);

  const mergedItems: T[] = [];
  const mergedTombstones: Record<string, string> = {};
  const rowsToPush: PushSyncRow<T>[] = [];
  let pulledCount = 0;
  let pushedCount = 0;

  for (const id of allIds) {
    const localItem = localMap.get(id);
    const localTombstone = localTombstones[id];
    const remoteRow = remoteMap.get(id);

    const localItemMs = localItem ? parseTimeMs(resolveItemUpdatedAt(localItem)) : 0;
    const localDeleteMs = parseTimeMs(localTombstone);
    const remoteRowMs = remoteRow ? parseTimeMs(remoteRow.updated_at) : 0;
    const remoteDeleteMs = remoteRow?.deleted_at ? parseTimeMs(remoteRow.deleted_at) : 0;
    const remoteEffectiveMs = Math.max(remoteRowMs, remoteDeleteMs);

    // Case 1: Only exists as local tombstone (never pushed or already deleted locally)
    if (!localItem && localTombstone && !remoteRow) {
      mergedTombstones[id] = localTombstone;
      continue;
    }

    // Case 2: Only exists locally (not yet in remote)
    if (localItem && !remoteRow) {
      if (localDeleteMs > localItemMs) {
        mergedTombstones[id] = localTombstone;
        continue;
      }
      const updatedAt = resolveItemUpdatedAt(localItem);
      const normalized = { ...localItem, updatedAt };
      mergedItems.push(normalized);
      rowsToPush.push({
        user_id: userId,
        id,
        payload: normalized,
        updated_at: updatedAt,
        deleted_at: null,
      });
      pushedCount += 1;
      continue;
    }

    // Case 3: Remote row exists, local does not have active item
    if (!localItem && remoteRow) {
      if (remoteRow.deleted_at) {
        const latestDelete =
          localDeleteMs >= remoteEffectiveMs && localTombstone
            ? localTombstone
            : remoteRow.deleted_at;
        mergedTombstones[id] = latestDelete;
        continue;
      }
      if (localTombstone && localDeleteMs >= remoteEffectiveMs) {
        // Local deletion is newer than remote active item -> push tombstone to remote
        mergedTombstones[id] = localTombstone;
        rowsToPush.push({
          user_id: userId,
          id,
          payload: remoteRow.payload,
          updated_at: localTombstone,
          deleted_at: localTombstone,
        });
        pushedCount += 1;
        continue;
      }
      // Remote active item is new or recreated after local deletion -> pull locally
      const pulled: T = {
        ...remoteRow.payload,
        id,
        updatedAt: remoteRow.updated_at || resolveItemUpdatedAt(remoteRow.payload),
      };
      mergedItems.push(pulled);
      pulledCount += 1;
      continue;
    }

    // Case 4: Both local active item and remote row exist
    if (localItem && remoteRow) {
      if (remoteRow.deleted_at) {
        if (remoteEffectiveMs >= localItemMs) {
          // Remote delete wins
          mergedTombstones[id] = remoteRow.deleted_at;
          pulledCount += 1;
          continue;
        }
        // Local edit is newer than remote delete -> revive on remote
        const updatedAt = resolveItemUpdatedAt(localItem);
        const normalized = { ...localItem, updatedAt };
        mergedItems.push(normalized);
        rowsToPush.push({
          user_id: userId,
          id,
          payload: normalized,
          updated_at: updatedAt,
          deleted_at: null,
        });
        pushedCount += 1;
        continue;
      }

      const localUpdatedAt = resolveItemUpdatedAt(localItem);
      const remoteItem: T = {
        ...remoteRow.payload,
        id,
        updatedAt: remoteRow.updated_at || resolveItemUpdatedAt(remoteRow.payload),
      };

      if (remoteEffectiveMs > localItemMs) {
        const resolved = mergeConflict ? mergeConflict(remoteItem, localItem) : remoteItem;
        mergedItems.push(resolved);
        pulledCount += 1;
        // If mergeConflict enriched remote with local-only data (e.g. explanation), push back
        if (JSON.stringify(resolved) !== JSON.stringify(remoteItem)) {
          const bumpedAt = new Date(Math.max(remoteEffectiveMs + 1, Date.now())).toISOString();
          const enriched = { ...resolved, updatedAt: bumpedAt };
          mergedItems[mergedItems.length - 1] = enriched;
          rowsToPush.push({
            user_id: userId,
            id,
            payload: enriched,
            updated_at: bumpedAt,
            deleted_at: null,
          });
          pushedCount += 1;
        }
      } else if (localItemMs > remoteEffectiveMs) {
        const resolved = mergeConflict ? mergeConflict(localItem, remoteItem) : localItem;
        const normalized = { ...resolved, updatedAt: localUpdatedAt };
        mergedItems.push(normalized);
        rowsToPush.push({
          user_id: userId,
          id,
          payload: normalized,
          updated_at: localUpdatedAt,
          deleted_at: null,
        });
        pushedCount += 1;
      } else {
        // Equal timestamps: check if mergeConflict enriches either side
        const resolved = mergeConflict ? mergeConflict(localItem, remoteItem) : localItem;
        const normalized = { ...resolved, updatedAt: localUpdatedAt };
        mergedItems.push(normalized);
        if (JSON.stringify(normalized) !== JSON.stringify(remoteItem)) {
          const bumpedAt = new Date(Math.max(localItemMs + 1, Date.now())).toISOString();
          const enriched = { ...normalized, updatedAt: bumpedAt };
          mergedItems[mergedItems.length - 1] = enriched;
          rowsToPush.push({
            user_id: userId,
            id,
            payload: enriched,
            updated_at: bumpedAt,
            deleted_at: null,
          });
          pushedCount += 1;
        }
      }
    }
  }

  const combined = [...mergedItems, ...localOnlyItems];
  if (sortMerged) {
    combined.sort(sortMerged);
  }

  return {
    mergedItems: combined,
    mergedTombstones,
    rowsToPush,
    pulledCount,
    pushedCount,
  };
}

function sortByCreatedAtDesc(
  a: { createdAt: string },
  b: { createdAt: string }
): number {
  return parseTimeMs(b.createdAt) - parseTimeMs(a.createdAt);
}

function sortExpressionsByUpdatedDesc(a: SavedExpression, b: SavedExpression): number {
  return parseTimeMs(b.updatedAt) - parseTimeMs(a.updatedAt);
}

export function mergeCloudCollections(params: {
  userId: string;
  localRecords: PolishRecord[];
  localReports: ReviewReport[];
  localExpressions: SavedExpression[];
  localTombstones?: Partial<SyncTombstones>;
  remoteRecords: RemoteSyncRow<PolishRecord>[];
  remoteReports: RemoteSyncRow<ReviewReport>[];
  remoteExpressions: RemoteSyncRow<SavedExpression>[];
}): {
  records: PolishRecord[];
  reports: ReviewReport[];
  expressions: SavedExpression[];
  tombstones: SyncTombstones;
  pushRecords: PushSyncRow<PolishRecord>[];
  pushReports: PushSyncRow<ReviewReport>[];
  pushExpressions: PushSyncRow<SavedExpression>[];
  summary: CloudSyncSummary;
} {
  const tombstones = normalizeTombstones(params.localTombstones);

  const recResult = mergeCloudCollection<PolishRecord>({
    userId: params.userId,
    localItems: params.localRecords,
    localTombstones: tombstones.records,
    remoteRows: params.remoteRecords,
    isSyncable: isSyncableRecord,
    mergeConflict: (winner, loser) => ({
      ...winner,
      explanation: winner.explanation ?? loser.explanation,
    }),
    sortMerged: sortByCreatedAtDesc,
  });

  const repResult = mergeCloudCollection<ReviewReport>({
    userId: params.userId,
    localItems: params.localReports,
    localTombstones: tombstones.reports,
    remoteRows: params.remoteReports,
    sortMerged: sortByCreatedAtDesc,
  });

  const exprResult = mergeCloudCollection<SavedExpression>({
    userId: params.userId,
    localItems: params.localExpressions,
    localTombstones: tombstones.expressions,
    remoteRows: params.remoteExpressions,
    mergeConflict: (winner, loser) => ({
      ...winner,
      seenCount: Math.max(winner.seenCount || 1, loser.seenCount || 1),
      scenario: winner.scenario.trim() ? winner.scenario : loser.scenario,
      tip: winner.tip.trim() ? winner.tip : loser.tip,
    }),
    sortMerged: sortExpressionsByUpdatedDesc,
  });

  return {
    records: recResult.mergedItems,
    reports: repResult.mergedItems,
    expressions: exprResult.mergedItems,
    tombstones: {
      records: recResult.mergedTombstones,
      reports: repResult.mergedTombstones,
      expressions: exprResult.mergedTombstones,
    },
    pushRecords: recResult.rowsToPush,
    pushReports: repResult.rowsToPush,
    pushExpressions: exprResult.rowsToPush,
    summary: {
      pulledRecords: recResult.pulledCount,
      pushedRecords: recResult.pushedCount,
      pulledReports: repResult.pulledCount,
      pushedReports: repResult.pushedCount,
      pulledExpressions: exprResult.pulledCount,
      pushedExpressions: exprResult.pushedCount,
    },
  };
}
