/** Key/value rows for on-chain records: the key as a plain label, the value in mono, wrapping rather than truncating. */
export function RecordList({ rows }: { rows: { key: string; value: React.ReactNode }[] }) {
  return (
    <dl className="divide-y divide-border">
      {rows.map(({ key, value }) => (
        <div
          key={key}
          className="grid gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr] sm:items-center sm:gap-4"
        >
          <dt className="text-sm font-semibold text-muted-foreground">{key}</dt>
          <dd className="min-w-0 font-mono text-sm [overflow-wrap:anywhere]">
            {value === "" || value === null ? <span className="font-sans text-muted-foreground">Not set</span> : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
