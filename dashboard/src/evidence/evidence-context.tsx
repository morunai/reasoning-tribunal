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
   * is scoped to. Returns false when it leads nowhere. `trail`: the ids of everything that stands behind the same sentence,
   * which the panel then goes through one after the other.
   */
  open: (ref: string, arm?: string | null, trail?: readonly string[]) => boolean;
  /** Empty for an object that stands alone. */
  trail: readonly string[];
  /** Shows another object in the place of the current one, without a way back to it. For "next" and "previous". */
  replace: (id: string) => void;
  back: (() => void) | null;
  /** Runs what changes the width of the page, and keeps what the reader looks at where it is in the window. */
  settle: (change: () => void) => void;
  /** Closes the panel. The focus and the scroll position are again what they were when it was opened. */
  close: () => void;
}

interface Internal {
  stack: string[];
  trail: readonly string[];
  pinnedId: string | null;
  pin: (id: string | null) => void;
  push: (id: string, trail?: readonly string[]) => void;
  replace: (id: string) => void;
  back: () => void;
  close: () => void;
  settle: (change: () => void) => void;
}

const Context = createContext<Internal | null>(null);

const NO_TRAIL: readonly string[] = [];
const visible = (element: HTMLElement | null | undefined): element is HTMLElement => Boolean(element?.isConnected && element.checkVisibility());

export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<string[]>([]);
  const [trail, setTrail] = useState(NO_TRAIL);
  const [pinnedId, pin] = useState<string | null>(null);
  /** `moved`: where the page came to rest once it had made room for the panel. */
  const opener = useRef<{ element: HTMLElement | null; scroll: number; moved: number } | null>(null);
  const empty = stack.length === 0;
  const push = useCallback(
    (id: string, sources?: readonly string[]) => {
      // What is opened from inside the panel leaves the trail as it is, so that the way back leads onto it again.
      if (sources) setTrail(sources);
      else if (!document.activeElement?.closest("[data-object]")) setTrail(NO_TRAIL);
      if (empty) opener.current = { element: document.activeElement as HTMLElement | null, scroll: window.scrollY, moved: window.scrollY };
      setStack((ids) => (ids.at(-1) === id ? ids : [...ids, id]));
    },
    [empty],
  );
  const replace = useCallback((id: string) => setStack((ids) => [...ids.slice(0, -1), id]), []);
  const back = useCallback(() => setStack((ids) => ids.slice(0, -1)), []);
  const closing = useRef<{ element: HTMLElement | null; scroll: number; moved: number } | null>(null);
  const settle = useCallback((change: () => void) => {
    const from = opener.current ?? closing.current;
    const root = document.documentElement;
    const inSight = (element: HTMLElement | null | undefined): element is HTMLElement => {
      if (!visible(element)) return false;
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    };
    // What was clicked, or, when the reader has gone on from there, the first line in the middle of the window.
    const middle = document.elementFromPoint(window.innerWidth / 3, window.innerHeight / 2)?.closest<HTMLElement>("p, li, h2, h3, h4, button, section");
    const mark = inSight(from?.element) ? from.element : middle;
    const before = mark?.getBoundingClientRect().top;
    // The browser would correct the position too, and both together would be too much.
    root.style.overflowAnchor = "none";
    const back = !opener.current && from && Math.abs(window.scrollY - from.moved) < 2;
    change();
    if (back) window.scrollTo({ top: from.scroll, behavior: "instant" });
    else if (mark && before !== undefined) window.scrollBy({ top: mark.getBoundingClientRect().top - before, behavior: "instant" });
    if (opener.current) opener.current.moved = window.scrollY;
    requestAnimationFrame(() => root.style.removeProperty("overflow-anchor"));
  }, []);
  const close = useCallback(() => {
    setStack([]);
    setTrail(NO_TRAIL);
    const from = opener.current;
    closing.current = from;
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
  const value = useMemo(() => ({ stack, trail, pinnedId, pin, push, replace, back, close, settle }), [stack, trail, pinnedId, push, replace, back, close, settle]);
  return <Context value={value}>{children}</Context>;
}

export function useEvidence(): EvidenceState {
  const state = useContext(Context);
  if (!state) throw new Error("useEvidence needs an EvidenceProvider");
  const { resolver } = useBundle();
  const scope = useArmScope();
  const { stack, trail, pinnedId, pin, push, replace, back, close, settle } = state;
  const id = stack.at(-1);
  return {
    current: id === undefined ? null : resolver.resolveRef(id),
    pinned: pinnedId === null ? null : resolver.resolveRef(pinnedId),
    pin,
    trail,
    open: (ref, arm = scope, sources) => {
      const target = resolver.resolveRef(ref, arm);
      if (target) push(target.id, sources);
      return target !== null;
    },
    replace,
    back: stack.length > 1 ? back : null,
    close,
    settle,
  };
}
