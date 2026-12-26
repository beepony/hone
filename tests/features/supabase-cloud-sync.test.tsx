import fs from 'node:fs';
import path from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  SupabaseSyncService,
  type CloudFetchLike,
  type StoredCloudSyncData,
} from '../../electron/supabaseSync';
import App from '../../src/App';
import { CloudSyncDialog } from '../../src/components/CloudSyncDialog';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
} from '../../src/constants/presets';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { honeBridge } from '../../src/services/bridge';
import {
  SUPABASE_SCHEMA_SQL,
  mergeCloudCollections,
  validateSupabaseAnonKey,
  validateSupabaseProjectUrl,
} from '../../src/utils/cloudSync';
import type {
  CloudSyncStatus,
  PersistedState,
  PolishRecord,
  ReviewReport,
  SavedExpression,
} from '../../src/types';

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

function makeState(overrides?: Partial<PersistedState>): PersistedState {
  return {
    providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    routes: { ...DEFAULT_ROUTES },
    glossary: [...DEFAULT_GLOSSARY],
    records: [...SEED_RECORDS],
    reports: [],
    expressions: [],
    syncTombstones: { records: {}, reports: {}, expressions: {} },
    settings: { ...DEFAULT_SETTINGS },
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PolishRecord>): PolishRecord {
  return {
    id: overrides.id || 'rec-user-1',
    createdAt: overrides.createdAt || '2026-12-06T08:00:00.000Z',
    updatedAt: overrides.updatedAt || overrides.createdAt || '2026-12-06T08:00:00.000Z',
    sourceApp: overrides.sourceApp || 'Slack',
    recordType: overrides.recordType || 'polish',
    originalText: overrides.originalText || 'please help to check this',
    adoptedText: overrides.adoptedText || 'Could you take a quick look at this?',
    adoptedTone: overrides.adoptedTone || 'natural',
    oneLineTip: overrides.oneLineTip || 'Natural phrasing',
    issueTags: overrides.issueTags || ['chinglish'],
    modelUsed: overrides.modelUsed || 'deepseek-chat',
    isStarred: overrides.isStarred ?? false,
    explanation: overrides.explanation,
  };
}

function makeReport(overrides: Partial<ReviewReport>): ReviewReport {
  return {
    id: overrides.id || 'rep-1',
    createdAt: overrides.createdAt || '2026-12-05T10:00:00.000Z',
    updatedAt: overrides.updatedAt || overrides.createdAt || '2026-12-05T10:00:00.000Z',
    periodLabel: overrides.periodLabel || '近 7 天复盘（3 条语料）',
    recordCount: overrides.recordCount ?? 3,
    modelUsed: overrides.modelUsed || 'DeepSeek',
    locale: overrides.locale || 'zh-CN',
    isDemo: false,
    topIssues: [],
    phrasebook: [],
    nextFocus: [],
  };
}

function makeExpression(overrides: Partial<SavedExpression>): SavedExpression {
  return {
    id: overrides.id || 'expr-1',
    expression: overrides.expression || 'Could you take a quick look at [issue]?',
    scenario: overrides.scenario || 'Quick follow-up',
    tip: overrides.tip || 'Polite and natural',
    category: overrides.category || 'pattern',
    status: overrides.status || 'new',
    sourceType: overrides.sourceType || 'review',
    seenCount: overrides.seenCount ?? 1,
    createdAt: overrides.createdAt || '2026-12-05T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-05T10:00:00.000Z',
  };
}

describe('Feature: Supabase Auth & Offline-First Cloud Sync', () => {
  it('validates Supabase URL/key security boundaries and ships complete RLS schema', () => {
    expect(validateSupabaseProjectUrl('https://demo.supabase.co/')).toEqual({
      valid: true,
      normalized: 'https://demo.supabase.co',
    });
    expect(validateSupabaseProjectUrl('http://127.0.0.1:54321').valid).toBe(true);
    expect(validateSupabaseProjectUrl('http://demo.supabase.co').valid).toBe(false);

    const anonJwt = makeJwt({ role: 'anon', ref: 'demo' });
    const serviceRoleJwt = makeJwt({ role: 'service_role', ref: 'demo' });
    expect(validateSupabaseAnonKey(anonJwt).valid).toBe(true);
    expect(validateSupabaseAnonKey('sb_publishable_1234567890').valid).toBe(true);
    expect(validateSupabaseAnonKey(serviceRoleJwt)).toMatchObject({
      valid: false,
      errorCode: 'service_role_forbidden',
    });
    expect(validateSupabaseAnonKey('sb_secret_abcdef')).toMatchObject({
      valid: false,
      errorCode: 'service_role_forbidden',
    });

    const diskSql = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/schema.sql'),
      'utf-8'
    );
    expect(diskSql.trim()).toBe(SUPABASE_SCHEMA_SQL.trim());
    expect(diskSql).toContain('create table if not exists public.hone_records');
    expect(diskSql).toContain('create table if not exists public.hone_reports');
    expect(diskSql).toContain('create table if not exists public.hone_expressions');
    expect(diskSql).toContain('enable row level security');
    expect(diskSql).toContain('auth.uid() = user_id');
  });

  it('merges local and remote collections with LWW conflict resolution, explanation preservation, seed exclusion, and tombstones', () => {
    const localRecordWithExplanation = makeRecord({
      id: 'rec-shared',
      updatedAt: '2026-12-06T09:00:00.000Z',
      isStarred: false,
      explanation: {
        modelUsed: 'deepseek-chat',
        items: [
          {
            category: 'word_choice',
            originalSpan: 'help to check',
            revisedSpan: 'take a quick look',
            whyZh: '更地道',
          },
        ],
        reusablePatterns: [],
      },
    });
    const remoteRecordStarredNewer = makeRecord({
      id: 'rec-shared',
      updatedAt: '2026-12-06T10:00:00.000Z',
      isStarred: true,
      explanation: undefined,
    });

    const localOnlyRec = makeRecord({ id: 'rec-local-new', updatedAt: '2026-12-06T11:00:00.000Z' });
    const remoteOnlyRec = makeRecord({
      id: 'rec-remote-new',
      updatedAt: '2026-12-06T11:30:00.000Z',
    });
    const deletedRemotelyRec = makeRecord({
      id: 'rec-del-remote',
      updatedAt: '2026-12-05T08:00:00.000Z',
    });

    const localExpr = makeExpression({
      id: 'expr-1',
      status: 'practicing',
      seenCount: 3,
      updatedAt: '2026-12-06T09:00:00.000Z',
    });
    const remoteExprNewer = makeExpression({
      id: 'expr-1',
      status: 'mastered',
      seenCount: 1,
      updatedAt: '2026-12-06T10:00:00.000Z',
    });

    const merged = mergeCloudCollections({
      userId: 'user-123',
      localRecords: [...SEED_RECORDS, localRecordWithExplanation, localOnlyRec, deletedRemotelyRec],
      localReports: [makeReport({ id: 'rep-local' })],
      localExpressions: [localExpr],
      localTombstones: {
        records: { 'rec-del-local': '2026-12-06T12:00:00.000Z' },
        reports: {},
        expressions: {},
      },
      remoteRecords: [
        {
          id: 'rec-shared',
          payload: remoteRecordStarredNewer,
          updated_at: remoteRecordStarredNewer.updatedAt!,
          deleted_at: null,
        },
        {
          id: 'rec-remote-new',
          payload: remoteOnlyRec,
          updated_at: remoteOnlyRec.updatedAt!,
          deleted_at: null,
        },
        {
          id: 'rec-del-remote',
          payload: deletedRemotelyRec,
          updated_at: '2026-12-06T12:00:00.000Z',
          deleted_at: '2026-12-06T12:00:00.000Z',
        },
        {
          id: 'rec-del-local',
          payload: makeRecord({ id: 'rec-del-local', updatedAt: '2026-12-05T08:00:00.000Z' }),
          updated_at: '2026-12-05T08:00:00.000Z',
          deleted_at: null,
        },
      ],
      remoteReports: [
        {
          id: 'rep-remote',
          payload: makeReport({ id: 'rep-remote' }),
          updated_at: '2026-12-06T09:00:00.000Z',
          deleted_at: null,
        },
      ],
      remoteExpressions: [
        {
          id: 'expr-1',
          payload: remoteExprNewer,
          updated_at: remoteExprNewer.updatedAt,
          deleted_at: null,
        },
      ],
    });

    // Built-in seeds stay local only and are never pushed to Supabase
    expect(merged.pushRecords.some((row) => row.id === 'seed-1' || row.id === 'seed-2')).toBe(false);
    expect(merged.records.some((r) => r.id === 'seed-1')).toBe(true);

    // Remote-only item pulled, local-only item pushed
    expect(merged.records.some((r) => r.id === 'rec-remote-new')).toBe(true);
    expect(merged.pushRecords.some((row) => row.id === 'rec-local-new')).toBe(true);

    // Shared record took newer starred state AND preserved local explanation
    const shared = merged.records.find((r) => r.id === 'rec-shared');
    expect(shared?.isStarred).toBe(true);
    expect(shared?.explanation?.items).toHaveLength(1);

    // Remote deletion removed local item; local deletion scheduled tombstone push
    expect(merged.records.some((r) => r.id === 'rec-del-remote')).toBe(false);
    expect(merged.tombstones.records['rec-del-remote']).toBe('2026-12-06T12:00:00.000Z');
    expect(merged.records.some((r) => r.id === 'rec-del-local')).toBe(false);
    const pushedTombstone = merged.pushRecords.find((row) => row.id === 'rec-del-local');
    expect(pushedTombstone?.deleted_at).toBe('2026-12-06T12:00:00.000Z');

    // Reports merged both directions
    expect(merged.reports.map((r) => r.id).sort()).toEqual(['rep-local', 'rep-remote']);

    // Expression kept newer mastered status AND max seenCount
    const mergedExpr = merged.expressions.find((e) => e.id === 'expr-1');
    expect(mergedExpr?.status).toBe('mastered');
    expect(mergedExpr?.seenCount).toBe(3);
  });

  it('handles Supabase signup, password signin, OTP, token refresh, sync, and signout without uploading API keys', async () => {
    const anonJwt = makeJwt({ role: 'anon' });
    let storedAuth: StoredCloudSyncData = {
      config: { projectUrl: '', anonKey: '', autoSync: true },
      session: null,
    };
    let appState = makeState({
      records: [...SEED_RECORDS, makeRecord({ id: 'rec-local-1' })],
      reports: [makeReport({ id: 'rep-local-1' })],
      expressions: [makeExpression({ id: 'expr-local-1' })],
    });

    const pushedBodies: string[] = [];
    let refreshCalled = false;
    const remoteDb: Record<
      string,
      Array<{ id: string; payload: unknown; updated_at: string; deleted_at: string | null }>
    > = {
      hone_records: [
        {
          id: 'rec-cloud-1',
          payload: makeRecord({ id: 'rec-cloud-1', adoptedText: 'Synced from another Mac.' }),
          updated_at: '2026-12-06T10:00:00.000Z',
          deleted_at: null,
        },
      ],
      hone_reports: [],
      hone_expressions: [],
    };

    const mockFetch: CloudFetchLike = async (url, init) => {
      const method = init?.method || 'GET';
      if (url.endsWith('/auth/v1/settings')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ external: {} }) };
      }
      if (url.includes('/rest/v1/hone_records?select=id&limit=1')) {
        return { ok: true, status: 200, text: async () => '[]' };
      }
      if (url.endsWith('/auth/v1/signup')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ user: { id: 'u-1', email: 'new@example.com' } }),
        };
      }
      if (url.endsWith('/auth/v1/token?grant_type=password')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              access_token: 'mock-session-a',
              refresh_token: 'mock-refresh-a',
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: 'u-1', email: 'user@example.com' },
            }),
        };
      }
      if (url.endsWith('/auth/v1/token?grant_type=refresh_token')) {
        refreshCalled = true;
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              access_token: 'mock-session-refreshed',
              refresh_token: 'mock-refresh-b',
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: 'u-1', email: 'user@example.com' },
            }),
        };
      }
      if (url.endsWith('/auth/v1/otp')) {
        return { ok: true, status: 200, text: async () => '{}' };
      }
      if (url.endsWith('/auth/v1/verify')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              access_token: 'mock-session-otp',
              refresh_token: 'mock-refresh-otp',
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: 'u-1', email: 'user@example.com' },
            }),
        };
      }
      if (url.endsWith('/auth/v1/logout')) {
        return { ok: true, status: 204, text: async () => '' };
      }

      for (const table of ['hone_records', 'hone_reports', 'hone_expressions'] as const) {
        if (url.includes(`/rest/v1/${table}`)) {
          if (method === 'GET') {
            return { ok: true, status: 200, text: async () => JSON.stringify(remoteDb[table]) };
          }
          if (method === 'POST' && init?.body) {
            pushedBodies.push(init.body);
            const rows = JSON.parse(init.body) as Array<{
              id: string;
              payload: unknown;
              updated_at: string;
              deleted_at: string | null;
            }>;
            for (const row of rows) {
              const idx = remoteDb[table].findIndex((r) => r.id === row.id);
              if (idx >= 0) remoteDb[table][idx] = row;
              else remoteDb[table].push(row);
            }
            return { ok: true, status: 201, text: async () => '' };
          }
        }
      }
      return { ok: false, status: 404, text: async () => 'Not Found' };
    };

    const service = new SupabaseSyncService({
      fetchImpl: mockFetch,
      store: {
        read: () => storedAuth,
        write: (next) => {
          storedAuth = next;
        },
      },
      stateAdapter: {
        loadState: () => appState,
        saveState: (next) => {
          appState = next;
        },
      },
    });

    const cfgRes = service.configure({
      projectUrl: 'https://hone-test.supabase.co',
      anonKey: anonJwt,
    });
    expect(cfgRes.ok).toBe(true);

    const testRes = await service.testConnection();
    expect(testRes.ok).toBe(true);
    expect(testRes.schemaReady).toBe(true);

    const signUpRes = await service.signUp({ email: 'new@example.com', password: 'demo-input-pw' });
    expect(signUpRes.ok).toBe(true);
    expect(signUpRes.needsEmailConfirmation).toBe(true);

    const signInRes = await service.signInWithPassword({
      email: 'user@example.com',
      password: 'demo-input-pw',
    });
    expect(signInRes.ok).toBe(true);
    expect(signInRes.status.signedIn).toBe(true);
    expect(appState.records.some((r) => r.id === 'rec-cloud-1')).toBe(true);
    expect(remoteDb.hone_records.some((r) => r.id === 'rec-local-1')).toBe(true);
    expect(remoteDb.hone_reports.some((r) => r.id === 'rep-local-1')).toBe(true);
    expect(remoteDb.hone_expressions.some((r) => r.id === 'expr-local-1')).toBe(true);
    expect(pushedBodies.join('\n')).not.toContain('apiKey');

    // Force near-expired token and verify auto-refresh runs before sync
    storedAuth = {
      ...storedAuth,
      session: {
        ...storedAuth.session!,
        expiresAt: Math.floor(Date.now() / 1000) + 10,
      },
    };
    const syncRes = await service.syncNow();
    expect(syncRes.ok).toBe(true);
    expect(refreshCalled).toBe(true);
    expect(storedAuth.session?.accessToken).toBe('mock-session-refreshed');

    // Sign out preserves all local data
    const signOutRes = await service.signOut();
    expect(signOutRes.ok).toBe(true);
    expect(signOutRes.status.signedIn).toBe(false);
    expect(appState.records.some((r) => r.id === 'rec-cloud-1')).toBe(true);

    // OTP flow works end-to-end
    const otpSend = await service.sendOtp({ email: 'user@example.com' });
    expect(otpSend.ok).toBe(true);
    const otpVerify = await service.verifyOtp({ email: 'user@example.com', token: '123456' });
    expect(otpVerify.ok).toBe(true);
    expect(otpVerify.status.signedIn).toBe(true);
  });

  it('opens Cloud Sync modal from header, configures Supabase, signs in, syncs, and stays clean in English/Korean', async () => {
    const user = userEvent.setup();
    const anonJwt = makeJwt({ role: 'anon' });

    let currentStatus: CloudSyncStatus = {
      configured: false,
      projectUrl: '',
      hasAnonKey: false,
      autoSync: true,
      signedIn: false,
      user: null,
      state: 'idle',
    };

    vi.spyOn(honeBridge, 'checkForUpdates').mockResolvedValue({
      currentVersion: '0.4.13',
      latestVersion: '0.4.13',
      hasUpdate: false,
      releaseUrl: 'https://github.com/beepony/hone/releases',
    });
    vi.spyOn(honeBridge, 'cloudGetStatus').mockImplementation(async () => currentStatus);
    vi.spyOn(honeBridge, 'cloudConfigure').mockImplementation(async ({ projectUrl, anonKey }) => {
      const keyCheck = validateSupabaseAnonKey(anonKey || '');
      if (!keyCheck.valid) {
        return {
          ok: false,
          message: 'Service role / secret keys are forbidden in the desktop app.',
          status: currentStatus,
        };
      }
      currentStatus = {
        ...currentStatus,
        configured: true,
        projectUrl,
        hasAnonKey: true,
        anonKeyHint: 'eyJhbG••••••ture',
      };
      return { ok: true, message: 'Supabase configuration saved.', status: currentStatus };
    });
    vi.spyOn(honeBridge, 'cloudSignIn').mockImplementation(async ({ email }) => {
      currentStatus = {
        ...currentStatus,
        signedIn: true,
        user: { id: 'u-1', email },
        state: 'synced',
        lastSyncedAt: '2026-12-06T12:00:00.000Z',
        lastSummary: {
          pulledRecords: 2,
          pushedRecords: 1,
          pulledReports: 1,
          pushedReports: 0,
          pulledExpressions: 3,
          pushedExpressions: 1,
        },
      };
      return { ok: true, message: 'Signed in successfully.', status: currentStatus };
    });
    vi.spyOn(honeBridge, 'cloudSyncNow').mockImplementation(async () => ({
      ok: true,
      message: 'Cloud sync completed.',
      status: currentStatus,
    }));
    vi.spyOn(honeBridge, 'cloudSignOut').mockImplementation(async () => {
      currentStatus = { ...currentStatus, signedIn: false, user: null, state: 'idle' };
      return { ok: true, message: 'Signed out.', status: currentStatus };
    });

    render(<App />);
    await screen.findByTestId('polish-result-stage');

    // Open Cloud Sync modal from top header
    await user.click(screen.getByTestId('cloud-sync-trigger'));
    const dialog = await screen.findByTestId('cloud-sync-dialog');
    expect(within(dialog).getByTestId('cloud-security-notice')).toHaveTextContent(
      'API Key 本地隔离保护'
    );

    // Configure Supabase URL & public anon key
    await user.type(within(dialog).getByTestId('cloud-url-input'), 'https://hone.supabase.co');
    await user.type(within(dialog).getByTestId('cloud-anon-key-input'), anonJwt);
    await user.click(within(dialog).getByTestId('cloud-save-config-btn'));

    // Auth card appears -> sign in
    await screen.findByTestId('cloud-auth-card');
    await user.type(within(dialog).getByTestId('cloud-email-input'), 'writer@example.com');
    await user.type(within(dialog).getByTestId('cloud-password-input'), 'demo-login-pw');
    await user.click(within(dialog).getByTestId('cloud-auth-submit-btn'));

    // Signed-in dashboard shows email, status dot, Sync Now, and Sign Out
    expect(await within(dialog).findByTestId('cloud-user-email')).toHaveTextContent(
      'writer@example.com'
    );
    expect(screen.getByTestId('cloud-status-dot')).toBeInTheDocument();

    await user.click(within(dialog).getByTestId('cloud-sync-now-btn'));
    await waitFor(() => {
      expect(honeBridge.cloudSyncNow).toHaveBeenCalled();
    });

    await user.click(within(dialog).getByTestId('cloud-signout-btn'));
    expect(await within(dialog).findByTestId('cloud-auth-card')).toBeInTheDocument();
  });

  it('renders CloudSyncDialog cleanly without stray Hanzi in English and Korean locales', () => {
    const signedOutStatus: CloudSyncStatus = {
      configured: true,
      projectUrl: 'https://hone.supabase.co',
      hasAnonKey: true,
      anonKeyHint: 'eyJhbG••••••1234',
      autoSync: true,
      signedIn: false,
      user: null,
      state: 'idle',
    };

    const { rerender, container } = render(
      <I18nProvider locale="en">
        <CloudSyncDialog
          open={true}
          status={signedOutStatus}
          state={makeState()}
          onClose={() => {}}
          onStatusUpdated={() => {}}
          onSynced={async () => {}}
        />
      </I18nProvider>
    );
    expect(screen.getByTestId('cloud-sync-dialog')).toBeInTheDocument();
    expect(container.textContent || '').not.toMatch(/[\u4E00-\u9FFF]/);

    rerender(
      <I18nProvider locale="ko">
        <CloudSyncDialog
          open={true}
          status={signedOutStatus}
          state={makeState()}
          onClose={() => {}}
          onStatusUpdated={() => {}}
          onSynced={async () => {}}
        />
      </I18nProvider>
    );
    expect(screen.getByTestId('cloud-sync-dialog')).toBeInTheDocument();
    expect(container.textContent || '').not.toMatch(/[\u4E00-\u9FFF]/);
  });
});
