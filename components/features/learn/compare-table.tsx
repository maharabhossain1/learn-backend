export function CompareTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: [string, string, string];
  rows: Array<[string, string, string]>;
}) {
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/60">
            {columns.map(col => (
              <th
                key={col}
                scope="col"
                className="px-5 py-3.5 text-left font-mono text-xs font-semibold tracking-wider text-muted-foreground uppercase"
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b]) => (
            <tr key={label} className="border-b border-border/50 last:border-0">
              <th scope="row" className="px-5 py-3.5 text-left font-medium text-foreground">
                {label}
              </th>
              <td className="px-5 py-3.5 text-secondary-foreground">{a}</td>
              <td className="px-5 py-3.5 text-secondary-foreground">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
