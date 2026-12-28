/** Any view can open an object in the inspector: `const { open } = useInspector(); open("F3")`. */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import type { Resolved } from "@/lib/resolver";

interface InspectorState {
  current: Resolved | null;
  /** Stays open above the current object, for comparison. Wide screens only. */
  pinned: Resolved | null;
  pin: (id: string | null) => void;
  /**
   * Shows an object. A reference without an arm (`F3`) is looked up in `arm`, by default the run the calling component
   * is scoped to. Returns false when it leads nowhere.
   */
  open: (ref: string, arm?: string | null) => boolean;
  back: (() => void) | null;
  close: () => void;
}

interface Internal {
  stack: string[];
  pinnedId: string | null;
  pin: (id: string | null) => void;
  push: (id: string) => void;
  back: () => void;
  close: () => void;
}

const Context = createContext<Internal | null>(null);

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<string[]>([]);
  const [pinnedId, pin] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const empty = stack.length === 0;
  const push = useCallback(
    (id: string) => {
      if (empty) opener.current = document.activeElement as HTMLElement | null;
      setStack((ids) => (ids.at(-1) === id ? ids : [...ids, id]));
    },
    [empty],
  );
  const back = useCallback(() => setStack((ids) => ids.slice(0, -1)), []);
  const close = useCallback(() => {
    setStack([]);
    // The element may be gone, for example when it was a row that is now filtered out.
    const target = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>("main");
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }, []);
  const value = useMemo(() => ({ stack, pinnedId, pin, push, back, close }), [stack, pinnedId, push, back, close]);
  return <Context value={value}>{children}</Context>;
}

export function useInspector(): InspectorState {
  const state = useContext(Context);
  if (!state) throw new Error("useInspector needs an InspectorProvider");
  const { resolver } = useBundle();
  const scope = useArmScope();
  const { stack, pinnedId, pin, push, back, close } = state;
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
    back: stack.length > 1 ? back : null,
    close,
  };
}
