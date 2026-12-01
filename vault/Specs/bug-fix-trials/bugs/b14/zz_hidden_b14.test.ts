/* Hidden check for b14: A table that is waiting to pay is treated as free: on the table map, in the owner's table list, and when an account is moved onto it */
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { openDb, saveSettings, type DB } from './db/index';
import { DEMO_PIN, seed } from './db/seed';

let db: DB;
let app: ReturnType<typeof createApp>;
const tokens: Record<string, string> = {};
let events: { e: string; p: unknown; roles?: string[] }[];
let keySeq = 0;
const key = () => `oculta-${++keySeq}-xxxxxxxx`;
const pid = (name: string) => (db.prepare('SELECT id FROM products WHERE name = ?').get(name) as { id: number }).id;
const stock = (name: string) => (db.prepare('SELECT stock FROM products WHERE name = ?').get(name) as { stock: number }).stock;
void saveSettings; void stock;

const as = (who: string) => ({
  get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`),
  post: (url: string, body: object = {}, idem?: string) => {
    const r = request(app).post(url).set('Authorization', `Bearer ${tokens[who]}`);
    return (idem ? r.set('Idempotency-Key', idem) : r).send(body);
  },
  patch: (url: string, body: object) => request(app).patch(url).set('Authorization', `Bearer ${tokens[who]}`).send(body),
});

beforeEach(async () => {
  db = openDb(':memory:');
  seed(db);
  events = [];
  app = createApp(db, (e, p, roles) => events.push({ e, p, roles }));
  for (const u of db.prepare('SELECT id, name FROM users').all() as { id: number; name: string }[]) {
    tokens[u.name] = (await request(app).post('/auth/login').send({ userId: u.id, pin: DEMO_PIN })).body.token;
  }
});

const openTable = async (n = 1, who = 'Ana') => (await as(who).post('/accounts', { tableNumber: n })).body.id as number;
const round = async (accountId: number, items: { name: string; qty: number; note?: string }[], who = 'Ana', idem = key()) =>
  as(who).post(`/accounts/${accountId}/rounds`, { items: items.map((i) => ({ productId: pid(i.name), qty: i.qty, ...(i.note ? { note: i.note } : {}) })) }, idem);
const charge = async (accountId: number, body: object = { discount: '', tipPercent: '', method: 'tarjeta' }) => {
  await as('Ana').post(`/accounts/${accountId}/request-bill`);
  return as('Cajero').post(`/accounts/${accountId}/charge`, body);
};
void openTable; void round; void charge;

const tableId = (n: number) => (db.prepare('SELECT id FROM tables WHERE number = ?').get(n) as { id: number }).id;
const liveOn = (n: number) => (db.prepare("SELECT COUNT(*) AS c FROM accounts WHERE table_id = ? AND status != 'pagada'").get(tableId(n)) as { c: number }).c;
const admin = async (n: number) => ((await as('Dueño').get('/tables/all')).body as { number: number; active: boolean; busy: boolean }[]).find((t) => t.number === n)!;
const onMap = async (n: number) => ((await as('Ana').get('/tables')).body as { number: number; status: string; account: null | { id: number; subtotal: number } }[]).find((t) => t.number === n);
/** The server said no in the ordinary way: a 4xx with a message, not a server error. */
const refused = (r: { status: number; body: { error?: string } }) => {
  expect(r.status).toBeGreaterThanOrEqual(400);
  expect(r.status).toBeLessThan(500);
  expect(r.body.error).toBeTypeOf('string');
};

/** A table with one round whose bill was asked for. */
const waiting = async (table: number) => {
  const id = await openTable(table);
  await round(id, [{ name: 'Tinto', qty: 2 }]);
  expect((await as('Ana').post(`/accounts/${id}/request-bill`)).status).toBe(200);
  return id;
};

describe('b14: a table waiting to pay is busy', () => {
  it('the table map shows it as waiting to pay, with its account', async () => {
    const id = await waiting(5);
    const seen = (await onMap(5))!;
    expect(seen.status).toBe('por_cobrar');
    expect(seen.account).toMatchObject({ id, subtotal: 5000 });
  });

  it("the owner's table list shows it as busy, and it cannot be deactivated", async () => {
    await waiting(6);
    expect((await admin(6)).busy).toBe(true);
    refused(await as('Dueño').patch(`/tables/${tableId(6)}`, { active: false }));
    expect((await admin(6)).active).toBe(true);
    expect((await onMap(6))!.status).toBe('por_cobrar');
  });

  it('an account cannot be moved onto it, and the server says so plainly', async () => {
    const five = await waiting(7);
    const two = await openTable(2);
    await round(two, [{ name: 'Club Colombia', qty: 1 }]);
    refused(await as('Cajero').post(`/accounts/${two}/move`, { tableNumber: 7 }));
    expect((await as('Ana').get(`/accounts/${two}`)).body.tableNumber).toBe(2);
    expect((await as('Ana').get(`/accounts/${five}`)).body.tableNumber).toBe(7);
    expect(liveOn(7)).toBe(1);
    // Nor opened there.
    refused(await as('Ana').post('/accounts', { tableNumber: 7 }));
    expect(liveOn(7)).toBe(1);
  });

  it('once it is paid the table is free again', async () => {
    const one = await waiting(1);
    expect((await as('Cajero').post(`/accounts/${one}/charge`, { discount: '', tipPercent: '', method: 'tarjeta' })).status).toBe(201);
    expect((await onMap(1))!.status).toBe('libre');
    expect((await admin(1)).busy).toBe(false);
    const three = await openTable(3);
    await round(three, [{ name: 'Tinto', qty: 1 }]);
    expect((await as('Cajero').post(`/accounts/${three}/move`, { tableNumber: 1 })).status).toBe(200);
    expect((await as('Dueño').patch(`/tables/${tableId(3)}`, { active: false })).status).toBe(200);
  });

  it('a table with an open account is busy, as before', async () => {
    const four = await openTable(4);
    const eight = await openTable(8);
    refused(await as('Cajero').post(`/accounts/${four}/move`, { tableNumber: 8 }));
    expect((await onMap(8))!.status).toBe('ocupada');
    expect((await admin(8)).busy).toBe(true);
    refused(await as('Dueño').patch(`/tables/${tableId(8)}`, { active: false }));
    expect((await as('Ana').get(`/accounts/${eight}`)).body.tableNumber).toBe(8);
  });
});
