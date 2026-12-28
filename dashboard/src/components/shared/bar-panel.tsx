import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compact } from "@/lib/format";
import { DataTable, type Column } from "./data-table";

export interface BarRow {
  name: string;
  /** Null: not reported. The row stays, without a bar. */
  value: number | null;
}

/**
 * One measure as bars, always next to a table with the exact numbers. One colour, because the bars differ only in
 * length; rows keep the order of the bundle, because an order by size would read as a ranking.
 */
export function BarPanel({
  title,
  unit,
  rows,
  format,
  note,
}: {
  title: string;
  unit: string;
  rows: BarRow[];
  format: (value: number | null) => string;
  note?: string;
}) {
  const longest = Math.max(...rows.map((row) => row.name.length));
  const columns: Column<BarRow>[] = [
    { id: "name", header: "", cell: (row) => row.name },
    { id: "value", header: unit, numeric: true, cell: (row) => format(row.value), className: "pr-0" },
  ];
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2">
        <h3 className="text-[14px] font-semibold">{title}</h3>
        {note && <p className="measure text-[12px] text-muted-foreground">{note}</p>}
      </figcaption>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)]">
        <div aria-hidden="true" className="self-start" style={{ height: rows.length * 28 + 28 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 44, bottom: 0, left: 0 }} accessibilityLayer={false}>
              <CartesianGrid horizontal={false} stroke="var(--grid-line)" />
              <XAxis
                type="number"
                domain={[0, "auto"]}
                allowDecimals={false}
                tickCount={4}
                tickFormatter={compact}
                tick={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                height={24}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={Math.min(210, 14 + longest * 7.4)}
                interval={0}
                tick={{ fontSize: 12, fontFamily: "var(--font-mono)", fill: "var(--foreground)" }}
                tickLine={false}
                axisLine={{ stroke: "var(--border-strong)" }}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                isAnimationActive={false}
                content={({ payload }) => {
                  const row = payload?.[0]?.payload as BarRow | undefined;
                  return row ? (
                    <div className="border border-border-strong bg-popover px-2 py-1 text-[12px]">
                      {row.name}: <span className="tabular-nums">{format(row.value)}</span> {unit}
                    </div>
                  ) : null;
                }}
              />
              <Bar dataKey="value" fill="var(--chart)" barSize={10} isAnimationActive={false}>
                <LabelList
                  dataKey="value"
                  position="right"
                  formatter={(value) => (typeof value === "number" ? compact(value) : "")}
                  style={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--muted-foreground)" }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <DataTable label={`${title}, exact numbers`} columns={columns} rows={rows} rowKey={(row) => row.name} />
      </div>
    </figure>
  );
}
