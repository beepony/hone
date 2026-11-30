import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
} from '../src/constants/presets';
import type { PersistedState } from '../src/types';

interface StoredSecretEntry {
  encrypted: boolean;
  value: string;
  hint?: string;
}

interface StoredSecrets {
  [providerId: string]: StoredSecretEntry;
}

const decryptedKeyCache = new Map<string, string>();

function formatApiKeyHint(key: string): string | undefined {
  if (!key) return undefined;
  if (key.length <= 8) return '••••••••••••';
  const prefix = key.slice(0, Math.min(3, key.length - 4));
  const suffix = key.slice(-4);
  return `${prefix}••••••••••••${suffix}`;
}

const STATE_FILE = 'hone-state.json';
const SECRETS_FILE = 'hone-secrets.json';
const LEGACY_STATE_FILE = 'retouch-state.json';
const LEGACY_SECRETS_FILE = 'retouch-secrets.json';
const LEGACY_USER_DATA_DIRS = ['Retouch', 'retouch-your-sentence'];

let legacyMigrationChecked = false;

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), {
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
      continue;
    }
    if (!safeStorage.isEncryptionAvailable()) continue;
    try {
      safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
      readable[providerId] = entry;
    } catch {
      // Keys encrypted under the previous app identity cannot be decrypted; user re-enters them.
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

function readSecrets(): StoredSecrets {
  const file = getSecretsPath();
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as StoredSecrets;
  } catch {
    return {};
  }
}

function writeSecrets(secrets: StoredSecrets): void {
  const file = getSecretsPath();
  writeJsonAtomic(file, secrets);
}

export function getProviderApiKey(providerId: string): string {
  if (decryptedKeyCache.has(providerId)) {
    return decryptedKeyCache.get(providerId) || '';
  }
  const secrets = readSecrets();
  const entry = secrets[providerId];
  if (!entry) return '';
  if (entry.encrypted) {
    if (!safeStorage.isEncryptionAvailable()) {
      return '';
    }
    try {
      const decrypted = safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
      decryptedKeyCache.set(providerId, decrypted);
      return decrypted;
    } catch {
      return '';
    }
  }
  const plain = entry.value || '';
  decryptedKeyCache.set(providerId, plain);
  return plain;
}

export function getProviderApiKeyHint(providerId: string): string | undefined {
  const secrets = readSecrets();
  const entry = secrets[providerId];
  if (!entry?.value) return undefined;
  if (entry.hint) return entry.hint;
  if (!entry.encrypted) return formatApiKeyHint(entry.value);
  const cached = decryptedKeyCache.get(providerId);
  if (cached) return formatApiKeyHint(cached);
  return '••••••••••••';
}

export function setProviderApiKey(providerId: string, apiKey: string): void {
  const secrets = readSecrets();
  const trimmed = apiKey.trim();
  if (!trimmed) {
    delete secrets[providerId];
    decryptedKeyCache.delete(providerId);
    writeSecrets(secrets);
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('系统密钥加密服务不可用，为保护 API Key 安全已拒绝明文保存。');
  }
  const encrypted = safeStorage.encryptString(trimmed).toString('base64');
  secrets[providerId] = {
    encrypted: true,
    value: encrypted,
    hint: formatApiKeyHint(trimmed),
  };
  decryptedKeyCache.set(providerId, trimmed);
  writeSecrets(secrets);
}

export function loadState(): PersistedState {
  const file = getDataPath();
  const secrets = readSecrets();

  const defaultState: PersistedState = {
    providers: DEFAULT_PROVIDERS.map((p) => ({
      ...p,
      hasApiKey: Boolean(secrets[p.id]),
      apiKeyHint: secrets[p.id] ? getProviderApiKeyHint(p.id) : undefined,
    })),
    routes: DEFAULT_ROUTES,
    glossary: DEFAULT_GLOSSARY,
    records: SEED_RECORDS,
    reports: [],
    settings: DEFAULT_SETTINGS,
  };

  if (!fs.existsSync(file)) {
    saveState(defaultState);
    return defaultState;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<PersistedState>;
    const mergedProviders = (parsed.providers || DEFAULT_PROVIDERS).map((p) => {
      let models = p.models;
      if (
        p.id === 'deepseek' &&
        models.length === 2 &&
        models.includes('deepseek-chat') &&
        models.includes('deepseek-reasoner')
      ) {
        models = ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'];
      }
      return {
        ...p,
        models,
        apiKey: undefined,
        hasApiKey: Boolean(secrets[p.id]),
        apiKeyHint: secrets[p.id] ? getProviderApiKeyHint(p.id) : undefined,
      };
    });
    const needsPrivacyDefaultMigration = !parsed.settings?.privacyMaskingDefaultMigrated;
    const mergedSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings || {}),
      ...(needsPrivacyDefaultMigration
        ? { enablePrivacyMasking: false, privacyMaskingDefaultMigrated: true }
        : {}),
    };
    const loadedState: PersistedState = {
      providers: mergedProviders,
      routes: { ...DEFAULT_ROUTES, ...(parsed.routes || {}) },
      glossary: parsed.glossary || DEFAULT_GLOSSARY,
      records: parsed.records || SEED_RECORDS,
      reports: parsed.reports || [],
      settings: mergedSettings,
    };
    if (needsPrivacyDefaultMigration) {
      saveState(loadedState);
    }
    return loadedState;
  } catch {
    return defaultState;
  }
}

export function saveState(state: PersistedState): void {
  const file = getDataPath();
  const sanitized: PersistedState = {
    ...state,
    providers: state.providers.map((p) => ({ ...p, apiKey: undefined, apiKeyHint: undefined })),
  };
  writeJsonAtomic(file, sanitized);
}

export function updateProviderConnectionStatus(
  providerId: string,
  status: 'ok' | 'error' | 'untested',
  lastTestError?: string
): PersistedState {
  const state = loadState();
  const nextState: PersistedState = {
    ...state,
    providers: state.providers.map((p) =>
      p.id === providerId
        ? {
            ...p,
            connectionStatus: status,
            lastTestError: status === 'error' ? lastTestError : undefined,
          }
        : p
    ),
  };
  saveState(nextState);
  return nextState;
}
