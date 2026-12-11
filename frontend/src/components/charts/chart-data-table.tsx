import type { ReactNode } from "react";

export interface ChartTableColumn<T> {
  header: string;
  cell: (row: T) => ReactNode;
}

export function ChartDataTable<T>({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: ChartTableColumn<T>[];
  rows: T[];
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.header} scope="col">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {columns.map((column) => (
                <td key={column.header}>{column.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
