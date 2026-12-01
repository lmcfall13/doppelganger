# Raw Claude Code (claude-opus-5-5)

## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: yesterday the cashier, by mistake, moved an account that was already paid to another table. The server let it through. Invoice 000012 was for table 3, and now the invoice history shows it as table 7.

Once an account is paid it is closed. Nothing about it should change any more.

Fix the server so a paid account stays as it was. Don't change how the app behaves otherwise.

> **Bash** {"command":"find server shared -type f -not -path \"*/node_modules/*\" | head -50","description":"List server and shared files"}

> result: server/backups/mirador-2026-12-01_010325.db
> server/package.json
> server/src/admin.test.ts
> server/src/app.test.ts
> server/src/app.ts
> server/src/backups.test.ts
> server/src/catalog.test.ts
> server/src/db/index.ts
> server/src/db/init-limpia.ts
> server/src/db/reset.ts
> server/src/db/schema.sql
> server/src/db/seed.ts
> server/src/flow.test.ts
> server/src/index.ts
> server/src/inventory.test.ts
> server/src/lib/audit.ts
> server/src/lib/auth.ts
> server/src/lib/backups.ts
> server/src/lib/events.ts
> server/src/lib/http.ts
> server/src/lib/stock.ts
> server/src/lib/web.ts
> server/src/modules/accounts.routes.ts
> server/src/modules/auth.routes.ts
> server/src/modules/backups.routes.ts
> server/src/modules/categories.routes.ts
> server/src/modules/expenses.routes.ts
> server/src/modules/inventory.routes.ts
> server/src/modules/invoices.routes.ts
> server/src/modules/products.routes.ts
> server/src/modules/purchases.routes.ts
> server/src/modules/reports.routes.ts
> server/src/modules/rounds.routes.ts
> server/src/modules/settings.routes.ts
> server/src/modules/suppliers.routes.ts
> server/src/modules/tables.routes.ts
> server/src/modules/users.routes.ts
> server/src/purchases.test.ts
> server/src/realtime.test.ts
> server/src/realtime.ts
> server/src/r

> **Read** {"file_path":"mirador\\server\\src\\modules\\accounts.routes.ts"}

> result: 1	import { createHash } from 'node:crypto';
> 2	import { Router } from 'express';
> 3	import { z } from 'zod';
> 4	import { calculateBill, splitPayments, type BillableAccount, type InvoicePayment } from '@mirador/shared';
> 5	import { getSettings, type DB } from '../db/index';
> 6	import { audit } from '../lib/audit';
> 7	import { requireAuth, requireRole } from '../lib/auth';
> 8	import type { Emit } from '../lib/events';
> 9	import { httpError, route } from '../lib/http';
> 10	import { crossedMin } from '../lib/stock';
> 11	import { iso, loadAccount, loadInvoice, subtotalOf } from '../services/views';
> 12	
> 13	const OpenBody = z.object({ tableNumber: z.number().int().positive() });
> 14	const MoveBody = z.object({ tableNumber: z.number({ error: 'Elige la mesa destino' }).int().positive() });
> 15	const MergeBody = z.object({ intoAccountId: z.number({ error: 'Elige la cuenta a la que se une' }).int().positive() });
> 16	const RoundBody = z.object({
> 17	  items: z
> 18	    .array(z.object({
> 19	      productId: z.number().int().positive(),
> 20	      qty: z.number().int('La cantidad debe ser un número entero').min(1, 'La cantidad mínima es 1'),
> 21	      note: z.string().trim().max(100, 'La nota admite hasta 100 car

> **Grep** {"pattern":"table_id|status","path":"mirador\\server\\src\\modules\\invoices.routes.ts","output_mode":"content"}

> result: 22:      FROM invoices inv JOIN accounts a ON a.id = inv.account_id JOIN tables t ON t.id = a.table_id

## Claude

The `move` route never checks the account status. Before fixing it, I'll check the other routes that modify accounts for the same gap.

> **Grep** {"pattern":"status|UPDATE|INSERT|DELETE","path":"mirador\\server\\src\\modules\\rounds.routes.ts","output_mode":"content"}

> result: 21:const StatusBody = z.object({ status: z.enum(['preparacion', 'listo', 'entregado']) });
> 31:interface RoundRow { id: number; account_id: number; status: RoundStatus; taken_by: number; taken_by_name: string; table_number: number; account_status: string }
> 38:    const row = db.prepare(`SELECT r.*, u.name AS taken_by_name, t.number AS table_number, a.status AS account_status
> 47:    const raw = String(req.query.status ?? 'tomado,preparacion,listo').split(',');
> 48:    const statuses = raw.filter((s): s is RoundStatus => (ORDER as string[]).includes(s));
> 49:    if (!statuses.length) throw httpError(400, 'Estado no válido', 'status');
> 50:    res.json(barQueue(db, statuses));
> 54:  r.patch('/:id/status', route((req, res) => {
> 55:    const { status } = StatusBody.parse(req.body);
> 58:    if (role !== 'dueno' && !WHO[status].includes(role)) throw httpError(403, 'Tu perfil no puede cambiar la ronda a ese estado');
> 59:    if (ORDER.indexOf(status) !== ORDER.indexOf(round.status) + 1) throw httpError(409, `La ronda está en «${round.status}» y no puede pasar a «${status}»`);
> 61:      db.prepare('UPDATE rounds SET status = ? WHERE id = ?').run(status, round.id);
> 62:      audit(db, req.user!.id, '

> **Grep** {"pattern":"move","path":"mirador\\server\\src","glob":"*.test.ts","output_mode":"content"}

> result: server\src\app.test.ts:70:    const { s } = db.prepare("SELECT SUM(qty) AS s FROM stock_movements m JOIN products p ON p.id = m.product_id WHERE p.name = 'Águila 330 ml'").get() as { s: number };
> server\src\catalog.test.ts:53:    expect((await as('Ana').get(`/products/${tinto()}/movements`)).status).toBe(403);
> server\src\catalog.test.ts:54:    const r = await as('Dueño').get(`/products/${tinto()}/movements`);
> server\src\catalog.test.ts:57:    expect((await as('Dueño').get('/products/9999/movements')).status).toBe(404);
> server\src\catalog.test.ts:67:    expect(one('SELECT COUNT(*) AS n FROM stock_movements WHERE product_id = ?', r.body.id)).toEqual({ n: 0 });
> server\src\flow.test.ts:313:describe('mover y unir cuentas (RF-20)', () => {
> server\src\flow.test.ts:323:    expect((await as('Ana').post(`/accounts/${id}/move`, { tableNumber: 2 })).status).toBe(403);
> server\src\flow.test.ts:325:    const r = await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 2 });
> server\src\flow.test.ts:336:    const busy = await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 2 });
> server\src\flow.test.ts:339:    expect((await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 99 

> **Edit** {"replace_all":false,"file_path":"mirador\\server\\src\\modules\\accounts.routes.ts","old_string":"      const a = getAccount(Number(req.params.id));\n      if (a.table_number === tableNumber)","new_string":"      const a = getAccount(Number(req.params.id));\n      // Una cuenta pagada (cobrada o unida a otra) está cerrada: su mesa no cambia.\n      if (a.status === 'pagada') throw httpError(409, 'La cuenta ya está pagada');\n      if (a.table_number === tableNumber)"}

> result: The file mirador\server\src\modules\accounts.routes.ts has been updated successfully. (file state is current in your context — no need to Read it back)

> **Read** {"file_path":"mirador\\server\\src\\flow.test.ts","offset":300,"limit":80}

> result: 300	    expect((await as('Cajero').get(`/accounts/${id}`)).body.status).toBe('por_cobrar');
> 301	  });
> 302	
> 303	  it('T065 historial y detalle de facturas (RF-43)', async () => {
> 304	    const id = await billable();
> 305	    const inv = (await as('Cajero').post(`/accounts/${id}/charge`, { discount: '', tipPercent: '', method: 'transferencia' })).body;
> 306	    const list = (await as('Cajero').get(`/invoices?q=${inv.number}`)).body;
> 307	    expect(list).toHaveLength(1);
> 308	    expect((await as('Cajero').get(`/invoices/${inv.id}`)).body.items).toHaveLength(3);
> 309	    expect((await as('Cajero').get('/invoices/999')).body.error).toBe('Factura no encontrada');
> 310	  });
> 311	});
> 312	
> 313	describe('mover y unir cuentas (RF-20)', () => {
> 314	  const withRound = async (table: number) => {
> 315	    const id = await openTable(table);
> 316	    await as('Ana').post(`/accounts/${id}/rounds`, { items: [{ productId: pid('Tinto'), qty: 1 }] }, key());
> 317	    return id;
> 318	  };
> 319	  const tableStatus = async (n: number) => (await as('Ana').get('/tables')).body.find((x: { number: number }) => x.number === n).status;
> 320	
> 321	  it('T066 caja mueve la cuenta a una mesa libre; la origen queda libre', as

## Claude

Next I'll add a regression test that reproduces the incident.

> **Edit** {"replace_all":false,"file_path":"mirador\\server\\src\\flow.test.ts","old_string":"    expect((await as('Ana').get(`/accounts/${id}`)).body.tableNumber).toBe(1);\n  });\n","new_string":"    expect((await as('Ana').get(`/accounts/${id}`)).body.tableNumber).toBe(1);\n  });\n\n  it('T067b no mueve una cuenta pagada: la factura conserva su mesa', async () => {\n    const id = await withRound(3);\n    await as('Ana').post(`/accounts/${id}/request-bill`);\n    const inv = (await as('Cajero').post(`/accounts/${id}/charge`, { discount: '', tipPercent: '', method: 'efectivo', received: '100000' })).body;\n    events = [];\n    const r = await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 7 });\n    expect(r.status).toBe(409);\n    expect(r.body.error).toBe('La cuenta ya está pagada');\n    expect(events).toEqual([]);\n    expect((await as('Ana').get(`/accounts/${id}`)).body.tableNumber).toBe(3);\n    expect((await as('Cajero').get(`/invoices/${inv.id}`)).body.tableNumber).toBe(3);\n    expect(await tableStatus(7)).toBe('libre');\n    // Tampoco una cuenta cerrada por unión\n    const a = await withRound(1);\n    const b = await withRound(2);\n    await as('Cajero').post(`/accounts/${a}/merge`, { intoAccountId: b });\n    expect((await as('Cajero').post(`/accounts/${a}/move`, { tableNumber: 5 })).status).toBe(409);\n  });\n"}

> result: The file mirador\server\src\flow.test.ts has been updated successfully.

> **Bash** {"command":"cd mirador/server && grep -n \"tableNumber\" src/services/views.ts | head; grep -n \"tables\\b\\|number\" src/db/seed.ts | head -5","description":"Check invoice view fields and seeded tables"}

> result: 46:    id: a.id, tableNumber: a.table_number, waiter: a.waiter, status: a.status, openedAt: iso(a.opened_at),
> 59:    roundId: r.id, roundNumber: r.number, accountId: r.account_id, tableNumber: r.table_number, takenBy: r.taken_by_name,
> 80:    id: v.id, number: v.number, accountId: v.account_id, tableNumber: v.table_number, waiter: v.waiter, cashier: v.cashier,
> 14:  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
> 22:  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
> 34:    const cats: Record<string, number | bigint> = {};
> 37:    const owner = (db.prepare("SELECT id FROM users WHERE role = 'dueno'").get() as { id: number }).id;
> 41:    const products: [string, string, number, number, number, number][] = [

> **Bash** {"command":"npx vitest run 2>&1 | tail -25","description":"Run server test suite","timeout":300000}

> result:  RUN  v5.1.0 mirador/server
> 
> 
>  Test Files  11 passed (11)
>       Tests  169 passed (169)
>    Start at  02:42:54
>    Duration  44.17s (tests 94%, import 4%, transform 2%)

## Claude

The server no longer lets anyone move a paid account to another table.

**Cause:** the move route in `server/src/modules/accounts.routes.ts` checked that the target table existed and was free, but never checked the account's own status. Moving an account changes its table, and the invoice history looks up the table through the account. So moving paid account 000012 from table 3 to table 7 also changed what its invoice shows. Every other route that changes an account (adding rounds, asking for the bill, reopening, merging, charging, editing or voiding items) already refuses paid accounts. Only this one was missing the check.

**Fix:** the route now rejects a paid account with a 409 error, "La cuenta ya está pagada", before anything else happens. That covers accounts that were charged and also accounts that were closed by being merged into another one. Nothing else changes: open and "por cobrar" accounts move exactly as before, and the app already shows server errors like this one.

**Test:** I added a test (`T067b` in `server/src/flow.test.ts`) that recreates the incident. It charges an account on table 3, then tries to move it to table 7. The test checks that the server refuses, the account and its invoice still say table 3, table 7 stays free, and no update is sent to the other devices. All 169 server tests pass. I didn't run the new test against the old code to watch it fail.

**Invoice 000012 is still wrong.** The fix stops this happening again but doesn't repair the record that was already changed, so the history still shows table 7. The audit log should have the "mover" entry recording that it came from table 3. If you'd like, I can write a small one-off fix that puts that account back on table 3 and records the correction in the audit log.

## User

Where you left something for me to decide, go by what the bug report says and finish it. If nothing is open, just say so.

## Claude

The one open item is repairing invoice 000012 back to table 3. First I'll find the live database and the audit entry.

> **Bash** {"command":"cd mirador/server && cat src/db/index.ts | head -40; ls -la; ls -la data 2>/dev/null; cat src/lib/audit.ts; grep -n \"audit_log\" -A8 src/db/schema.sql | head -20","description":"Locate database file and audit schema"}

> result: import Database from 'better-sqlite3';
> import { mkdirSync, readFileSync } from 'node:fs';
> import { dirname, join } from 'node:path';
> import { fileURLToPath } from 'node:url';
> import type { Settings } from '@mirador/shared';
> 
> export type DB = Database.Database;
> 
> const here = dirname(fileURLToPath(import.meta.url));
> export const DATA_DIR = join(here, '..', '..', 'data');
> 
> /** Abre (o crea) la base. Con ':memory:' se usa en las pruebas. */
> export function openDb(file = join(DATA_DIR, 'mirador.db')): DB {
>   if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
>   const db = new Database(file);
>   db.pragma('journal_mode = WAL');
>   db.pragma('foreign_keys = ON');
>   db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
>   // Bases creadas antes de que existiera la columna: se agrega sin tocar los datos.
>   const cols = db.prepare('PRAGMA table_info(idempotency_keys)').all() as { name: string }[];
>   if (!cols.some((c) => c.name === 'body_hash')) db.exec('ALTER TABLE idempotency_keys ADD COLUMN body_hash TEXT');
>   const accCols = db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[];
>   if (!accCols.some((c) => c.name === 'merged_into')

## Claude

There's no live database here (`server/data/` holds only the JWT secret). The only data is a backup file. I'll check it read-only for invoice 12.

> **Bash** {"command":"node -e \"\nconst D=require('better-sqlite3');const db=new D('backups/mirador-2026-12-01_010325.db',{readonly:true});\nconsole.log(db.prepare('SELECT i.number,i.account_id,a.status,t.number tbl FROM invoices i JOIN accounts a ON a.id=i.account_id JOIN tables t ON t.id=a.table_id WHERE i.number=12').all());\nconsole.log(db.prepare(\\\"SELECT * FROM audit_log WHERE action='mover'\\\").all());\nconsole.log(db.prepare('SELECT COUNT(*) n FROM invoices').get());\"","description":"Inspect backup read-only for invoice 12"}

> result: []
> []
> { n: 0 }

> **Bash** {"command":"cat package.json; head -30 src/db/reset.ts; grep -n \"accounts\\|invoices\" -A10 src/db/schema.sql | grep -n \"CREATE\\|table_id\\|number\\|account_id\" ","description":"Check scripts and schema for accounts/invoices"}

> result: {
>   "name": "@mirador/server",
>   "version": "0.1.0",
>   "private": true,
>   "description": "Servidor local del PC de caja: API REST + SQLite + Socket.IO",
>   "type": "module",
>   "scripts": {
>     "dev": "tsx watch src/index.ts",
>     "start": "tsx src/index.ts",
>     "db:reset": "tsx src/db/reset.ts",
>     "db:limpia": "tsx src/db/init-limpia.ts",
>     "typecheck": "tsc --noEmit",
>     "test": "vitest run"
>   },
>   "dependencies": {
>     "@mirador/shared": "*",
>     "bcryptjs": "^3.0.2",
>     "better-sqlite3": "^12.4.1",
>     "cors": "^2.8.5",
>     "express": "^5.1.0",
>     "jsonwebtoken": "^9.0.2",
>     "qrcode-terminal": "^0.12.0",
>     "socket.io": "^4.8.1",
>     "zod": "^4.1.12"
>   },
>   "devDependencies": {
>     "@types/better-sqlite3": "^7.6.13",
>     "@types/cors": "^2.8.19",
>     "@types/express": "^5.0.3",
>     "@types/jsonwebtoken": "^9.0.10",
>     "@types/node": "^24.9.1",
>     "@types/qrcode-terminal": "^0.12.2",
>     "@types/supertest": "^6.0.3",
>     "socket.io-client": "^4.8.4",
>     "supertest": "^7.1.4",
>     "tsx": "^4.20.6",
>     "typescript": "~6.0.3",
>     "vitest": "^5.1.0"
>   }
> }
> // npm run db:reset -w server — borra la base local de desarrollo y la vuel

> **Write** {"file_path":"mirador\\server\\src\\db\\fix-move-pagada.ts","content":"// npm run db:fix-move-pagada -w server [-- --apply]\n// Corrección única: antes el servidor dejaba mover cuentas ya pagadas a otra mesa (p. ej. la factura\n// 000012 pasó de la mesa 3 a la 7). Busca en la bitácora los movimientos hechos después del cierre\n// y devuelve cada cuenta a la mesa que tenía al cerrarse. Sin --apply solo muestra lo que haría.\nimport { fileURLToPath } from 'node:url';\nimport { audit } from '../lib/audit';\nimport { openDb, type DB } from './index';\n\nexport interface Fix { accountId: number; invoiceNumber: number | null; current: number; restoreTo: number }\n\nexport function findMovedPaid(db: DB): Fix[] {\n  const rows = db.prepare(`SELECT a.id, t.number AS current, inv.number AS invoice_number, l.detail\n      FROM accounts a\n      JOIN tables t ON t.id = a.table_id\n      LEFT JOIN invoices inv ON inv.account_id = a.id\n      JOIN audit_log l ON l.entity = 'cuenta' AND l.entity_id = a.id AND l.action = 'mover'\n      WHERE a.status = 'pagada' AND a.closed_at IS NOT NULL AND l.created_at >= a.closed_at\n      ORDER BY a.id, l.id`).all() as { id: number; current: number; invoice_number: number | null; detail: string }[];\n  const out = new Map<number, Fix>();\n  for (const r of rows) {\n    if (out.has(r.id)) continue; // el primer movimiento tras el cierre dice en qué mesa estaba\n    const { from } = JSON.parse(r.detail) as { from: number };\n   

> result: File created successfully at: mirador\server\src\db\fix-move-pagada.ts (file state is current in your context — no need to Read it back)

> **Edit** {"replace_all":false,"file_path":"mirador\\server\\package.json","old_string":"    \"db:limpia\": \"tsx src/db/init-limpia.ts\",","new_string":"    \"db:limpia\": \"tsx src/db/init-limpia.ts\",\n    \"db:fix-move-pagada\": \"tsx src/db/fix-move-pagada.ts\","}

> result: The file mirador\server\package.json has been updated successfully.

## Claude

Next, a test for the script that recreates the bad state the old server produced:

> **Bash** {"command":"sed -n 55,70p src/db/schema.sql; sed -n 103,118p src/db/schema.sql; grep -n \"^export\" src/db/seed.ts; head -20 src/seed-limpia.test.ts","description":"View schema and seed exports"}

> result:   zone   TEXT,
>   active INTEGER NOT NULL DEFAULT 1
> );
> 
> CREATE TABLE IF NOT EXISTS accounts (
>   id        INTEGER PRIMARY KEY,
>   table_id  INTEGER NOT NULL REFERENCES tables(id),
>   waiter_id INTEGER NOT NULL REFERENCES users(id),
>   status    TEXT NOT NULL CHECK (status IN ('abierta','por_cobrar','pagada')),
>   opened_at TEXT NOT NULL DEFAULT (datetime('now')),
>   closed_at TEXT,
>   merged_into INTEGER REFERENCES accounts(id) -- RF-20: cuenta cerrada al unirla a otra (queda 'pagada' sin factura)
> );
> -- RN-01: solo una cuenta no pagada por mesa
> CREATE UNIQUE INDEX IF NOT EXISTS one_open_account_per_table
>   ON accounts(table_id) WHERE status IN ('abierta','por_cobrar');
> CREATE TABLE IF NOT EXISTS invoices (
>   id          INTEGER PRIMARY KEY,
>   number      INTEGER NOT NULL UNIQUE, -- consecutivo sin saltos (RN-06)
>   account_id  INTEGER NOT NULL UNIQUE REFERENCES accounts(id),
>   subtotal    INTEGER NOT NULL,
>   discount    INTEGER NOT NULL DEFAULT 0,
>   tip_percent REAL NOT NULL DEFAULT 0,
>   tip         INTEGER NOT NULL DEFAULT 0,
>   tax_percent REAL NOT NULL DEFAULT 0,
>   tax         INTEGER NOT NULL DEFAULT 0,
>   total       INTEGER NOT NULL,
>   cashier_id  INTEGER NOT NULL REFERENCES users(id),

> **Write** {"file_path":"mirador\\server\\src\\fix-move-pagada.test.ts","content":"import { describe, expect, it } from 'vitest';\nimport { openDb } from './db/index';\nimport { seed } from './db/seed';\nimport { applyFixes, findMovedPaid } from './db/fix-move-pagada';\nimport { audit } from './lib/audit';\n\nconst tableId = (db: ReturnType<typeof openDb>, n: number) => (db.prepare('SELECT id FROM tables WHERE number = ?').get(n) as { id: number }).id;\nconst tableOf = (db: ReturnType<typeof openDb>, accountId: number) =>\n  (db.prepare('SELECT t.number AS n FROM accounts a JOIN tables t ON t.id = a.table_id WHERE a.id = ?').get(accountId) as { n: number }).n;\n\ndescribe('corrección de cuentas pagadas movidas (factura 000012)', () => {\n  it('T110 devuelve la cuenta pagada a su mesa y deja constancia; no toca movimientos previos al cierre', () => {\n    const db = openDb(':memory:');\n    seed(db);\n    const user = (db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number }).id;\n    const paid = (table: number, invoiceNumber: number) => {\n      const id = Number(db.prepare(\"INSERT INTO accounts(table_id, waiter_id, status, opened_at, closed_at) VALUES(?, ?, 'pagada', '2026-11-30 20:00:00', '2026-11-30 22:00:00')\")\n        .run(tableId(db, table), user).lastInsertRowid);\n      db.prepare('INSERT INTO invoices(number, account_id, subtotal, total, cashier_id) VALUES(?, ?, 1000, 1000, ?)').run(invoiceNumber, id, user);\n      return id;\n    };\n  

> result: File created successfully at: mirador\server\src\fix-move-pagada.test.ts (file state is current in your context — no need to Read it back)

> **Bash** {"command":"grep -n \"tables\\|number\" src/db/seed.ts | grep -i \"insert into tables\\|for (let\" | head; npx vitest run 2>&1 | tail -15; npx tsc --noEmit 2>&1 | tail -5","description":"Run tests and typecheck","timeout":300000}

> result: 59:    const table = db.prepare('INSERT INTO tables(number, zone) VALUES(?, ?)');
> 
>  RUN  v5.1.0 mirador/server
> 
> 
>  Test Files  12 passed (12)
>       Tests  170 passed (170)
>    Start at  02:44:36
>    Duration  27.65s (tests 93%, import 6%, transform 1%)

## Claude

I've written the repair for invoice 000012, but I couldn't apply it from here. The database that has the invoice isn't on this computer, so it still needs to be run once on the bar's computer.

**Why I couldn't apply it:** `server/data/` has no database, and the only backup (`server/backups/mirador-2026-12-01_010325.db`) has no invoices. I opened the backup read-only and didn't change it.

**What I added:**
- `server/src/db/fix-move-pagada.ts`: a one-off script, started with `npm run db:fix-move-pagada`. It looks in the audit log for paid accounts that were moved after they were closed. Each one goes back to the table recorded in its first "mover" entry after closing, which is table 3 for 000012. It also adds a "corregir" entry to the audit log for each one. A move made before the bill was paid is a normal move and is left alone. On its own the script only lists what it would change. It writes to the database only when you add `--apply`, and running it again does nothing.
- `server/src/fix-move-pagada.test.ts`: a test that recreates the 000012 case (table 3 moved to table 7) next to a normal move made before payment. Only 000012 is corrected and the correction is logged. All 170 server tests pass, and the typecheck is clean.

**To run it on the bar's computer**, from the project folder:
```
npm run db:fix-move-pagada -w server              # preview: should show "Factura 000012: mesa 7 → mesa 3"
npm run db:fix-move-pagada -w server -- --apply   # apply it
```
Take a backup from the app first. After that, the invoice history will show 000012 at table 3 again. If the preview lists other invoices too, the same mistake happened on those and they get corrected as well.

That was the only thing left open; the server fix itself was already finished.
