import type { ReactNode } from 'react';

function value(v: unknown, ind: number): ReactNode {
  if (v === null || v === undefined) return <span className="ws-n">null</span>;
  if (typeof v === 'string') return <span className="ws-s">"{v}"</span>;
  if (typeof v === 'number' || typeof v === 'boolean') return <span className="ws-n">{String(v)}</span>;
  if (Array.isArray(v)) {
    return (
      <>
        [
        {v.map((x, i) => (
          <span key={i}>
            {i > 0 && ', '}
            {value(x, ind + 1)}
          </span>
        ))}
        ]
      </>
    );
  }
  const pad = '  '.repeat(ind + 1);
  const entries = Object.entries(v as Record<string, unknown>);
  return (
    <>
      {'{\n'}
      {entries.map(([k, x], i) => (
        <span key={k}>
          {pad}
          <span className="ws-k">{k}</span>: {value(x, ind + 1)}
          {i < entries.length - 1 ? ',\n' : '\n'}
        </span>
      ))}
      {'  '.repeat(ind)}
      {'}'}
    </>
  );
}

/** Pretty-prints a request or reply body. */
export function DataView({ data }: { data: unknown }) {
  if (data === null || data === undefined) return <pre className="ws-tdata"><span className="ws-k">(no body)</span></pre>;
  if (typeof data !== 'object' || Array.isArray(data)) return <pre className="ws-tdata">{value(data, 0)}</pre>;
  const entries = Object.entries(data as Record<string, unknown>);
  return (
    <pre className="ws-tdata">
      {entries.map(([k, v], i) => (
        <span key={k}>
          <span className="ws-k">{k}</span>: {value(v, 0)}
          {i < entries.length - 1 && '\n'}
        </span>
      ))}
    </pre>
  );
}
