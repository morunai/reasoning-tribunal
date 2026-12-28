/** Research: a compact switcher and one tool at a time, with the width that the tool needs. */
import { Suspense, useEffect, useRef } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href, useLocation } from "@/app/router";
import { toolOf, TOOLS, type Tool } from "@/app/tools";
import { useMedia } from "@/app/use-media";
import { Select } from "@/components/shared/select";
import { useEvidence } from "@/evidence/evidence-context";
import { PANEL_BESIDE } from "@/evidence/evidence-panel";
import { cn } from "@/lib/utils";

const GROUPS: Tool["group"][] = ["Follow", "Compare", "Check"];

/** Which run's record the tools show. Texts written after the run keep to the run they were written about. */
function RunPicker({ className }: { className?: string }) {
  const { arms, selected, select } = useArms();
  if (arms.length < 2 || !selected) return null;
  return <Select inline label="Run" className={className} value={selected.id} onChange={select} choices={arms.map((arm) => ({ value: arm.id, code: arm.id, label: arm.kind === "tribunal" ? "with review" : "without review" }))} />;
}

function Link({ tool, current, empty, strip = false }: { tool: Tool; current: boolean; empty: boolean; strip?: boolean }) {
  const { id, label, icon: Icon } = tool;
  return (
    <a
      href={href(`research/${id}`)}
      aria-current={current ? "page" : undefined}
      title={empty ? "Nothing in this bundle" : tool.hint}
      className={cn(
        "flex items-center rounded-control text-muted-foreground transition-colors duration-(--dur-state) hover:bg-muted hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-strong",
        strip ? "h-9 gap-2 px-3 text-[13.5px] whitespace-nowrap pointer-coarse:h-11" : "gap-2.5 px-2.5 py-1.5 text-[14px]",
        empty && !current && "text-faint",
      )}
    >
      <Icon aria-hidden className={cn("size-4 flex-none", current && "text-primary")} strokeWidth={1.75} />
      {label}
    </a>
  );
}

function Sidebar({ current }: { current: Tool }) {
  const { bundle } = useBundle();
  return (
    <div className="no-print w-58 flex-none border-r border-border">
      <div className="sticky top-(--bar-height) flex max-h-[calc(100dvh-var(--bar-height))] flex-col gap-6 overflow-y-auto px-3 py-6">
        <nav aria-label="Research tools" className="space-y-5">
          {GROUPS.map((group) => (
            <div key={group}>
              <p id={`tools-${group}`} className="label mb-1.5 px-2.5 text-faint">
                {group}
              </p>
              <ul aria-labelledby={`tools-${group}`} className="space-y-0.5">
                {TOOLS.filter((tool) => tool.group === group).map((tool) => (
                  <li key={tool.id}>
                    <Link tool={tool} current={tool.id === current.id} empty={!tool.has(bundle)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <RunPicker className="px-2.5" />
      </div>
    </div>
  );
}

function Strip({ current }: { current: Tool }) {
  const { bundle } = useBundle();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const box = list.current;
    const link = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && link) box.scrollLeft = link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  }, [current.id]);
  return (
    <div className="no-print border-b border-border">
      <nav aria-label="Research tools">
        <ul ref={list} className="relative flex gap-1 overflow-x-auto px-(--gutter) py-2 [scrollbar-width:none]">
          {TOOLS.map((tool) => (
            <li key={tool.id} className="flex-none">
              <Link strip tool={tool} current={tool.id === current.id} empty={!tool.has(bundle)} />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function Workspace() {
  const tool = toolOf(useLocation().path) ?? TOOLS[0]!;
  const wide = useMedia(PANEL_BESIDE);
  const { current, pinned } = useEvidence();
  const View = tool.view;
  return (
    <div className="workspace min-h-[calc(100dvh-var(--bar-height))] min-[1100px]:flex">
      {wide ? <Sidebar current={tool} /> : <Strip current={tool} />}
      {/* The panel floats, so a tool makes room for it: a table or a canvas is no use when it is half covered. */}
      <div className={cn("min-w-0 flex-1 px-(--gutter) pt-6 pb-20 min-[1100px]:px-9 min-[1100px]:pt-7", wide && (current || pinned) && "pr-[calc(var(--panel-width)+36px)]!")}>
        {!wide && <RunPicker className="no-print mb-5" />}
        <div className="@container max-w-[96rem]">
          <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
            <View key={tool.id} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
