/** A recorded sentence as Research shows it: word for word, with every identifier in it as the way to its object. */
import { useBundle } from "@/app/bundle-context";
import { useArmScope } from "@/app/arm-context";
import { recordedParts } from "@/reader/rest/model";
import { RefLink, RefList } from "./ref-link";

/** `refs` follow at the end, without those that the sentence names itself. */
export function RecordedText({ text, refs = [] }: { text: string; refs?: readonly string[] }) {
  const { resolver } = useBundle();
  const scope = useArmScope();
  const parts = recordedParts(text, (ref) => resolver.resolveRef(ref, scope));
  const named = new Set(parts.flatMap((part) => ("ref" in part ? [part.ref] : [])));
  const others = refs.filter((ref) => !named.has(ref));
  return (
    <>
      {parts.map((part, i) => ("ref" in part ? <RefLink key={i} to={part.ref} /> : part.text))}
      {others.length > 0 && (
        <>
          {" "}
          <RefList refs={others} />
        </>
      )}
    </>
  );
}
