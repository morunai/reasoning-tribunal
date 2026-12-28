import type { ReactNode } from "react";
import { BarSet, type Bar } from "./charts";

export interface BarRow {
  name: string;
  /** Null: not reported. The row stays, without a bar. */
  value: number | null;
  marked?: boolean;
}

/** One measure as bars with a heading. Rows keep the order of the bundle, because an order by size would read as a ranking. */
export function BarPanel({
  title,
  unit,
  rows,
  format,
  note,
  max,
}: {
  title: string;
  unit?: string;
  rows: BarRow[];
  format: (value: number | null) => string;
  note?: ReactNode;
  /** Largest value of all panels that are meant to be compared. They then share one scale. */
  max?: number;
}) {
  const bars = rows.map((row): Bar => ({ name: row.name, value: row.value, text: row.value === null ? "not reported" : format(row.value), marked: row.marked }));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-3">
        <h3 className="text-[15px] font-medium tracking-[-0.012em]">
          {title}
          {unit && <span className="label ml-2 font-normal text-muted-foreground">{unit}</span>}
        </h3>
        {note && <p className="type-note measure text-muted-foreground">{note}</p>}
      </figcaption>
      <BarSet label={unit ? `${title}, ${unit}` : title} bars={bars} max={max} />
    </figure>
  );
}
