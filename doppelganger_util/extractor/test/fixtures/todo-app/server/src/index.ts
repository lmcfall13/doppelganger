import { createApp } from './app';
import { createSqliteStore } from './store/sqliteStore';

const port = Number(process.env.PORT ?? 3000);
const dbFile = process.env.DB_FILE ?? 'todo.sqlite';

createApp(createSqliteStore(dbFile)).listen(port, () => {
  console.log(`todo server listening on http://localhost:${port}, data in ${dbFile}`);
});
