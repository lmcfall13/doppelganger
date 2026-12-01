/* Hidden check for b08: A paid account can be changed again: an item removed from it, the bill asked for again, and reopened */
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

type Item = { id: number; productName: string; qty: number; voided: unknown };
const refused = (status: number) => expect(status).toBeGreaterThanOrEqual(400);
const invoicesOf = (accountId: number) => (db.prepare('SELECT COUNT(*) AS n FROM invoices WHERE account_id = ?').get(accountId) as { n: number }).n;
const statusOf = async (accountId: number) => (await as('Ana').get(`/accounts/${accountId}`)).body.status as string;

/** Opens a table, sends one round and charges it. The round stays «tomado»: the bar never touched it. */
const paid = async (table: number) => {
  const id = await openTable(table);
  const account = (await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Tinto', qty: 1 }])).body;
  expect((await charge(id)).status).toBe(201);
  return { id, items: account.rounds[0].items as Item[] };
};

describe('b08: a paid account is closed', () => {
  it('an item cannot be removed from it', async () => {
    const a = await paid(6);
    const tinto = a.items.find((i) => i.productName === 'Tinto')!;
    refused((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'Mesa equivocada' })).status);
    refused((await as('Cajero').post(`/rounds/items/${tinto.id}/void`, { reason: 'Mesa equivocada', restock: true })).status);
    const account = (await as('Ana').get(`/accounts/${a.id}`)).body;
    expect(account.subtotal).toBe(12500);
    expect((account.rounds[0].items as Item[]).every((i) => i.voided === null)).toBe(true);
    expect(stock('Tinto')).toBe(119);
  });

  it('its bill cannot be asked for again, so it is never charged twice', async () => {
    const a = await paid(1);
    refused((await as('Ana').post(`/accounts/${a.id}/request-bill`)).status);
    expect(await statusOf(a.id)).toBe('pagada');
    refused((await as('Cajero').post(`/accounts/${a.id}/charge`, { discount: '', tipPercent: '', method: 'tarjeta' })).status);
    expect(invoicesOf(a.id)).toBe(1);
    // The table is free for the next customers.
    const map = (await as('Ana').get('/tables')).body as { number: number; status: string }[];
    expect(map.find((t) => t.number === 1)!.status).toBe('libre');
  });

  it('it cannot be reopened, so it takes no more rounds', async () => {
    const a = await paid(2);
    refused((await as('Cajero').post(`/accounts/${a.id}/reopen`)).status);
    expect(await statusOf(a.id)).toBe('pagada');
    refused((await round(a.id, [{ name: 'Tinto', qty: 1 }])).status);
    expect(stock('Tinto')).toBe(119);
    const map = (await as('Ana').get('/tables')).body as { number: number; status: string }[];
    expect(map.find((t) => t.number === 2)!.status).toBe('libre');
  });

  it('the owner cannot do any of it either', async () => {
    const a = await paid(3);
    refused((await as('Dueño').post(`/rounds/items/${a.items[0]!.id}/void`, { reason: 'Prueba' })).status);
    refused((await as('Dueño').post(`/accounts/${a.id}/request-bill`)).status);
    refused((await as('Dueño').post(`/accounts/${a.id}/reopen`)).status);
    expect(await statusOf(a.id)).toBe('pagada');
    expect(invoicesOf(a.id)).toBe(1);
  });

  it('an account that is not paid works as before', async () => {
    const id = await openTable(4);
    const account = (await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Tinto', qty: 1 }])).body;
    const tinto = (account.rounds[0].items as Item[]).find((i) => i.productName === 'Tinto')!;
    expect((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'No lo quiso' })).status).toBe(200);
    expect((await as('Ana').post(`/accounts/${id}/request-bill`)).status).toBe(200);
    expect(await statusOf(id)).toBe('por_cobrar');
    expect((await as('Cajero').post(`/accounts/${id}/reopen`)).status).toBe(200);
    expect(await statusOf(id)).toBe('abierta');
    expect((await round(id, [{ name: 'Tinto', qty: 1 }])).status).toBe(201);
    expect((await charge(id)).status).toBe(201);
    expect(await statusOf(id)).toBe('pagada');
    expect(invoicesOf(id)).toBe(1);
  });
});
