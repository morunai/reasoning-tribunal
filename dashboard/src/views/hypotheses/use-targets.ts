import { useCallback } from "react";
import { useBundle } from "@/app/bundle-context";

/** Looks up what an analysis refers to. References without an arm mean the primary run, whatever run is selected. */
export function useTargets() {
  const { bundle, resolver } = useBundle();
  const arm = bundle.bundle.primary_arm;
  return useCallback((ref: string) => resolver.resolveRef(ref, arm), [resolver, arm]);
}
