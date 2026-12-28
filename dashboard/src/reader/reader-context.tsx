/** What the Reader tells, worked out once for the open bundle: `const { digest, run, outline, citations } = useReader()`. */
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import type { Arm, Bundle, Digest, TribunalRun } from "@/lib/bundle-types";
import { createCitations, digestFor, readerOutline, type Citations, type ReaderOutline } from "@/lib/narrative";
import { presentSections, type PresentSection } from "./parts";
import { readerRefs } from "./refs";

export interface ReaderState {
  bundle: Bundle;
  /** The plain-language account written after the run, in the chosen language. Null when the bundle has none. */
  digest: Digest | null;
  /** Languages of the digests, in the order of the bundle. */
  langs: string[];
  setLang: (lang: string) => void;
  /** The run that the Reader tells: always the primary one, whatever is chosen in Research. Null when none has a result. */
  arm: Arm | null;
  run: TribunalRun | null;
  outline: ReaderOutline;
  /** Present sections in reading order. */
  sections: PresentSection[];
  /** The numbers of this page. Sections use `<Cite>` and never need this. */
  citations: Citations;
}

const Context = createContext<ReaderState | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  const { bundle, resolver } = useBundle();
  const [lang, setLang] = useState<string | undefined>(undefined);
  const state = useMemo((): ReaderState => {
    const digest = digestFor(bundle, lang);
    const outline = readerOutline(bundle, lang);
    const arm = bundle.arms.find((a) => a.id === outline.arm) ?? null;
    const run = arm?.tribunal ?? null;
    return {
      bundle,
      digest,
      langs: (bundle.digests ?? []).map((d) => d.lang),
      setLang,
      arm,
      run,
      outline,
      sections: presentSections(outline),
      citations: createCitations(resolver, { refs: readerRefs(bundle, digest, run), arm: outline.arm ?? undefined }),
    };
  }, [bundle, resolver, lang]);
  return <Context value={state}>{children}</Context>;
}

export function useReader(): ReaderState {
  const state = useContext(Context);
  if (!state) throw new Error("useReader needs a ReaderProvider");
  return state;
}
