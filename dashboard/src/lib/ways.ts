/** What a way of asking is called. One name in the Reader and in Research; where its letter matters, it stands beside the name. */
import { participantName } from "@/components/shared/participant";
import type { Arm, ArmKind } from "./bundle-types";

const WAY: Record<ArmKind, string> = {
  single: "one call",
  self_critique: "checking itself",
  tribunal_no_review: "without review",
  tribunal: "with review",
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * Names that tell the ways apart: "Claude, one call", "Claude and Codex, with review". With the model where two would read
 * the same. `short`, for narrow cells: the same words, without the names of a group that is the only one of its kind.
 */
export function wayNames(arms: readonly Arm[], { short = false }: { short?: boolean } = {}): Map<string, string> {
  const name = (arm: Arm, full: boolean) => {
    const group = arm.kind === "tribunal" || arm.kind === "tribunal_no_review";
    if (short && group && arms.filter((a) => a.kind === arm.kind).length === 1) return capital(WAY[arm.kind]);
    const who = arm.participants.map((p) => {
      const [id = p, model] = p.split(":");
      return full && model ? `${participantName(id)} ${model}` : participantName(id);
    });
    return who.length ? `${list(who)}, ${WAY[arm.kind]}` : capital(WAY[arm.kind]);
  };
  const taken = (names: string[], own: string) => names.filter((n) => n === own).length > 1;
  const plain = arms.map((arm) => name(arm, false));
  const long = arms.map((arm, i) => (taken(plain, plain[i]!) || new Set(arm.participants.map((p) => p.split(":")[0])).size < arm.participants.length ? name(arm, true) : plain[i]!));
  const seen = new Map<string, number>();
  return new Map(
    arms.map((arm, i) => {
      const own = long[i]!;
      const nth = (seen.get(own) ?? 0) + 1;
      seen.set(own, nth);
      return [arm.id, nth > 1 ? `${own}, run ${nth}` : own];
    }),
  );
}
