import { describe, expect, it } from 'vitest';
import { DEFAULT_PROVIDERS, DEFAULT_ROUTES, DEFAULT_SETTINGS } from '../../src/constants/presets';
import { createEmptyTombstones } from '../../src/utils/cloudSync';
import {
  applyConfigPatch,
  applyCorpusMutation,
  applyStateChange,
  diffState,
  hasCorpusChange,
  pickChangedConfig,
  type CorpusMutation,
} from '../../src/utils/stateSync';
import type { PersistedState, PolishRecord } from '../../src/types';

const makeRecord = (id: string): PolishRecord => ({
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  sourceApp: 'Slack',
  originalText: `original ${id}`,
  adoptedText: `adopted ${id}`,
  adoptedTone: 'natural',
  oneLineTip: '',
  issueTags: [],
  modelUsed: 'test',
  isStarred: false,
});

const makeState = (count: number): PersistedState => ({
  providers: DEFAULT_PROVIDERS,
  routes: DEFAULT_ROUTES,
  glossary: [],
  records: Array.from({ length: count }, (_, index) => makeRecord(`r${index}`)),
  reports: [],
  expressions: [],
  syncTombstones: createEmptyTombstones(),
  settings: DEFAULT_SETTINGS,
});

const broadcast = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('Feature: single-writer state with differential updates', () => {
  it('sends only the touched record when one of 2,000 is starred', () => {
    const before = makeState(2000);
    const after = applyCorpusMutation(before, { type: 'toggle-star', id: 'r1234' });
    const change = diffState(before, after)!;
    expect(change.records).toEqual({ upserted: [after.records[1234]], removedIds: [] });
    expect(change.patch).toBeUndefined();
  });

  it('falls back to the full list when records were reordered', () => {
    const before = makeState(3);
    const after = { ...before, records: [...before.records].reverse() };
    expect(diffState(before, after)?.patch?.records).toBe(after.records);
  });

  it('keeps a window identical to the owner through 500 random writes', () => {
    let owner = makeState(200);
    let mirror: PersistedState = broadcast(owner);
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    for (let step = 0; step < 500; step += 1) {
      const id = `r${random(260)}`;
      const mutations: CorpusMutation[] = [
        { type: 'toggle-star', id },
        { type: 'delete-record', id },
        { type: 'save-expression', input: { expression: `phrase ${id}`, sourceType: 'manual' } as never },
      ];
      const kind = random(4);
      const next =
        kind === 3
          ? { ...owner, records: [makeRecord(`new-${step}`), ...owner.records] }
          : applyCorpusMutation(owner, mutations[kind], '2026-02-01T00:00:00.000Z');
      const change = diffState(owner, next);
      owner = next;
      if (change) mirror = applyStateChange(mirror, broadcast(change));
    }
    expect(mirror).toEqual(broadcast(owner));
  });

  it('does not lose a record saved elsewhere while a stale window edits settings', () => {
    const stale = makeState(1);
    const owner = { ...stale, records: [makeRecord('saved-in-popover'), ...stale.records] };
    const edited = { ...stale, settings: { ...stale.settings, language: 'en' as const } };
    const next = applyConfigPatch(owner, pickChangedConfig(stale, edited));
    expect(next.settings.language).toBe('en');
    expect(next.records.map((record) => record.id)).toEqual(['saved-in-popover', 'r0']);
  });

  it('triggers cloud sync for corpus changes but not for settings', () => {
    const state = makeState(2);
    const settingsOnly = applyConfigPatch(state, { settings: { ...state.settings, theme: 'dark' } });
    const deleted = applyCorpusMutation(state, { type: 'delete-record', id: 'r0' });
    expect(hasCorpusChange(diffState(state, settingsOnly)!)).toBe(false);
    expect(hasCorpusChange(diffState(state, deleted)!)).toBe(true);
  });
});
