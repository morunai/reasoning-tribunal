import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The key that does the same. Hidden where there is no keyboard to press it on. `onButton`: on the main button, whose colours are reversed. */
export function Kbd({ children, onButton = false, className }: { children: ReactNode; onButton?: boolean; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-grid h-5 min-w-5 flex-none place-items-center rounded-[5px] px-1.5 font-sans text-[11px] leading-none font-medium pointer-coarse:hidden",
        onButton ? "bg-current/12 text-inherit" : "border border-border-strong text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
