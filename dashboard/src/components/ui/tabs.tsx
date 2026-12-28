/** Parts of one tool, one at a time. The active tab has the only coloured line. Arrow keys, Home and End move and choose. */
import { createContext, useContext, useId, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const Context = createContext<{ id: string; value: string; choose: (value: string) => void } | null>(null);
const useTabs = () => {
  const tabs = useContext(Context);
  if (!tabs) throw new Error("Tabs parts need Tabs around them");
  return tabs;
};

export function Tabs({ value, onValueChange, children, className }: { value: string; onValueChange: (value: string) => void; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <Context value={{ id, value, choose: onValueChange }}>
      <div className={className}>{children}</div>
    </Context>
  );
}

export function TabsList({ children, className, ...rest }: { children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const { choose } = useTabs();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const at = tabs.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length]!;
    next.focus();
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
    choose(next.dataset.value!);
  };
  return (
    <div role="tablist" onKeyDown={onKeyDown} className={cn("flex max-w-full gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]", className)} {...rest}>
      {children}
    </div>
  );
}

export function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  const tabs = useTabs();
  const active = tabs.value === value;
  return (
    <button
      type="button"
      role="tab"
      id={`${tabs.id}-${value}`}
      data-value={value}
      aria-selected={active}
      aria-controls={active ? `${tabs.id}-${value}-panel` : undefined}
      tabIndex={active ? 0 : -1}
      onClick={() => tabs.choose(value)}
      className="relative flex-none py-2.5 text-[14px] font-medium whitespace-nowrap text-muted-foreground outline-offset-[-2px] hover:text-foreground aria-selected:text-strong aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-0.5 aria-selected:after:bg-primary-fill pointer-coarse:py-3.5"
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  const tabs = useTabs();
  if (tabs.value !== value) return null;
  return (
    <div role="tabpanel" id={`${tabs.id}-${value}-panel`} aria-labelledby={`${tabs.id}-${value}`} className={cn("pt-6", className)}>
      {children}
    </div>
  );
}
