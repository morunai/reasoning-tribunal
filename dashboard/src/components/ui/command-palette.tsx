/**
 * A search field and a list, by keyboard first: the arrows move, Enter opens, Escape closes. It knows nothing about
 * bundles; `src/app/palette.tsx` fills it. The ARIA combobox pattern on a native dialog.
 */
import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Kbd } from "./kbd";

export interface Command {
  id: string;
  label: string;
  /** Quiet words at the right: what kind of thing it is, or where it leads. */
  meta?: ReactNode;
  icon?: ReactNode;
  /** The language of the label, when it comes from a digest. */
  lang?: string;
  onSelect: () => void;
}

export interface CommandGroup {
  name: string;
  commands: readonly Command[];
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The name of the dialog. */
  label: string;
  placeholder: string;
  /** What to list for a query; for an empty one, what is offered at first. `total` when more was found than is listed. */
  search: (query: string) => { groups: readonly CommandGroup[]; total?: number };
  empty: (query: string) => ReactNode;
}

function List({ query, search, empty, onDone }: Pick<CommandPaletteProps, "search" | "empty"> & { query: string; onDone: (then: () => void) => void }) {
  const id = useId();
  const { groups, total } = useMemo(() => search(query), [search, query]);
  const flat = groups.flatMap((g) => g.commands);
  const [active, setActive] = useState(0);
  const [asked, setAsked] = useState(query);
  if (asked !== query) {
    setAsked(query);
    setActive(0);
  }
  const at = Math.min(active, flat.length - 1);
  const list = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  useEffect(() => {
    const field = list.current?.closest("dialog")?.querySelector("input");
    field?.setAttribute("aria-controls", `${id}-list`);
    if (at >= 0) field?.setAttribute("aria-activedescendant", `${id}-${at}`);
    else field?.removeAttribute("aria-activedescendant");
    if (byKey.current) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: "nearest" });
    byKey.current = false;
  }, [id, at]);
  // The keys are pressed in the field, which has the focus all the time.
  useLayoutEffect(() => {
    const dialog = list.current?.closest("dialog");
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing || !flat.length) return;
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: Math.min(at + 8, flat.length - 1), PageUp: Math.max(at - 8, 0) }[event.key];
      if (to !== undefined) {
        event.preventDefault();
        byKey.current = true;
        setActive((to + flat.length) % flat.length);
      } else if (event.key === "Enter") {
        event.preventDefault();
        onDone(flat[at]!.onSelect);
      }
    };
    dialog?.addEventListener("keydown", onKey);
    return () => dialog?.removeEventListener("keydown", onKey);
  });
  let n = -1;
  const rows = flat.length;
  return (
    <>
      <div ref={list} id={`${id}-list`} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {groups.map((group, g) =>
          group.commands.length ? (
            <div key={group.name} role="group" aria-labelledby={`${id}-g${g}`}>
              <p id={`${id}-g${g}`} className="label px-2.5 pt-3 pb-1.5 text-faint">
                {group.name}
              </p>
              {group.commands.map((command) => {
                const i = ++n;
                return (
                  <div
                    key={command.id}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={i === at}
                    onPointerMove={() => i !== at && setActive(i)}
                    onClick={() => onDone(command.onSelect)}
                    className={cn("flex min-h-10.5 cursor-pointer items-center gap-3 rounded-[9px] px-2.5 py-1.5 text-[14.5px] leading-snug pointer-coarse:min-h-12", i === at && "bg-accent text-strong")}
                  >
                    <span aria-hidden className="grid w-4 flex-none place-items-center text-muted-foreground [&_svg]:size-4">
                      {command.icon}
                    </span>
                    {/* A long note stands below the name where there is no room beside it. */}
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 sm:flex-nowrap">
                      <span lang={command.lang} className="line-clamp-2 min-w-0 grow sm:flex-1">
                        {command.label}
                      </span>
                      {command.meta && <span className="type-note flex-none truncate text-faint sm:max-w-[45%]">{command.meta}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null,
        )}
        {!rows && <p className="type-small px-2.5 py-6 text-muted-foreground">{empty(query)}</p>}
      </div>
      <div className="type-note flex flex-none items-center gap-4 border-t border-border px-4.5 py-2.5 text-muted-foreground">
        <span className="flex items-center gap-1.5 pointer-coarse:hidden">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> Move
        </span>
        <span className="flex items-center gap-1.5 pointer-coarse:hidden">
          <Kbd>
            <CornerDownLeft className="size-3" />
          </Kbd>
          Open
        </span>
        <span role="status" className="ml-auto">
          {query.trim() && (total !== undefined && total > rows ? `${rows} of ${total} results; type more to narrow them` : `${rows} ${rows === 1 ? "result" : "results"}`)}
        </span>
      </div>
    </>
  );
}

export function CommandPalette({ open, onOpenChange, label, placeholder, search, empty }: CommandPaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  // Before the next key arrives, or a fast typist would lose the first letters.
  useLayoutEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open && !box.open) {
      opener.current = document.activeElement as HTMLElement | null;
      box.showModal();
    }
  }, [open]);
  const close = () => {
    dialog.current?.close();
    setQuery("");
    onOpenChange(false);
    opener.current?.focus({ preventScroll: true });
  };
  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === event.currentTarget && close()}
      onKeyDown={(event: KeyboardEvent) => {
        // Keeps Escape from closing the evidence panel as well.
        if (event.key === "Escape") event.stopPropagation();
      }}
      className="float pop-in fixed top-3 mx-auto mb-0 max-h-[calc(100dvh-1.5rem)] w-[min(41rem,calc(100vw-1.5rem))] max-w-none flex-col overflow-hidden p-0 text-foreground backdrop:bg-(--veil) backdrop:backdrop-blur-[5px] open:flex sm:top-[14vh] sm:max-h-[min(38rem,72vh)]"
    >
      <label className="flex h-14.5 flex-none items-center gap-3 border-b border-border px-4.5">
        <Search aria-hidden className="size-4.5 flex-none text-muted-foreground" strokeWidth={1.75} />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-label={placeholder}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[17px] tracking-[-0.01em] outline-none placeholder:text-faint"
        />
        <button type="button" onClick={close} aria-label="Close" className="rounded-[5px]">
          <Kbd className="pointer-coarse:grid">Esc</Kbd>
        </button>
      </label>
      <List
        query={query}
        search={search}
        empty={empty}
        onDone={(then) => {
          close();
          // After the focus is back on the opener, so that whatever opens next knows where to return it.
          requestAnimationFrame(then);
        }}
      />
    </dialog>
  );
}
