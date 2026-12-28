import React from 'react';
import type { Rect } from './overlay.js';
import { useIsoLayoutEffect, useLatest } from './slot.js';

/** Position von Menü und Tooltip an ihrem Auslöser: vier Seiten, Umklappen, im Fenster bleiben. */

export type Side = 'top' | 'right' | 'bottom' | 'left';
export type Align = 'start' | 'center' | 'end';
export type CollisionPadding = number | Partial<Record<Side, number>>;

export interface PlacementOptions {
  side?: Side;
  /** Abstand zum Auslöser. */
  sideOffset?: number;
  align?: Align;
  alignOffset?: number;
  /** `false`: weder umklappen noch verschieben. */
  avoidCollisions?: boolean;
  /** Mindestabstand zum Fensterrand. */
  collisionPadding?: CollisionPadding;
}

export interface Placement {
  left: number;
  top: number;
  side: Side;
  /** Platz bis zum Fensterrand auf der gewählten Seite. */
  availableWidth: number;
  availableHeight: number;
}

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function computePlacement(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  options: PlacementOptions = {},
): Placement {
  const { side: wanted = 'bottom', sideOffset = 0, align = 'center', alignOffset = 0, avoidCollisions = true, collisionPadding = 0 } = options;
  const pad = typeof collisionPadding === 'number'
    ? { top: collisionPadding, right: collisionPadding, bottom: collisionPadding, left: collisionPadding }
    : { top: 0, right: 0, bottom: 0, left: 0, ...collisionPadding };
  const right = anchor.left + anchor.width;
  const bottom = anchor.top + anchor.height;
  const space: Record<Side, number> = {
    top: anchor.top - sideOffset - pad.top,
    bottom: viewport.height - bottom - sideOffset - pad.bottom,
    left: anchor.left - sideOffset - pad.left,
    right: viewport.width - right - sideOffset - pad.right,
  };
  const upright = wanted === 'top' || wanted === 'bottom';
  const needed = upright ? size.height : size.width;
  const flip = avoidCollisions && needed > space[wanted] && space[OPPOSITE[wanted]] > space[wanted];
  const side = flip ? OPPOSITE[wanted] : wanted;

  // Entlang der Kante des Auslösers ausrichten.
  const along = (start: number, length: number, own: number) =>
    align === 'start' ? start + alignOffset : align === 'end' ? start + length - own - alignOffset : start + (length - own) / 2 + alignOffset;
  let left = side === 'left' ? anchor.left - sideOffset - size.width : side === 'right' ? right + sideOffset : along(anchor.left, anchor.width, size.width);
  let top = side === 'top' ? anchor.top - sideOffset - size.height : side === 'bottom' ? bottom + sideOffset : along(anchor.top, anchor.height, size.height);
  if (avoidCollisions) {
    // Im Fenster halten, aber nicht vom Auslöser lösen, wenn der hinausscrollt.
    if (upright) left = clamp(clamp(left, pad.left, Math.max(pad.left, viewport.width - size.width - pad.right)), anchor.left - size.width, right);
    else top = clamp(clamp(top, pad.top, Math.max(pad.top, viewport.height - size.height - pad.bottom)), anchor.top - size.height, bottom);
  }
  return {
    left,
    top,
    side,
    availableWidth: Math.max(0, upright ? viewport.width - pad.left - pad.right : space[side]),
    availableHeight: Math.max(0, upright ? space[side] : viewport.height - pad.top - pad.bottom),
  };
}

/**
 * Meldet, wenn sich die Lage von `el` im Fenster ändert. Sieht je Bild nach, statt auf `scroll`
 * zu hören: Der Auslöser wandert auch, wenn darüber etwas nachlädt, und davon meldet der
 * Browser nichts. Rückgabe: aufhören.
 */
export function watchPosition(el: Pick<Element, 'getBoundingClientRect'>, onMove: () => void): () => void {
  let last = el.getBoundingClientRect();
  const look = () => {
    const now = el.getBoundingClientRect();
    if (now.left !== last.left || now.top !== last.top) {
      last = now;
      onMove();
    }
    frame = requestAnimationFrame(look);
  };
  let frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}

/**
 * Hält `wrapperRef` (fest positioniert, darin das sichtbare Element) am Auslöser.
 *
 * Eigener Rahmen statt Position am Element selbst: die Animationen des Elements
 * (`zoom-in-95`) setzen `transform` und verschöben es sonst.
 */
export function useAnchored(
  anchorRef: React.RefObject<HTMLElement | null>,
  wrapperRef: React.RefObject<HTMLElement | null>,
  contentRef: React.RefObject<HTMLElement | null>,
  options: PlacementOptions & { onPlaced?: (placement: Placement, anchor: Rect, wrapper: HTMLElement) => void },
): void {
  const latest = useLatest(options);
  const { side, align, sideOffset } = options;

  useIsoLayoutEffect(() => {
    const anchor = anchorRef.current;
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    if (!anchor || !wrapper || !content) return;
    wrapper.style.zIndex = getComputedStyle(content).zIndex;

    const place = () => {
      const a = anchor.getBoundingClientRect();
      const root = document.documentElement;
      const viewport = { width: root.clientWidth, height: root.clientHeight };
      const p = computePlacement(a, { width: wrapper.offsetWidth, height: wrapper.offsetHeight }, viewport, latest.current);
      const dpr = window.devicePixelRatio || 1;
      const px = (n: number) => `${Math.round(n * dpr) / dpr}px`;
      wrapper.style.left = px(p.left);
      wrapper.style.top = px(p.top);
      content.dataset.side = p.side;
      content.dataset.align = latest.current.align ?? 'center';
      latest.current.onPlaced?.(p, a, wrapper);
    };
    place();
    const unwatch = watchPosition(anchor, place);
    window.addEventListener('resize', place);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(content);
    observer?.observe(anchor);
    return () => {
      window.removeEventListener('resize', place);
      unwatch();
      observer?.disconnect();
    };
  }, [side, align, sideOffset, latest, anchorRef, wrapperRef, contentRef]);
}
