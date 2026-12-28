/** The door to Research: what each tool answers, and how much of it this bundle has. The written accounts stand first. */
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { href } from "@/app/router";
import { TOOLS } from "@/app/tools";
import { Panel } from "@/components/ui/panel";
import { integer } from "@/lib/format";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { doorOf, list } from "../rest/model";
import { ReaderSection } from "../section";

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function GoDeeper(_: SectionProps) {
  const { bundle, run } = useReader();
  const reports = bundle.reader_reports;
  return (
    <ReaderSection id="deeper" aside="Every claim leads back to the words it rests on.">
      {reports.length > 0 && (
        <Panel href={href("research/reports", { report: "reader" })} origin="post_hoc_analysis" className="group mb-(--space-gap) flex! items-center justify-between gap-6">
          <span className="min-w-0">
            <span className="type-section block text-strong">Read the full written report</span>
            <span className="type-small mt-1 block text-muted-foreground">
              Written after the run. {list([...new Set(reports.map((r) => `${languageName(r.lang)}, ${r.edition} edition`))])}.
            </span>
          </span>
          <ArrowRight aria-hidden className="panel-go size-5 flex-none text-faint" strokeWidth={1.75} />
        </Panel>
      )}
      <ul className="max-[699px]:border-t max-[699px]:border-border min-[700px]:grid min-[700px]:grid-cols-2 min-[700px]:gap-(--space-gap) min-[1000px]:grid-cols-4">
        {TOOLS.map(({ id, label, hint, icon: Icon, has }) => {
          const door = doorOf(id, bundle, run);
          const some = has(bundle);
          return (
            <li key={id} className="flex max-[699px]:border-b max-[699px]:border-border">
              <a
                href={href(`research/${id}`)}
                className="panel group grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-4 max-[699px]:rounded-none max-[699px]:border-0 max-[699px]:bg-transparent max-[699px]:px-0 max-[699px]:py-4 max-[699px]:shadow-none min-[700px]:flex min-[700px]:min-h-52 min-[700px]:flex-col min-[700px]:p-5"
              >
                <span className="flex w-full items-center justify-between max-[699px]:mt-0.5">
                  <Icon aria-hidden className="size-4.5 text-muted-foreground" strokeWidth={1.75} />
                  <ArrowUpRight aria-hidden className="size-4 text-faint opacity-0 transition-opacity duration-(--dur-state) group-hover:opacity-100 group-focus-visible:opacity-100 max-[699px]:hidden" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 min-[700px]:mt-5">
                  <span className="block text-[16px] leading-snug font-semibold tracking-[-0.016em] text-strong">{label}</span>
                  <span className="type-small mt-1 block text-muted-foreground">{door?.question ?? hint}</span>
                </span>
                <span className="type-note text-muted-foreground max-[699px]:max-w-24 max-[699px]:text-right min-[700px]:mt-auto min-[700px]:pt-5">
                  {!some ? (
                    <span className="text-faint">Nothing in this bundle</span>
                  ) : (
                    door && (
                      <>
                        <span className="text-[17px] font-semibold tracking-[-0.02em] text-strong tabular-nums max-[699px]:block min-[700px]:mr-1.5 min-[700px]:text-[20px]">{integer(door.count)}</span>
                        {door.unit}
                      </>
                    )
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </ReaderSection>
  );
}
