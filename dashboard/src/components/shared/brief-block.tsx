/** A small titled block that is read in seconds: items of one line each, with their references. */
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RefList } from "./ref-link";

export interface BriefItem {
  /** One line. Pass a whole sentence (`splitLead` gives the first one), never a text cut in the middle. */
  text: ReactNode;
  refs?: readonly string[];
  /** The run that the references belong to. Default: the scope around the block. */
  arm?: string | null;
  /** Set quietly under the text: by when, whether it can be undone. */
  aside?: ReactNode;
}

export function BriefBlock({
  title,
  items,
  numbered = false,
  empty,
  note,
  more,
  level = 2,
  className,
}: {
  title: string;
  items: readonly BriefItem[];
  /** 01, 02, 03. Only where the bundle gives an order; otherwise a dash stands in front. */
  numbered?: boolean;
  /** What an empty list means, for example "The bundle lists nothing here." */
  empty: string;
  /** One quiet line under the title: whose words these are, or how the items were chosen. */
  note?: ReactNode;
  /** Under the items: a link or a line that says how many more there are. */
  more?: ReactNode;
  level?: 2 | 3;
  className?: string;
}) {
  const id = useId();
  const Heading = `h${level}` as const;
  const List = numbered ? "ol" : "ul";
  return (
    <section aria-labelledby={id} className={cn("brief", className)}>
      <Heading id={id} className="label text-muted-foreground">
        {title}
      </Heading>
      {note && <p className="type-note mt-0.5 text-muted-foreground">{note}</p>}
      {items.length ? (
        // The role: without markers Safari would no longer call it a list.
        <List role="list" className="brief-items mt-1">
          {items.map((item, i) => (
            <li key={i}>
              <span aria-hidden className={cn("brief-mark", numbered && "machine leading-[1.75]")}>
                {numbered ? String(i + 1).padStart(2, "0") : "–"}
              </span>
              <div className="min-w-0 flex-1">
                {item.text}
                {item.refs && item.refs.length > 0 && (
                  <>
                    {" "}
                    <RefList refs={item.refs} arm={item.arm} />
                  </>
                )}
                {item.aside && <div className="type-note text-muted-foreground">{item.aside}</div>}
              </div>
            </li>
          ))}
        </List>
      ) : (
        <p className="mt-1.5 text-muted-foreground">{empty}</p>
      )}
      {more && <div className="type-note mt-1.5 text-muted-foreground">{more}</div>}
    </section>
  );
}

/** Brief blocks side by side where there is room for them, below each other where there is not. */
export function BriefGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("brief-grid", className)}>{children}</div>;
}
