/* Hidden check for b03: A removed (voided) item still counts: on the table map, and as a sale in the restock suggestions */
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

type Item = { id: number; productName: string };
const mapOf = async () => (await as('Ana').get('/tables')).body as { number: number; account: null | { subtotal: number } }[];
const suggestion = async (name: string) =>
  ((await as('Dueño').get('/inventory/suggestions')).body as { name: string; sold7d: number; stock: number; suggested: number }[]).find((x) => x.name === name);

describe('b03: a voided item counts nowhere', () => {
  it('the table map leaves a removed item out of what the table owes', async () => {
    const id = await openTable(4);
    const acc = (await round(id, [{ name: 'Club Colombia', qty: 3 }, { name: 'Tinto', qty: 1 }])).body;
    const tinto = (acc.rounds[0].items as Item[]).find((i) => i.productName === 'Tinto')!;
    expect((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'El cliente cambió de idea' })).status).toBe(200);
    expect((await as('Ana').get(`/accounts/${id}`)).body.subtotal).toBe(15000);
    expect((await mapOf()).find((t) => t.number === 4)!.account!.subtotal).toBe(15000);
  });

  it('the map and the account agree after items are removed from several rounds', async () => {
    const id = await openTable(2);
    const first = (await round(id, [{ name: 'Tinto', qty: 4 }])).body;
    const second = (await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Agua 600 ml', qty: 1 }])).body;
    await as('Ana').post(`/rounds/items/${first.rounds[0].items[0].id}/void`, { reason: 'Se equivocó de mesa' });
    const agua = (second.rounds[1].items as Item[]).find((i) => i.productName === 'Agua 600 ml')!;
    await as('Ana').post(`/rounds/items/${agua.id}/void`, { reason: 'No la quiso' });
    const account = (await as('Ana').get(`/accounts/${id}`)).body;
    expect(account.subtotal).toBe(10000);
    expect((await mapOf()).find((t) => t.number === 2)!.account!.subtotal).toBe(10000);
  });

  it('a removed item is not counted as sold in the restock suggestions', async () => {
    // Club Colombia: 30 in stock, minimum 10. 22 go out and 2 are removed (and returned to stock) before paying.
    const id = await openTable(1);
    const acc = (await round(id, [{ name: 'Club Colombia', qty: 20 }, { name: 'Club Colombia', qty: 2 }])).body;
    const two = (acc.rounds[0].items as (Item & { qty: number })[]).find((i) => i.qty === 2)!;
    expect((await as('Ana').post(`/rounds/items/${two.id}/void`, { reason: 'Pedido repetido' })).status).toBe(200);
    expect((await charge(id)).status).toBe(201);
    expect(await suggestion('Club Colombia')).toMatchObject({ stock: 10, sold7d: 20, suggested: 10 });
  });

  it('a removed item alone does not make a product a top seller', async () => {
    // Agua: 24 in stock, minimum 6. 24 were asked for and 20 of them removed before paying.
    const id = await openTable(3);
    const acc = (await round(id, [{ name: 'Agua 600 ml', qty: 20 }, { name: 'Agua 600 ml', qty: 4 }])).body;
    const many = (acc.rounds[0].items as (Item & { qty: number })[]).find((i) => i.qty === 20)!;
    await as('Ana').post(`/rounds/items/${many.id}/void`, { reason: 'Era para otra mesa' });
    await charge(id);
    // 20 in stock, 4 sold: max(2 × 6, 4) − 20 is below zero, so there is nothing to suggest.
    expect(await suggestion('Agua 600 ml')).toBeUndefined();
  });

  it('items that were not removed count as before', async () => {
    const id = await openTable(5);
    await round(id, [{ name: 'Club Colombia', qty: 25 }]);
    expect((await mapOf()).find((t) => t.number === 5)!.account!.subtotal).toBe(125000);
    await charge(id);
    expect(await suggestion('Club Colombia')).toMatchObject({ stock: 5, sold7d: 25, suggested: 20 });
  });
});
