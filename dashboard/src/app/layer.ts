import { useLocation } from "./router";
import { routeOf } from "./routes";

/** The layer of the view that is open, or of the part of it that the address names. */
export function useLayer() {
  const { path, params } = useLocation();
  const { layer } = routeOf(path);
  return typeof layer === "function" ? layer(params) : layer;
}
