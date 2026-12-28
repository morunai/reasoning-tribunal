/** Hash routing, so that the static build works from any plain file server. */
import { useSyncExternalStore } from "react";

export interface Location {
  path: string;
  params: URLSearchParams;
}

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

export function parseHash(hash: string): Location {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  return { path, params: new URLSearchParams(query) };
}

export function useLocation(): Location {
  return parseHash(useSyncExternalStore(subscribe, () => window.location.hash));
}

/**
 * Link target of a view. Parameters end up in the browser's history, so pass references such as F3 only, never text
 * of the bundle or names of documents.
 */
export function href(path: string, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params).toString();
  return `#/${path}${query ? `?${query}` : ""}`;
}

export function navigate(path: string, params: Record<string, string> = {}): void {
  window.location.hash = href(path, params);
}
