// Only ever read, never run. Mentions of tables in comments, like "from users",
// and strings that are not SQL statements must not count.

declare const db: { prepare(sql: string): { all(): unknown[] } };

export function makeStore() {
  const note = 'read the list from users first';
  return {
    joined: () => db.prepare('select t.id from things t join other o on o.id = t.other_id').all(),
    template: () => db.prepare(`DELETE FROM "quoted"`).all(),
    plain: () => note,
  };
}
