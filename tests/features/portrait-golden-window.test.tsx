import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_ASPECT_RATIO,
  DEFAULT_DASHBOARD_HEIGHT,
  MAX_DEFAULT_DASHBOARD_HEIGHT,
  MIN_DASHBOARD_HEIGHT,
  MIN_DASHBOARD_WIDTH,
  getDefaultDashboardWindowSize,
} from '../../src/utils/windowLayout';

describe('Feature: Cross-platform 1612:1866 (~0.864) adaptive dashboard window', () => {
  it('uses the 806x933 (~0.864) proportion by default when no workArea is supplied', () => {
    const fallback = getDefaultDashboardWindowSize({ isMac: true });
    expect(fallback).toEqual({
      width: Math.round(DEFAULT_DASHBOARD_HEIGHT * DASHBOARD_ASPECT_RATIO),
      height: DEFAULT_DASHBOARD_HEIGHT,
    });
    expect(fallback.width).toBe(806);
    expect(fallback.height).toBe(933);
    expect(Math.abs(fallback.width / fallback.height - DASHBOARD_ASPECT_RATIO)).toBeLessThan(0.002);
  });

  it('adapts proportionally across macOS and Windows display resolutions while preserving the exact ratio', () => {
    const cases = [
      { name: 'MacBook Air 13" (1440x840)', isMac: true, workArea: { width: 1440, height: 840 } },
      { name: 'MacBook Pro 14" (1512x920)', isMac: true, workArea: { width: 1512, height: 920 } },
      { name: 'MacBook Pro 16" (1728x1050)', isMac: true, workArea: { width: 1728, height: 1050 } },
      { name: 'Windows 1080p @100% (1920x1032)', isMac: false, workArea: { width: 1920, height: 1032 } },
      { name: 'Windows 1080p @125% (1536x816)', isMac: false, workArea: { width: 1536, height: 816 } },
      { name: 'Windows 1080p @150% (1280x672)', isMac: false, workArea: { width: 1280, height: 672 } },
      { name: 'External 5K/4K (2560x1400)', isMac: true, workArea: { width: 2560, height: 1400 } },
      { name: 'Narrow Portrait Display (700x1200)', isMac: false, workArea: { width: 700, height: 1200 } },
    ];

    for (const testCase of cases) {
      const size = getDefaultDashboardWindowSize({
        isMac: testCase.isMac,
        workArea: testCase.workArea,
      });
      expect(size.width).toBeLessThanOrEqual(testCase.workArea.width - 24);
      expect(size.height).toBeLessThanOrEqual(
        Math.min(MAX_DEFAULT_DASHBOARD_HEIGHT, testCase.workArea.height - 24)
      );
      expect(size.width).toBeLessThan(size.height);
      expect(Math.abs(size.width / size.height - DASHBOARD_ASPECT_RATIO)).toBeLessThan(0.003);
    }

    expect(MIN_DASHBOARD_WIDTH).toBe(518);
    expect(MIN_DASHBOARD_HEIGHT).toBe(600);
  });
});
