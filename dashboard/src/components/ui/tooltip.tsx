/** A few words about a control, on hover and on focus. Never the only place where something is said. */
import { useId, useRef, type ReactNode } from "react";

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const show = (anchor: HTMLElement) => {
    const box = tip.current;
    if (!box) return;
    box.showPopover();
    const r = (anchor.firstElementChild ?? anchor).getBoundingClientRect();
    const below = r.bottom + 8 + box.offsetHeight < window.innerHeight;
    box.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - box.offsetWidth / 2, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${below ? r.bottom + 8 : r.top - box.offsetHeight - 8}px`;
  };
  const hide = () => tip.current?.matches(":popover-open") && tip.current.hidePopover();
  return (
    <span
      className="contents"
      aria-describedby={id}
      onPointerEnter={(event) => event.pointerType === "mouse" && show(event.currentTarget)}
      onPointerLeave={hide}
      onFocus={(event) => event.target.matches(":focus-visible") && show(event.currentTarget)}
      onBlur={hide}
      onKeyDown={(event) => event.key === "Escape" && hide()}
      onClick={hide}
    >
      {children}
      <span ref={tip} id={id} role="tooltip" popover="manual" className="fixed inset-auto m-0 max-w-64 rounded-control bg-button px-2.5 py-1.5 text-[12.5px] leading-snug text-button-foreground">
        {text}
      </span>
    </span>
  );
}
