import React from 'react';
import { createPortal } from 'react-dom';
import { useIsoLayoutEffect } from './slot.js';

/** Inhalt an den `body` hängen; auf dem Server und beim ersten Rendern (Hydration) nichts. */
export function BodyPortal({ children }: { children?: React.ReactNode }): React.ReactElement | null {
  const [ready, setReady] = React.useState(false);
  useIsoLayoutEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}
