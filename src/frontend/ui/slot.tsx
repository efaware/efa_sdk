import React from 'react';

/**
 * Grundwerkzeug der schwebenden Bausteine (Dialog, DropdownMenu, Tooltip):
 * `asChild` (`Slot`), zusammengesetzte Refs und Handler, gesteuerter Zustand.
 */

/** Auf dem Server gibt es nichts zu messen; `useLayoutEffect` würde dort nur warnen. */
export const useIsoLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

/** Immer die zuletzt übergebene Funktion, ohne dass Effekte neu laufen müssen. */
export function useLatest<T>(value: T): { readonly current: T } {
  const ref: { current: T } = React.useRef(value);
  useIsoLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Erst der Handler des Aufrufers, dann unserer, sofern er nicht `preventDefault()` gerufen hat. */
export function composeHandlers<E extends { defaultPrevented: boolean }>(
  theirs: ((event: E) => void) | undefined,
  ours: (event: E) => void,
): (event: E) => void {
  return (event) => {
    theirs?.(event);
    if (!event.defaultPrevented) ours(event);
  };
}

type AnyRef<T> = React.Ref<T> | undefined;

/** Mehrere Refs auf ein Element. Aufräum-Funktionen aus Ref-Callbacks (React 19) werden beachtet. */
export function useComposedRefs<T>(...refs: Array<AnyRef<T>>): (node: T | null) => void {
  return React.useMemo(() => {
    let cleanups: unknown[] = [];
    return (node: T | null) => {
      const previous = cleanups;
      cleanups = refs.map((ref, i) => {
        if (node === null && typeof previous[i] === 'function') return void (previous[i] as () => void)();
        if (typeof ref === 'function') return ref(node);
        if (ref) (ref as { current: T | null }).current = node;
        return undefined;
      });
    };
    // Die Refs selbst sind die Abhängigkeiten; ihre Zahl ist je Aufrufstelle fest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, refs);
}

type Props = Record<string, unknown>;

/** Bis React 18 hängt der Ref am Element, ab 19 steht er in den Props; der falsche Zugriff warnt. */
const REF_IN_PROPS = Number.parseInt(React.version, 10) >= 19;

function elementRef(element: React.ReactElement): AnyRef<unknown> {
  const holder = (REF_IN_PROPS ? element.props : element) as { ref?: React.Ref<unknown> };
  return holder.ref;
}

/** Props des Kindes gewinnen; Handler laufen beide (Kind zuerst), Klassen und Stile werden vereint. */
export function mergeProps(slot: Props, child: Props): Props {
  const merged: Props = { ...slot, ...child };
  for (const key of Object.keys(slot)) {
    const ours = slot[key];
    const theirs = child[key];
    if (/^on[A-Z]/.test(key) && typeof ours === 'function') {
      merged[key] =
        typeof theirs === 'function'
          ? (...args: unknown[]) => {
              theirs(...args);
              ours(...args);
            }
          : ours;
    } else if (key === 'className') {
      merged[key] = [ours, theirs].filter(Boolean).join(' ');
    } else if (key === 'style') {
      merged[key] = { ...(ours as object), ...(theirs as object) };
    } else if (key === 'aria-describedby') {
      merged[key] = [theirs, ours].filter(Boolean).join(' ') || undefined;
    }
  }
  return merged;
}

/**
 * `asChild`: legt Props, Handler und Ref auf das einzige Kind, statt ein eigenes Element zu rendern.
 * Ohne Kind (`{sichtbar && <Knopf/>}`) gibt es nichts zu zeigen, das ist kein Fehler.
 */
export const Slot = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement> & { children?: React.ReactNode }>(
  function Slot({ children, ...props }, ref) {
    const empty = children === undefined || children === null || typeof children === 'boolean' || children === '';
    const child = empty ? null : (React.Children.only(children) as React.ReactElement<Props>);
    const childRef = child ? elementRef(child) : undefined;
    const composed = useComposedRefs(ref, childRef as AnyRef<HTMLElement>);
    if (!child) return null;
    return React.cloneElement(child, { ...mergeProps(props as Props, child.props), ref: ref ? composed : childRef } as Props);
  },
);

/**
 * Zustand, den der Aufrufer steuern kann (`value`), sonst verwaltet ihn der Baustein.
 * `onChange` kommt nur bei einer echten Änderung.
 */
export function useControlled(
  value: boolean | undefined,
  initial: boolean,
  onChange?: (value: boolean) => void,
): [boolean, (next: boolean) => void] {
  const [inner, setInner] = React.useState(initial);
  const current = value ?? inner;
  const latest = useLatest({ current, controlled: value !== undefined, onChange });
  const set = React.useCallback(
    (next: boolean) => {
      const state = latest.current;
      if (next === state.current) return;
      if (!state.controlled) {
        // Zwei Aufrufe vor dem nächsten Rendern dürfen nur einmal melden.
        state.current = next;
        setInner(next);
      }
      state.onChange?.(next);
    },
    [latest],
  );
  return [current, set];
}

/** Gehört das Ende der Animation `ended` zur laufenden (`animationName` kann eine Liste sein)? */
export function endsAnimation(running: string, ended: string): boolean {
  return running.split(',').some((name) => name.trim() === ended);
}

/**
 * Hält ein Element beim Schließen so lange im DOM, wie seine Schließ-Animation läuft
 * (`data-[state=closed]:animate-out`). Ohne eigene Animation verschwindet es sofort.
 */
export function usePresence(present: boolean): { mounted: boolean; ref: (node: HTMLElement | null) => void } {
  const [leaving, setLeaving] = React.useState(false);
  const [wasPresent, setWasPresent] = React.useState(present);
  const node = React.useRef<HTMLElement | null>(null);
  const enterAnimation = React.useRef('none');
  if (wasPresent !== present) {
    setWasPresent(present);
    setLeaving(!present);
  }
  const ref = React.useCallback((el: HTMLElement | null) => {
    node.current = el;
  }, []);

  useIsoLayoutEffect(() => {
    const el = node.current;
    if (!el) return;
    if (present) {
      enterAnimation.current = getComputedStyle(el).animationName;
      return;
    }
    const { animationName, display } = getComputedStyle(el);
    if (!animationName || animationName === 'none' || animationName === enterAnimation.current || display === 'none') {
      setLeaving(false);
      return;
    }
    const done = (e: AnimationEvent) => {
      // Beim schnellen Schließen meldet sich auch noch die abgebrochene Öffnen-Animation.
      if (e.target === el && endsAnimation(animationName, e.animationName)) setLeaving(false);
    };
    el.addEventListener('animationend', done);
    el.addEventListener('animationcancel', done);
    return () => {
      el.removeEventListener('animationend', done);
      el.removeEventListener('animationcancel', done);
    };
  }, [present]);

  return { mounted: present || leaving, ref };
}
