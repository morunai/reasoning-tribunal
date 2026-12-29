/** Hash routing, so that the static build works from any plain file server. */
import { createContext, useContext, useSyncExternalStore } from "react";

export interface Location {
  path: string;
  params: URLSearchParams;
}

export function parseHash(hash: string): Location {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  return { path: path || "reader", params: new URLSearchParams(query) };
}

/**
 * Link target of a place. Parameters end up in the browser's history, so pass references such as F3 only, never text
 * of the bundle or names of documents.
 */
export function href(path: string, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params).toString();
  return `#/${path}${query ? `?${query}` : ""}`;
}

/** Where the views of the first dashboard have gone. Their parameters come along. */
const MOVED: Record<string, [path: string, params?: Record<string, string>]> = {
  overview: ["reader"],
  evidence: ["research/evidence"],
  graph: ["research/argument"],
  timeline: ["research/timeline"],
  hypotheses: ["research/hypotheses"],
  benchmark: ["research/benchmark"],
  decision: ["research/decision-study", { tab: "recommendation" }],
  // `#/reader` was the reader report and `#/research` the research report. Both words now name the two halves of the app.
  research: ["research/evidence"],
};

/** The present address of an old one, or null when it is up to date. */
export function redirect(hash: string): string | null {
  const { path, params } = parseHash(hash);
  if (path === "benchmark" && params.get("tab") === "study") return href("research/decision-study", { tab: "study" });
  const moved = MOVED[path];
  return moved ? href(moved[0], { ...Object.fromEntries(params), ...moved[1] }) : null;
}

const follow = () => {
  const target = redirect(window.location.hash);
  // Without a new entry in the history, or the way back would lead here again.
  if (target) window.history.replaceState(null, "", target);
};
if (typeof window !== "undefined" && window.location) {
  follow();
  // Before React's own listener, which is added later.
  window.addEventListener("hashchange", follow);
}

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

const Kept = createContext<string | null>(null);
/**
 * The half of the app that is hidden keeps the address it had when it was left, so that its filters and tabs do not
 * jump. The shell sets it.
 */
export const KeptAddress = Kept.Provider;

/** The address as it stands in the bar, also where two spellings mean one place. */
export const useAddress = () => useSyncExternalStore(subscribe, () => window.location.hash);

export function useLocation(): Location {
  const live = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseHash(useContext(Kept) ?? live);
}

export function navigate(path: string, params: Record<string, string> = {}): void {
  window.location.hash = href(path, params);
}
