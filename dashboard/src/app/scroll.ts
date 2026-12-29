/** Where every place was scrolled to, and jumps to a part of the Reader. The window scrolls; nothing scrolls inside it. */
import { useEffect, useLayoutEffect, useRef } from "react";
import { focusAfter } from "./focus";
import { navigate, parseHash } from "./router";
import { isStill } from "./settings";
import { toolOf } from "./tools";

let asked: { part: string; focus: boolean } | null = null;

const show = (part: string, focus: boolean, smooth: boolean) => {
  const section = document.getElementById(part);
  if (!section) return;
  if (part === "summary") window.scrollTo({ top: 0, behavior: smooth && !isStill() ? "smooth" : "instant" });
  else section.scrollIntoView({ block: "start", behavior: smooth && !isStill() ? "smooth" : "instant" });
  if (focus) focusAfter(() => section);
};

/** Shows a part of the Reader from anywhere. `focus` moves the keyboard there too; the rail leaves it on its link. */
export function goToPart(part: string, { focus = true }: { focus?: boolean } = {}) {
  const now = parseHash(window.location.hash);
  if (now.path === "reader" && now.params.get("part") === part) return show(part, focus, true);
  asked = { part, focus };
  navigate("reader", { part });
}

/** Names the entries of the browser's history. After a reload the old names are still there, so each visit has its own. */
const visit = Math.random().toString(36).slice(2);
let entries = 0;
const entryOf = (state: unknown): string | null => (state as { entry?: string } | null)?.entry ?? null;

/**
 * Every entry of the history keeps its own scroll position, so that Back finds the page as it was left, also after a jump
 * within the Reader. A half that is opened anew from the bar is found as it was left too; another tool starts at the top, a
 * part named in the address is shown. Positions are kept in memory only.
 */
export function useScroll(hash: string, address: string) {
  const byEntry = useRef(new Map<string, number>());
  const byPlace = useRef(new Map<string, number>());
  const last = useRef<{ address: string; entry: string; place: string; half: string; part: string | null } | null>(null);

  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const keep = () => {
      const now = last.current;
      // Between the change of the address and the new page the browser moves the old one about. That is no reading place.
      if (!now || now.address !== window.location.hash || now.entry !== entryOf(window.history.state)) return;
      byEntry.current.set(now.entry, window.scrollY);
      byPlace.current.set(now.place, window.scrollY);
    };
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, []);

  useLayoutEffect(() => {
    const { path, params } = parseHash(hash);
    const tool = toolOf(path);
    const half = tool ? "research" : "reader";
    const place = tool ? `research/${tool.id}` : "reader";
    const before = last.current;
    const part = tool ? (before?.part ?? null) : params.get("part");
    const known = entryOf(window.history.state);
    const entry = known ?? `${visit}-${(entries += 1)}`;
    if (!known) window.history.replaceState({ ...window.history.state, entry }, "");
    last.current = { address: window.location.hash, entry, place, half, part };
    const jump = asked;
    asked = null;
    if (!tool && jump) return show(jump.part, jump.focus, before?.half === "reader");

    // Back or Forward, and not a filter that replaces its own address.
    if (before && known && known !== before.entry) {
      const top = byEntry.current.get(known);
      if (top !== undefined || !part) {
        // Not returned: browsers answer with a promise, and an effect may only return a function.
        window.scrollTo({ top: top ?? 0, behavior: "instant" });
        return;
      }
    }
    // An entry that is never scrolled was left where it began.
    byEntry.current.set(entry, before?.place === place ? window.scrollY : 0);
    if (!tool && part && part !== before?.part) return show(part, false, false);
    if (!before || before.place === place) return;
    window.scrollTo({ top: before.half === half ? 0 : (byPlace.current.get(place) ?? 0), behavior: "instant" });
  }, [hash, address]);
}
