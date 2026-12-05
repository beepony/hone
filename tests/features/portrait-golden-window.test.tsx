import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DASHBOARD_HEIGHT_MAC,
  DEFAULT_DASHBOARD_HEIGHT_WIN,
  MIN_DASHBOARD_HEIGHT,
  MIN_DASHBOARD_WIDTH,
  PORTRAIT_GOLDEN_RATIO,
  getDefaultDashboardWindowSize,
} from '../../src/utils/windowLayout';

describe('Feature: Portrait golden-ratio (0.618) default dashboard window', () => {
  it('uses portrait 0.618 golden ratio by default on macOS and Windows', () => {
    const macSize = getDefaultDashboardWindowSize({
      isMac: true,
      workArea: { width: 1512, height: 940 },
    });
    expect(macSize).toEqual({
      width: Math.round(DEFAULT_DASHBOARD_HEIGHT_MAC * PORTRAIT_GOLDEN_RATIO),
      height: DEFAULT_DASHBOARD_HEIGHT_MAC,
    });
    expect(macSize.width).toBeLessThan(macSize.height);
    expect(Math.abs(macSize.width / macSize.height - PORTRAIT_GOLDEN_RATIO)).toBeLessThan(0.003);

    const winSize = getDefaultDashboardWindowSize({
      isMac: false,
      workArea: { width: 1920, height: 1040 },
    });
    expect(winSize).toEqual({
      width: Math.round(DEFAULT_DASHBOARD_HEIGHT_WIN * PORTRAIT_GOLDEN_RATIO),
      height: DEFAULT_DASHBOARD_HEIGHT_WIN,
    });
    expect(winSize.width).toBeLessThan(winSize.height);
    expect(Math.abs(winSize.width / winSize.height - PORTRAIT_GOLDEN_RATIO)).toBeLessThan(0.003);
  });

  it('scales proportionally on shorter screens while preserving portrait 0.618 ratio and minimums', () => {
    const compactMac = getDefaultDashboardWindowSize({
      isMac: true,
      workArea: { width: 1280, height: 800 },
    });
    expect(compactMac.height).toBe(776);
    expect(compactMac.width).toBe(Math.round(776 * PORTRAIT_GOLDEN_RATIO));
    expect(compactMac.width).toBeGreaterThanOrEqual(MIN_DASHBOARD_WIDTH);
    expect(compactMac.height).toBeGreaterThanOrEqual(MIN_DASHBOARD_HEIGHT);
    expect(Math.abs(compactMac.width / compactMac.height - PORTRAIT_GOLDEN_RATIO)).toBeLessThan(
      0.003
    );
  });
});
