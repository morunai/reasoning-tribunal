/**
 * Two to four choices, one of them on. With `href` the choices are places (links in a `nav`), otherwise they are
 * buttons that change what is shown here.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Segment<Value extends string> {
  value: Value;
  label: ReactNode;
  href?: string;
}

export function SegmentedControl<Value extends string>({
  label,
  segments,
  value,
  onChange,
  size = "md",
  fill = false,
  className,
}: {
  /** The name of the group, for screen readers. */
  label: string;
  segments: readonly Segment<Value>[];
  value: Value;
  onChange?: (value: Value) => void;
  size?: "sm" | "md";
  /** Takes the whole width, all segments equal. For phones. */
  fill?: boolean;
  className?: string;
}) {
  const places = segments.some((s) => s.href);
  const Group = places ? "nav" : "div";
  const look = (on: boolean) =>
    cn(
      "flex items-center justify-center rounded-[6px] font-medium whitespace-nowrap text-muted-foreground transition-colors duration-(--dur-state) hover:text-foreground",
      size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-7 px-3.5 text-[13px]",
      "pointer-coarse:h-9",
      fill && "flex-1",
      on && "bg-panel text-strong shadow-[0_0_0_1px_var(--border-strong)] dark:bg-accent",
    );
  return (
    <Group role={places ? undefined : "group"} aria-label={label} className={cn("inline-flex rounded-[9px] border border-border bg-muted p-[3px]", fill && "flex w-full", className)}>
      {segments.map((segment) => {
        const on = segment.value === value;
        return segment.href ? (
          <a key={segment.value} href={segment.href} aria-current={on ? "page" : undefined} className={look(on)}>
            {on && <span aria-hidden className="mr-2 hidden size-1.5 rounded-full bg-primary-fill sm:block" />}
            {segment.label}
          </a>
        ) : (
          <button key={segment.value} type="button" aria-pressed={on} onClick={() => onChange?.(segment.value)} className={look(on)}>
            {segment.label}
          </button>
        );
      })}
    </Group>
  );
}
