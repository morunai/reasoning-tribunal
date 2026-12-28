import { useCallback, useMemo } from "react";
import { useBundle } from "@/app/bundle-context";
import { traceOf } from "./sources";

/** Looks up what an analysis refers to. References without an arm mean the primary run, whatever run is selected. */
export function useTargets() {
  const { bundle, resolver } = useBundle();
  const arm = bundle.bundle.primary_arm;
  return useCallback((ref: string) => resolver.resolveRef(ref, arm), [resolver, arm]);
}

/** Where a linked item goes back to. */
export function useTrace() {
  const { bundle, resolver } = useBundle();
  const arm = bundle.bundle.primary_arm;
  return useMemo(() => traceOf(resolver.resolveRef, arm), [resolver, arm]);
}
