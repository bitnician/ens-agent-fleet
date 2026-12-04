/** Key/value rows for on-chain records: the key in sans, the value in mono, wrapping rather than truncating. */
export function RecordList({ rows }: { rows: { key: string; value: React.ReactNode }[] }) {
  return (
    <dl className="divide-y divide-border border-y border-border">
      {rows.map(({ key, value }) => (
        <div key={key} className="grid gap-1 py-2.5 sm:grid-cols-[13rem_1fr] sm:gap-4">
          <dt className="text-sm text-muted-foreground">{key}</dt>
          <dd className="min-w-0 font-mono text-sm [overflow-wrap:anywhere]">
            {value === "" || value === null ? <span className="text-muted-foreground">not set</span> : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
