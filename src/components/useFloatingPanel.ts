import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

export type FloatingPlacement = 'top' | 'bottom';

export interface FloatingPanelState {
  style: CSSProperties;
  placement: FloatingPlacement;
}

export interface FloatingPanelOptions {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  margin?: number;
  minHeight?: number;
  maxHeight?: number;
  minWidth?: number;
}

interface PanelMetrics {
  margin?: number;
  minHeight?: number;
  maxHeight?: number;
  minWidth?: number;
}

interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

interface ViewportSize {
  width: number;
  height: number;
}

export function computeFloatingPanel(
  rect: AnchorRect,
  viewport: ViewportSize,
  metrics: PanelMetrics = {},
): FloatingPanelState {
  const margin = metrics.margin ?? 6;
  const minHeight = metrics.minHeight ?? 120;
  const maxHeightLimit = metrics.maxHeight ?? 320;
  const minWidth = metrics.minWidth ?? 288;
  const spaceBelow = viewport.height - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const placement: FloatingPlacement = spaceBelow >= minHeight || spaceBelow >= spaceAbove
    ? 'bottom'
    : 'top';
  const available = Math.max(0, placement === 'bottom' ? spaceBelow : spaceAbove);
  const maxHeight = Math.max(96, Math.min(maxHeightLimit, available));
  const width = Math.min(Math.max(minWidth, rect.width), Math.max(minWidth, viewport.width - 16));
  const left = Math.min(Math.max(8, rect.left), Math.max(8, viewport.width - width - 8));
  const style: CSSProperties = {
    position: 'fixed',
    left,
    width,
    maxHeight,
    zIndex: 10000,
    ...(placement === 'bottom'
      ? { top: rect.bottom + margin }
      : { bottom: viewport.height - rect.top + margin }),
  };
  return { style, placement };
}

export function useFloatingPanel({
  open,
  anchorRef,
  margin,
  minHeight,
  maxHeight,
  minWidth,
}: FloatingPanelOptions): FloatingPanelState {
  const [state, setState] = useState<FloatingPanelState>({ style: {}, placement: 'bottom' });
  const metricsRef = useRef<PanelMetrics>({ margin, minHeight, maxHeight, minWidth });
  metricsRef.current = { margin, minHeight, maxHeight, minWidth };

  const update = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    setState(computeFloatingPanel(
      rect,
      { width: window.innerWidth, height: window.innerHeight },
      metricsRef.current,
    ));
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, update]);

  return state;
}
