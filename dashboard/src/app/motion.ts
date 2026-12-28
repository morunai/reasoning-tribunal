/** Durations for scripts. Style sheets use the tokens themselves; both are 0 when the reader wants less motion. */
import { isStill } from "./settings";

export type Movement = "state" | "reveal" | "dim" | "trace" | "expand" | "inspector" | "crossfade";

/** Milliseconds of `--dur-<name>`. The build may write 150ms as .15s. */
export function motionMs(name: Movement): number {
  if (isStill()) return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--dur-${name}`).trim();
  return (parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000);
}
