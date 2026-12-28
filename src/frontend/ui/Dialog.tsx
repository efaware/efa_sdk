import React from 'react';
import * as DialogPrimitive from './dialogPrimitive.js';
import { X } from 'lucide-react';
import { guardDialogEscape, guardDialogOutside } from './overlay.js';

interface DialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  /** Bereich unter dem Titel, der beim Scrollen stehen bleibt: `Tabs`, Statuszeile (ab 2.5.0). */
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  /**
   * Fest stehender Bereich zwischen Header und scrollendem Body — gedacht für
   * Fehler-/Validierungsbanner. Muss sichtbar bleiben, egal wie weit der Body
   * gescrollt ist (Design-System: „Sichtbar am Ort der Aktion"). Ein Banner in
   * `children` würde beim Scrollen wegrutschen.
   */
  banner?: React.ReactNode;
  footer?: React.ReactNode;
  /** Maximale Breite. Ohne Angabe 768 px (`3xl`); kurze Bestätigungen mit `sm`. */
  size?: DialogSize;
  /** `fill`: feste Höhe, damit der Dialog beim Wechsel von Reitern nicht springt (ab 2.5.0). */
  height?: 'auto' | 'fill';
  /**
   * `data-*`-Attribute am Dialog-Inhalt. Die SDK-Dialoge setzen hier ihre
   * Test-Markierungen (`data-efa-dialog`, `data-efa-mode`), an denen der Klicktest
   * von efa studio sie erkennt.
   */
  dataAttributes?: Record<`data-${string}`, string | undefined>;
  /** Fokus beim Öffnen: erstes Feld sonst Dialog (Vorgabe), `primary`/`cancel` (Fußzeile), `close` (X). */
  initialFocus?: DialogInitialFocus;
}

export type DialogInitialFocus = 'first-field' | 'primary' | 'cancel' | 'close';

/** Minimal, damit die Auswahl ohne DOM testbar ist. */
interface Queryable {
  querySelectorAll(selector: string): ArrayLike<unknown>;
}

const FIELD_SELECTOR = 'input:not([type=hidden]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';
const BUTTON_SELECTOR = 'button:not([disabled])';

/** Sichtbar und damit fokussierbar (keine `display:none`-Dateifelder, keine zugeklappten Bereiche). */
function isVisible(el: unknown): boolean {
  const e = el as { getClientRects?: () => ArrayLike<unknown> };
  return typeof e.getClientRects !== 'function' || e.getClientRects().length > 0;
}

/** Fokus auf den Dialog selbst (ohne Ring): weder Feld noch X, Enter löst nichts aus. */
export const FOCUS_CONTENT = 'content' as const;

/**
 * Ziel des Fokus beim Öffnen: ein Element, `FOCUS_CONTENT` oder `null` (Vorgabe: das X).
 * `first-field` nimmt das erste sichtbare Feld, sonst den Dialog selbst — nie einen
 * Knopf, denn der letzte ist oft „Löschen“. `primary`/`cancel`: letzter/erster
 * Knopf der Fußzeile.
 */
export function pickInitialFocus(
  mode: DialogInitialFocus,
  body: Queryable | null,
  footer: Queryable | null,
  visible: (el: unknown) => boolean = isVisible,
): unknown {
  if (mode === 'close') return null;
  if (mode === 'first-field') {
    const fields = Array.from(body?.querySelectorAll(FIELD_SELECTOR) ?? []);
    return fields.find(visible) ?? FOCUS_CONTENT;
  }
  const buttons = Array.from(footer?.querySelectorAll(BUTTON_SELECTOR) ?? []).filter(visible);
  if (buttons.length === 0) return FOCUS_CONTENT;
  return mode === 'cancel' ? buttons[0] : buttons[buttons.length - 1];
}

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl';

/**
 * Vorgabe 768 px (efa #364). Bis 1.23 war es `md` (448 px): zu schmal für fast
 * jedes Formular, die Apps mussten fast überall selbst `size` setzen.
 */
export const DEFAULT_DIALOG_SIZE: DialogSize = '3xl';

const SIZE_CLASS: Record<DialogSize, string> = {
  sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg',
  xl: 'max-w-xl', '2xl': 'max-w-2xl', '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl', '5xl': 'max-w-5xl', '6xl': 'max-w-6xl',
};

/**
 * Breiten-Klassen des Dialogs. Auf schmalen Bildschirmen volle Breite minus
 * 1 rem Rand je Seite, damit der Dialog nicht an den Fensterrand stößt.
 */
export function dialogWidthClass(size: DialogSize = DEFAULT_DIALOG_SIZE): string {
  return `w-[calc(100%-2rem)] ${SIZE_CLASS[size]}`;
}

/** Kurze Dialoge (Bestätigungen) bleiben auf dem Handy eine Karte; alles darüber wird zum Vollbild. */
const CARD_ON_PHONE: ReadonlySet<DialogSize> = new Set(['sm', 'md']);

/**
 * Formular-Dialoge auf dem Handy (unter `sm`) als Vollbild: kein Rand, volle Höhe der sichtbaren Fläche
 * (`dvh`, ohne die Safari-Leisten), Fußzeile unten mit Abstand zur Home-Leiste. Ab `sm` und für `sm`/`md`
 * bleibt der zentrierte Dialog. Leer = keine Änderung. Nur `max-sm:` und `h-dvh`, die es in Tailwind 3.4 und 4 gibt.
 */
export function dialogPhoneClasses(size: DialogSize = DEFAULT_DIALOG_SIZE): { content: string; body: string; header: string; footer: string } {
  if (CARD_ON_PHONE.has(size)) return { content: '', body: '', header: '', footer: '' };
  return {
    content: 'max-sm:left-0 max-sm:top-0 max-sm:translate-x-0 max-sm:translate-y-0 max-sm:w-full max-sm:max-w-none max-sm:h-dvh max-sm:max-h-none max-sm:rounded-none max-sm:border-0',
    // Mit fester Höhe darf der Body wachsen: die Fußzeile steht dann unten statt mitten im Bild.
    body: 'max-sm:flex-1',
    header: 'max-sm:pt-[max(1.25rem,env(safe-area-inset-top))]',
    footer: 'max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]',
  };
}

export function Dialog({ open, onOpenChange, trigger, title, description, headerExtra, children, banner, footer, size = DEFAULT_DIALOG_SIZE, height = 'auto', dataAttributes, initialFocus = 'first-field' }: DialogProps) {
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const footerRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const phone = dialogPhoneClasses(size);
  const onOpenAutoFocus = (e: Event) => {
    const target = pickInitialFocus(initialFocus, bodyRef.current, footerRef.current);
    if (target === null) return;
    e.preventDefault();
    (target === FOCUS_CONTENT ? contentRef.current : (target as HTMLElement))?.focus();
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}

      <DialogPrimitive.Portal>
        {/* Overlay — dieselbe Ebene wie der Inhalt: bei einer Rückfrage über einem offenen
            Dialog entscheidet die Reihenfolge im DOM, der untere Dialog wird mit abgedunkelt. */}
        <DialogPrimitive.Overlay className="fixed inset-0 bg-black/40 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />

        {/*
          Content — höhenbegrenzt und intern scrollend.

          Der Dialog ist vertikal zentriert (`-translate-y-1/2`). Ohne Deckel
          wächst er bei langem Inhalt (lange Formulare, aufklappende Listen,
          viel Text) über den Viewport hinaus: oben rutscht der Titel weg,
          unten der Footer — und damit der Speichern-Button aus dem Fenster.
          Deshalb `max-h-[90dvh]` (sichtbare Höhe, auf dem Handy ohne die Browser-Leisten) + Spalten-Flex; gescrollt wird ausschließlich
          im Body, Header und Footer bleiben stehen.

          Absichtlich KEIN `flex-1` am Body: in einem höhen-auto Flex-Container
          hätte er mit `flex-basis: 0%` die hypothetische Höhe 0 und der Dialog
          würde auf Header+Footer zusammenfallen. Der Body bleibt inhalts-hoch
          und schrumpft erst am Deckel (`min-h-0` macht das Schrumpfen unter die
          Inhaltshöhe überhaupt möglich). Mit `height="fill"` ist die Höhe fest,
          dort darf er wachsen.

          `overflow-clip`: Scrollleiste und getönte Fußzeilen ragen nicht über die
          runden Ecken. Nicht `overflow-hidden`: das macht den Dialog zum Scroll-Container,
          und der Fokus auf ein `sr-only`-Feld weiter unten schiebt Titel und X hinaus. Menüs und Listen des Kits hängen im Portal oder im Top-Layer.
        */}
        <DialogPrimitive.Content
          {...dataAttributes}
          ref={contentRef}
          onOpenAutoFocus={onOpenAutoFocus}
          onEscapeKeyDown={guardDialogEscape}
          onInteractOutside={guardDialogOutside}
          className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 ${dialogWidthClass(size)} flex flex-col max-h-[90dvh] ${height === 'fill' ? 'h-[min(90dvh,52rem)]' : ''} overflow-clip rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 ${phone.content}`}
        >
          {/* Header */}
          <div className="shrink-0 border-b border-[var(--color-border)]">
            <div className={`flex items-start justify-between p-5 ${headerExtra ? 'pb-3' : ''} ${phone.header}`}>
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-base font-semibold text-[var(--color-text-primary)]">
                  {title}
                </DialogPrimitive.Title>
                {description && (
                  <DialogPrimitive.Description className="text-sm text-[var(--color-text-muted)] mt-0.5">
                    {description}
                  </DialogPrimitive.Description>
                )}
              </div>
              <DialogPrimitive.Close aria-label="Schließen" className="ml-4 p-1 rounded-full text-[var(--color-text-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text-primary)] transition-colors">
                <X className="w-4 h-4" />
              </DialogPrimitive.Close>
            </div>
            {/* `-mb-px`: die Linie einer Reiterleiste fällt mit der des Kopfs zusammen. */}
            {headerExtra && (
              <div className="px-5 -mb-px" style={{ '--efa-tabs-fade': 'var(--color-surface)' } as React.CSSProperties}>{headerExtra}</div>
            )}
          </div>

          {/* Banner (z. B. Fehler) — bleibt beim Scrollen stehen */}
          {banner && <div className="shrink-0 px-5 pt-5">{banner}</div>}

          {/* Body — der einzige scrollende Bereich */}
          <div ref={bodyRef} className={`min-h-0 overflow-y-auto p-5 ${height === 'fill' ? 'flex-1' : ''} ${phone.body}`}>{children}</div>

          {/* Footer */}
          {footer && (
            <div ref={footerRef} className={`shrink-0 flex flex-wrap items-center justify-end gap-2 px-5 pb-5 ${phone.footer}`}>
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// Re-export Close for use in footer buttons
export const DialogClose = DialogPrimitive.Close;
