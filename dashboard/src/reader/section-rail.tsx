/** The way through the Reader: a list beside the text where there is room, a button with a sheet where there is not. */
import { ListTree } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { href } from "@/app/router";
import { goToPart } from "@/app/scroll";
import { useCurrent } from "@/app/use-current";
import { Sheet } from "@/components/ui/knowns/sheet";
import type { PresentSection } from "./parts";

const plain = (event: MouseEvent) => !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0;

function Links({ sections, current, onGo, large = false }: { sections: readonly PresentSection[]; current: string | null; onGo: (id: string) => void; large?: boolean }) {
  return (
    <ol className={large ? "" : "border-l border-border"}>
      {sections.map(({ id, label }) => (
        <li key={id}>
          <a
            href={href("reader", { part: id })}
            aria-current={current === id ? "location" : undefined}
            onClick={(event) => {
              if (!plain(event)) return;
              event.preventDefault();
              onGo(id);
            }}
            className={
              large
                ? "flex min-h-12 items-center rounded-control px-3 text-[16px] text-muted-foreground aria-[current=location]:bg-accent aria-[current=location]:font-medium aria-[current=location]:text-strong"
                : "-ml-px block border-l border-transparent py-1.5 pl-4 text-[13.5px] leading-snug text-muted-foreground transition-colors duration-(--dur-state) hover:text-foreground aria-[current=location]:border-primary-fill aria-[current=location]:font-medium aria-[current=location]:text-strong"
            }
          >
            {label}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Beside the sections, from 1100 px on. */
export function SectionRail({ sections }: { sections: readonly PresentSection[] }) {
  const current = useCurrent(sections.map((s) => s.id));
  return (
    <nav aria-label="Parts of this page" className="reader-rail no-print">
      <Links sections={sections} current={current} onGo={(id) => goToPart(id, { focus: false })} />
    </nav>
  );
}

/** Below 1100 px: where the reader is, and the list on demand. */
export function ContentsButton({ sections }: { sections: readonly PresentSection[] }) {
  const [open, setOpen] = useState(false);
  const current = useCurrent(sections.map((s) => s.id));
  const at = Math.max(0, sections.findIndex((s) => s.id === current));
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex justify-center min-[1100px]:hidden">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Contents. You are at ${sections[at]!.label}`}
        onClick={() => setOpen(true)}
        className="float pointer-events-auto flex h-11 max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full! px-4.5 text-[14px] font-medium"
      >
        <ListTree aria-hidden className="size-4 flex-none text-muted-foreground" />
        <span className="truncate">{sections[at]!.label}</span>
        <span aria-hidden className="machine text-[12px] text-faint">
          {at + 1}/{sections.length}
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen} side="bottom" title="Contents" className="pointer-events-auto rounded-t-float border-border-strong" bodyClassName="px-3 pt-1 pb-5">
        <nav aria-label="Contents">
          <Links
            large
            sections={sections}
            current={sections[at]!.id}
            onGo={(id) => {
              setOpen(false);
              // After the sheet has given the focus back and lets the page scroll again.
              requestAnimationFrame(() => goToPart(id));
            }}
          />
        </nav>
      </Sheet>
    </div>
  );
}
