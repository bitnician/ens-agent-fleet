import { Fragment } from "react";

/** An ENS name that wraps only after a dot, never inside a label. */
export function EnsName({ name }: { name: string }) {
  const labels = name.split(".");
  return (
    <>
      {labels.map((label, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: labels can repeat; their position is the identity
        <Fragment key={i}>
          <span className="whitespace-nowrap">{i < labels.length - 1 ? `${label}.` : label}</span>
          {i < labels.length - 1 && <wbr />}
        </Fragment>
      ))}
    </>
  );
}
