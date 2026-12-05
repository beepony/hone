export const PORTRAIT_GOLDEN_RATIO = 0.618;
export const DEFAULT_DASHBOARD_HEIGHT_MAC = 860;
export const DEFAULT_DASHBOARD_HEIGHT_WIN = 840;
export const MIN_DASHBOARD_WIDTH = 460;
export const MIN_DASHBOARD_HEIGHT = 680;

export function getDefaultDashboardWindowSize(options: {
  isMac: boolean;
  workArea?: { width: number; height: number };
}): { width: number; height: number } {
  const baseHeight = options.isMac
    ? DEFAULT_DASHBOARD_HEIGHT_MAC
    : DEFAULT_DASHBOARD_HEIGHT_WIN;
  const maxFitHeight = options.workArea?.height
    ? Math.max(MIN_DASHBOARD_HEIGHT, options.workArea.height - 24)
    : baseHeight;
  let height = Math.min(baseHeight, maxFitHeight);
  let width = Math.round(height * PORTRAIT_GOLDEN_RATIO);

  if (options.workArea?.width && width > options.workArea.width - 24) {
    width = Math.max(MIN_DASHBOARD_WIDTH, options.workArea.width - 24);
    height = Math.round(width / PORTRAIT_GOLDEN_RATIO);
  }

  return {
    width: Math.max(MIN_DASHBOARD_WIDTH, width),
    height: Math.max(MIN_DASHBOARD_HEIGHT, height),
  };
}
