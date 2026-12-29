/** Which change is open, kept in the address as `#/reader?change=claude.S3`. */
import { useCallback, useEffect, useRef, useState } from "react";
import { href, parseHash, useLocation } from "@/app/router";

export const changeHref = (key: string) => href("reader", { change: key });

/** For a link to a change from another part: brings the section into view, also when the change is open already. */
export const showChanges = () =>
  requestAnimationFrame(() => {
    const section = document.getElementById("changes");
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start", behavior: "instant" });
  });

/**
 * Choosing replaces the address and adds nothing to the history. `part` goes, because the link is one to this change.
 * When the reader jumps to another part, `change` goes and the choice stays.
 */
export function useChosenChange(keys: readonly string[], fallback: string | undefined) {
  const { path, params } = useLocation();
  const asked = path === "reader" ? params.get("change") : null;
  const named = asked && keys.includes(asked) ? asked : null;
  const [last, setLast] = useState(named);
  if (named && named !== last) setLast(named);
  const chosen = named ?? (last && keys.includes(last) ? last : fallback);

  const own = useRef<string | null>(null);
  const choose = useCallback((key: string) => {
    own.current = key;
    window.history.replaceState(window.history.state, "", changeHref(key));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    // The list shows whole titles and can be longer than the window. What was chosen at its end must not open out of sight.
    requestAnimationFrame(() => {
      const title = document.getElementById("change-title");
      if (title && title.getBoundingClientRect().top < title.ownerDocument.querySelector("header")!.getBoundingClientRect().bottom) title.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }, []);

  // An address that was opened or typed leads to the section. One that a click here has made moves the page only as far as the title needs.
  useEffect(() => {
    if (!named || own.current === named || parseHash(window.location.hash).params.get("part")) return;
    const frame = requestAnimationFrame(() => {
      own.current = named;
      document.getElementById("changes")?.scrollIntoView({ block: "start", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [named]);

  return { chosen, choose };
}
