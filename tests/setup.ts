import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { resetWebPopoverSnapshot } from '../src/services/bridge';

beforeEach(() => {
  localStorage.clear();
  resetWebPopoverSnapshot();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
      readText: vi.fn().mockResolvedValue(''),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
