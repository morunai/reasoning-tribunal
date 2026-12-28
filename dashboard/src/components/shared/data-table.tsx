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
  className,
}: {
  label: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row, index: number) => string;
  className?: string;
}) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto">
      <Table aria-label={label} className={cn("text-[13px]", className)}>
        <TableHeader>
          <TableRow className="border-border-strong hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.id}
                scope="col"
                className={cn("label h-auto py-1.5 pr-4 pl-0 align-bottom text-muted-foreground", column.numeric && "num", column.className)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={rowKey(row, index)} className="hover:bg-transparent">
              {columns.map((column, i) =>
                i === 0 ? (
                  <th key={column.id} scope="row" className={cn("py-1.5 pr-4 text-left align-top font-medium", column.className)}>
                    {column.cell(row)}
                  </th>
                ) : (
                  <TableCell key={column.id} className={cn("py-1.5 pr-4 pl-0 align-top", column.numeric ? "num" : "whitespace-normal", column.className)}>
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
