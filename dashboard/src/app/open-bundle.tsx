import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/knowns/sheet";
import { useBundleState } from "./bundle-context";

/** Lets the reader choose a bundle file. The browser reads it; it is not uploaded, copied or remembered. */
export function FilePicker({ children }: { children: (choose: () => void) => ReactNode }) {
  const { openFile } = useBundleState();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label="Bundle file"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) openFile(file);
          event.target.value = "";
        }}
      />
      {children(() => input.current?.click())}
    </>
  );
}

/** Accepts a bundle dropped anywhere on the page. */
export function DropTarget() {
  const { openFile } = useBundleState();
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFile = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const enter = (event: DragEvent) => {
      if (!hasFile(event)) return;
      depth += 1;
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFile(event)) return;
      depth -= 1;
      if (depth <= 0) setOver(false);
    };
    // Without this the browser would navigate to the dropped file.
    const allow = (event: DragEvent) => hasFile(event) && event.preventDefault();
    const drop = (event: DragEvent) => {
      if (!hasFile(event)) return;
      event.preventDefault();
      depth = 0;
      setOver(false);
      const file = event.dataTransfer?.files[0];
      if (file) openFile(file);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", allow);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", allow);
      window.removeEventListener("drop", drop);
    };
  }, [openFile]);
  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-(--veil) backdrop-blur-md">
      <p className="float border border-dashed border-primary-fill px-8 py-6 text-[17px] font-medium">Drop the bundle to open it. It stays on this device.</p>
    </div>
  );
}

/** A file that could not be opened while another bundle is open. */
export function FailureDialog({ open }: { open: boolean }) {
  const { dismissFailure } = useBundleState();
  return (
    <Sheet bare open={open} onOpenChange={(next) => !next && dismissFailure()} role="alertdialog" label="The bundle could not be opened" side="right" className="w-[min(34rem,100vw)] border-border-strong">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 sm:p-8">
        <LoadFailure />
      </div>
    </Sheet>
  );
}

/** Why a file could not be opened. The whole page while nothing is open, otherwise the content of the dialog above. */
export function LoadFailure() {
  const { failure: now, bundle, dismissFailure, openDefault } = useBundleState();
  // Kept while the dialog slides out.
  const last = useRef(now);
  if (now) last.current = now;
  const failure = now ?? last.current;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (now) heading.current?.focus();
  }, [now]);
  if (!failure) return null;
  const Heading = bundle ? "h2" : "h1";
  const Part = bundle ? "h3" : "h2";
  return (
    <div role={bundle ? undefined : "alert"}>
      <Heading ref={heading} tabIndex={-1} className="type-title outline-none">
        The bundle could not be opened
      </Heading>
      <p className="measure mt-2">{failure.summary}</p>
      {failure.problems.length > 0 && (
        <>
          <Part className="mt-7 type-section border-t border-border pt-5">What does not match the format</Part>
          <ul className="mt-2 divide-y divide-border">
            {failure.problems.map((problem) => (
              <li key={`${problem.path} ${problem.message}`} className="grid gap-x-6 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <code className="font-mono text-[13px] break-all">{problem.path}</code>
                <span className="break-words">{problem.message}</span>
              </li>
            ))}
          </ul>
          {failure.more > 0 && <p className="mt-2 text-[13px] text-muted-foreground">and {failure.more} more</p>}
          <p className="measure mt-4 text-[13px] text-muted-foreground">
            Bundles are written by scripts/export_bundle.py. If this one was, export it again with the current version of the script.
          </p>
        </>
      )}
      <div className="mt-7 flex flex-wrap gap-2">
        <FilePicker>{(choose) => <Button onClick={choose}>Open another file</Button>}</FilePicker>
        {bundle ? (
          <Button variant="secondary" onClick={dismissFailure}>
            Back to the open bundle
          </Button>
        ) : (
          <Button variant="secondary" onClick={openDefault}>
            {__PRIVATE_SERVER__ ? "Try again" : "Open the demonstration"}
          </Button>
        )}
      </div>
    </div>
  );
}
