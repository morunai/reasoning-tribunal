/** The way through the changes: a list beside the window where there is room, a menu with arrows above it where there is not. */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type MouseEvent } from "react";
import { focusAfter } from "@/app/focus";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { changeHref } from "./address";
import type { ReviewItem } from "./model";
import { StandingGlyph } from "./parts";

interface Props {
  items: readonly ReviewItem[];
  chosen: string;
  onChoose: (key: string) => void;
}

/** So many others are listed at first. */
const FIRST = 9;

const plain = (event: MouseEvent) => !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0;

export function ChangeList({ items, chosen, onChoose, className }: Props & { className?: string }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement>(null);
  const told = items.filter((i) => i.told);
  const others = items.filter((i) => !i.told);
  // One that the address names is never hidden behind the button.
  const whole = all || others.length <= FIRST + 1 || others.findIndex((i) => i.key === chosen) >= FIRST;
  const shown = whole ? others : others.slice(0, FIRST);
  const rows = (list: readonly ReviewItem[]) => (
    <ul>
      {list.map((item) => {
        const on = item.key === chosen;
        return (
          <li key={item.key}>
            <a
              href={changeHref(item.key)}
              aria-current={on ? "true" : undefined}
              onClick={(event) => {
                if (!plain(event)) return;
                event.preventDefault();
                onChoose(item.key);
              }}
              className={cn(
                "flex items-start gap-2.5 rounded-control px-3 py-2 text-[13.5px] leading-snug text-muted-foreground transition-colors duration-(--dur-state) hover:bg-muted hover:text-foreground",
                on && "is-chosen bg-accent text-strong hover:bg-accent hover:text-strong",
              )}
            >
              <span className="flex h-[1.375em] items-center">
                <StandingGlyph value={item.standing} />
              </span>
              <span lang={item.lang} className="line-clamp-2 min-w-0">
                {item.title}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
  const title = "label px-3 pb-2 text-muted-foreground";
  return (
    <nav ref={box} aria-label="Recorded changes" className={cn("p-3 pt-5", className)}>
      {told.length > 0 && (
        <>
          <p className={title}>In plain words</p>
          {rows(told)}
        </>
      )}
      {others.length > 0 && (
        <>
          <p className={cn(title, told.length > 0 && "mt-6")}>{told.length ? "All other recorded changes" : plural(others.length, "recorded change")}</p>
          {rows(shown)}
        </>
      )}
      {!whole && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1"
          onClick={() => {
            setAll(true);
            focusAfter(() => box.current?.querySelectorAll<HTMLElement>("a")[told.length + FIRST]);
          }}
        >
          Show all {others.length}
        </Button>
      )}
    </nav>
  );
}

export function ChangePicker({ items, chosen, onChoose, className }: Props & { className?: string }) {
  const at = items.findIndex((i) => i.key === chosen);
  const go = (step: number) => items[at + step] && onChoose(items[at + step]!.key);
  const groups = items.some((i) => i.told);
  return (
    <div className={cn("no-print flex items-end gap-2 border-b border-border p-3", className)}>
      <Select
        className="flex-1"
        label={`Change ${at + 1} of ${items.length}`}
        value={chosen}
        onChange={onChoose}
        choices={items.map((i) => ({ value: i.key, label: i.title, group: groups ? (i.told ? "In plain words" : "All other recorded changes") : undefined }))}
      />
      <Button variant="secondary" icon={<ChevronLeft />} aria-label="Previous change" disabled={at <= 0} onClick={() => go(-1)} className="w-9 px-0 pointer-coarse:w-11" />
      <Button variant="secondary" icon={<ChevronRight />} aria-label="Next change" disabled={at >= items.length - 1} onClick={() => go(1)} className="w-9 px-0 pointer-coarse:w-11" />
    </div>
  );
}
