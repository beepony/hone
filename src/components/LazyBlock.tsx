import { useEffect, useRef, useState, type ReactNode } from 'react';

interface LazyBlockProps {
  estimatedHeight: number;
  initiallyVisible?: boolean;
  children: () => ReactNode;
}

const PRELOAD_MARGIN = '900px 0px';
const canObserve = typeof IntersectionObserver !== 'undefined';

/**
 * Mounts its content only near the viewport and keeps the last measured height
 * otherwise, so long lists stay small in the DOM without fixed row heights.
 */
export function LazyBlock({ estimatedHeight, initiallyVisible = false, children }: LazyBlockProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measuredHeightRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(initiallyVisible || !canObserve);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !canObserve) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry.isIntersecting && container.childElementCount > 0) {
          measuredHeightRef.current = entry.boundingClientRect.height;
        }
        setVisible(entry.isIntersecting);
      },
      { scrollMargin: PRELOAD_MARGIN, rootMargin: PRELOAD_MARGIN } as IntersectionObserverInit
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      style={visible ? undefined : { height: measuredHeightRef.current ?? estimatedHeight }}
    >
      {visible && children()}
    </div>
  );
}
