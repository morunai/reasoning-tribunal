/** The one bar above everything: whose case this is, the two halves of the app, and the way to anything in it. */
import { Ellipsis, FolderOpen, Menu as MenuIcon, Moon, Search, Sun } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet } from "@/components/ui/knowns/sheet";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useReader } from "@/reader/reader-context";
import { useBundle } from "./bundle-context";
import { FilePicker } from "./open-bundle";
import { APPEARANCES, useAppearance, useKeys, useStill, useTheme, type Theme } from "./settings";
import { useMedia } from "./use-media";

export type Half = "reader" | "research";

/** Lines of argument that end in one place. */
const Mark = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden className="size-6 flex-none text-strong">
    <path d="M2 4c7 0 7 8 12 8M2 12h12M2 20c7 0 7-8 12-8" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="18" cy="12" r="4" strokeWidth="1.8" />
  </svg>
);

/** Whether the data on screen is invented or private. Always visible, also on phones and on paper. */
const dataLabel = (synthetic: boolean) => (synthetic ? "Invented example" : "Private, on this device");

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-9 w-full items-center justify-between gap-4 rounded-control text-left text-[14px] pointer-coarse:min-h-12">
      {label}
      <span aria-hidden className={cn("flex h-5 w-8.5 flex-none items-center rounded-full border p-0.5 transition-colors duration-(--dur-state)", on ? "justify-end border-primary-fill bg-primary-fill" : "border-control")}>
        <span className={cn("size-3.5 rounded-full", on ? "bg-on-fill" : "bg-control")} />
      </span>
    </button>
  );
}

function Preferences() {
  const [appearance, setAppearance] = useAppearance();
  const [theme, setTheme] = useTheme();
  const [still, setStill] = useStill();
  const [keys, setKeys] = useKeys();
  return (
    <div className="space-y-1">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1 text-[14px]">
        Appearance
        <SegmentedControl size="sm" label="Appearance" segments={APPEARANCES} value={appearance} onChange={setAppearance} />
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1 text-[14px]">
        Theme
        <SegmentedControl size="sm" label="Theme" segments={THEMES} value={theme} onChange={setTheme} />
      </div>
      <Switch label="Reduce motion" on={still} onChange={setStill} />
      <div className="pointer-coarse:hidden">
        <Switch label="Single-key shortcuts" on={keys} onChange={setKeys} />
      </div>
      <dl className="type-note grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 border-t border-border pt-3 text-muted-foreground pointer-coarse:hidden">
        {(
          [
            [MOD, "Find anything"],
            ["J  K", "Next and previous part"],
            ["R", "Reader or Research"],
          ] as const
        ).map(([key, what]) => (
          <div key={key} className="contents">
            <dt className="flex gap-1">
              {key.split("  ").map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
              <span className="sr-only">{key}</span>
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const MOD = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

function ThemeButton() {
  const [theme, setTheme] = useTheme();
  const system = useMedia("(prefers-color-scheme: dark)");
  const dark = theme === "dark" || (theme === "system" && system);
  const label = dark ? "Light theme" : "Dark theme";
  return (
    <Tooltip text={label}>
      <Button variant="ghost" size="md" aria-label={label} onClick={() => setTheme(dark ? "light" : "dark")} icon={dark ? <Sun /> : <Moon />} />
    </Tooltip>
  );
}

/** Wide screens: a small menu under its button, in the top layer. */
function More() {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  return (
    <>
      <Button variant="ghost" aria-label="Settings" popoverTarget={id} icon={<Ellipsis />} />
      <div ref={box} id={id} popover="auto" role="dialog" aria-label="Settings" className="float pop-in fixed inset-auto top-[calc(var(--bar-height)-4px)] right-3 m-0 w-76 p-4 text-foreground">
        <Preferences />
      </div>
    </>
  );
}

function PhoneMenu({ onFind }: { onFind: () => void }) {
  const [open, setOpen] = useState(false);
  const row = "flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left text-[16px] active:bg-accent [&_svg]:size-4.5 [&_svg]:text-muted-foreground";
  return (
    <>
      <Button variant="ghost" aria-label="Menu" aria-haspopup="dialog" className="-mr-2.5" onClick={() => setOpen(true)} icon={<MenuIcon />} />
      <Sheet open={open} onOpenChange={setOpen} side="bottom" title="Menu" className="rounded-t-float border-border-strong" bodyClassName="px-3 pt-1 pb-6">
        <button
          type="button"
          className={row}
          onClick={() => {
            setOpen(false);
            requestAnimationFrame(onFind);
          }}
        >
          <Search strokeWidth={1.75} /> Find a claim, a passage or a tool
        </button>
        <FilePicker>
          {(choose) => (
            <button type="button" className={row} onClick={choose}>
              <FolderOpen strokeWidth={1.75} /> Open bundle
            </button>
          )}
        </FilePicker>
        <div className="mt-2 border-t border-border px-3 pt-3">
          <Preferences />
        </div>
      </Sheet>
    </>
  );
}

export function TopBar({ half, places, onFind }: { half: Half; places: Record<Half, string>; onFind: () => void }) {
  const { bundle } = useBundle();
  const { title, synthetic } = bundle.bundle;
  // The name that the account gives the case; the title of the file says for a second time whether it is invented.
  const { digest } = useReader();
  const roomy = useMedia("(min-width: 768px)");
  const halves = <SegmentedControl label="Reader or Research" value={half} segments={[{ value: "reader", label: "Reader", href: places.reader }, { value: "research", label: "Research", href: places.research }]} size={roomy ? "md" : "sm"} />;
  return (
    <header className="sticky top-0 z-20 h-(--bar-height) border-b border-border bg-(--bar) backdrop-blur-xl backdrop-saturate-150 max-md:bg-background max-md:backdrop-filter-none print:static print:h-auto print:border-0">
      <div className={cn("grid h-full items-center px-(--gutter)", roomy ? "grid-cols-[1fr_auto_1fr] gap-5" : "grid-cols-[minmax(0,1fr)_auto_auto] gap-2")}>
        {/* Side by side where there is room, else one under the other. The label is never left out. */}
        <div className="flex min-w-0 items-center gap-3">
          {roomy && <Mark />}
          <div className="min-w-0 leading-tight lg:flex lg:items-center lg:gap-3">
            <span className="block truncate text-[14px] font-semibold tracking-[-0.02em]" title={title} lang={digest?.lang}>
              {digest?.title ?? title}
            </span>
            <span aria-hidden className="hidden h-4.5 w-px flex-none rotate-[18deg] bg-border-strong lg:block print:hidden" />
            <span className="block truncate text-[11px] text-muted-foreground lg:flex-none lg:text-[13px]">{dataLabel(synthetic)}</span>
          </div>
        </div>
        <div className="no-print">{halves}</div>
        {roomy ? (
          <div className="no-print flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={onFind}
              aria-label="Find a claim, a passage or a tool"
              aria-keyshortcuts="Meta+K Control+K"
              className="mr-1.5 flex h-9 items-center gap-2 rounded-button border border-border bg-panel px-3 text-[13px] text-muted-foreground transition-colors duration-(--dur-state) hover:border-border-strong hover:text-foreground xl:w-58 pointer-coarse:h-11"
            >
              <Search aria-hidden className="size-4 flex-none" strokeWidth={1.75} />
              <span className="hidden flex-1 text-left xl:block">Find a claim or a tool</span>
              <Kbd className="max-lg:hidden">{MOD}</Kbd>
            </button>
            <FilePicker>
              {(choose) => (
                <Tooltip text="Open bundle. The file stays on this device.">
                  <Button variant="ghost" aria-label="Open bundle" onClick={choose} icon={<FolderOpen />} />
                </Tooltip>
              )}
            </FilePicker>
            <ThemeButton />
            <More />
          </div>
        ) : (
          <div className="no-print">
            <PhoneMenu onFind={onFind} />
          </div>
        )}
      </div>
    </header>
  );
}
