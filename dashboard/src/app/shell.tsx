import { FolderOpen, Menu, Monitor, Moon, Search as SearchIcon, Sun } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/knowns/button";
import { Kbd } from "@/components/ui/knowns/kbd";
import { Sheet } from "@/components/ui/knowns/sheet";
import { OriginTag } from "@/components/shared/origin";
import { Select } from "@/components/shared/select";
import { useInspector } from "@/inspector/inspector-context";
import { InspectorPanel } from "@/inspector/inspector-panel";
import { cn } from "@/lib/utils";
import { useArms } from "./arm-context";
import { useBundle } from "./bundle-context";
import { FilePicker } from "./open-bundle";
import { href, useLocation } from "./router";
import { ROUTES, routeOf, type Route } from "./routes";
import { Search } from "./search";
import { useStill, useTheme, type Theme } from "./settings";
import { useMedia } from "./use-media";

const GROUPS: Route["group"][] = ["Case", "Interpretation", "Experiment", "Reports"];

function NavLinks({ current }: { current: string }) {
  return GROUPS.map((group) => (
    <div key={group} className="mb-4">
      <p id={`nav-${group}`} className="label mb-1 px-3 text-muted-foreground">
        {group}
      </p>
      <ul aria-labelledby={`nav-${group}`}>
        {ROUTES.filter((route) => route.group === group).map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <a
              href={href(path)}
              aria-current={current === path ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 border-l-2 border-transparent px-3 py-1.5 text-[13.5px] text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:py-2.5",
                "aria-[current=page]:border-primary aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground",
              )}
            >
              <Icon aria-hidden className="size-4 flex-none opacity-70" strokeWidth={1.75} />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  ));
}

const THEMES: [Theme, string, typeof Sun][] = [
  ["system", "System theme", Monitor],
  ["light", "Light theme", Sun],
  ["dark", "Dark theme", Moon],
];

function ThemeToggle() {
  const [theme, choose] = useTheme();
  return (
    <div role="group" aria-label="Theme" className="flex border border-border">
      {THEMES.map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => choose(value)}
          className="flex h-7 w-8 items-center justify-center text-muted-foreground not-first:border-l not-first:border-border hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground pointer-coarse:h-10 pointer-coarse:w-11"
        >
          <Icon aria-hidden className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

/** Whether the data on screen is invented or private. Always visible, also on narrow screens and in print. */
export function DataLabel({ synthetic }: { synthetic: boolean }) {
  return (
    <span className="label inline-flex items-center gap-1.5 text-foreground">
      <span aria-hidden className={cn("size-1.5 border border-primary", !synthetic && "bg-primary")} />
      {synthetic ? "Synthetic demonstration data" : "Private data: loaded from this device"}
    </span>
  );
}

function ArmPicker() {
  const { arms, selected, select } = useArms();
  if (arms.length < 2 || !selected) return null;
  return (
    <Select
      inline
      label="Run"
      value={selected.id}
      onChange={select}
      choices={arms.map((arm) => ({ value: arm.id, code: arm.id, label: arm.kind === "tribunal" ? "with review" : "without review" }))}
    />
  );
}

/** One quiet line at the bottom: what is loaded, and which layer the reader is looking at. */
function StatusLine({ route }: { route: Route }) {
  const { bundle } = useBundle();
  const { selected } = useArms();
  const { current } = useInspector();
  const [still, setStill] = useStill();
  const { params } = useLocation();
  const layer = current?.origin ?? (typeof route.layer === "function" ? route.layer(params) : route.layer);
  const item = "flex items-center gap-1.5 whitespace-nowrap";
  // Below the width at which the shell becomes narrow, the case, the run and the data label stand in the header only.
  return (
    <footer aria-label="Status" className="no-print label flex flex-none items-center gap-x-5 overflow-x-auto border-t border-border bg-panel px-3 py-1 text-muted-foreground pointer-coarse:py-2.5">
      <span className={cn(item, "max-[900px]:hidden")}>
        Case <span className="max-w-60 truncate text-foreground">{bundle.bundle.title}</span>
      </span>
      <span className={cn(item, "max-[900px]:hidden")}>
        Run <span className="text-foreground">{selected?.id ?? "none"}</span>
      </span>
      <span className={cn(item, "max-[900px]:hidden")}>
        Data <span className="text-foreground">{bundle.bundle.synthetic ? "synthetic" : "private"}</span>
      </span>
      <span className={item}>
        Layer {layer === "mixed" ? <span className="text-foreground">several, marked</span> : <OriginTag origin={layer} />}
      </span>
      <button type="button" aria-pressed={still} onClick={() => setStill(!still)} className={cn(item, "ml-auto uppercase hover:text-foreground")}>
        <span aria-hidden className={cn("size-2 border border-current", still && "bg-current")} />
        Reduce motion
      </button>
    </footer>
  );
}

export function Shell() {
  const { bundle } = useBundle();
  const { path } = useLocation();
  const route = routeOf(path);
  const wide = useMedia("(min-width: 900px)");
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const main = useRef<HTMLElement>(null);

  // The title names the view only. Browsers keep titles in their history, and a bundle's title can be private.
  useEffect(() => {
    document.title = `${route.label} | Reasoning Tribunal results`;
  }, [route.label]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (main.current) main.current.scrollTop = 0;
    main.current?.focus({ preventScroll: true });
  }, [route.path]);

  const View = route.view;
  return (
    <div className="app-frame flex h-dvh flex-col">
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="sr-only z-50 bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:border focus:border-primary"
      >
        Skip to content
      </a>
      <header className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border bg-panel px-3 py-2 print:border-0 print:bg-transparent print:px-0">
        {!wide && <Button className="no-print" variant="ghost" size="sm" aria-label="Open navigation" onClick={() => setMenu(true)} icon={<Menu />} />}
        <div className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-x-4 gap-y-0.5">
          <span className="max-w-full truncate text-[15px] font-semibold tracking-[-0.01em]" title={bundle.bundle.title}>
            {bundle.bundle.title}
          </span>
          <DataLabel synthetic={bundle.bundle.synthetic} />
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <ArmPicker />
          <Button variant="secondary" size="sm" onClick={() => setSearch(true)} icon={<SearchIcon />} aria-label="Search" aria-keyshortcuts="Meta+K Control+K">
            {wide ? (
              <>
                Search <Kbd size="sm">{/mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘K" : "Ctrl K"}</Kbd>
              </>
            ) : undefined}
          </Button>
          <FilePicker>
            {(choose) => (
              <Button variant="secondary" size="sm" onClick={choose} icon={<FolderOpen />} aria-label="Open bundle">
                {wide ? "Open bundle" : undefined}
              </Button>
            )}
          </FilePicker>
          {wide && <ThemeToggle />}
        </div>
      </header>
      <div className="app-frame flex min-h-0 flex-1">
        {wide && (
          <nav aria-label="Views" className="no-print w-52 flex-none overflow-y-auto border-r border-border bg-panel py-4">
            <NavLinks current={route.path} />
          </nav>
        )}
        <main
          ref={main}
          id="main"
          tabIndex={-1}
          // Positioned, so that hidden text for screen readers stays inside and does not stretch the page.
          className="app-main relative min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 print:static print:p-0"
        >
          <div className="@container max-w-[78rem]">
            <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
              <View key={route.path} />
            </Suspense>
          </div>
        </main>
        <InspectorPanel />
      </div>
      <StatusLine route={route} />
      {!wide && (
        <Sheet open={menu} onOpenChange={setMenu} side="top" title="Views" closeOnLink className="max-w-none sm:max-w-none" bodyClassName="px-3 pb-5">
          <nav aria-label="Views">
            <NavLinks current={route.path} />
          </nav>
          <div className="flex items-center justify-between px-2">
            <span className="text-[12px] text-muted-foreground">Theme</span>
            <ThemeToggle />
          </div>
        </Sheet>
      )}
      <Search open={search} onOpenChange={setSearch} />
    </div>
  );
}

export function Frame({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-3xl px-5 py-16">{children}</main>;
}
