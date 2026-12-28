import type { ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface Column<Row> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Right-aligned, tabular figures. */
  numeric?: boolean;
  className?: string;
}

/** A plain table of facts. The first column names the row. Wide tables scroll sideways inside their own box. */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  marked,
  className,
}: {
  label: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row, index: number) => string;
  /** The one row the reader is meant to find: brighter than the others. */
  marked?: (row: Row) => boolean;
  className?: string;
}) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto outline-offset-[-2px]">
      <Table aria-label={label} className={cn("text-[13.5px]", className)}>
        <TableHeader>
          <TableRow className="border-border hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.id}
                scope="col"
                className={cn("label h-auto py-2.5 pr-4 pl-0 align-bottom text-faint", column.numeric && "num", column.className)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={rowKey(row, index)} data-marked={marked?.(row) || undefined} className="text-muted-foreground hover:bg-transparent data-marked:text-strong">
              {columns.map((column, i) =>
                i === 0 ? (
                  <th key={column.id} scope="row" className={cn("py-2.5 pr-4 text-left align-top font-normal text-foreground", column.className)}>
                    {column.cell(row)}
                  </th>
                ) : (
                  <TableCell key={column.id} className={cn("py-2.5 pr-4 pl-0 align-top", column.numeric ? "num" : "whitespace-normal", column.className)}>
                    {column.cell(row)}
                  </TableCell>
                ),
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
