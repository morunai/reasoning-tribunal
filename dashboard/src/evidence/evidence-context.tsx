/** Anything on screen can open an object in the evidence panel: `const { open } = useEvidence(); open("F3")`. */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import type { Resolved } from "@/lib/resolver";

export interface EvidenceState {
  current: Resolved | null;
  /** Stays open above the current object, for comparison. Wide screens only. */
  pinned: Resolved | null;
  pin: (id: string | null) => void;
  /**
   * Shows an object. A reference without an arm (`F3`) is looked up in `arm`, by default the run the calling component
   * is scoped to. Returns false when it leads nowhere.
   */
  open: (ref: string, arm?: string | null) => boolean;
  /** Shows another object in the place of the current one, without a way back to it. For "next" and "previous". */
  replace: (id: string) => void;
  back: (() => void) | null;
  /** Closes the panel. The focus and the scroll position are again what they were when it was opened. */
  close: () => void;
}

interface Internal {
  stack: string[];
  pinnedId: string | null;
  pin: (id: string | null) => void;
  push: (id: string) => void;
  replace: (id: string) => void;
  back: () => void;
  close: () => void;
}

const Context = createContext<Internal | null>(null);

const visible = (element: HTMLElement | null | undefined): element is HTMLElement => Boolean(element?.isConnected && element.checkVisibility());

export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<string[]>([]);
  const [pinnedId, pin] = useState<string | null>(null);
  const opener = useRef<{ element: HTMLElement | null; scroll: number } | null>(null);
  const empty = stack.length === 0;
  const push = useCallback(
    (id: string) => {
      if (empty) opener.current = { element: document.activeElement as HTMLElement | null, scroll: window.scrollY };
      setStack((ids) => (ids.at(-1) === id ? ids : [...ids, id]));
    },
    [empty],
  );
  const replace = useCallback((id: string) => setStack((ids) => [...ids.slice(0, -1), id]), []);
  const back = useCallback(() => setStack((ids) => ids.slice(0, -1)), []);
  const close = useCallback(() => {
    setStack([]);
    const from = opener.current;
    opener.current = null;
    requestAnimationFrame(() => {
      // The opener may be gone, for example a row that is now filtered out, or on the page that is hidden now.
      if (!visible(from?.element)) return document.querySelector<HTMLElement>("main:not([hidden])")?.focus({ preventScroll: true });
      from.element.focus({ preventScroll: true });
      const { top, bottom } = from.element.getBoundingClientRect();
      // Beside the panel the page can be scrolled. Whoever has read on in sight of the opener stays there.
      if (bottom < 0 || top > window.innerHeight) window.scrollTo(0, from.scroll);
    });
  }, []);
  const value = useMemo(() => ({ stack, pinnedId, pin, push, replace, back, close }), [stack, pinnedId, push, replace, back, close]);
  return <Context value={value}>{children}</Context>;
}

export function useEvidence(): EvidenceState {
  const state = useContext(Context);
  if (!state) throw new Error("useEvidence needs an EvidenceProvider");
  const { resolver } = useBundle();
  const scope = useArmScope();
  const { stack, pinnedId, pin, push, replace, back, close } = state;
  const id = stack.at(-1);
  return {
    current: id === undefined ? null : resolver.resolveRef(id),
    pinned: pinnedId === null ? null : resolver.resolveRef(pinnedId),
    pin,
    open: (ref, arm = scope) => {
      const target = resolver.resolveRef(ref, arm);
      if (target) push(target.id);
      return target !== null;
    },
    replace,
    back: stack.length > 1 ? back : null,
    close,
  };
}
