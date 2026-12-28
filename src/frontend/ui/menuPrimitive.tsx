/**
 * Menü ohne Aussehen: Öffnen, Position, Pfeiltasten, Buchstabensuche, Auswahl.
 * Die gestaltete Fassung ist `DropdownMenu`.
 */
import React from 'react';
import { useAnchored, type PlacementOptions } from './anchor.js';
import { LayerProvider, useLayer, useLayerFocus, useModalPage, type FocusHandlers, type LayerHandlers } from './layer.js';
import { BodyPortal } from './portal.js';
import { Slot, composeHandlers, useComposedRefs, useControlled, useIsoLayoutEffect, usePresence } from './slot.js';

interface MenuContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  modal: boolean;
  id: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  /** Letzte Eingabe kam von der Tastatur: dann ist der erste Eintrag gleich ausgewählt. */
  byKeyboard: { current: boolean };
  /** Laufende Buchstabensuche; solange sie läuft, wählt die Leertaste nichts aus. */
  search: { current: { text: string; until: number } };
}

const MenuContext = React.createContext<MenuContextValue | null>(null);

function useMenu(part: string): MenuContextValue {
  const context = React.useContext(MenuContext);
  if (!context) throw new Error(`DropdownMenu.${part} braucht DropdownMenu.Root darüber`);
  return context;
}

const ITEM_ATTR = 'data-efa-menu-item';
const SEARCH_MS = 1000;

/** Nächster Eintrag der Buchstabensuche; „aaa“ blättert durch alle mit A. */
export function nextByText(labels: readonly string[], search: string, current: number): number {
  const repeated = search.length > 1 && [...search].every((c) => c === search[0]);
  const needle = (repeated ? search[0] : search).toLocaleLowerCase();
  // Beim ersten Buchstaben den aktuellen Eintrag überspringen, beim Weitertippen nicht.
  const start = needle.length === 1 ? current + 1 : Math.max(current, 0);
  for (let i = 0; i < labels.length; i += 1) {
    const index = (start + i) % labels.length;
    if (labels[index].trim().toLocaleLowerCase().startsWith(needle)) return index;
  }
  return -1;
}

/** Ziel von Pfeilen, Pos1/Ende und Bild auf/ab; an den Enden bleibt die Auswahl stehen. `-1`: keine Taste von uns. */
export function nextByKey(key: string, current: number, count: number): number {
  if (count === 0) return -1;
  if (key === 'Home' || key === 'PageUp') return 0;
  if (key === 'End' || key === 'PageDown') return count - 1;
  if (key === 'ArrowDown') return Math.min(current + 1, count - 1);
  if (key === 'ArrowUp') return current === -1 ? count - 1 : Math.max(current - 1, 0);
  return -1;
}

/**
 * Merkt sich, ob die letzte Eingabe von der Tastatur kam. Auf den Zeiger hört es nur nach einer
 * Taste: jede Tabellenzeile kann ein Menü haben, und `pointermove` kommt ständig.
 */
export function trackKeyboard(byKeyboard: { current: boolean }, target: EventTarget): () => void {
  const onPointer = () => {
    byKeyboard.current = false;
    target.removeEventListener('pointerdown', onPointer, true);
    target.removeEventListener('pointermove', onPointer, true);
  };
  const onKey = () => {
    byKeyboard.current = true;
    target.addEventListener('pointerdown', onPointer, true);
    target.addEventListener('pointermove', onPointer, true);
  };
  target.addEventListener('keydown', onKey, true);
  return () => {
    target.removeEventListener('keydown', onKey, true);
    target.removeEventListener('pointerdown', onPointer, true);
    target.removeEventListener('pointermove', onPointer, true);
  };
}

export interface RootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** `false`: Seite dahinter bleibt bedienbar. */
  modal?: boolean;
  children?: React.ReactNode;
}

export function Root({ open: controlled, defaultOpen = false, onOpenChange, modal = true, children }: RootProps) {
  const [open, setOpen] = useControlled(controlled, defaultOpen, onOpenChange);
  const id = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const byKeyboard = React.useRef(false);
  const search = React.useRef({ text: '', until: 0 });

  React.useEffect(() => trackKeyboard(byKeyboard, document), []);

  const value = React.useMemo(
    () => ({ open, setOpen, modal, id, triggerRef, contentRef, byKeyboard, search }),
    [open, setOpen, modal, id],
  );
  return <MenuContext.Provider value={value}>{children}</MenuContext.Provider>;
}

export type TriggerProps = React.ComponentPropsWithoutRef<'button'> & {
  /** Eigenschaften auf das Kind legen statt einen eigenen Knopf zu rendern. */
  asChild?: boolean;
};

export const Trigger = React.forwardRef<HTMLButtonElement, TriggerProps>(function Trigger(
  { asChild, disabled = false, onPointerDown, onKeyDown, ...props },
  ref,
) {
  const { open, setOpen, id, triggerRef } = useMenu('Trigger');
  const Comp = (asChild ? Slot : 'button') as 'button';
  return (
    <Comp
      type="button"
      id={`${id}-trigger`}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      data-state={open ? 'open' : 'closed'}
      data-disabled={disabled ? '' : undefined}
      disabled={disabled}
      {...props}
      ref={useComposedRefs(ref, triggerRef)}
      onPointerDown={composeHandlers(onPointerDown, (event) => {
        // Nur Hauptknopf; Strg-Klick ist am Mac ein Rechtsklick.
        if (disabled || event.button !== 0 || event.ctrlKey) return;
        setOpen(!open);
        // Sonst holte sich der Knopf den Fokus zurück, den das Menü gerade bekommt.
        if (!open) event.preventDefault();
      })}
      onKeyDown={composeHandlers(onKeyDown, (event) => {
        if (disabled || !['Enter', ' ', 'ArrowDown'].includes(event.key)) return;
        setOpen(event.key === 'ArrowDown' ? true : !open);
        // Kein Klick durch Enter/Leertaste, kein Scrollen durch den Pfeil.
        event.preventDefault();
      })}
    />
  );
});

export const Portal = BodyPortal;

export interface ContentProps extends React.ComponentPropsWithoutRef<'div'>, LayerHandlers, Pick<FocusHandlers, 'onCloseAutoFocus'>, PlacementOptions {}

export const Content = React.forwardRef<HTMLDivElement, ContentProps>(function Content(props, ref) {
  const { open } = useMenu('Content');
  const presence = usePresence(open);
  const refs = useComposedRefs(ref, presence.ref);
  return presence.mounted ? <OpenContent {...props} ref={refs} /> : null;
});

function enabledItems(content: HTMLElement): HTMLElement[] {
  return Array.from(content.querySelectorAll<HTMLElement>(`[${ITEM_ATTR}]:not([data-disabled])`));
}

const isTextField = (el: EventTarget) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

const OpenContent = React.forwardRef<HTMLDivElement, ContentProps>(function OpenContent(
  {
    side = 'bottom', sideOffset, align = 'center', alignOffset, avoidCollisions, collisionPadding,
    onEscapeKeyDown, onPointerDownOutside, onFocusOutside, onInteractOutside, onCloseAutoFocus,
    onKeyDown, onPointerDownCapture, onFocusCapture, ...props
  },
  ref,
) {
  const { open, setOpen, modal, id, triggerRef, contentRef, byKeyboard, search } = useMenu('Content');
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const refs = useComposedRefs(ref, contentRef);
  // Vor dem Fokus ausrichten, sonst scrollte der Browser zum noch unplatzierten Menü.
  useAnchored(triggerRef, wrapperRef, contentRef, {
    side, sideOffset, align, alignOffset, avoidCollisions, collisionPadding,
    onPlaced: (placement, anchor, wrapper) => {
      // Die Namen stammen aus Radix; Apps nutzen sie in Klassen wie `max-h-[var(--radix-…-available-height)]`.
      const vars = {
        'content-available-width': placement.availableWidth,
        'content-available-height': placement.availableHeight,
        'trigger-width': anchor.width,
        'trigger-height': anchor.height,
      };
      for (const [name, value] of Object.entries(vars)) wrapper.style.setProperty(`--radix-dropdown-menu-${name}`, `${value}px`);
    },
  });
  const { layer, props: tree } = useLayer(contentRef, {
    active: open,
    modal,
    onDismiss: () => setOpen(false),
    onEscapeKeyDown,
    onPointerDownOutside,
    onFocusOutside,
    onInteractOutside: (event) => {
      onInteractOutside?.(event);
      // Nur nicht-modal erreichbar: der Auslöser schließt selbst.
      if (triggerRef.current?.contains(event.target as Node)) event.preventDefault();
    },
  });
  useLayerFocus(contentRef, layer, {
    trigger: triggerRef,
    onCloseAutoFocus,
    onOpenAutoFocus: (event) => {
      event.preventDefault();
      const content = contentRef.current;
      if (!content) return;
      ((byKeyboard.current ? enabledItems(content)[0] : undefined) ?? content).focus({ preventScroll: true });
    },
  });
  useModalPage(contentRef, modal);

  // Klick in ein iframe oder Wechsel des Fensters: davon sieht diese Seite kein Zeiger-Ereignis.
  React.useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('blur', close);
    return () => window.removeEventListener('blur', close);
  }, [setOpen]);

  useIsoLayoutEffect(() => {
    search.current = { text: '', until: 0 };
  }, [search]);

  const handleKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const content = event.currentTarget;
    const target = event.target as HTMLElement;
    // Ereignisse aus einem Portal darüber (Dialog aus dem Menü) gehören nicht uns.
    if (!content.contains(target)) return;
    if (event.key === 'Tab') event.preventDefault();
    if (isTextField(target) || event.ctrlKey || event.altKey || event.metaKey) return;
    const items = enabledItems(content);
    const current = items.indexOf(target);
    if (event.key.length === 1) {
      const now = Date.now();
      const text = now < search.current.until ? search.current.text : '';
      if (event.key === ' ' && !text) return;
      search.current = { text: text + event.key, until: now + SEARCH_MS };
      event.preventDefault();
      items[nextByText(items.map((i) => i.textContent ?? ''), search.current.text, current)]?.focus();
      return;
    }
    // In Knöpfen und Feldern, die kein Eintrag sind, behalten die Pfeile ihre Bedeutung.
    if (target !== content && current === -1) return;
    const next = nextByKey(event.key, current, items.length);
    if (next === -1) return;
    event.preventDefault();
    items[next].focus();
  };

  return (
    <LayerProvider value={layer}>
      <div ref={wrapperRef} style={{ position: 'fixed', left: 0, top: 0, minWidth: 'max-content' }}>
        <div
          role="menu"
          id={id}
          aria-orientation="vertical"
          aria-labelledby={triggerRef.current?.id || `${id}-trigger`}
          data-state={open ? 'open' : 'closed'}
          tabIndex={-1}
          {...props}
          ref={refs}
          style={{ outline: 'none', ...props.style }}
          onKeyDown={composeHandlers(onKeyDown, handleKey)}
          onPointerDownCapture={composeHandlers(onPointerDownCapture, tree.onPointerDownCapture)}
          onFocusCapture={composeHandlers(onFocusCapture, tree.onFocusCapture)}
        />
      </div>
    </LayerProvider>
  );
});

export interface ItemProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'onSelect'> {
  /** Nicht wählbar und von den Pfeiltasten übersprungen. */
  disabled?: boolean;
  /** Auswahl per Klick, Enter oder Leertaste. `event.preventDefault()` lässt das Menü offen. */
  onSelect?: (event: Event) => void;
  asChild?: boolean;
}

export const Item = React.forwardRef<HTMLDivElement, ItemProps>(function Item(
  { asChild, disabled = false, onSelect, onClick, onKeyDown, onPointerDown, onPointerUp, onPointerMove, onPointerLeave, onFocus, onBlur, ...props },
  ref,
) {
  const { setOpen, contentRef, search } = useMenu('Item');
  const [highlighted, setHighlighted] = React.useState(false);
  const pressed = React.useRef(false);
  const Comp = (asChild ? Slot : 'div') as 'div';
  const leave = () => contentRef.current?.focus({ preventScroll: true });
  return (
    <Comp
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
      data-highlighted={highlighted ? '' : undefined}
      {...{ [ITEM_ATTR]: '' }}
      {...props}
      ref={ref}
      onClick={composeHandlers(onClick, (event) => {
        if (disabled) return;
        const select = new CustomEvent('efa.select', { bubbles: true, cancelable: true });
        const listener = (e: Event) => onSelect?.(e);
        event.currentTarget.addEventListener('efa.select', listener, { once: true });
        event.currentTarget.dispatchEvent(select);
        if (!select.defaultPrevented) setOpen(false);
      })}
      onKeyDown={composeHandlers(onKeyDown, (event) => {
        if (disabled || event.target !== event.currentTarget) return;
        const searching = Date.now() < search.current.until;
        if (event.key !== 'Enter' && (event.key !== ' ' || searching)) return;
        event.preventDefault();
        event.currentTarget.click();
      })}
      onPointerDown={composeHandlers(onPointerDown, () => {
        pressed.current = true;
      })}
      onPointerUp={composeHandlers(onPointerUp, (event) => {
        // Am Auslöser gedrückt, hier losgelassen: gilt als Auswahl.
        if (!pressed.current) event.currentTarget.click();
        pressed.current = false;
      })}
      onPointerMove={composeHandlers(onPointerMove, (event) => {
        if (event.pointerType !== 'mouse') return;
        if (disabled) leave();
        else if (document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true });
      })}
      onPointerLeave={composeHandlers(onPointerLeave, (event) => {
        if (event.pointerType === 'mouse') leave();
      })}
      onFocus={composeHandlers(onFocus, () => setHighlighted(true))}
      onBlur={composeHandlers(onBlur, () => setHighlighted(false))}
    />
  );
});

export const Separator = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(function Separator(props, ref) {
  return <div role="separator" aria-orientation="horizontal" {...props} ref={ref} />;
});

export const Label = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(function Label(props, ref) {
  return <div {...props} ref={ref} />;
});
