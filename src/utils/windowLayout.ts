export const DASHBOARD_ASPECT_RATIO = 1612 / 1866;
export const DEFAULT_DASHBOARD_HEIGHT = 933;
export const MAX_DEFAULT_DASHBOARD_HEIGHT = 960;
export const MIN_DASHBOARD_HEIGHT = 600;
export const MIN_DASHBOARD_WIDTH = Math.round(MIN_DASHBOARD_HEIGHT * DASHBOARD_ASPECT_RATIO);

export function getDefaultDashboardWindowSize(options: {
  isMac?: boolean;
  workArea?: { width: number; height: number };
}): { width: number; height: number } {
  const workArea = options.workArea;
  if (!workArea || workArea.width <= 0 || workArea.height <= 0) {
    const height = DEFAULT_DASHBOARD_HEIGHT;
    return {
      width: Math.round(height * DASHBOARD_ASPECT_RATIO),
      height,
    };
  }

  const maxAvailableHeight = Math.max(320, workArea.height - 24);
  const maxAvailableWidth = Math.max(320, workArea.width - 24);
  const scaledHeight = Math.round(workArea.height * 0.88);
  const preferredHeight = Math.min(MAX_DEFAULT_DASHBOARD_HEIGHT, scaledHeight, maxAvailableHeight);
  const minHeightBound = Math.min(MIN_DASHBOARD_HEIGHT, maxAvailableHeight);

  let height = Math.max(minHeightBound, preferredHeight);
  let width = Math.round(height * DASHBOARD_ASPECT_RATIO);

  if (width > maxAvailableWidth) {
    width = maxAvailableWidth;
    height = Math.round(width / DASHBOARD_ASPECT_RATIO);
  }

  return {
    width,
    height,
  };
}
