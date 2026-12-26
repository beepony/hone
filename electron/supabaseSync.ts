import type {
  CloudAuthActionResult,
  CloudSyncConfig,
  CloudSyncRunResult,
  CloudSyncStatus,
  CloudSyncSummary,
  CloudSyncUser,
  PersistedState,
  PolishRecord,
  ReviewReport,
  SavedExpression,
} from '../src/types';
import {
  formatAnonKeyHint,
  mergeCloudCollections,
  normalizeTombstones,
  validateSupabaseAnonKey,
  validateSupabaseProjectUrl,
  type PushSyncRow,
  type RemoteSyncRow,
} from '../src/utils/cloudSync';

export type CloudFetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  }
) => Promise<{
  ok: boolean;
  status: number;
  statusText?: string;
  text: () => Promise<string>;
}>;

export interface StoredCloudAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix epoch seconds
  user: CloudSyncUser;
}

export interface StoredCloudSyncData {
  config: CloudSyncConfig;
  session: StoredCloudAuthSession | null;
  lastSyncedAt?: string;
  lastError?: string;
  lastSummary?: CloudSyncSummary;
}

export interface CloudSyncStoreAdapter {
  read: () => StoredCloudSyncData;
  write: (data: StoredCloudSyncData) => void;
}

export interface CloudStateAdapter {
  loadState: () => PersistedState;
  saveState: (state: PersistedState) => void;
  notifyRecordsUpdated?: () => void;
}

export interface SupabaseSyncServiceOptions {
  fetchImpl?: CloudFetchLike;
  store: CloudSyncStoreAdapter;
  stateAdapter: CloudStateAdapter;
  onStatusChange?: (status: CloudSyncStatus) => void;
  defaultConfig?: Partial<CloudSyncConfig>;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const REFRESH_BUFFER_SEC = 60;
const UPSERT_CHUNK_SIZE = 100;

function parseJsonSafe<T>(text: string): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function extractSupabaseError(status: number, bodyText: string, fallback = 'Request failed'): string {
  const parsed = parseJsonSafe<{
    error_description?: string;
    msg?: string;
    message?: string;
    error?: string;
    hint?: string;
    details?: string;
    code?: string;
  }>(bodyText);
  const rawMessage =
    parsed?.error_description ||
    parsed?.msg ||
    parsed?.message ||
    parsed?.error ||
    bodyText.trim() ||
    fallback;
  if (parsed?.code === '42P01' || /relation .* does not exist|Could not find the table/i.test(rawMessage)) {
    return `Missing Supabase tables (${rawMessage}). Run supabase/schema.sql in Supabase SQL Editor first.`;
  }
  return status ? `HTTP ${status}: ${rawMessage}` : rawMessage;
}

function buildSessionFromAuthPayload(payload: {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: { id?: string; email?: string };
}): StoredCloudAuthSession | null {
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt =
    typeof payload.expires_at === 'number' && payload.expires_at > 0
      ? payload.expires_at
      : nowSec + (typeof payload.expires_in === 'number' ? payload.expires_in : 3600);
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt,
    user: {
      id: payload.user.id,
      email: payload.user.email || '',
    },
  };
}

export class SupabaseSyncService {
  private fetchImpl: CloudFetchLike;
  private readonly store: CloudSyncStoreAdapter;
  private readonly stateAdapter: CloudStateAdapter;
  private readonly onStatusChange?: (status: CloudSyncStatus) => void;
  private readonly defaultConfig: CloudSyncConfig;
  private runtimeState: 'idle' | 'syncing' | 'synced' | 'error' = 'idle';
  private inFlightSync: Promise<CloudSyncRunResult> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: SupabaseSyncServiceOptions) {
    this.fetchImpl =
      options.fetchImpl ||
      (async (input, init) => {
        const res = await globalThis.fetch(input, init);
        return {
          ok: res.ok,
          status: res.status,
          statusText: res.statusText,
          text: () => res.text(),
        };
      });
    this.store = options.store;
    this.stateAdapter = options.stateAdapter;
    this.onStatusChange = options.onStatusChange;
    this.defaultConfig = {
      projectUrl: options.defaultConfig?.projectUrl || '',
      anonKey: options.defaultConfig?.anonKey || '',
      autoSync: options.defaultConfig?.autoSync ?? true,
    };
  }

  setFetch(fetchImpl: CloudFetchLike): void {
    this.fetchImpl = fetchImpl;
  }

  private readStored(): StoredCloudSyncData {
    const stored = this.store.read();
    const projectUrl = stored.config?.projectUrl || this.defaultConfig.projectUrl || '';
    const anonKey = stored.config?.anonKey || this.defaultConfig.anonKey || '';
    const autoSync =
      typeof stored.config?.autoSync === 'boolean'
        ? stored.config.autoSync
        : this.defaultConfig.autoSync;
    return {
      config: { projectUrl, anonKey, autoSync },
      session: stored.session || null,
      lastSyncedAt: stored.lastSyncedAt,
      lastError: stored.lastError,
      lastSummary: stored.lastSummary,
    };
  }

  private writeStored(next: StoredCloudSyncData): void {
    this.store.write(next);
    this.emitStatus(next);
  }

  private buildStatus(data: StoredCloudSyncData): CloudSyncStatus {
    const configured = Boolean(data.config.projectUrl.trim() && data.config.anonKey.trim());
    const signedIn = Boolean(configured && data.session?.accessToken && data.session?.user?.id);
    let state = this.runtimeState;
    if (state !== 'syncing') {
      if (data.lastError) {
        state = 'error';
      } else if (signedIn && data.lastSyncedAt) {
        state = 'synced';
      } else {
        state = 'idle';
      }
    }
    return {
      configured,
      projectUrl: data.config.projectUrl,
      hasAnonKey: Boolean(data.config.anonKey.trim()),
      anonKeyHint: formatAnonKeyHint(data.config.anonKey),
      autoSync: data.config.autoSync,
      signedIn,
      user: signedIn && data.session ? data.session.user : null,
      state,
      lastSyncedAt: data.lastSyncedAt,
      lastError: data.lastError,
      lastSummary: data.lastSummary,
    };
  }

  private emitStatus(data?: StoredCloudSyncData): CloudSyncStatus {
    const status = this.buildStatus(data || this.readStored());
    this.onStatusChange?.(status);
    return status;
  }

  getStatus(): CloudSyncStatus {
    return this.buildStatus(this.readStored());
  }

  configure(input: {
    projectUrl: string;
    anonKey?: string;
    autoSync?: boolean;
  }): CloudAuthActionResult {
    const current = this.readStored();
    const urlCheck = validateSupabaseProjectUrl(input.projectUrl);
    if (!urlCheck.valid) {
      const message =
        urlCheck.errorCode === 'insecure_protocol'
          ? 'Supabase Project URL must start with https://'
          : 'Please enter a valid Supabase Project URL (e.g. https://xxxx.supabase.co)';
      return { ok: false, message, status: this.buildStatus(current) };
    }

    const projectChanged = urlCheck.normalized !== current.config.projectUrl;
    const effectiveKey =
      input.anonKey !== undefined && input.anonKey.trim().length > 0
        ? input.anonKey.trim()
        : !projectChanged
        ? current.config.anonKey
        : '';

    const keyCheck = validateSupabaseAnonKey(effectiveKey);
    if (!keyCheck.valid) {
      const message =
        keyCheck.errorCode === 'service_role_forbidden'
          ? 'Service role / secret keys are forbidden in the desktop app. Please use the public anon / publishable key.'
          : 'Please enter your Supabase public anon / publishable key.';
      return { ok: false, message, status: this.buildStatus(current) };
    }

    const nextData: StoredCloudSyncData = {
      ...current,
      config: {
        projectUrl: urlCheck.normalized,
        anonKey: keyCheck.trimmed,
        autoSync: typeof input.autoSync === 'boolean' ? input.autoSync : current.config.autoSync,
      },
      session: projectChanged ? null : current.session,
      lastError: undefined,
    };
    this.writeStored(nextData);
    return {
      ok: true,
      message: 'Supabase configuration saved.',
      status: this.buildStatus(nextData),
    };
  }

  setAutoSync(enabled: boolean): CloudSyncStatus {
    const current = this.readStored();
    const nextData: StoredCloudSyncData = {
      ...current,
      config: { ...current.config, autoSync: enabled },
    };
    this.writeStored(nextData);
    return this.buildStatus(nextData);
  }

  private async request(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string }
  ): Promise<{ ok: boolean; status: number; text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text };
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(override?: {
    projectUrl?: string;
    anonKey?: string;
  }): Promise<{ ok: boolean; message: string; schemaReady?: boolean }> {
    const current = this.readStored();
    const rawUrl = override?.projectUrl?.trim() || current.config.projectUrl;
    const rawKey = override?.anonKey?.trim() || current.config.anonKey;
    const urlCheck = validateSupabaseProjectUrl(rawUrl);
    if (!urlCheck.valid) {
      return { ok: false, message: 'Please enter a valid Supabase Project URL.' };
    }
    const keyCheck = validateSupabaseAnonKey(rawKey);
    if (!keyCheck.valid) {
      return {
        ok: false,
        message:
          keyCheck.errorCode === 'service_role_forbidden'
            ? 'Service role / secret keys are not allowed. Use the public anon key.'
            : 'Please enter your Supabase public anon / publishable key.',
      };
    }

    try {
      const authRes = await this.request(`${urlCheck.normalized}/auth/v1/settings`, {
        method: 'GET',
        headers: {
          apikey: keyCheck.trimmed,
          Authorization: `Bearer ${keyCheck.trimmed}`,
        },
      });
      if (!authRes.ok) {
        return {
          ok: false,
          message: extractSupabaseError(authRes.status, authRes.text, 'Unable to reach Supabase Auth'),
        };
      }

      const tableRes = await this.request(
        `${urlCheck.normalized}/rest/v1/hone_records?select=id&limit=1`,
        {
          method: 'GET',
          headers: {
            apikey: keyCheck.trimmed,
            Authorization: `Bearer ${keyCheck.trimmed}`,
          },
        }
      );
      if (tableRes.status === 404 || /42P01|does not exist|Could not find the table/i.test(tableRes.text)) {
        return {
          ok: false,
          schemaReady: false,
          message:
            'Supabase Auth connected, but sync tables are missing. Copy and run supabase/schema.sql in Supabase SQL Editor.',
        };
      }
      if (!tableRes.ok && tableRes.status !== 401 && tableRes.status !== 403) {
        return {
          ok: false,
          message: extractSupabaseError(tableRes.status, tableRes.text, 'Failed to check sync tables'),
        };
      }
      return {
        ok: true,
        schemaReady: true,
        message: 'Connected to Supabase Auth and sync tables.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async signUp(input: { email: string; password: string }): Promise<CloudAuthActionResult> {
    const current = this.readStored();
    if (!current.config.projectUrl || !current.config.anonKey) {
      return {
        ok: false,
        message: 'Configure Supabase Project URL and public anon key first.',
        status: this.buildStatus(current),
      };
    }
    const email = input.email.trim();
    if (!email || !input.password || input.password.length < 6) {
      return {
        ok: false,
        message: 'Enter a valid email and a password with at least 6 characters.',
        status: this.buildStatus(current),
      };
    }

    try {
      const res = await this.request(`${current.config.projectUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          apikey: current.config.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password: input.password }),
      });
      if (!res.ok) {
        return {
          ok: false,
          message: extractSupabaseError(res.status, res.text, 'Sign up failed'),
          status: this.buildStatus(current),
        };
      }
      const parsed = parseJsonSafe<{
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        expires_at?: number;
        user?: { id?: string; email?: string };
      }>(res.text);
      const session = parsed ? buildSessionFromAuthPayload(parsed) : null;
      if (!session) {
        return {
          ok: true,
          needsEmailConfirmation: true,
          message: 'Account created! Please check your email to confirm, then sign in.',
          status: this.buildStatus(current),
        };
      }

      const nextData: StoredCloudSyncData = {
        ...current,
        session,
        lastError: undefined,
      };
      this.writeStored(nextData);
      await this.syncNow();
      return {
        ok: true,
        message: 'Account created and synced.',
        status: this.getStatus(),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        status: this.buildStatus(current),
      };
    }
  }

  async signInWithPassword(input: { email: string; password: string }): Promise<CloudAuthActionResult> {
    const current = this.readStored();
    if (!current.config.projectUrl || !current.config.anonKey) {
      return {
        ok: false,
        message: 'Configure Supabase Project URL and public anon key first.',
        status: this.buildStatus(current),
      };
    }
    const email = input.email.trim();
    if (!email || !input.password) {
      return {
        ok: false,
        message: 'Please enter both email and password.',
        status: this.buildStatus(current),
      };
    }

    try {
      const res = await this.request(
        `${current.config.projectUrl}/auth/v1/token?grant_type=password`,
        {
          method: 'POST',
          headers: {
            apikey: current.config.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, password: input.password }),
        }
      );
      if (!res.ok) {
        return {
          ok: false,
          message: extractSupabaseError(res.status, res.text, 'Sign in failed'),
          status: this.buildStatus(current),
        };
      }
      const parsed = parseJsonSafe<{
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        expires_at?: number;
        user?: { id?: string; email?: string };
      }>(res.text);
      const session = parsed ? buildSessionFromAuthPayload(parsed) : null;
      if (!session) {
        return {
          ok: false,
          message: 'Supabase did not return a valid session.',
          status: this.buildStatus(current),
        };
      }
      const nextData: StoredCloudSyncData = {
        ...current,
        session,
        lastError: undefined,
      };
      this.writeStored(nextData);
      await this.syncNow();
      return {
        ok: true,
        message: 'Signed in successfully.',
        status: this.getStatus(),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        status: this.buildStatus(current),
      };
    }
  }

  async sendOtp(input: { email: string }): Promise<CloudAuthActionResult> {
    const current = this.readStored();
    if (!current.config.projectUrl || !current.config.anonKey) {
      return {
        ok: false,
        message: 'Configure Supabase Project URL and public anon key first.',
        status: this.buildStatus(current),
      };
    }
    const email = input.email.trim();
    if (!email) {
      return {
        ok: false,
        message: 'Please enter a valid email address.',
        status: this.buildStatus(current),
      };
    }

    try {
      const res = await this.request(`${current.config.projectUrl}/auth/v1/otp`, {
        method: 'POST',
        headers: {
          apikey: current.config.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, create_user: true }),
      });
      if (!res.ok) {
        return {
          ok: false,
          message: extractSupabaseError(res.status, res.text, 'Failed to send verification code'),
          status: this.buildStatus(current),
        };
      }
      return {
        ok: true,
        message: 'Verification code sent to your email.',
        status: this.buildStatus(current),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        status: this.buildStatus(current),
      };
    }
  }

  async verifyOtp(input: { email: string; token: string }): Promise<CloudAuthActionResult> {
    const current = this.readStored();
    if (!current.config.projectUrl || !current.config.anonKey) {
      return {
        ok: false,
        message: 'Configure Supabase Project URL and public anon key first.',
        status: this.buildStatus(current),
      };
    }
    const email = input.email.trim();
    const token = input.token.trim();
    if (!email || !token) {
      return {
        ok: false,
        message: 'Please enter both email and verification code.',
        status: this.buildStatus(current),
      };
    }

    try {
      const res = await this.request(`${current.config.projectUrl}/auth/v1/verify`, {
        method: 'POST',
        headers: {
          apikey: current.config.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, token, type: 'email' }),
      });
      if (!res.ok) {
        return {
          ok: false,
          message: extractSupabaseError(res.status, res.text, 'Invalid or expired verification code'),
          status: this.buildStatus(current),
        };
      }
      const parsed = parseJsonSafe<{
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        expires_at?: number;
        user?: { id?: string; email?: string };
      }>(res.text);
      const session = parsed ? buildSessionFromAuthPayload(parsed) : null;
      if (!session) {
        return {
          ok: false,
          message: 'Supabase did not return a valid session.',
          status: this.buildStatus(current),
        };
      }
      const nextData: StoredCloudSyncData = {
        ...current,
        session,
        lastError: undefined,
      };
      this.writeStored(nextData);
      await this.syncNow();
      return {
        ok: true,
        message: 'Signed in with verification code.',
        status: this.getStatus(),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        status: this.buildStatus(current),
      };
    }
  }

  async signOut(): Promise<CloudAuthActionResult> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const current = this.readStored();
    if (current.config.projectUrl && current.config.anonKey && current.session?.accessToken) {
      try {
        await this.request(`${current.config.projectUrl}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: current.config.anonKey,
            Authorization: `Bearer ${current.session.accessToken}`,
          },
        });
      } catch {
        // Best-effort remote revoke; always clear local session cleanly
      }
    }
    const nextData: StoredCloudSyncData = {
      ...current,
      session: null,
      lastError: undefined,
    };
    this.runtimeState = 'idle';
    this.writeStored(nextData);
    return {
      ok: true,
      message: 'Signed out. Local data remains safely stored on this device.',
      status: this.buildStatus(nextData),
    };
  }

  private async ensureFreshSession(data: StoredCloudSyncData): Promise<StoredCloudSyncData> {
    if (!data.session) {
      throw new Error('Not signed in.');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (data.session.expiresAt > nowSec + REFRESH_BUFFER_SEC) {
      return data;
    }
    const res = await this.request(
      `${data.config.projectUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: 'POST',
        headers: {
          apikey: data.config.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: data.session.refreshToken }),
      }
    );
    if (!res.ok) {
      // Session revoked/expired -> clear session so user is prompted to re-authenticate cleanly
      if (res.status === 400 || res.status === 401) {
        const cleared: StoredCloudSyncData = {
          ...data,
          session: null,
          lastError: 'Session expired. Please sign in again.',
        };
        this.writeStored(cleared);
      }
      throw new Error(extractSupabaseError(res.status, res.text, 'Failed to refresh session'));
    }
    const parsed = parseJsonSafe<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      expires_at?: number;
      user?: { id?: string; email?: string };
    }>(res.text);
    const refreshed = parsed ? buildSessionFromAuthPayload(parsed) : null;
    if (!refreshed) {
      throw new Error('Invalid refresh response from Supabase.');
    }
    const nextData: StoredCloudSyncData = {
      ...data,
      session: refreshed,
    };
    this.writeStored(nextData);
    return nextData;
  }

  private async fetchTableRows<T>(
    data: StoredCloudSyncData,
    table: 'hone_records' | 'hone_reports' | 'hone_expressions'
  ): Promise<RemoteSyncRow<T>[]> {
    const userId = data.session!.user.id;
    const accessToken = data.session!.accessToken;
    const url = `${data.config.projectUrl}/rest/v1/${table}?select=id,payload,updated_at,deleted_at&user_id=eq.${encodeURIComponent(
      userId
    )}&order=updated_at.desc`;
    const res = await this.request(url, {
      method: 'GET',
      headers: {
        apikey: data.config.anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(extractSupabaseError(res.status, res.text, `Failed to pull ${table}`));
    }
    const rows = parseJsonSafe<RemoteSyncRow<T>[]>(res.text);
    return Array.isArray(rows) ? rows : [];
  }

  private async upsertTableRows<T>(
    data: StoredCloudSyncData,
    table: 'hone_records' | 'hone_reports' | 'hone_expressions',
    rows: PushSyncRow<T>[]
  ): Promise<void> {
    if (rows.length === 0) return;
    const accessToken = data.session!.accessToken;
    const url = `${data.config.projectUrl}/rest/v1/${table}?on_conflict=user_id,id`;
    for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
      const res = await this.request(url, {
        method: 'POST',
        headers: {
          apikey: data.config.anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(chunk),
      });
      if (!res.ok) {
        throw new Error(extractSupabaseError(res.status, res.text, `Failed to push ${table}`));
      }
    }
  }

  async syncNow(): Promise<CloudSyncRunResult> {
    if (this.inFlightSync) {
      return this.inFlightSync;
    }
    const task = this.runSyncInternal().finally(() => {
      this.inFlightSync = null;
    });
    this.inFlightSync = task;
    return task;
  }

  private async runSyncInternal(): Promise<CloudSyncRunResult> {
    const initial = this.readStored();
    if (!initial.config.projectUrl || !initial.config.anonKey || !initial.session) {
      return {
        ok: false,
        message: 'Sign in to Supabase before syncing.',
        status: this.buildStatus(initial),
      };
    }

    this.runtimeState = 'syncing';
    this.emitStatus(initial);

    try {
      const active = await this.ensureFreshSession(initial);
      const [remoteRecords, remoteReports, remoteExpressions] = await Promise.all([
        this.fetchTableRows<PolishRecord>(active, 'hone_records'),
        this.fetchTableRows<ReviewReport>(active, 'hone_reports'),
        this.fetchTableRows<SavedExpression>(active, 'hone_expressions'),
      ]);

      const localState = this.stateAdapter.loadState();
      const merged = mergeCloudCollections({
        userId: active.session!.user.id,
        localRecords: localState.records || [],
        localReports: localState.reports || [],
        localExpressions: localState.expressions || [],
        localTombstones: normalizeTombstones(localState.syncTombstones),
        remoteRecords,
        remoteReports,
        remoteExpressions,
      });

      await Promise.all([
        this.upsertTableRows(active, 'hone_records', merged.pushRecords),
        this.upsertTableRows(active, 'hone_reports', merged.pushReports),
        this.upsertTableRows(active, 'hone_expressions', merged.pushExpressions),
      ]);

      const latestLocal = this.stateAdapter.loadState();
      const finalMerged = mergeCloudCollections({
        userId: active.session!.user.id,
        localRecords: latestLocal.records || [],
        localReports: latestLocal.reports || [],
        localExpressions: latestLocal.expressions || [],
        localTombstones: normalizeTombstones(latestLocal.syncTombstones),
        remoteRecords: [
          ...remoteRecords,
          ...merged.pushRecords.map((row) => ({
            id: row.id,
            payload: row.payload,
            updated_at: row.updated_at,
            deleted_at: row.deleted_at,
          })),
        ],
        remoteReports: [
          ...remoteReports,
          ...merged.pushReports.map((row) => ({
            id: row.id,
            payload: row.payload,
            updated_at: row.updated_at,
            deleted_at: row.deleted_at,
          })),
        ],
        remoteExpressions: [
          ...remoteExpressions,
          ...merged.pushExpressions.map((row) => ({
            id: row.id,
            payload: row.payload,
            updated_at: row.updated_at,
            deleted_at: row.deleted_at,
          })),
        ],
      });
      const nextLocalState: PersistedState = {
        ...latestLocal,
        records: finalMerged.records,
        reports: finalMerged.reports,
        expressions: finalMerged.expressions,
        syncTombstones: finalMerged.tombstones,
      };
      this.stateAdapter.saveState(nextLocalState);
      this.stateAdapter.notifyRecordsUpdated?.();
      if (
        finalMerged.pushRecords.length > 0 ||
        finalMerged.pushReports.length > 0 ||
        finalMerged.pushExpressions.length > 0
      ) {
        this.scheduleAutoSync(500);
      }

      const syncedAt = new Date().toISOString();
      const latestStored = this.readStored();
      const nextStored: StoredCloudSyncData = {
        ...latestStored,
        session: active.session,
        lastSyncedAt: syncedAt,
        lastError: undefined,
        lastSummary: merged.summary,
      };
      this.runtimeState = 'synced';
      this.writeStored(nextStored);

      return {
        ok: true,
        message: 'Cloud sync completed.',
        status: this.buildStatus(nextStored),
        summary: merged.summary,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latestStored = this.readStored();
      const nextStored: StoredCloudSyncData = {
        ...latestStored,
        lastError: message,
      };
      this.runtimeState = 'error';
      this.writeStored(nextStored);
      return {
        ok: false,
        message,
        status: this.buildStatus(nextStored),
      };
    }
  }

  scheduleAutoSync(delayMs = 2500): void {
    const status = this.getStatus();
    if (!status.signedIn || !status.autoSync) return;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow();
    }, delayMs);
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}
