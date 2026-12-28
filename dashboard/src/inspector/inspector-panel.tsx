import { ArrowLeft, Pin, PinOff, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { useLocation } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { Button } from "@/components/ui/knowns/button";
import { Sheet } from "@/components/ui/knowns/sheet";
import { KindGlyph } from "@/components/shared/ref-link";
import { KIND } from "@/lib/labels";
import type { Resolved } from "@/lib/resolver";
import { Details } from "./details";
import { useInspector } from "./inspector-context";

/** The file on one object. */
function Dossier({ target, actions, takeFocus = false }: { target: Resolved; actions: ReactNode; takeFocus?: boolean }) {
  const { bundle } = useBundle();
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus({ preventScroll: true });
    if (body.current) body.current.scrollTop = 0;
  }, [target.id, takeFocus]);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-current-object={takeFocus || undefined}>
      <div className="flex flex-none items-start gap-1 border-b border-border bg-panel py-2 pr-2 pl-4">
        <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <span className="label block text-muted-foreground">
            {KIND[target.kind]}{" "}
          </span>
          {/* The brackets close in each time another object is opened. */}
          <span key={target.id} className="brackets mt-1 mb-0.5 inline-flex max-w-full items-center gap-2 px-2.5 py-1 font-mono text-[15px] font-medium">
            <KindGlyph target={target} />
            <span className="truncate">{target.ref}</span>
          </span>
          {target.arm && <span className="label ml-2.5 text-muted-foreground"> in run {target.arm}</span>}
        </h2>
        {actions}
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-10">
        {/* References inside an object belong to the run it comes from. */}
        <ArmScope arm={target.arm ?? bundle.bundle.primary_arm}>
          <Details key={target.id} target={target} />
        </ArmScope>
      </div>
    </div>
  );
}

function Current({ canPin }: { canPin: boolean }) {
  const { current, back, close, pinned, pin } = useInspector();
  if (!current) return null;
  return (
    <Dossier
      target={current}
      takeFocus
      actions={
        <>
          {back && <Button variant="ghost" size="sm" aria-label="Back to the previous object" title="Back" onClick={back} icon={<ArrowLeft />} />}
          {canPin && pinned?.id !== current.id && (
            <Button variant="ghost" size="sm" aria-label="Pin this object" title="Pin: keep it open while you look at others" onClick={() => {
                pin(current.id);
                // The button goes away, and the object stays the current one.
                focusAfter(() => document.querySelector<HTMLElement>("[data-current-object] h2"));
              }} icon={<Pin />} />
          )}
          <Button variant="ghost" size="sm" aria-label="Close inspector" title="Close" onClick={close} icon={<X />} />
        </>
      }
    />
  );
}

/** Beside the view on wide screens, over the whole screen on narrow ones. */
export function InspectorPanel() {
  const wide = useMedia("(min-width: 1100px)");
  const { current, pinned, pin, close } = useInspector();
  const { path, params } = useLocation();
  const open = current !== null;

  // On a narrow screen the sheet covers the view, so going to another place closes it.
  const place = `${path}?${params}`;
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current !== place && !wide && open) close();
    shown.current = place;
  }, [place, wide, open, close]);

  useEffect(() => {
    if (!open || !wide) return;
    const onKey = (event: KeyboardEvent) => {
      // An open dialog, such as the search, takes Escape first.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, wide, close]);

  if (wide) {
    const both = pinned && current && pinned.id !== current.id;
    if (!open && !pinned) return null;
    return (
      <aside aria-label="Inspector" className="no-print flex w-[27rem] flex-none flex-col divide-y divide-border-strong border-l border-border-strong bg-background">
        {pinned && (both || !current) && (
          <Dossier target={pinned} actions={<Button variant="ghost" size="sm" aria-label="Unpin" title="Unpin" onClick={() => {
                pin(null);
                focusAfter(() => document.querySelector<HTMLElement>("[data-current-object] h2") ?? document.querySelector("main"));
              }} icon={<PinOff />} />} />
        )}
        <Current canPin />
      </aside>
    );
  }
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()} label="Inspector" bare closeOnLink className="w-screen border-0">
      {open && <Current canPin={false} />}
    </Sheet>
  );
}
