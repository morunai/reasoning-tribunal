/** Where each half of the app was scrolled to, and jumps to a part of the Reader. The window scrolls; nothing scrolls inside it. */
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

/**
 * Coming back to a half finds it as it was left. Another tool starts at the top. A new part in the address is shown.
 * Works on the address, so that the browser's own Back button does the same.
 */
export function useScroll(hash: string) {
  const kept = useRef(new Map<string, number>());
  const last = useRef<{ address: string; place: string; half: string; part: string | null } | null>(null);

  useEffect(() => {
    window.history.scrollRestoration = "manual";
    // Between the change of the address and the new page the browser moves the old one about. That is no reading place.
    const keep = () => last.current?.address === window.location.hash && kept.current.set(last.current.place, window.scrollY);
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
    last.current = { address: window.location.hash, place, half, part };
    const jump = asked;
    asked = null;
    if (!tool && jump) return show(jump.part, jump.focus, before?.half === "reader");
    if (!tool && part && part !== before?.part) return show(part, false, false);
    if (!before || before.place === place) return;
    const top = before.half === half ? 0 : (kept.current.get(place) ?? 0);
    window.scrollTo({ top, behavior: "instant" });
  }, [hash]);
}
