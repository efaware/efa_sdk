/**
 * Menü an einem Knopf: Tastatur, Fokus und Lage am Fensterrand sind eingebaut.
 *
 * Usage:
 *   <DropdownMenu.Root>
 *     <DropdownMenu.Trigger asChild><button>…</button></DropdownMenu.Trigger>
 *     <DropdownMenu.Content>
 *       <DropdownMenu.Item onSelect={() => …}>Bearbeiten</DropdownMenu.Item>
 *       <DropdownMenu.Separator />
 *       <DropdownMenu.Item variant="danger" onSelect={() => …}>Löschen</DropdownMenu.Item>
 *     </DropdownMenu.Content>
 *   </DropdownMenu.Root>
 */
import React from 'react';
import * as Primitive from './menuPrimitive.js';

export const Root = Primitive.Root;
export const Trigger = Primitive.Trigger;
export const Portal = Primitive.Portal;
/** Eintrag ohne Aussehen, für eigene Formen im Menü (Raster aus Symbolen); mit `asChild` am eigenen Element. */
export const PlainItem = Primitive.Item;

/**
 * Lage: `side`, `sideOffset`, `align`, `collisionPadding`. `onCloseAutoFocus` mit
 * `event.preventDefault()`, wenn der Fokus nach der Auswahl nicht zum Knopf zurück soll.
 */
export const Content = React.forwardRef<HTMLDivElement, Primitive.ContentProps>(({ className = '', sideOffset = 4, ...props }, ref) => (
  <Primitive.Portal>
    <Primitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={`z-50 min-w-[160px] max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 ${className}`}
      {...props}
    />
  </Primitive.Portal>
));
Content.displayName = 'DropdownMenu.Content';

interface ItemProps extends Primitive.ItemProps {
  variant?: 'default' | 'danger';
}

export const Item = React.forwardRef<HTMLDivElement, ItemProps>(
  ({ className = '', variant = 'default', ...props }, ref) => (
    <Primitive.Item
      ref={ref}
      className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-sm cursor-pointer outline-none select-none transition-colors data-[disabled]:opacity-50 data-[disabled]:pointer-events-none ${
        variant === 'danger'
          ? 'signal-text-danger data-[highlighted]:bg-[var(--color-surface-raised)]'
          : 'text-[var(--color-text-primary)] data-[highlighted]:bg-[var(--color-surface-raised)]'
      } ${className}`}
      {...props}
    />
  ),
);
Item.displayName = 'DropdownMenu.Item';

export const Separator = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(({ className = '', ...props }, ref) => (
  <Primitive.Separator
    ref={ref}
    className={`my-1 h-px bg-[var(--color-border)] ${className}`}
    {...props}
  />
));
Separator.displayName = 'DropdownMenu.Separator';

export const Label = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(({ className = '', ...props }, ref) => (
  <Primitive.Label
    ref={ref}
    className={`px-3 py-1 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide ${className}`}
    {...props}
  />
));
Label.displayName = 'DropdownMenu.Label';
