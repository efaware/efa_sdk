import React from 'react';
import { OVERLAY_ATTR } from './overlay.js';
import { useIsoLayoutEffect, useLatest } from './slot.js';

/**
 * Ebenen der schwebenden Bausteine (Dialog, SidePanel, DropdownMenu, Tooltip).
 *
 * Alle offenen Ebenen liegen in EINEM Stapel. Daraus folgt, was verschachtelt sonst
 * schiefgeht: Escape schließt nur die oberste, ein Klick außerhalb erreicht nur Ebenen
 * ab der obersten modalen, und nur deren Fokusfalle ist aktiv.
 *
 * „Innen“ heißt überall: im React-Baum der Ebene, nicht nur im DOM. Ein Menü aus einem
 * Dialog hängt per Portal am `body` und gehört trotzdem zum Dialog.
 */

export type PointerDownOutsideEvent = CustomEvent<{ originalEvent: PointerEvent }>;
export type FocusOutsideEvent = CustomEvent<{ originalEvent: FocusEvent }>;
export type InteractOutsideEvent = PointerDownOutsideEvent | FocusOutsideEvent;

/** Handler, die ein Aufrufer an den Inhalt geben kann; `preventDefault()` verhindert unsere Reaktion. */
export interface LayerHandlers {
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onPointerDownOutside?: (event: PointerDownOutsideEvent) => void;
  onFocusOutside?: (event: FocusOutsideEvent) => void;
  /** Zeiger oder Fokus außerhalb, nach den beiden einzelnen Handlern. */
  onInteractOutside?: (event: InteractOutsideEvent) => void;
}

export interface FocusHandlers {
  /** Beim Öffnen; ohne `preventDefault()` geht der Fokus auf das erste Bedienelement. */
  onOpenAutoFocus?: (event: Event) => void;
  /** Wenn die Ebene ganz weg ist; ohne `preventDefault()` geht der Fokus zurück. */
  onCloseAutoFocus?: (event: Event) => void;
}

interface Layer {
  parent: Layer | null;
  node: HTMLElement | null;
  /** Sperrt alles außerhalb und hält den Fokus. */
  modal: boolean;
  /** Fläche hinter dem Dialog: ein Klick darauf zählt immer als „außerhalb“. */
  surface: React.RefObject<HTMLElement | null> | undefined;
  /** Dialoge schließen auch mit der Maus erst beim Klick, nicht schon beim Drücken. */
  deferPointer: boolean;
  escape(event: KeyboardEvent): void;
  pointerOutside(event: PointerEvent): void;
  focusOutside(event: FocusEvent): void;
  /** Erst nach dem Ereignis, das die Ebene geöffnet hat, auf Zeiger hören. */
  armed: boolean;
  pressed: PointerEvent | null;
  /** Von React gemeldet (Capture): das laufende Ereignis kommt aus dem eigenen Baum. */
  pointerInTree: boolean;
  focusInTree: boolean;
  /** Element in einem Portal der App aus dem eigenen Baum; hat es den Fokus, gehört Escape der App. */
  foreignFocus: EventTarget | null;
  lastFocus: HTMLElement | null;
  returnTo: HTMLElement | null;
}

const stack: Layer[] = [];

const topModalIndex = () => stack.map((l) => l.modal).lastIndexOf(true);
const topModal = (): Layer | null => stack[topModalIndex()] ?? null;

function descendsFrom(layer: Layer, ancestor: Layer): boolean {
  for (let l = layer.parent; l; l = l.parent) if (l === ancestor) return true;
  return false;
}

/** Kinder hängen React-seitig zuerst ein; gleichzeitig geöffnete Ebenen deshalb unter ihre Kinder einsortieren. */
function insert(layer: Layer): void {
  const child = stack.findIndex((l) => descendsFrom(l, layer));
  stack.splice(child === -1 ? stack.length : child, 0, layer);
  if (stack.length === 1) listen();
}

function remove(layer: Layer): void {
  const index = stack.indexOf(layer);
  if (index !== -1) stack.splice(index, 1);
  if (stack.length === 0) unlisten();
}

// ── Ereignisse ──────────────────────────────────────────────────────────────────

/** Eigenes Ereignis am Element auslösen, damit `target`, `currentTarget` und `preventDefault()` stimmen. */
function fire<D>(target: EventTarget, name: string, handler: ((event: CustomEvent<D>) => void) | undefined, detail?: D): boolean {
  const event = new CustomEvent(name, { cancelable: true, detail });
  const listener = (e: Event) => handler?.(e as CustomEvent<D>);
  target.addEventListener(name, listener, { once: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function contains(node: HTMLElement | null, target: EventTarget | null): boolean {
  return node !== null && target instanceof Node && node.contains(target);
}

/**
 * Übergang: Liegt über unserer obersten Ebene ein offenes Overlay aus einem `@radix-ui`-Paket
 * der App (Rückfrage, Select)? Solange gehören ihm Klick, Fokus und Escape. Später geöffnete
 * Portale stehen weiter hinten im `body`.
 */
function isBelowRadix(): boolean {
  const top = stack[stack.length - 1]?.node;
  if (!top || !document.querySelector('[data-radix-focus-guard]')) return false;
  return childElements(document.body).some(
    (el) =>
      (top.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      !el.hasAttribute(OVERLAY_ATTR) &&
      !stack.some((l) => contains(el, l.node) || contains(el, l.surface?.current ?? null)) &&
      (el.matches('[data-state=open]') || el.querySelector('[data-state=open]') !== null),
  );
}

function onKeyDown(event: KeyboardEvent): void {
  const top = stack[stack.length - 1];
  if (event.key !== 'Escape' || !top || isBelowRadix()) return;
  // Das Portal kann inzwischen weg sein: dann liegt der Fokus woanders und Escape gehört wieder uns.
  if (top.foreignFocus && top.foreignFocus === document.activeElement) return;
  top.escape(event);
}

/** Vor React: eine Meldung aus einem Ereignis, das nie bis zum Dokument kam, gilt nicht mehr. */
function forgetTree(): void {
  for (const layer of stack) {
    layer.pointerInTree = false;
    layer.focusInTree = false;
  }
}

function onPointerDown(event: PointerEvent): void {
  const from = isBelowRadix() ? stack.length : Math.max(topModalIndex(), 0);
  // Kopie: ein Handler darf Ebenen schließen, während wir durchlaufen.
  for (const layer of stack.slice()) {
    const inside = layer.pointerInTree || contains(layer.node, event.target);
    layer.pressed = null;
    if (inside || !layer.armed || stack.indexOf(layer) < from) continue;
    // Bei Touch immer bis zum Klick warten: der träfe sonst das, was unter der Ebene liegt.
    if (event.button === 0 && (layer.deferPointer || event.pointerType === 'touch')) layer.pressed = event;
    else layer.pointerOutside(event);
  }
}

function releasePress(layer: Layer): void {
  const event = layer.pressed;
  layer.pressed = null;
  if (event) layer.pointerOutside(event);
}

function onClick(event: MouseEvent): void {
  for (const layer of stack.slice()) {
    if (contains(layer.node, event.target)) layer.pressed = null;
    else releasePress(layer);
  }
}

/** Stoppt ein Vorfahre des Dialogs Klicks (`stopPropagation`), schließt die Fläche trotzdem. */
function onClickCapture(event: MouseEvent): void {
  for (const layer of stack) {
    if (layer.pressed && contains(layer.surface?.current ?? null, event.target)) setTimeout(() => releasePress(layer));
  }
}

/**
 * Übergang: Ist unter unserer Ebene ein Dialog aus dem Paket `@radix-ui` offen (Apps mit
 * eigenem Radix), holte dessen Fokusfalle den Fokus aus unserer Ebene zurück. Beide hören
 * am Dokument; am `<html>` ist React schon fertig, also endet das Ereignis hier.
 */
function hideFromRadix(event: FocusEvent, modal: Layer): void {
  if (!document.querySelector('[data-radix-focus-guard]')) return;
  if (contains(modal.node, event.target) || contains(modal.node, event.relatedTarget)) event.stopPropagation();
}

/** Zurück in die Ebene: vom Haltepunkt am Rand ans andere Ende, sonst an die letzte Stelle. */
function pullBack(modal: Layer, target: EventTarget | null): void {
  const edge = target ? guards.get(target) : undefined;
  const list = edge && modal.node ? tabbables(modal.node) : [];
  const last = modal.lastFocus?.isConnected ? modal.lastFocus : modal.node;
  focusElement((edge === 'start' ? list[list.length - 1] : list[0]) ?? last);
}

let pulling = false;

function onFocusIn(event: FocusEvent): void {
  if (isBelowRadix()) return;
  const target = event.target;
  const modal = topModal();
  const inOwnLayer = stack.some((l) => contains(l.node, target));
  let escaped = false;
  for (const layer of stack.slice()) {
    const inside = layer.focusInTree || contains(layer.node, target);
    layer.foreignFocus = inside && !inOwnLayer ? target : null;
    if (!inside) layer.focusOutside(event);
    if (layer !== modal) continue;
    escaped = !inside;
    if (inside && target instanceof HTMLElement && contains(layer.node, target)) layer.lastFocus = target;
  }
  if (!modal) return;
  if (!escaped) hideFromRadix(event, modal);
  else if (!pulling) {
    // Eine fremde Fokusfalle könnte sofort zurückholen: nur einmal versuchen, sonst Endlosschleife.
    pulling = true;
    pullBack(modal, target);
    pulling = false;
  }
}

function onFocusOut(event: FocusEvent): void {
  const modal = topModal();
  if (modal && !isBelowRadix()) hideFromRadix(event, modal);
}

/** Rad und Wischen auf der gesperrten Seite (iOS scrollt sie trotz `overflow: hidden`). */
function onScrollGesture(event: Event): void {
  const modal = topModal();
  if (!modal) return;
  const zoom = event instanceof WheelEvent ? event.ctrlKey : (event as TouchEvent).touches?.length > 1;
  const { target } = event;
  const locked = target === document.documentElement || target === document.body || contains(modal.surface?.current ?? null, target);
  if (locked && !zoom && event.cancelable) event.preventDefault();
}

const GESTURE = { passive: false, capture: true } as const;

function listen(): void {
  // Am Fenster in der Capture-Phase: vor den Handlern der App und vor denen von Radix.
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerdown', forgetTree, true);
  window.addEventListener('focusin', forgetTree, true);
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('click', onClickCapture, true);
  document.addEventListener('click', onClick);
  document.documentElement.addEventListener('focusin', onFocusIn);
  document.documentElement.addEventListener('focusout', onFocusOut);
  document.addEventListener('wheel', onScrollGesture, GESTURE);
  document.addEventListener('touchmove', onScrollGesture, GESTURE);
}

function unlisten(): void {
  window.removeEventListener('keydown', onKeyDown, true);
  window.removeEventListener('pointerdown', forgetTree, true);
  window.removeEventListener('focusin', forgetTree, true);
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('click', onClickCapture, true);
  document.removeEventListener('click', onClick);
  document.documentElement.removeEventListener('focusin', onFocusIn);
  document.documentElement.removeEventListener('focusout', onFocusOut);
  document.removeEventListener('wheel', onScrollGesture, GESTURE);
  document.removeEventListener('touchmove', onScrollGesture, GESTURE);
}

// ── Seite sperren ───────────────────────────────────────────────────────────────

/** Attribut oder Stil mit Zähler setzen; mehrere Ebenen dürfen dasselbe Element sperren. */
function createMark(read: (el: HTMLElement) => string | null, write: (el: HTMLElement, value: string | null) => void, value: string) {
  const held = new Map<HTMLElement, { count: number; before: string | null }>();
  return (elements: HTMLElement[]): (() => void) => {
    for (const el of elements) {
      const entry = held.get(el);
      if (entry) entry.count += 1;
      else {
        held.set(el, { count: 1, before: read(el) });
        write(el, value);
      }
    }
    return () => {
      for (const el of elements) {
        const entry = held.get(el);
        if (!entry || --entry.count > 0) continue;
        held.delete(el);
        write(el, entry.before);
      }
    };
  };
}

const markHidden = createMark(
  (el) => el.getAttribute('aria-hidden'),
  (el, v) => (v === null ? el.removeAttribute('aria-hidden') : el.setAttribute('aria-hidden', v)),
  'true',
);
const markInert = createMark(
  (el) => el.style.pointerEvents,
  (el, v) => {
    el.style.pointerEvents = v ?? '';
  },
  'none',
);

const childElements = (el: Element) => Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement);

/** Alles außer der Ebene (und Live-Meldungen) für Screenreader ausblenden. */
function hideOthers(node: HTMLElement): () => void {
  const above = stack.slice(stack.findIndex((l) => l.node === node) + 1).flatMap((l) => l.node ?? []);
  const keep = [node, ...above, ...Array.from(document.querySelectorAll(`[aria-live], [role="region"][${OVERLAY_ATTR}]`))];
  const hidden: HTMLElement[] = [];
  const walk = (parent: Element) => {
    for (const el of childElements(parent)) {
      if (el.tagName === 'SCRIPT' || keep.includes(el)) continue;
      if (keep.some((k) => el.contains(k))) walk(el);
      else hidden.push(el);
    }
  };
  walk(document.body);
  return markHidden(hidden);
}

/**
 * Zeiger außerhalb sperren. Bewusst an den vorhandenen Kindern des `body` statt am `body`
 * selbst: Was erst danach dazukommt (Menü im Dialog, Popover einer App), bleibt bedienbar.
 */
function blockOthers(layer: Layer, node: HTMLElement): () => void {
  const above = stack.slice(stack.indexOf(layer) + 1);
  const free = [layer, ...above].flatMap((l) => [l.node, l.surface?.current ?? null]);
  const others = childElements(document.body).filter(
    (el) => !el.hasAttribute(OVERLAY_ATTR) && (el.contains(node) ? el !== node : !free.some((f) => contains(el, f))),
  );
  const release = markInert(others);
  if (!above.some((l) => l.modal)) node.style.pointerEvents = 'auto';
  return release;
}

let scrollLocks = 0;
let bodyBefore: Record<'overflow' | 'marginRight' | 'overscrollBehavior', string> | null = null;

function lockScroll(): () => void {
  const { style } = document.body;
  if (scrollLocks++ === 0) {
    bodyBefore = { overflow: style.overflow, marginRight: style.marginRight, overscrollBehavior: style.overscrollBehavior };
    // Breite der verschwindenden Scrollleiste ausgleichen, sonst springt die Seite.
    const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    const margin = Number.parseFloat(getComputedStyle(document.body).marginRight) || 0;
    if (gap > 0) style.marginRight = `${margin + gap}px`;
    style.overflow = 'hidden';
    style.overscrollBehavior = 'contain';
  }
  return () => {
    if (--scrollLocks > 0 || !bodyBefore) return;
    Object.assign(style, bodyBefore);
    bodyBefore = null;
  };
}

// ── Fokus ───────────────────────────────────────────────────────────────────────

let restoring = false;

/** Läuft gerade eine Fokus-Rückgabe? Ein Tooltip am Auslöser soll dann nicht aufgehen. */
export const isRestoringFocus = (): boolean => restoring;

function focusElement(el: HTMLElement | null | undefined): void {
  el?.focus({ preventScroll: true });
}

function isVisible(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  if (getComputedStyle(el).visibility === 'hidden') return false;
  for (let e: HTMLElement | null = el; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false;
  return true;
}

/** Von einer Radiogruppe ist per Tab nur der gewählte Knopf erreichbar. */
function isSkippedRadio(el: HTMLElement, node: HTMLElement): boolean {
  if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || el.checked || !el.name) return false;
  return Array.from(node.querySelectorAll<HTMLInputElement>('input[type=radio]:checked')).some((r) => r.name === el.name && r.form === el.form);
}

/** Alles, was in `node` per Tab erreichbar ist, in Reihenfolge. */
export function tabbables(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>('*')).filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && !isSkippedRadio(el, node) && isVisible(el),
  );
}

/** Tab läuft im Kreis: am letzten Element zum ersten, mit Umschalt andersherum. */
function loopTab(event: React.KeyboardEvent, node: HTMLElement): void {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const active = document.activeElement as HTMLElement | null;
  if (!contains(node, active)) return;
  const list = tabbables(node);
  if (list.length === 0) {
    event.preventDefault();
    return;
  }
  const first = list[0];
  const last = list[list.length - 1];
  const atStart = active === first || active === node;
  if (event.shiftKey ? atStart : active === last) {
    event.preventDefault();
    focusElement(event.shiftKey ? last : first);
  }
}

/**
 * Unsichtbare Haltepunkte an beiden Enden der Seite und vor jeder Ebene. Ohne sie verlässt Tab am
 * Rand die Seite (Adressleiste), statt über `focusin` wieder in der Ebene zu landen. Safari
 * überspringt Knöpfe, dort ist das letzte erreichbare Feld oft nicht das letzte Element.
 */
const guards = new Map<EventTarget, 'start' | 'end'>();
let guardCount = 0;
let pageStart: HTMLElement | null = null;
let pageEnd: HTMLElement | null = null;

function createGuard(edge: 'start' | 'end'): HTMLElement {
  const el = document.createElement('span');
  el.tabIndex = 0;
  el.setAttribute('data-efa-focus-guard', '');
  el.style.cssText = 'position:fixed;outline:none;opacity:0;pointer-events:none';
  guards.set(el, edge);
  return el;
}

function removeGuard(el: HTMLElement | null): void {
  if (!el) return;
  el.remove();
  guards.delete(el);
}

function addFocusGuards(node: HTMLElement): () => void {
  if (guardCount++ === 0) {
    pageStart = createGuard('start');
    pageEnd = createGuard('end');
    document.body.prepend(pageStart);
  }
  // Jedes Mal wieder ans Ende: ein später geöffneter Dialog hängt sonst hinter dem Haltepunkt.
  if (pageEnd) document.body.append(pageEnd);
  // Rückwärts läge vor der Ebene sonst die darunter, und der Fokus spränge immer aufs selbe Feld zurück.
  const before = createGuard('start');
  childElements(document.body).find((el) => el.contains(node))?.before(before);
  return () => {
    removeGuard(before);
    if (--guardCount > 0) return;
    removeGuard(pageStart);
    removeGuard(pageEnd);
    pageStart = pageEnd = null;
  };
}

/** Fokus zurückgeben, sobald die Ebene aus dem DOM ist. Blendet Suspense sie nur aus, bleibt sie dort. */
function restoreFocus(layer: Layer, node: HTMLElement, trigger: HTMLElement | null, onCloseAutoFocus?: (event: Event) => void): void {
  if (node.isConnected) return;
  if (fire(node, 'efa.closeAutoFocus', onCloseAutoFocus)) return;
  const target = trigger?.isConnected ? trigger : layer.returnTo;
  const above = topModal();
  if (above && !contains(above.node, target)) {
    // Aus dem Menü ging ein Dialog auf: der gibt den Fokus später an unseren Auslöser zurück.
    if (!above.returnTo?.isConnected || contains(node, above.returnTo)) above.returnTo = target;
    return;
  }
  // Hat die App den Fokus inzwischen selbst gesetzt, bleibt er dort.
  const active = document.activeElement;
  if (active && active !== document.body && !contains(node, active)) return;
  restoring = true;
  if (target?.isConnected) focusElement(target);
  restoring = false;
}

// ── Hooks ───────────────────────────────────────────────────────────────────────

const LayerContext = React.createContext<Layer | null>(null);
export const LayerProvider = LayerContext.Provider;

export interface LayerOptions extends LayerHandlers {
  /** Solange offen; während der Schließ-Animation schon `false`. */
  active: boolean;
  modal?: boolean;
  deferPointer?: boolean;
  surface?: React.RefObject<HTMLElement | null>;
  onDismiss: () => void;
}

/** Reiht das Element in den Stapel ein. Die zurückgegebenen Props gehören an dasselbe Element. */
export function useLayer(ref: React.RefObject<HTMLElement | null>, options: LayerOptions) {
  const { active, modal = false } = options;
  const parent = React.useContext(LayerContext);
  const latest = useLatest(options);
  const [layer] = React.useState<Layer>(() => ({
    parent,
    node: null,
    modal,
    surface: options.surface,
    deferPointer: options.deferPointer ?? false,
    escape(event) {
      const o = latest.current;
      o.onEscapeKeyDown?.(event);
      if (event.defaultPrevented) return;
      event.preventDefault();
      o.onDismiss();
    },
    pointerOutside(originalEvent) {
      const o = latest.current;
      const notify = (e: PointerDownOutsideEvent) => {
        o.onPointerDownOutside?.(e);
        o.onInteractOutside?.(e);
      };
      if (!fire(originalEvent.target ?? document.body, 'efa.pointerDownOutside', notify, { originalEvent })) o.onDismiss();
    },
    focusOutside(originalEvent) {
      const o = latest.current;
      // Modal holt der Stapel den Fokus zurück; geschlossen wird dadurch nie.
      const notify = (e: FocusOutsideEvent) => {
        o.onFocusOutside?.(e);
        o.onInteractOutside?.(e);
        if (o.modal) e.preventDefault();
      };
      if (!fire(originalEvent.target ?? document.body, 'efa.focusOutside', notify, { originalEvent })) o.onDismiss();
    },
    armed: false,
    pressed: null,
    pointerInTree: false,
    focusInTree: false,
    foreignFocus: null,
    lastFocus: null,
    returnTo: null,
  }));

  useIsoLayoutEffect(() => {
    const node = ref.current;
    if (!active || !node) return;
    layer.node = node;
    layer.modal = modal;
    insert(layer);
    const release = modal ? blockOthers(layer, node) : undefined;
    const timer = setTimeout(() => {
      layer.armed = true;
    });
    return () => {
      clearTimeout(timer);
      layer.armed = false;
      layer.pressed = null;
      release?.();
      remove(layer);
    };
  }, [active, modal, layer, ref]);

  return {
    layer,
    props: {
      onPointerDownCapture: () => {
        layer.pointerInTree = true;
      },
      onFocusCapture: () => {
        layer.focusInTree = true;
      },
    },
  };
}

export interface FocusOptions extends FocusHandlers {
  /** Bekommt den Fokus beim Schließen; sonst das Element, das ihn vorher hatte. */
  trigger?: React.RefObject<HTMLElement | null>;
}

/** Fokus beim Öffnen setzen und beim Schließen zurückgeben; Tab bleibt in der Ebene. */
export function useLayerFocus(ref: React.RefObject<HTMLElement | null>, layer: Layer, options: FocusOptions) {
  const latest = useLatest(options);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Schon beim Rendern merken: ein Feld mit `autoFocus` hätte den Fokus im Effekt bereits.
  const [before] = React.useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));

  useIsoLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    // StrictMode hängt Effekte probeweise aus und wieder ein: dann keine Rückgabe.
    clearTimeout(timer.current);
    layer.returnTo ??= before;
    const top = topModal();
    const childIsOpen = top !== null && descendsFrom(top, layer);
    if (!childIsOpen && !contains(node, document.activeElement)) {
      const handled = fire(node, 'efa.openAutoFocus', (e) => latest.current.onOpenAutoFocus?.(e));
      if (!handled) {
        focusElement(tabbables(node).find((el) => el.tagName !== 'A'));
        if (!contains(node, document.activeElement)) focusElement(node);
      }
    }
    if (contains(node, document.activeElement)) layer.lastFocus = document.activeElement as HTMLElement;
    return () => {
      const { trigger } = latest.current;
      timer.current = setTimeout(() => restoreFocus(layer, node, trigger?.current ?? null, latest.current.onCloseAutoFocus));
    };
  }, [before, latest, layer, ref]);

  return (event: React.KeyboardEvent) => {
    if (ref.current) loopTab(event, ref.current);
  };
}

/** Solange eine modale Ebene im DOM ist: Rest der Seite ausblenden, Scrollen sperren, Haltepunkte setzen. */
export function useModalPage(ref: React.RefObject<HTMLElement | null>, enabled: boolean): void {
  useIsoLayoutEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;
    const undo = [addFocusGuards(node), hideOthers(node), lockScroll()];
    // Entfernt React das fokussierte Element, liegt der Fokus am `body`: zurück in die Ebene holen.
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver((changes) => {
      if (document.activeElement === document.body && topModal()?.node === node && changes.some((c) => c.removedNodes.length > 0)) focusElement(node);
    });
    observer?.observe(node, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      undo.forEach((fn) => fn());
    };
  }, [enabled, ref]);
}
