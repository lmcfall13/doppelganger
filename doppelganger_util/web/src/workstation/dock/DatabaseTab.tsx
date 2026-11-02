import { useEffect, useState } from 'react';
import type { DatabaseDump } from '@doppelganger/extractor/schema';

const REFRESH_MS = 2000;

/** The mini-app's database as it is right now, read-only. Mounted only while this tab is open. */
export function DatabaseTab() {
  const [dump, setDump] = useState<DatabaseDump | null>(null);
  const [failed, setFailed] = useState(false);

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
  if (dump.missing) return <Empty title="The app has no database yet" text="It's created when the app's server first starts." />;

  return (
    <div className="ws-db">
      {failed && <p className="ws-test-warning">Could not refresh. This may be out of date.</p>}
      {dump.tables.map((table) => (
        <section key={table.name} className="ws-db-table">
          <h4>
            {table.name} <span className="ws-muted">{table.rows.length} {table.rows.length === 1 ? 'row' : 'rows'}{table.truncated ? ', first 200 shown' : ''}</span>
          </h4>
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
