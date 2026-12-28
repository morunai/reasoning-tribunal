/** The open bundle. It is held in memory only: a reload means opening the file again. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Bundle } from "@/lib/bundle-types";
import { fetchBundle, parseBundle, type LoadResult } from "@/lib/load";
import { createResolver, type Resolver } from "@/lib/resolver";

type Failure = Extract<LoadResult, { ok: false }>;

interface BundleState {
  bundle: Bundle | null;
  /** Counts openings, so that views start afresh even when the same file is opened twice. */
  opened: number;
  loading: boolean;
  failure: Failure | null;
  openFile: (file: File) => void;
  /** Loads what this page was started with: the demonstration, or the file given to `pnpm private`. */
  openDefault: () => void;
  dismissFailure: () => void;
}

const State = createContext<BundleState | null>(null);
const Open = createContext<{ bundle: Bundle; resolver: Resolver } | null>(null);

const DEFAULT_SOURCE = __PRIVATE_SERVER__ ? "/__private/bundle.json" : "./demo/demo-bundle.json";

export function BundleProvider({ children }: { children: ReactNode }) {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [opened, setOpened] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);

  const settle = useCallback((result: LoadResult) => {
    setLoading(false);
    if (result.ok) {
      setBundle(result.bundle);
      setOpened((n) => n + 1);
      setFailure(null);
    } else setFailure(result);
  }, []);

  const openDefault = useCallback(() => {
    setLoading(true);
    void fetchBundle(DEFAULT_SOURCE).then(settle);
  }, [settle]);

  const openFile = useCallback(
    (file: File) => {
      setLoading(true);
      file.text().then(
        (text) => parseBundle(text).then(settle),
        () => settle({ ok: false, summary: "The file could not be read.", problems: [], more: 0 }),
      );
    },
    [settle],
  );

  useEffect(openDefault, [openDefault]);

  const state = useMemo(
    () => ({ bundle, opened, loading, failure, openFile, openDefault, dismissFailure: () => setFailure(null) }),
    [bundle, opened, loading, failure, openFile, openDefault],
  );
  const open = useMemo(() => bundle && { bundle, resolver: createResolver(bundle) }, [bundle]);
  return (
    <State value={state}>
      <Open value={open}>{children}</Open>
    </State>
  );
}

export function useBundleState(): BundleState {
  const state = useContext(State);
  if (!state) throw new Error("useBundleState needs a BundleProvider");
  return state;
}

/** The open bundle and its resolver. Only for components inside the shell, which renders when a bundle is open. */
export function useBundle() {
  const open = useContext(Open);
  if (!open) throw new Error("useBundle needs an open bundle");
  return open;
}
