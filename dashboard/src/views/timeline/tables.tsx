/** The data of the drawing as tables. */
import { useState } from "react";
import { ArmScope } from "@/app/arm-context";
import { DataTable } from "@/components/shared/data-table";
import { DisclosureSection } from "@/components/shared/disclosure";
import { LayerBlock, LayerMark } from "@/components/shared/layer-mark";
import { RefLink, RefList } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/button";
import { NONE, plural, sentTime } from "@/lib/format";
import { sourceNames, type DatedAction } from "./decisions";
import { isoDay, type DatedEntry, type Mark, type Placed, type Tension, type Week } from "./model";

const FEW = 50;

const Marks = ({ marks }: { marks: Mark[] }) => (
  <ul className="space-y-1">
    {marks.map((m) => (
      <li key={m.entry} className="flex flex-wrap items-center gap-x-2">
        <span className="machine">{isoDay(m.at)}</span>
        <RefLink to={m.entry} />
        {m.via && (
          <span className="text-muted-foreground">
            through <RefLink to={m.via} />
          </span>
        )}
        {m.side && <span>{m.side === "both" ? "in support and against" : m.side === "for" ? "in support" : "against"}</span>}
        {m.ambiguous && <span className="text-muted-foreground">one of several places</span>}
      </li>
    ))}
  </ul>
);

const placedColumns = [
  { id: "ref", header: "Reference", cell: (p: Placed) => <RefLink to={p.ref} /> },
  { id: "text", header: "Text", cell: (p: Placed) => <p className="max-w-[70ch] min-w-56">{p.text}</p> },
  { id: "marks", header: "Dated passages it cites", cell: (p: Placed) => <Marks marks={p.marks} />, className: "min-w-56" },
];

export function Tables({
  entries,
  findings,
  hypotheses,
  actions,
  tensions,
  weeks,
  arm,
  primary,
}: {
  entries: DatedEntry[];
  findings: Placed[];
  hypotheses: Placed[] | null;
  /** Null: the drawing has no lane for them. */
  actions: DatedAction[] | null;
  tensions: Tension[];
  weeks: Week[];
  arm: string | null;
  primary: string | null;
}) {
  const [all, setAll] = useState(false);
  const citing = (items: Placed[], id: string) => items.filter((item) => item.marks.some((m) => m.entry === id)).map((item) => item.ref);
  const conflicts = (id: string) => tensions.filter((t) => t.says === "read as conflicting by" && t.sides.some((s) => s.marks.some((m) => m.entry === id))).map((t) => t.id);
  return (
    <DisclosureSection title="The same data as tables" hint={`${plural(entries.length, "passage")}, ${plural(findings.length, "finding")}; they follow the period and the filters above`}>
      <LayerBlock origin="experiment">
        <h3 className="mb-1 text-[15px] font-medium">What the author wrote</h3>
        <p className="measure mb-2 type-note text-muted-foreground">Each passage as it stands in the input. The bundle does not record who wrote it; a supplied document can hold words of somebody else.</p>
        {entries.length ? (
          <DataTable
            label="Dated passages"
            rows={all ? entries : entries.slice(0, FEW)}
            rowKey={({ entry }) => entry.id}
            columns={[
              { id: "sent", header: "Sent", cell: ({ entry }) => <span className="machine whitespace-nowrap">{sentTime(entry.sent)}</span> },
              { id: "id", header: "Passage", cell: ({ entry }) => <RefLink to={entry.id} /> },
              { id: "thread", header: "Thread", cell: ({ entry }) => entry.thread ?? NONE },
              { id: "flags", header: "Flags", cell: ({ entry }) => entry.flags.join(", ") || NONE },
              { id: "text", header: "Text", cell: ({ entry }) => <p className="line-clamp-4 max-w-[70ch] min-w-56 whitespace-pre-line">{entry.text}</p> },
              { id: "findings", header: "Findings that quote it", cell: ({ entry }) => <RefList refs={citing(findings, entry.id)} /> },
              { id: "conflicts", header: "Read as conflicting by", cell: ({ entry }) => <RefList refs={conflicts(entry.id)} /> },
            ]}
          />
        ) : (
          <p className="text-muted-foreground">No passage in this period matches the filters.</p>
        )}
        {entries.length > FEW && (
          <Button className="mt-3" variant="secondary" size="sm" onClick={() => setAll(!all)}>
            {all ? `Show the first ${FEW}` : `Show all ${plural(entries.length, "passage")}`}
          </Button>
        )}
        <h3 className="mt-7 mb-1 text-[15px] font-medium">What the models made of it</h3>
        {findings.length ? (
          <DataTable label="Findings by date" rows={findings} rowKey={(p) => p.id} columns={placedColumns} />
        ) : (
          <p className="text-muted-foreground">{arm ? "No finding quotes a passage shown in this period." : "This bundle has no tribunal run with a result."}</p>
        )}
      </LayerBlock>
      {hypotheses && (
        <ArmScope arm={primary}>
          <LayerBlock origin="post_hoc_analysis" className="mt-7">
            <h3 className="mb-1 text-[15px] font-medium">Candidate explanations</h3>
            {hypotheses.length ? (
              <DataTable label="Hypotheses by date" rows={hypotheses} rowKey={(p) => p.id} columns={placedColumns} />
            ) : (
              <p className="text-muted-foreground">No hypothesis links to a passage shown in this period.</p>
            )}
          </LayerBlock>
        </ArmScope>
      )}
      {actions && (
        <LayerBlock origin="decision_recommendation" className="mt-7">
          <h3 className="mb-1 text-[15px] font-medium">Decisions</h3>
          {actions.length ? (
            <DataTable
              label="Recommended next actions by date"
              rows={actions}
              rowKey={(a) => a.id}
              columns={[
                { id: "at", header: "Date", cell: (a) => <span className="machine whitespace-nowrap">{isoDay(a.at)}</span> },
                { id: "written", header: "As written", cell: (a) => a.action.by_when },
                { id: "text", header: "Next action", cell: (a) => <p className="max-w-[70ch] min-w-56">{a.action.text}</p> },
                { id: "undo", header: "Can it be undone", cell: (a) => (a.action.reversible ? "yes" : "no") },
                { id: "from", header: "Recommended by", cell: (a) => sourceNames(a.sources) },
              ]}
            />
          ) : (
            <p className="text-muted-foreground">No recommended next action has its date in this period.</p>
          )}
        </LayerBlock>
      )}
      {tensions.length > 0 && (
        <div className="mt-7">
          <h3 className="mb-1 text-[15px] font-medium">Passages set against each other</h3>
          <DataTable
            label="Passages set against each other"
            rows={tensions}
            rowKey={(t) => t.id}
            columns={[
              { id: "ref", header: "By", cell: (t) => <RefLink to={t.id} /> },
              { id: "how", header: "How", cell: (t) => (t.says === "cited for and against" ? `cited on two sides of one explanation${t.caution ? ` (${t.caution})` : ""}` : "read as conflicting") },
              { id: "layer", header: "Layer", cell: (t) => <LayerMark origin={t.origin} /> },
              { id: "a", header: "One side", cell: (t) => <SideCell tension={t} side={0} />, className: "min-w-56" },
              { id: "b", header: "The other side", cell: (t) => <SideCell tension={t} side={1} />, className: "min-w-56" },
            ]}
          />
        </div>
      )}
      <details className="disclosure mt-7">
        <summary className="w-fit font-medium">Selected excerpts per week</summary>
        <LayerBlock origin="experiment" className="mt-2 max-w-md">
          <DataTable
            label="Selected excerpts per week"
            rows={weeks}
            rowKey={(w) => String(w.start)}
            columns={[
              { id: "week", header: "Week from Monday", cell: (w) => <span className="machine">{isoDay(w.start)}</span> },
              { id: "count", header: "Selected excerpts", numeric: true, cell: (w) => w.count },
            ]}
          />
        </LayerBlock>
      </details>
    </DisclosureSection>
  );
}

function SideCell({ tension, side }: { tension: Tension; side: 0 | 1 }) {
  const { label, marks } = tension.sides[side];
  return (
    <>
      <p className="mb-1 type-note text-muted-foreground">{label}</p>
      <Marks marks={marks} />
    </>
  );
}
