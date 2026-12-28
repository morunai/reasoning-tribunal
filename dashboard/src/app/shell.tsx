/** The frame around everything: the bar, the two halves, the evidence panel and the palette. */
import { Activity, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EvidencePanel } from "@/evidence/evidence-panel";
import { Reader } from "@/reader/reader";
import { useReader } from "@/reader/reader-context";
import { Workspace } from "@/research/workspace";
import { useBundle } from "./bundle-context";
import { Palette } from "./palette";
import { href, KeptAddress, useLocation } from "./router";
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

export function Shell() {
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
  useScroll(hash);
  useShortcuts(half, places, find);

  // Names the place only. Browsers keep titles in their history, and the title of a bundle can be private.
  const name = tool?.label ?? "Reader";
  useEffect(() => {
    document.title = `${name} | Reasoning Tribunal results`;
  }, [name]);

  // Another tool is another page. A change of halves is not: the focus stays on the control that made it.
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
