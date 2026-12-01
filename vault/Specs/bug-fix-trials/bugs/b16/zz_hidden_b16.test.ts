/* Hidden check for b16: A removed (voided) item is still treated as if it were there: counted as sold in the restock suggestions, and it can be removed again or edited */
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

type Item = { id: number; productName: string; qty: number; note: string | null; voided: null | { reason: string; by: string } };
const movements = (name: string) => (db.prepare('SELECT COUNT(*) AS n FROM stock_movements WHERE product_id = ?').get(pid(name)) as { n: number }).n;
const refused = (status: number) => expect(status).toBeGreaterThanOrEqual(400);
const itemsOf = async (accountId: number) => (await as('Ana').get(`/accounts/${accountId}`)).body.rounds[0].items as Item[];
const suggestion = async (name: string) =>
  ((await as('Dueño').get('/inventory/suggestions')).body as { name: string; sold7d: number; stock: number; suggested: number }[]).find((x) => x.name === name);

describe('b16: a removed item is finished', () => {
  it('it is not counted as sold in the restock suggestions', async () => {
    // Agua: 24 in stock, minimum 6. 24 were asked for and 20 of them removed before paying.
    const id = await openTable(3);
    const account = (await round(id, [{ name: 'Agua 600 ml', qty: 20 }, { name: 'Agua 600 ml', qty: 4 }])).body;
    const many = (account.rounds[0].items as Item[]).find((i) => i.qty === 20)!;
    expect((await as('Ana').post(`/rounds/items/${many.id}/void`, { reason: 'La mesa los canceló' })).status).toBe(200);
    expect((await charge(id)).status).toBe(201);
    // 20 in stock, 4 sold: max(2 × 6, 4) − 20 is below zero, so there is nothing to suggest.
    expect(await suggestion('Agua 600 ml')).toBeUndefined();
  });

  it('what was sold and not removed still counts', async () => {
    const id = await openTable(1);
    const account = (await round(id, [{ name: 'Club Colombia', qty: 20 }, { name: 'Club Colombia', qty: 2 }])).body;
    const two = (account.rounds[0].items as Item[]).find((i) => i.qty === 2)!;
    await as('Ana').post(`/rounds/items/${two.id}/void`, { reason: 'Pedido repetido' });
    await charge(id);
    expect(await suggestion('Club Colombia')).toMatchObject({ stock: 10, sold7d: 20, suggested: 10 });
  });

  it('it is removed once: the second time changes nothing', async () => {
    const id = await openTable(2);
    const account = (await round(id, [{ name: 'Tinto', qty: 4 }, { name: 'Club Colombia', qty: 1 }])).body;
    const tinto = (account.rounds[0].items as Item[]).find((i) => i.productName === 'Tinto')!;
    expect((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'No los quiso' })).status).toBe(200);
    expect(stock('Tinto')).toBe(120);
    const before = movements('Tinto');
    refused((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'No los quiso' })).status);
    refused((await as('Dueño').post(`/rounds/items/${tinto.id}/void`, { reason: 'Otra razón' })).status);
    expect(stock('Tinto')).toBe(120);
    expect(movements('Tinto')).toBe(before);
    expect((await itemsOf(id)).find((i) => i.id === tinto.id)!.voided).toMatchObject({ reason: 'No los quiso', by: 'Ana' });
  });

  it('it cannot be edited: its quantity, its note and the stock stay', async () => {
    const id = await openTable(4);
    const account = (await round(id, [{ name: 'Agua 600 ml', qty: 2 }, { name: 'Tinto', qty: 1 }])).body;
    const agua = (account.rounds[0].items as Item[]).find((i) => i.productName === 'Agua 600 ml')!;
    await as('Ana').post(`/rounds/items/${agua.id}/void`, { reason: 'Se equivocó' });
    expect(stock('Agua 600 ml')).toBe(24);
    refused((await as('Ana').patch(`/rounds/items/${agua.id}`, { qty: 5 })).status);
    refused((await as('Cajero').patch(`/rounds/items/${agua.id}`, { qty: 1, note: 'sin hielo' })).status);
    expect(stock('Agua 600 ml')).toBe(24);
    expect((await itemsOf(id)).find((i) => i.id === agua.id)).toMatchObject({ qty: 2, note: null });
    expect((await as('Ana').get(`/accounts/${id}`)).body.subtotal).toBe(2500);
  });

  it('removing and editing work as before on an item that was not removed', async () => {
    const id = await openTable(5);
    const account = (await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Tinto', qty: 2 }])).body;
    const [club, tinto] = ['Club Colombia', 'Tinto'].map((name) => (account.rounds[0].items as Item[]).find((i) => i.productName === name)!);
    expect((await as('Ana').patch(`/rounds/items/${club.id}`, { qty: 3, note: 'bien fría' })).status).toBe(200);
    expect((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'Cambio de pedido' })).status).toBe(200);
    expect(stock('Club Colombia')).toBe(27);
    expect(stock('Tinto')).toBe(120);
  });
});
