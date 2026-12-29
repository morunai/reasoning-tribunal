/** A list to choose one value from: the ARIA combobox pattern without typing, drawn in the top layer. */
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Choice {
  value: string;
  label: string;
  /** Mono text in front of the label, for references and ids. */
  code?: string;
  /** Choices with the same group stand together under its name. */
  group?: string;
}

export function Select({
  label,
  value,
  choices,
  onChange,
  labelHidden = false,
  inline = false,
  wrap = false,
  className,
}: {
  label: ReactNode;
  value: string;
  choices: Choice[];
  onChange: (value: string) => void;
  labelHidden?: boolean;
  /** Label beside the box instead of above it. */
  inline?: boolean;
  /** Labels that are sentences: they run over several lines and are not cut. */
  wrap?: boolean;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = choices.findIndex((c) => c.value === value);
  const current = choices[selected];

  const show = () => {
    setActive(Math.max(0, selected));
    setOpen(true);
  };
  const pick = (index: number) => {
    setOpen(false);
    const choice = choices[index];
    if (choice && choice.value !== value) onChange(choice.value);
  };

  useLayoutEffect(() => {
    const box = list.current;
    const anchor = button.current;
    if (!open || !box || !anchor) return;
    box.showPopover();
    const r = anchor.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 220 && r.top > below;
    const width = Math.min(Math.max(r.width, box.scrollWidth), window.innerWidth - 16, 480);
    Object.assign(box.style, {
      minWidth: `${Math.min(r.width, window.innerWidth - 16)}px`,
      maxWidth: `${Math.min(480, window.innerWidth - 16)}px`,
      maxHeight: `${Math.min(384, up ? r.top - 12 : below)}px`,
      left: `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`,
      top: up ? "auto" : `${r.bottom + 4}px`,
      bottom: up ? `${window.innerHeight - r.top + 4}px` : "auto",
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && (list.current?.contains(event.target) || button.current?.contains(event.target))) return;
      setOpen(false);
    };
    // The list stands at a fixed place, so it goes when the button moves away from it.
    const top = button.current?.getBoundingClientRect().top;
    const onScroll = (event: Event) => button.current?.getBoundingClientRect().top !== top && close(event);
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;
    if (event.metaKey || event.ctrlKey) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    const last = choices.length - 1;
    const move: Record<string, number> = {
      ArrowDown: Math.min(last, active + 1),
      ArrowUp: Math.max(0, active - 1),
      PageDown: Math.min(last, active + 10),
      PageUp: Math.max(0, active - 10),
      Home: 0,
      End: last,
    };
    if (key in move) {
      event.preventDefault();
      setActive(move[key]!);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      pick(active);
    } else if (key === "Escape") {
      // The evidence panel closes on Escape too; this one is for the list.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (key === "Tab") {
      setOpen(false);
    } else if (key.length === 1) {
      const now = event.timeStamp;
      const text = (now - typed.current.at < 700 ? typed.current.text : "") + key.toLowerCase();
      typed.current = { text, at: now };
      const hit = choices.findIndex((c) => `${c.code ?? c.label}`.toLowerCase().startsWith(text));
      if (hit >= 0) setActive(hit);
    }
  };

  return (
    <div className={cn("min-w-0", inline && "flex items-center gap-2", className)}>
      <span id={`${id}-label`} className={cn("label text-muted-foreground", labelHidden ? "sr-only" : !inline && "mb-1 block")}>
        {label}
      </span>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn("field flex w-full items-center gap-2 text-left", inline && "h-8 w-auto", wrap && "h-auto min-h-[2.125rem] py-1.5 pointer-coarse:min-h-11", open && "border-foreground")}
      >
        {current?.code && <span className="font-mono text-[13px] text-foreground">{current.code}</span>}
        <span className={cn("min-w-0 flex-1", !wrap && "truncate")}>{current?.label ?? "Choose"}</span>
        <ChevronDown aria-hidden className="size-3.5 flex-none text-muted-foreground" />
      </button>
      {open && (
        <div
          ref={list}
          popover="manual"
          role="listbox"
          id={`${id}-list`}
          aria-labelledby={`${id}-label`}
          // Keeps the focus on the button while the list is used with the pointer.
          onMouseDown={(event) => event.preventDefault()}
          className="fixed inset-auto m-0 float overflow-y-auto rounded-panel! p-1 text-[14px] text-foreground"
        >
          {choices.map((choice, i) => (
            <div key={choice.value} role="presentation">
              {choice.group && choice.group !== choices[i - 1]?.group && (
                <div role="presentation" className="label px-2 pt-2.5 pb-1 text-muted-foreground">
                  {choice.group}
                </div>
              )}
              <div
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === selected}
                onPointerMove={() => active !== i && setActive(i)}
                onClick={() => pick(i)}
                className={cn(
                  "flex cursor-pointer items-baseline gap-2 rounded-[8px] px-2.5 py-1.5 pointer-coarse:py-2.5",
                  i === active && "bg-accent text-accent-foreground",
                  i === selected && "font-medium text-strong",
                )}
              >
                {choice.code && <span className="font-mono text-[13px] whitespace-nowrap">{choice.code}</span>}
                <span className={wrap ? "min-w-0" : "truncate"}>{choice.label}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
