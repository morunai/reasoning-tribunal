/** What a run took, worded so that one that stopped is never read as a finished one. */
import type { Arm, Total } from "./bundle-types";
import { duration, plural } from "./format";

/** Failed, or stopped partway: what it used is on record, but it is not what a finished run takes. */
export const hasStopped = ({ status }: Pick<Arm, "status">) => status === "failed" || status === "partial";

/** The recorded reason, word for word, with its kind. */
export function stopReason({ status, error }: Pick<Arm, "status" | "error">): string {
  const reason = error ? `${error.kind}: ${error.message.trim().replace(/([^.!?])$/, "$1.")}` : "No reason is on record.";
  return status === "partial" ? `${reason} Its last complete version is kept.` : reason;
}

/** `for 5 of 10 attempts`, where a sum covers some of them only. Totals count attempts, never calls. */
export const reportedFor = (total: Total | undefined): string => (total && total.sum !== null && total.reported < total.of ? `for ${total.reported} of ${total.of} attempts` : "");

/** `stopped after 3 min 10 s`, `stopped at 2,400`. `value`: the number as it is shown, or null where nobody reported it. */
export const stoppedText = (value: string | null, word: "after" | "at") => (value === null ? "stopped, not reported" : `stopped ${word} ${value}`);

/** `10 calls, 6 min 16 s`. */
export function callsAndTime(arm: Arm): string {
  const time = arm.wall_seconds === null ? "time not reported" : duration(arm.wall_seconds);
  return `${plural(arm.calls, "call")}, ${time}${hasStopped(arm) ? ", until it stopped" : ""}`;
}
