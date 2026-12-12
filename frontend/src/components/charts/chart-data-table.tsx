import type { Key, ReactNode } from "react";

export interface ChartTableColumn<T> {
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
}

export function ChartDataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
}: {
  readonly caption: string;
  readonly columns: readonly ChartTableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => Key;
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
          {rows.map((row) => (
            <tr key={rowKey(row)}>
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
