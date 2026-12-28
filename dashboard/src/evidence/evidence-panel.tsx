/**
 * The evidence behind one object. Beside the page on wide screens, where the page stays usable; over it on narrower
 * ones, from the side or, on phones, from below. Closing it gives back the focus and the scroll position.
 */
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Copy, Pin, PinOff, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { useLocation } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { Facts } from "@/components/shared/layout";
import { LayerMark } from "@/components/shared/layer-mark";
import { LongText } from "@/components/shared/long-text";
import { Button, ButtonLink } from "@/components/ui/button";
import { Sheet, shouldDismiss } from "@/components/ui/knowns/sheet";
import { KIND } from "@/lib/labels";
import type { Resolved } from "@/lib/resolver";
import { cn } from "@/lib/utils";
import { useReader } from "@/reader/reader-context";
import { claimOf, Details, Status } from "./details";
import { useEvidence } from "./evidence-context";
import { researchHref } from "./research-link";

/** Pulls the sheet down by its head. */
function usePull(onDismiss: (() => void) | undefined) {
  const start = useRef<{ y: number; last: number; at: number; speed: number } | null>(null);
  if (!onDismiss) return {};
  const sheet = (event: PointerEvent<HTMLElement>) => event.currentTarget.closest("dialog");
  const end = (event: PointerEvent<HTMLElement>) => {
    const [from, dialog] = [start.current, sheet(event)];
    start.current = null;
    if (!from || !dialog) return;
    dialog.removeAttribute("data-dragging");
    if (event.type === "pointerup" && shouldDismiss(event.clientY - from.y, dialog.offsetHeight, from.speed)) onDismiss();
    else dialog.style.removeProperty("--kn-sheet-drag");
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || (event.target as Element).closest("button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = { y: event.clientY, last: event.clientY, at: event.timeStamp, speed: 0 };
      sheet(event)?.setAttribute("data-dragging", "");
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const from = start.current;
      if (!from) return;
      if (event.timeStamp > from.at) from.speed = (event.clientY - from.last) / (event.timeStamp - from.at);
      from.last = event.clientY;
      from.at = event.timeStamp;
      sheet(event)?.style.setProperty("--kn-sheet-drag", `${Math.max(0, event.clientY - from.y)}px`);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

/** The exact words of the input behind an object, or null when it quotes none. */
function quoteOf(target: Resolved): string | null {
  switch (target.kind) {
    case "entry":
      return target.data.text;
    case "finding":
    case "statement":
    case "ledger_item":
    case "challenge":
      return target.data.quotes.map((quote) => quote.text).join("\n\n") || null;
    default:
      return null;
  }
}

function CopyQuote({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button variant="secondary" icon={copied ? <Check /> : <Copy />} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>
      <span aria-live="polite">{copied ? "Copied" : "Copy quote"}</span>
    </Button>
  );
}

function Dossier({ target, title, actions, takeFocus = false, onPull }: { target: Resolved; title: ReactNode; actions: ReactNode; takeFocus?: boolean; onPull?: () => void }) {
  const pull = usePull(onPull);
  const { bundle } = useBundle();
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus({ preventScroll: true });
    if (body.current) body.current.scrollTop = 0;
  }, [target.id, takeFocus]);
  const [claim, rest] = claimOf(target);
  const quote = quoteOf(target);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-object={target.id} data-current-object={takeFocus || undefined}>
      <div {...pull} className={cn("flex-none border-b border-border", onPull && "cursor-grab touch-none")}>
        {onPull && <div aria-hidden className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-border-strong" />}
        <div className="flex items-center gap-0.5 py-2.5 pr-3 pl-6">
          <p className="label min-w-0 flex-1 truncate text-muted-foreground">{title}</p>
          {actions}
        </div>
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-8">
        {/* References inside an object belong to the run it comes from. */}
        <ArmScope arm={target.arm ?? bundle.bundle.primary_arm}>
          <div key={target.id} className="appear">
            <h2 ref={heading} tabIndex={-1} className="type-section">
              <span className="label mb-1.5 block text-muted-foreground">{KIND[target.kind]}</span>
              {claim}
            </h2>
            {rest && <LongText text={rest} by="paragraph" rest="The rest of the recorded words" className="type-small mt-3 whitespace-pre-line text-muted-foreground" />}
            <div className="mt-3 mb-6 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <LayerMark origin={target.origin} />
              <Status target={target} />
            </div>
            <Details target={target} />
            <div className="mt-2 border-t border-border pt-4">
              <Facts
                items={[
                  ["On record as", <span className="machine">{target.ref}</span>],
                  ...(target.arm ? ([["In run", <span className="machine">{target.arm}</span>]] as [string, ReactNode][]) : []),
                ]}
              />
            </div>
          </div>
        </ArmScope>
      </div>
      <div className="flex flex-none gap-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ButtonLink href={researchHref(target, bundle.bundle.primary_arm)} className="flex-1" iconRight={<ArrowRight />}>
          Follow it in Research
        </ButtonLink>
        {quote && <CopyQuote key={target.id} text={quote} />}
      </div>
    </div>
  );
}

function Current({ canPin, onPull }: { canPin: boolean; onPull?: () => void }) {
  const { current, back, close, replace, pinned, pin } = useEvidence();
  const { citations } = useReader();
  const reading = !useLocation().path.startsWith("research");
  if (!current) return null;
  // In the Reader the panel can walk along the numbers of the page.
  const sources = reading ? citations.list().filter((c) => c.target) : [];
  const at = sources.findIndex((c) => c.target!.id === current.id);
  const step = (by: 1 | -1) => {
    const next = sources[at + by];
    if (next) replace(next.target!.id);
  };
  const tool = { variant: "ghost", size: "sm" } as const;
  return (
    <Dossier
      target={current}
      takeFocus
      onPull={onPull}
      title={
        at >= 0 ? (
          <>
            Source <span className="machine">{sources[at]!.number}</span>
          </>
        ) : (
          "Evidence"
        )
      }
      actions={
        <>
          {back && <Button {...tool} aria-label="Back to the previous object" title="Back" onClick={back} icon={<ArrowLeft />} />}
          {at >= 0 && (
            <>
              <Button {...tool} aria-label="Previous source" title="Previous source" aria-disabled={at === 0} className="aria-disabled:opacity-40" onClick={() => step(-1)} icon={<ChevronUp />} />
              <Button {...tool} aria-label="Next source" title="Next source" aria-disabled={at === sources.length - 1} className="aria-disabled:opacity-40" onClick={() => step(1)} icon={<ChevronDown />} />
            </>
          )}
          {canPin && !reading && pinned?.id !== current.id && (
            <Button
              {...tool}
              aria-label="Pin this object"
              title="Pin: keep it open while you look at others"
              onClick={() => {
                pin(current.id);
                // The button goes away, and the object stays the current one.
                focusAfter(() => document.querySelector<HTMLElement>("[data-current-object] h2"));
              }}
              icon={<Pin />}
            />
          )}
          <Button {...tool} aria-label="Close evidence" title="Close (Escape)" onClick={close} icon={<X />} />
        </>
      }
    />
  );
}

export const PANEL_BESIDE = "(min-width: 1100px)";

export function EvidencePanel() {
  const wide = useMedia(PANEL_BESIDE);
  const phone = useMedia("(max-width: 767px)");
  const { current, pinned, pin, close } = useEvidence();
  const { path, params } = useLocation();
  const open = current !== null;

  // On a narrow screen the sheet covers the page, so going to another place closes it.
  const place = `${path}?${params}`;
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current !== place && !wide && open) close();
    shown.current = place;
  }, [place, wide, open, close]);

  useEffect(() => {
    if (!open || !wide) return;
    const onKey = (event: KeyboardEvent) => {
      // An open dialog, such as the palette, takes Escape first.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open], :popover-open")) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, wide, close]);

  if (wide) {
    const both = pinned && current && pinned.id !== current.id;
    if (!open && !pinned) return null;
    return (
      <aside
        aria-label="Evidence"
        className="float no-print slide-in fixed top-[calc(var(--bar-height)+12px)] right-3 bottom-3 z-30 flex w-(--panel-width) flex-col divide-y divide-border-strong overflow-hidden"
      >
        {pinned && (both || !current) && (
          <Dossier
            target={pinned}
            title="Pinned"
            actions={
              <Button
                variant="ghost"
                size="sm"
                aria-label="Unpin"
                title="Unpin"
                onClick={() => {
                  pin(null);
                  focusAfter(() => document.querySelector<HTMLElement>("[data-current-object] h2") ?? document.querySelector("main:not([hidden])"));
                }}
                icon={<PinOff />}
              />
            }
          />
        )}
        <Current canPin />
      </aside>
    );
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      label="Evidence"
      side={phone ? "bottom" : "right"}
      bare
      closeOnLink
      className={phone ? "h-[82dvh] rounded-t-float border-border-strong" : "w-[min(30rem,calc(100vw-3rem))] border-border-strong"}
    >
      {open && <Current canPin={false} onPull={phone ? close : undefined} />}
    </Sheet>
  );
}
