import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
  mergeBuiltInProviders,
  stripLegacyDefaultGlossary,
} from '../src/constants/presets';
import { createEmptyTombstones, normalizeTombstones } from '../src/utils/cloudSync';
import type { PersistedState, ProviderConfig } from '../src/types';
import type { StoredCloudSyncData } from './supabaseSync';

interface StoredSecretEntry {
  encrypted: boolean;
  value: string;
  hint?: string;
}

interface StoredSecrets {
  [providerId: string]: StoredSecretEntry;
}

let cachedSecrets: StoredSecrets | null = null;
let cachedState: PersistedState | null = null;

function formatApiKeyHint(key: string): string | undefined {
  if (!key) return undefined;
  if (key.length <= 8) return '••••••••••••';
  const prefix = key.slice(0, Math.min(3, key.length - 4));
  const suffix = key.slice(-4);
  return `${prefix}••••••••••••${suffix}`;
}

const STATE_FILE = 'hone-state.json';
const SECRETS_FILE = 'hone-secrets.json';
const CLOUD_AUTH_FILE = 'hone-auth.json';
const LEGACY_STATE_FILE = 'retouch-state.json';
const LEGACY_SECRETS_FILE = 'retouch-secrets.json';
const LEGACY_USER_DATA_DIRS = ['Retouch', 'retouch-your-sentence'];

let legacyMigrationChecked = false;

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data), {
      encoding: 'utf-8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, filePath);
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // chmod is best-effort on Windows
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function keepReadableSecrets(secrets: StoredSecrets): StoredSecrets {
  const readable: StoredSecrets = {};
  for (const [providerId, entry] of Object.entries(secrets)) {
    if (!entry?.value) continue;
    if (!entry.encrypted) {
      readable[providerId] = entry;
    }
  }
  return readable;
}

function migrateLegacyData(): void {
  if (legacyMigrationChecked) return;
  legacyMigrationChecked = true;

  const userData = app.getPath('userData');
  if (fs.existsSync(path.join(userData, STATE_FILE))) return;

  const candidateDirs = [
    userData,
    ...LEGACY_USER_DATA_DIRS.map((dir) => path.join(app.getPath('appData'), dir)),
  ];

  for (const dir of candidateDirs) {
    const legacyState = path.join(dir, LEGACY_STATE_FILE);
    if (!fs.existsSync(legacyState)) continue;
    try {
      fs.mkdirSync(userData, { recursive: true });
      fs.copyFileSync(legacyState, path.join(userData, STATE_FILE));
      const legacySecrets = path.join(dir, LEGACY_SECRETS_FILE);
      if (fs.existsSync(legacySecrets)) {
        const parsed = JSON.parse(fs.readFileSync(legacySecrets, 'utf-8')) as StoredSecrets;
        fs.writeFileSync(
          path.join(userData, SECRETS_FILE),
          JSON.stringify(keepReadableSecrets(parsed), null, 2),
          'utf-8'
        );
      }
    } catch {
      // Fall back to a fresh state if legacy data cannot be read.
    }
    return;
  }
}

function getDataPath(): string {
  migrateLegacyData();
  return path.join(app.getPath('userData'), STATE_FILE);
}

function getSecretsPath(): string {
  migrateLegacyData();
  return path.join(app.getPath('userData'), SECRETS_FILE);
}

function getCloudAuthPath(): string {
  migrateLegacyData();
  return path.join(app.getPath('userData'), CLOUD_AUTH_FILE);
}

export function readCloudAuthStore(): StoredCloudSyncData {
  const file = getCloudAuthPath();
  if (!fs.existsSync(file)) {
    return {
      config: { projectUrl: '', anonKey: '', autoSync: true },
      session: null,
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<StoredCloudSyncData>;
    return {
      config: {
        projectUrl: parsed.config?.projectUrl || '',
        anonKey: parsed.config?.anonKey || '',
        autoSync: typeof parsed.config?.autoSync === 'boolean' ? parsed.config.autoSync : true,
      },
      session: parsed.session || null,
      lastSyncedAt: parsed.lastSyncedAt,
      lastError: parsed.lastError,
      lastSummary: parsed.lastSummary,
    };
  } catch {
    return {
      config: { projectUrl: '', anonKey: '', autoSync: true },
      session: null,
    };
  }
}

export function writeCloudAuthStore(data: StoredCloudSyncData): void {
  writeJsonAtomic(getCloudAuthPath(), data);
}

function readSecrets(): StoredSecrets {
  if (cachedSecrets) return cachedSecrets;
  const file = getSecretsPath();
  try {
    cachedSecrets = fs.existsSync(file)
      ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as StoredSecrets)
      : {};
  } catch {
    preserveUnreadableFile(file);
    cachedSecrets = {};
  }
  return cachedSecrets;
}

/** Keeps a copy of a damaged file so the next save cannot silently destroy user data. */
function preserveUnreadableFile(file: string): void {
  try {
    const backup = `${file}.corrupt-${Date.now()}`;
    fs.copyFileSync(file, backup);
    fs.chmodSync(backup, 0o600);
  } catch {
    // best-effort backup
  }
}

/** Legacy OS-keychain entries are ignored to avoid triggering macOS Keychain prompts. */
function hasReadableSecret(entry?: StoredSecretEntry): entry is StoredSecretEntry {
  return Boolean(entry?.value && !entry.encrypted);
}

export function getProviderApiKey(providerId: string): string {
  const entry = readSecrets()[providerId];
  return hasReadableSecret(entry) ? entry.value : '';
}

export function setProviderApiKey(providerId: string, apiKey: string): void {
  const secrets = { ...readSecrets() };
  const trimmed = apiKey.trim();
  if (trimmed) {
    secrets[providerId] = { encrypted: false, value: trimmed, hint: formatApiKeyHint(trimmed) };
  } else {
    delete secrets[providerId];
  }
  writeJsonAtomic(getSecretsPath(), secrets);
  cachedSecrets = secrets;
  if (cachedState) {
    cachedState = { ...cachedState, providers: withKeyStatus(cachedState.providers) };
  }
}

function withKeyStatus(providers: ProviderConfig[]): ProviderConfig[] {
  const secrets = readSecrets();
  return providers.map((provider) => {
    const entry = secrets[provider.id];
    const readable = hasReadableSecret(entry);
    return {
      ...provider,
      apiKey: undefined,
      hasApiKey: readable,
      apiKeyHint: readable ? entry.hint || formatApiKeyHint(entry.value) : undefined,
    };
  });
}

function upgradeLegacyModels(provider: ProviderConfig): ProviderConfig {
  const isLegacyDeepSeek =
    provider.id === 'deepseek' &&
    provider.models.length === 2 &&
    provider.models.includes('deepseek-chat') &&
    provider.models.includes('deepseek-reasoner');
  return isLegacyDeepSeek
    ? {
        ...provider,
        models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
      }
    : provider;
}

function createDefaultState(): PersistedState {
  return {
    providers: withKeyStatus(DEFAULT_PROVIDERS),
    routes: DEFAULT_ROUTES,
    glossary: DEFAULT_GLOSSARY,
    records: SEED_RECORDS,
    reports: [],
    expressions: [],
    syncTombstones: createEmptyTombstones(),
    settings: DEFAULT_SETTINGS,
  };
}

function readStateFromDisk(): { state: PersistedState; needsSave: boolean } {
  const file = getDataPath();
  if (!fs.existsSync(file)) return { state: createDefaultState(), needsSave: true };

  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<PersistedState>;
    const { providers, added } = mergeBuiltInProviders(parsed.providers);
    const needsPrivacyDefaultMigration = !parsed.settings?.privacyMaskingDefaultMigrated;
    const needsLegacyGlossaryCleanup = !parsed.settings?.legacyDefaultGlossaryCleaned;
    return {
      needsSave: Boolean(needsPrivacyDefaultMigration || needsLegacyGlossaryCleanup || added),
      state: {
        providers: withKeyStatus(providers.map(upgradeLegacyModels)),
        routes: { ...DEFAULT_ROUTES, ...(parsed.routes || {}) },
        providerPriority: Array.isArray(parsed.providerPriority)
          ? parsed.providerPriority.filter((id): id is string => typeof id === 'string')
          : undefined,
        glossary: needsLegacyGlossaryCleanup
          ? stripLegacyDefaultGlossary(parsed.glossary)
          : parsed.glossary || DEFAULT_GLOSSARY,
        records: parsed.records || SEED_RECORDS,
        reports: parsed.reports || [],
        expressions: Array.isArray(parsed.expressions) ? parsed.expressions : [],
        syncTombstones: normalizeTombstones(parsed.syncTombstones),
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          ...(needsPrivacyDefaultMigration
            ? { enablePrivacyMasking: false, privacyMaskingDefaultMigrated: true }
            : {}),
          ...(needsLegacyGlossaryCleanup ? { legacyDefaultGlossaryCleaned: true } : {}),
        },
      },
    };
  } catch {
    preserveUnreadableFile(file);
    return { state: createDefaultState(), needsSave: false };
  }
}

/**
 * The main process owns the state file, so it is read once and then served from memory.
 * Treat the returned object as immutable and persist changes through `saveState`.
 */
export function loadState(): PersistedState {
  if (!cachedState) {
    const { state, needsSave } = readStateFromDisk();
    if (needsSave) saveState(state);
    cachedState = state;
  }
  return cachedState;
}

/** Writes synchronously (durable before the IPC reply) and only then updates the cache. */
export function saveState(state: PersistedState): PersistedState {
  writeJsonAtomic(getDataPath(), {
    ...state,
    providers: state.providers.map((provider) => ({
      ...provider,
      apiKey: undefined,
      apiKeyHint: undefined,
    })),
  });
  cachedState =
    state.providers === cachedState?.providers
      ? state
      : { ...state, providers: withKeyStatus(state.providers) };
  return cachedState;
}
