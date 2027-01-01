import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestCancelledError, runTranslate, setLlmFetch } from '../../electron/llm';
import { DEFAULT_PROVIDERS } from '../../src/constants/presets';
import { createLatestThrottle } from '../../src/utils/latestThrottle';

afterEach(() => {
  vi.useRealTimers();
  setLlmFetch((input, init) => fetch(input, init));
});

describe('Feature: cancellable, throttled streaming', () => {
  it('emits at most one update per interval and always ends with the newest', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const throttle = createLatestThrottle(40);
    for (let index = 0; index < 1000; index += 1) {
      throttle.schedule(() => seen.push(index));
      vi.advanceTimersByTime(1);
    }
    throttle.flush();
    expect(seen.length).toBeLessThanOrEqual(27);
    expect(seen.at(-1)).toBe(999);
  });

  it('drops pending work after cancel', () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const throttle = createLatestThrottle(40);
    throttle.schedule(() => seen.push('first'));
    throttle.schedule(() => seen.push('second'));
    throttle.cancel();
    vi.advanceTimersByTime(200);
    expect(seen).toEqual(['first']);
  });

  it('aborts the network request and reports a cancellation, not a provider failure', async () => {
    let networkSignal: AbortSignal | undefined;
    setLlmFetch((_input, init) => {
      networkSignal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        networkSignal!.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });
    const controller = new AbortController();
    const request = runTranslate({
      text: 'Hello there',
      provider: DEFAULT_PROVIDERS[0],
      apiKey: 'test-key',
      model: 'test-model',
      glossary: [],
      enableMasking: false,
      demoMode: false,
      signal: controller.signal,
      onStream: () => undefined,
    } as unknown as Parameters<typeof runTranslate>[0]);
    const outcome = expect(request).rejects.toBeInstanceOf(RequestCancelledError);
    controller.abort();
    await outcome;
    expect(networkSignal?.aborted).toBe(true);
  });
});
