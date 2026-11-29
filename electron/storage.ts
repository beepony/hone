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

interface StoredSecrets {
  [providerId: string]: {
    encrypted: boolean;
    value: string;
  };
}

function getDataPath(): string {
  return path.join(app.getPath('userData'), 'retouch-state.json');
}

function getSecretsPath(): string {
  return path.join(app.getPath('userData'), 'retouch-secrets.json');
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(secrets, null, 2), 'utf-8');
}

export function getProviderApiKey(providerId: string): string {
  const secrets = readSecrets();
  const entry = secrets[providerId];
  if (!entry) return '';
  if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
    } catch {
      return '';
    }
  }
  return entry.value || '';
}

export function getProviderApiKeyHint(providerId: string): string | undefined {
  const key = getProviderApiKey(providerId);
  if (!key) return undefined;
  if (key.length <= 8) return '••••••••••••';
  const prefix = key.slice(0, Math.min(3, key.length - 4));
  const suffix = key.slice(-4);
  return `${prefix}••••••••••••${suffix}`;
}

export function setProviderApiKey(providerId: string, apiKey: string): void {
  const secrets = readSecrets();
  const trimmed = apiKey.trim();
  if (!trimmed) {
    delete secrets[providerId];
    writeSecrets(secrets);
    return;
  }
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(trimmed).toString('base64');
    secrets[providerId] = { encrypted: true, value: encrypted };
  } else {
    secrets[providerId] = { encrypted: false, value: trimmed };
  }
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sanitized: PersistedState = {
    ...state,
    providers: state.providers.map((p) => ({ ...p, apiKey: undefined, apiKeyHint: undefined })),
  };
  fs.writeFileSync(file, JSON.stringify(sanitized, null, 2), 'utf-8');
}
