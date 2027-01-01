import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedState } from '../../src/types';

let userData = '';
vi.mock('electron', () => ({ app: { getPath: () => userData } }));

const stateFile = () => path.join(userData, 'hone-state.json');
const openStorage = async () => {
  vi.resetModules();
  return import('../../electron/storage');
};

beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'hone-storage-'));
});
afterEach(() => fs.rmSync(userData, { recursive: true, force: true }));

describe('Feature: durable, cached state storage', () => {
  it('reads the state file once and serves later reads from memory', async () => {
    const storage = await openStorage();
    storage.loadState();
    const read = vi.spyOn(fs, 'readFileSync');
    for (let index = 0; index < 100; index += 1) storage.loadState();
    expect(read).not.toHaveBeenCalled();
  });

  it('persists every write across restarts without leaving temp files', async () => {
    const storage = await openStorage();
    for (let index = 0; index < 50; index += 1) {
      const state = storage.loadState();
      storage.saveState({ ...state, settings: { ...state.settings, roleProfile: `role ${index}` } });
    }
    const reopened = await openStorage();
    expect(reopened.loadState().settings.roleProfile).toBe('role 49');
    expect(fs.readdirSync(userData).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('keeps a copy of a damaged state file before the next save replaces it', async () => {
    fs.writeFileSync(stateFile(), '{"records": [{"id": "precious"');
    const storage = await openStorage();
    storage.saveState(storage.loadState());
    const backup = fs.readdirSync(userData).find((name) => name.includes('.corrupt-'));
    expect(fs.readFileSync(path.join(userData, backup!), 'utf-8')).toContain('precious');
    expect(() => JSON.parse(fs.readFileSync(stateFile(), 'utf-8'))).not.toThrow();
  });

  it('keeps both the file and the in-memory state when a write fails', async () => {
    const storage = await openStorage();
    const state = storage.saveState(storage.loadState());
    const onDisk = fs.readFileSync(stateFile(), 'utf-8');
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('ENOSPC');
    });
    expect(() => storage.saveState({ ...state, records: [] })).toThrow('ENOSPC');
    expect(storage.loadState()).toBe(state);
    expect(fs.readFileSync(stateFile(), 'utf-8')).toBe(onDisk);
  });

  it('never writes API keys into the state file', async () => {
    const storage = await openStorage();
    storage.setProviderApiKey('deepseek', 'test-key-value-1234');
    storage.saveState(storage.loadState());
    expect(storage.getProviderApiKey('deepseek')).toBe('test-key-value-1234');
    const provider = storage.loadState().providers.find((item) => item.id === 'deepseek');
    expect(provider?.hasApiKey).toBe(true);
    expect(fs.readFileSync(stateFile(), 'utf-8')).not.toContain('1234');
  });

  it('round-trips a 20,000-record corpus', async () => {
    const storage = await openStorage();
    const state = storage.loadState();
    const records = Array.from({ length: 20_000 }, (_, index) => ({
      ...state.records[0],
      id: `stress-${index}`,
    }));
    storage.saveState({ ...state, records } as PersistedState);
    const reopened = await openStorage();
    expect(reopened.loadState().records).toHaveLength(20_000);
  });
});
