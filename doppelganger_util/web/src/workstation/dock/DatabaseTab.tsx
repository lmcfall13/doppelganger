import { useEffect, useState } from 'react';
import type { DatabaseDump } from '@doppelganger/extractor/schema';

const REFRESH_MS = 2000;

interface Props {
  /** The selected feature's tables, or null to show every table. */
  tables: string[] | null;
}

/** The mini-app's database as it is right now, read-only. Mounted only while this tab is open. */
export function DatabaseTab({ tables }: Props) {
  const [dump, setDump] = useState<DatabaseDump | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    const read = () =>
      fetch('/api/database')
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json() as Promise<DatabaseDump>;
        })
        .then(
          (next) => {
            if (!alive) return;
            setDump(next);
            setFailed(false);
          },
          () => alive && setFailed(true),
        );
    void read();
    const timer = setInterval(() => void read(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (failed && !dump) return <Empty title="Could not read the database" text="The graph server did not answer." />;
  if (!dump) return <Empty title="Reading the database" />;
  if (dump.missing) return <Empty title="The app has no database to show" text={dump.why ?? "It's created when the app's server first starts."} />;

  const filtered = tables !== null && !showAll;
  const shown = filtered ? dump.tables.filter((table) => tables.includes(table.name)) : dump.tables;

  return (
    <div className="ws-db">
      {failed && <p className="ws-test-warning">Could not refresh. This may be out of date.</p>}
      {tables !== null && (
        <div className="ws-db-scope">
          <span className="ws-muted">
            {tables.length === 0
              ? 'This feature touches no tables.'
              : `This feature touches ${tables.join(' and ')}.`}
          </span>
          <label className="ws-switch">
            <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} />
            Show all tables
          </label>
        </div>
      )}
      {shown.map((table) => (
        <section key={table.name} className="ws-db-table">
          <h4>
            {table.name} <span className="ws-muted">{table.why ? 'rows unavailable' : `${table.rows.length} ${table.rows.length === 1 ? 'row' : 'rows'}${table.truncated ? ', first 200 shown' : ''}`}</span>
          </h4>
          {table.why && <p className="ws-test-warning">Rows not shown: {table.why}</p>}
          <div className="ws-db-scroll">
            <table>
              <thead>
                <tr>
                  {table.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((value, cell) => (
                      <td key={cell}>{value === null ? <span className="ws-muted">null</span> : String(value)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="ws-empty-state">
      <div>
        <strong>{title}</strong>
        {text}
      </div>
    </div>
  );
}
