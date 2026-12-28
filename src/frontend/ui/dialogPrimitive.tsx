/**
 * Dialog ohne Aussehen: Fokus, Tastatur, Sperre der Seite, `aria`-Verknüpfung.
 * `Dialog` und `SidePanel` sind die gestalteten Fassungen; Apps nehmen dies nur für
 * eigene Formen (`DialogPrimitive`). Alle Teile tragen `data-state="open|closed"`.
 */
import React from 'react';
import {
  LayerProvider,
  useLayer,
  useLayerFocus,
  useModalPage,
  type FocusHandlers,
  type InteractOutsideEvent,
  type LayerHandlers,
  type PointerDownOutsideEvent,
} from './layer.js';
import { BodyPortal } from './portal.js';
import { Slot, composeHandlers, useComposedRefs, useControlled, useIsoLayoutEffect, usePresence } from './slot.js';

interface DialogContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  modal: boolean;
  id: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  hasTitle: boolean;
  hasDescription: boolean;
  setHasTitle: (present: boolean) => void;
  setHasDescription: (present: boolean) => void;
}

const DialogContext = React.createContext<DialogContextValue | null>(null);

function useDialog(part: string): DialogContextValue {
  const context = React.useContext(DialogContext);
  if (!context) throw new Error(`DialogPrimitive.${part} braucht DialogPrimitive.Root darüber`);
  return context;
}

const stateOf = (open: boolean) => (open ? 'open' : 'closed');

type ButtonProps = React.ComponentPropsWithoutRef<'button'> & {
  /** Eigenschaften auf das Kind legen statt einen eigenen Knopf zu rendern. */
  asChild?: boolean;
};

export interface RootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** `false`: Seite dahinter bleibt bedienbar, kein Overlay. */
  modal?: boolean;
  children?: React.ReactNode;
}

export function Root({ open: controlled, defaultOpen = false, onOpenChange, modal = true, children }: RootProps) {
  const [open, setOpen] = useControlled(controlled, defaultOpen, onOpenChange);
  const [hasTitle, setHasTitle] = React.useState(false);
  const [hasDescription, setHasDescription] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  const value = React.useMemo(
    () => ({ open, setOpen, modal, id, triggerRef, surfaceRef, hasTitle, hasDescription, setHasTitle, setHasDescription }),
    [open, setOpen, modal, id, hasTitle, hasDescription],
  );
  return <DialogContext.Provider value={value}>{children}</DialogContext.Provider>;
}

export const Trigger = React.forwardRef<HTMLButtonElement, ButtonProps>(function Trigger({ asChild, onClick, ...props }, ref) {
  const { open, setOpen, id, triggerRef } = useDialog('Trigger');
  const Comp = (asChild ? Slot : 'button') as 'button';
  return (
    <Comp
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      data-state={stateOf(open)}
      {...props}
      ref={useComposedRefs(ref, triggerRef)}
      onClick={composeHandlers(onClick, () => setOpen(!open))}
    />
  );
});

export const Portal = BodyPortal;

export const Overlay = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(function Overlay(props, ref) {
  const { open, modal, surfaceRef } = useDialog('Overlay');
  const presence = usePresence(open);
  const refs = useComposedRefs(ref, surfaceRef, presence.ref);
  if (!modal || !presence.mounted) return null;
  return <div data-state={stateOf(open)} {...props} ref={refs} style={{ pointerEvents: 'auto', ...props.style }} />;
});

export interface ContentProps extends React.ComponentPropsWithoutRef<'div'>, LayerHandlers, FocusHandlers {}

export const Content = React.forwardRef<HTMLDivElement, ContentProps>(function Content(props, ref) {
  const { open } = useDialog('Content');
  const presence = usePresence(open);
  const refs = useComposedRefs(ref, presence.ref);
  return presence.mounted ? <OpenContent {...props} ref={refs} /> : null;
});

const OpenContent = React.forwardRef<HTMLDivElement, ContentProps>(function OpenContent(
  { onEscapeKeyDown, onPointerDownOutside, onFocusOutside, onInteractOutside, onOpenAutoFocus, onCloseAutoFocus, onKeyDown, onPointerDownCapture, onFocusCapture, ...props },
  ref,
) {
  const { open, setOpen, modal, id, triggerRef, surfaceRef, hasTitle, hasDescription } = useDialog('Content');
  const contentRef = React.useRef<HTMLDivElement>(null);
  const refs = useComposedRefs(ref, contentRef);
  const { layer, props: tree } = useLayer(contentRef, {
    active: open,
    modal,
    deferPointer: true,
    surface: surfaceRef,
    onDismiss: () => setOpen(false),
    onEscapeKeyDown,
    onPointerDownOutside: (event: PointerDownOutsideEvent) => {
      onPointerDownOutside?.(event);
      const { button, ctrlKey } = event.detail.originalEvent;
      // Rechtsklick (auch Strg-Klick am Mac) öffnet nur das Kontextmenü.
      if (modal && (button === 2 || (button === 0 && ctrlKey))) event.preventDefault();
    },
    onFocusOutside,
    onInteractOutside: (event: InteractOutsideEvent) => {
      onInteractOutside?.(event);
      // Der Auslöser schließt selbst; sonst ginge das Panel zu und sofort wieder auf.
      if (!modal && triggerRef.current?.contains(event.target as Node)) event.preventDefault();
    },
  });
  const onTab = useLayerFocus(contentRef, layer, { trigger: triggerRef, onOpenAutoFocus, onCloseAutoFocus });
  useModalPage(contentRef, modal);

  return (
    <LayerProvider value={layer}>
      <div
        role="dialog"
        id={id}
        aria-labelledby={hasTitle ? `${id}-title` : undefined}
        aria-describedby={hasDescription ? `${id}-description` : undefined}
        data-state={stateOf(open)}
        tabIndex={-1}
        {...props}
        ref={refs}
        onKeyDown={composeHandlers(onKeyDown, onTab)}
        onPointerDownCapture={composeHandlers(onPointerDownCapture, tree.onPointerDownCapture)}
        onFocusCapture={composeHandlers(onFocusCapture, tree.onFocusCapture)}
      />
    </LayerProvider>
  );
});

export const Title = React.forwardRef<HTMLHeadingElement, React.ComponentPropsWithoutRef<'h2'>>(function Title(props, ref) {
  const { id, setHasTitle } = useDialog('Title');
  useIsoLayoutEffect(() => {
    setHasTitle(true);
    return () => setHasTitle(false);
  }, [setHasTitle]);
  return <h2 id={`${id}-title`} {...props} ref={ref} />;
});

export const Description = React.forwardRef<HTMLParagraphElement, React.ComponentPropsWithoutRef<'p'>>(function Description(props, ref) {
  const { id, setHasDescription } = useDialog('Description');
  useIsoLayoutEffect(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);
  return <p id={`${id}-description`} {...props} ref={ref} />;
});

export const Close = React.forwardRef<HTMLButtonElement, ButtonProps>(function Close({ asChild, onClick, ...props }, ref) {
  const { setOpen } = useDialog('Close');
  const Comp = (asChild ? Slot : 'button') as 'button';
  return <Comp type="button" {...props} ref={ref} onClick={composeHandlers(onClick, () => setOpen(false))} />;
});
