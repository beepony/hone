import type { HoneDesktopApi } from '../../electron/preload';

declare global {
  interface Window {
    honeApi?: HoneDesktopApi;
  }
}

/** The browser fallback is a separate chunk, so the desktop app never downloads or parses it. */
const webBridge = window.honeApi ? null : await import('./webBridge');

export const honeBridge: HoneDesktopApi = window.honeApi || webBridge!.webFallbackApi;

export function resetWebPopoverSnapshot() {
  webBridge?.resetWebPopoverSnapshot();
}
