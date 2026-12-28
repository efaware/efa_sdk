import React from 'react';
import { useAnchored, type Side } from './anchor.js';
import { LayerProvider, isRestoringFocus, useLayer } from './layer.js';
import type { Rect } from './overlay.js';
import { BodyPortal } from './portal.js';
import { Slot, useIsoLayoutEffect } from './slot.js';

const DEFAULT_DELAY_MS = 300;

/** Vom Provider geteilt: Wer eben einen Tooltip sah, bekommt den nächsten ohne Verzögerung. */
interface TooltipGroup {
  delayDuration: number;
  skipDelayDuration: number;
  closedAt: { current: number };
}

const GroupContext = React.createContext<TooltipGroup>({
  delayDuration: DEFAULT_DELAY_MS,
  skipDelayDuration: DEFAULT_DELAY_MS,
  closedAt: { current: Number.NEGATIVE_INFINITY },
});

interface TooltipProviderProps {
  children: React.ReactNode;
  /** Vorgabe für alle `Tooltip` ohne eigenes `delayDuration` (ms). */
  delayDuration?: number;
  /** So lange nach dem Schließen öffnet der nächste Tooltip sofort (ms); `0` = immer mit Verzögerung. */
  skipDelayDuration?: number;
}

// TooltipProvider must wrap your app – already included in App.tsx
export function TooltipProvider({ children, delayDuration = DEFAULT_DELAY_MS, skipDelayDuration = DEFAULT_DELAY_MS }: TooltipProviderProps) {
  const closedAt = React.useRef(Number.NEGATIVE_INFINITY);
  const value = React.useMemo(() => ({ delayDuration, skipDelayDuration, closedAt }), [delayDuration, skipDelayDuration]);
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

interface Point {
  x: number;
  y: number;
}

/**
 * Ist der Zeiger auf dem Weg von `from` zur Fläche `to`? Ohne das schlösse der Tooltip in der
 * Lücke zwischen Auslöser und Kästchen, bevor man es erreicht.
 */
export function isOnTheWay(point: Point, from: Point, to: Rect): boolean {
  const right = to.left + to.width;
  const bottom = to.top + to.height;
  const corners: Point[] = [{ x: to.left, y: to.top }, { x: right, y: to.top }, { x: right, y: bottom }, { x: to.left, y: bottom }];
  const cross = (a: Point, b: Point) => (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
  // Die Hülle aus Punkt und Rechteck besteht aus den Dreiecken Punkt–Kante.
  return corners.some((a, i) => {
    const b = corners[(i + 1) % 4];
    const d = [cross(from, a), cross(a, b), cross(b, from)];
    return d.every((v) => v >= 0) || d.every((v) => v <= 0);
  });
}

/**
 * Ohne Verzögerung öffnen? Ja, solange ein anderer Tooltip offen oder erst seit weniger als
 * `skipDelayDuration` ms zu ist. `0` schaltet beides ab, auch bei aneinandergrenzenden Auslösern.
 */
export function opensInstantly(otherOpen: boolean, msSinceClosed: number, skipDelayDuration: number): boolean {
  return skipDelayDuration > 0 && (otherOpen || msSinceClosed < skipDelayDuration);
}

/** Es ist immer nur ein Tooltip offen; der nächste schließt den vorigen. */
let closeCurrent: (() => void) | null = null;

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Verzögerung beim Überfahren (ms), Vorgabe 300; per Tastaturfokus erscheint er sofort. */
  delayDuration?: number;
}

type TooltipState = 'closed' | 'delayed-open' | 'instant-open';

export function Tooltip({ content, children, side = 'top', delayDuration }: TooltipProps) {
  const group = React.useContext(GroupContext);
  const [state, setState] = React.useState<TooltipState>('closed');
  const isOpen = state !== 'closed';
  const id = React.useId();
  const triggerRef = React.useRef<HTMLElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Zeiger ist auf dem Auslöser und hat schon einmal geöffnet (oder geklickt): nicht wieder öffnen. */
  const hovered = React.useRef(false);
  /** Letzte Stelle des Zeigers auf dem Auslöser; er steht beim Öffnen meist schon still. */
  const pointer = React.useRef<Point | null>(null);
  const pressing = React.useRef(false);

  const close = React.useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setState('closed');
  }, []);
  const show = (next: TooltipState) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setState(next);
  };

  React.useEffect(() => () => clearTimeout(timer.current), []);

  useIsoLayoutEffect(() => {
    if (!isOpen) return;
    const { closedAt } = group;
    closeCurrent?.();
    closeCurrent = close;
    // Zeiger zuletzt auf dem Auslöser oder dem Kästchen; per Tastatur geöffnet gibt es keinen.
    let from = pointer.current;
    let to: HTMLElement | null = null;
    const onMove = (event: PointerEvent) => {
      const trigger = triggerRef.current;
      const box = contentRef.current;
      if (event.pointerType === 'touch' || !trigger || !box) return;
      const point = { x: event.clientX, y: event.clientY };
      const inTrigger = trigger.contains(event.target as Node);
      if (inTrigger || box.contains(event.target as Node)) {
        from = point;
        to = inTrigger ? box : trigger;
      } else if (from && !isOnTheWay(point, from, (to ?? box).getBoundingClientRect())) close();
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(triggerRef.current)) close();
    };
    // In der Capture-Phase, also vor dem nächsten Auslöser: der öffnet erst, wenn dieser zu ist.
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('scroll', onScroll, true);
      closedAt.current = performance.now();
      if (closeCurrent === close) closeCurrent = null;
    };
  }, [isOpen, close, group]);

  const enter = (event: React.PointerEvent) => {
    if (event.pointerType === 'touch') return;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (hovered.current) return;
    hovered.current = true;
    if (isOpen) return;
    if (opensInstantly(closeCurrent !== null, performance.now() - group.closedAt.current, group.skipDelayDuration)) show('instant-open');
    else timer.current = setTimeout(() => show('delayed-open'), delayDuration ?? group.delayDuration);
  };

  return (
    <>
      <Slot
        ref={triggerRef}
        data-state={state}
        aria-describedby={isOpen ? id : undefined}
        onPointerMove={enter}
        onPointerLeave={() => {
          hovered.current = false;
          pointer.current = null;
          clearTimeout(timer.current);
        }}
        onPointerDown={() => {
          close();
          hovered.current = true;
          pressing.current = true;
          const release = () => {
            pressing.current = false;
            document.removeEventListener('pointerup', release);
            document.removeEventListener('pointercancel', release);
          };
          document.addEventListener('pointerup', release);
          document.addEventListener('pointercancel', release);
        }}
        onFocus={() => {
          if (!pressing.current && !isRestoringFocus()) show('instant-open');
        }}
        onBlur={close}
        onClick={close}
      >
        {children}
      </Slot>
      {isOpen && (
        <BodyPortal>
          <TooltipBox id={id} state={state} side={side} triggerRef={triggerRef} boxRef={contentRef} onClose={close}>
            {content}
          </TooltipBox>
        </BodyPortal>
      )}
    </>
  );
}

const ARROW = { width: 10, height: 5 };
const GAP = 6;

/** Pfeil zeigt vom Kästchen auf den Auslöser; gezeichnet für `top`, sonst gedreht. */
const ARROW_TRANSFORM: Record<Side, string> = {
  top: '',
  bottom: 'rotate(180deg)',
  left: 'rotate(-90deg)',
  right: 'rotate(90deg)',
};

function TooltipBox({ id, state, side, triggerRef, boxRef, onClose, children }: {
  id: string;
  state: TooltipState;
  side: Side;
  triggerRef: React.RefObject<HTMLElement | null>;
  boxRef: React.RefObject<HTMLDivElement>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const arrowRef = React.useRef<SVGSVGElement>(null);
  const { layer, props: tree } = useLayer(boxRef, {
    active: true,
    onDismiss: onClose,
    // Fokus entscheidet der Auslöser selbst (`onBlur`).
    onFocusOutside: (event) => event.preventDefault(),
  });
  useAnchored(triggerRef, wrapperRef, boxRef, {
    side,
    sideOffset: GAP + ARROW.height,
    onPlaced: (placement, anchor, wrapper) => {
      const arrow = arrowRef.current;
      if (!arrow) return;
      const upright = placement.side === 'top' || placement.side === 'bottom';
      // Mitte des Auslösers, aber nie über die Ecken des Kästchens hinaus.
      const size = upright ? wrapper.offsetWidth : wrapper.offsetHeight;
      const wanted = upright ? anchor.left + anchor.width / 2 - placement.left : anchor.top + anchor.height / 2 - placement.top;
      const middle = Math.max(ARROW.width / 2, Math.min(wanted, size - ARROW.width / 2));
      const outside = -ARROW.height / 2;
      const across = placement.side === 'top' || placement.side === 'left' ? (upright ? wrapper.offsetHeight : wrapper.offsetWidth) - outside : outside;
      arrow.style.left = `${(upright ? middle : across) - ARROW.width / 2}px`;
      arrow.style.top = `${(upright ? across : middle) - ARROW.height / 2}px`;
      arrow.style.transform = ARROW_TRANSFORM[placement.side];
    },
  });
  return (
    <LayerProvider value={layer}>
      <div ref={wrapperRef} style={{ position: 'fixed', left: 0, top: 0, minWidth: 'max-content' }}>
        <div
          ref={boxRef}
          role="tooltip"
          id={id}
          data-state={state}
          {...tree}
          className="z-50 rounded-sm border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-text-primary)] shadow-md animate-in fade-in-0 zoom-in-95"
        >
          {children}
          <svg ref={arrowRef} aria-hidden="true" width={ARROW.width} height={ARROW.height} viewBox="0 0 30 10" preserveAspectRatio="none" style={{ position: 'absolute' }} className="block fill-[var(--color-border)]">
            <polygon points="0,0 30,0 15,10" />
          </svg>
        </div>
      </div>
    </LayerProvider>
  );
}
