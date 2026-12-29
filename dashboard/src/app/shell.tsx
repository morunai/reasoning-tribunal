/** The frame around everything: the bar, the two halves, the evidence panel and the palette. */
import { Activity, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { EvidencePanel } from "@/evidence/evidence-panel";
import { Reader } from "@/reader/reader";
import { useReader } from "@/reader/reader-context";
import { Workspace } from "@/research/workspace";
import { useBundle } from "./bundle-context";
import { Palette } from "./palette";
import { href, KeptAddress, useAddress, useLocation } from "./router";
import { goToPart, useScroll } from "./scroll";
import { useKeys } from "./settings";
import { TOOLS, toolOf } from "./tools";
import { TopBar, type Half } from "./top-bar";

const typing = (target: EventTarget | null) => target instanceof Element && target.closest("input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=tree], [role=application]") !== null;

/** ⌘K anywhere. J and K go through the Reader, R changes the half; none of them while something is typed or a dialog is open. */
function useShortcuts(half: Half, places: Record<Half, string>, find: () => void) {
  const { sections } = useReader();
  const [letters] = useKeys();
  // At once, not after the first paint: the keys are named on the buttons that are seen then.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const dialog = document.querySelector("dialog[open]");
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!dialog) find();
        return;
      }
      if (!letters || dialog || event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "r") window.location.hash = places[half === "reader" ? "research" : "reader"];
      else if ((key === "j" || key === "k") && half === "reader") {
        // The part whose heading was passed last; nothing smooth may still be moving, so the page itself is asked.
        const tops = sections.map((s) => document.getElementById(`${s.id}-title`)?.getBoundingClientRect().top ?? -Infinity);
        const at = tops.findLastIndex((top) => top < 180);
        const next = sections[Math.max(0, Math.min(sections.length - 1, at + (key === "j" ? 1 : -1)))];
        if (next) goToPart(next.id);
      } else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [half, places, find, letters, sections]);
}

/**
 * Each half remembers what had the focus in it. When the half changes and the focus was on what is hidden now, it goes back
 * there, or to the start of the page. A change made in the bar leaves it in the bar.
 */
function useFocusOfHalf(half: Half, main: RefObject<HTMLElement | null>) {
  const kept = useRef<Partial<Record<Half, HTMLElement>>>({});
  const shown = useRef(half);
  useEffect(() => {
    const keep = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target !== main.current && main.current?.contains(event.target)) kept.current[shown.current] = event.target;
    };
    document.addEventListener("focusin", keep);
    return () => document.removeEventListener("focusin", keep);
  }, [main]);
  useLayoutEffect(() => {
    if (shown.current === half) return;
    shown.current = half;
    // After the links and jumps that move the focus themselves have done so.
    const frame = requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now !== main.current && now.checkVisibility()) return;
      const last = kept.current[half];
      (last?.isConnected && last.checkVisibility() ? last : main.current)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [half, main]);
}

/** `opened`: how many bundles have been opened, this one included. */
export function Shell({ opened }: { opened: number }) {
  const { bundle } = useBundle();
  const { run } = useReader();
  const location = useLocation();
  const tool = toolOf(location.path);
  const half: Half = tool ? "research" : "reader";
  const hash = href(tool ? `research/${tool.id}` : "reader", Object.fromEntries(location.params));

  // Each half remembers where it was left. The one that is hidden stays drawn and keeps its filters and open parts.
  const [left, setLeft] = useState<Partial<Record<Half, string>>>({});
  if (left[half] !== hash) setLeft({ ...left, [half]: hash });
  const places = { reader: left.reader ?? href("reader"), research: left.research ?? href(run ? "research/argument" : `research/${TOOLS[0]!.id}`) };

  const [finding, setFinding] = useState(false);
  const find = useRef(() => setFinding(true)).current;
  const main = useRef<HTMLElement>(null);
  useScroll(hash, useAddress());
  useFocusOfHalf(half, main);
  useShortcuts(half, places, find);

  // Names the place only. Browsers keep titles in their history, and the title of a bundle can be private.
  const name = tool?.label ?? "Reader";
  useEffect(() => {
    document.title = `${name} | Reasoning Tribunal results`;
  }, [name]);

  // A bundle that was opened by hand is a new page. The control that opened it is gone with the old one.
  useEffect(() => {
    if (opened < 2) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    main.current?.focus({ preventScroll: true });
  }, [opened]);

  // Another tool is another page.
  const before = useRef(tool?.id);
  useEffect(() => {
    if (before.current !== undefined && tool && before.current !== tool.id) main.current?.focus({ preventScroll: true });
    if (tool) before.current = tool.id;
  }, [tool]);

  return (
    <>
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="float sr-only z-50 px-4 py-2 text-[14px] font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <TopBar half={half} places={places} onFind={find} />
      {/* Positioned, so that text for screen readers stays inside and does not stretch the page. */}
      <main ref={main} id="main" tabIndex={-1} className="relative">
        <Activity mode={half === "reader" ? "visible" : "hidden"}>
          <KeptAddress value={places.reader}>
            <Reader key={bundle.bundle.id} />
          </KeptAddress>
        </Activity>
        {left.research && (
          <Activity mode={half === "research" ? "visible" : "hidden"}>
            <KeptAddress value={places.research}>
              <Workspace />
            </KeptAddress>
          </Activity>
        )}
      </main>
      <EvidencePanel />
      <Palette open={finding} onOpenChange={setFinding} />
    </>
  );
}

/** For the few moments without a bundle. */
export function Frame({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-3xl px-5 py-20">{children}</main>;
}
