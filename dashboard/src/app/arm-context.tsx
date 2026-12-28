/** Which tribunal run is shown, and which run a reference without a prefix belongs to. */
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Arm, TribunalRun } from "@/lib/bundle-types";
import { tribunalArms } from "@/lib/resolver";
import { flushSync } from "react-dom";
import { useBundle } from "./bundle-context";
import { isStill } from "./settings";

type TribunalArm = Arm & { tribunal: TribunalRun };

interface ArmState {
  /** Every arm with a tribunal result, the primary one first. */
  arms: TribunalArm[];
  /** The arm chosen in the header. Null when no arm has a tribunal result. */
  selected: TribunalArm | null;
  select: (id: string) => void;
}

const Selected = createContext<ArmState | null>(null);
const Scope = createContext<string | null>(null);

/** Draws a change as one crossfade of the page. What both runs have keeps its place, because nothing is mounted again. */
function crossfade(change: () => void) {
  if (isStill() || typeof document.startViewTransition !== "function") return change();
  const { ready } = document.startViewTransition(() => flushSync(change));
  // The browser skips it in a hidden page; the change itself has been made.
  ready.catch(() => {});
}

export function ArmProvider({ children }: { children: ReactNode }) {
  const { bundle } = useBundle();
  const [id, setId] = useState<string | null>(bundle.bundle.primary_arm);
  const state = useMemo(() => {
    const arms = tribunalArms(bundle);
    return { arms, selected: arms.find((arm) => arm.id === id) ?? arms[0] ?? null, select: (next: string) => crossfade(() => setId(next)) };
  }, [bundle, id]);
  return (
    <Selected value={state}>
      <Scope value={state.selected?.id ?? null}>{children}</Scope>
    </Selected>
  );
}

export function useArms(): ArmState {
  const state = useContext(Selected);
  if (!state) throw new Error("useArms needs an ArmProvider");
  return state;
}

/**
 * Sets the run that references inside `children` belong to. Text written after the run (analysis, decision study,
 * reader reports) means `bundle.primary_arm`: wrap it in `<ArmScope arm={bundle.bundle.primary_arm}>`.
 */
export function ArmScope({ arm, children }: { arm: string | null; children: ReactNode }) {
  return <Scope value={arm}>{children}</Scope>;
}

export const useArmScope = () => useContext(Scope);
