/* Hidden check for b01: every change to a product's stock has its movement, so the history adds up (RN-02). */
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { openDb, type DB } from './db/index';
import { DEMO_PIN, seed } from './db/seed';

let db: DB;
let app: ReturnType<typeof createApp>;
const tokens: Record<string, string> = {};
let keySeq = 0;
const key = () => `oculta-${++keySeq}-xxxxxxxx`;

const pid = (name: string) => (db.prepare('SELECT id FROM products WHERE name = ?').get(name) as { id: number }).id;
const stock = (name: string) => (db.prepare('SELECT stock FROM products WHERE name = ?').get(name) as { stock: number }).stock;
const moves = (name: string) => db.prepare('SELECT type, qty, reference FROM stock_movements WHERE product_id = ? ORDER BY id').all(pid(name)) as { type: string; qty: number; reference: string | null }[];
const moved = (name: string) => moves(name).reduce((total, m) => total + m.qty, 0);
/** Products whose movements don't add up to their stock. */
const unbalanced = () =>
  (db.prepare(`SELECT p.name, p.stock, COALESCE((SELECT SUM(m.qty) FROM stock_movements m WHERE m.product_id = p.id), 0) AS moved FROM products p`).all() as { name: string; stock: number; moved: number }[])
    .filter((p) => p.stock !== p.moved);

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
  app = createApp(db, () => undefined);
  for (const u of db.prepare('SELECT id, name FROM users').all() as { id: number; name: string }[]) {
    tokens[u.name] = (await request(app).post('/auth/login').send({ userId: u.id, pin: DEMO_PIN })).body.token;
  }
});

const openTable = async (n = 1, who = 'Ana') => (await as(who).post('/accounts', { tableNumber: n })).body.id as number;
const round = async (accountId: number, items: { name: string; qty: number }[], who = 'Ana') => {
  const r = await as(who).post(`/accounts/${accountId}/rounds`, { items: items.map((i) => ({ productId: pid(i.name), qty: i.qty })) }, key());
  expect(r.status).toBe(201);
  return r.body as { rounds: { id: number; items: { id: number }[] }[] };
};

describe('b01: the stock history adds up', () => {
  it('starts balanced', () => {
    expect(unbalanced()).toEqual([]);
  });

  it('a sale is recorded as a salida of minus what was sold', async () => {
    const before = stock('Águila 330 ml');
    const id = await openTable();
    await round(id, [{ name: 'Águila 330 ml', qty: 3 }]);
    expect(stock('Águila 330 ml')).toBe(before - 3);
    const last = moves('Águila 330 ml').at(-1)!;
    expect(last.type).toBe('salida');
    expect(last.qty).toBe(-3);
    expect(moved('Águila 330 ml')).toBe(before - 3);
    // The owner's history screen filters by type: the sale must be among the salidas.
    const shown = (await as('Dueño').get(`/products/${pid('Águila 330 ml')}/movements?type=salida`)).body as { qty: number }[];
    expect(shown.some((m) => m.qty === -3)).toBe(true);
  });

  it('the same product on two lines of one round still adds up', async () => {
    const before = stock('Club Colombia');
    const id = await openTable(2);
    await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Club Colombia', qty: 1 }]);
    expect(stock('Club Colombia')).toBe(before - 3);
    expect(moved('Club Colombia')).toBe(before - 3);
  });

  it('taking an item off a round that was just taken puts the stock back, and records it', async () => {
    const before = stock('Tinto');
    const id = await openTable(3);
    const acc = await round(id, [{ name: 'Tinto', qty: 2 }]);
    const r = await as('Ana').post(`/rounds/items/${acc.rounds[0]!.items[0]!.id}/void`, { reason: 'Se equivocó de mesa' });
    expect(r.status).toBe(200);
    expect(stock('Tinto')).toBe(before);
    expect(moved('Tinto')).toBe(before);
    const last = moves('Tinto').at(-1)!;
    expect(last.qty).toBe(2);
  });

  it('in preparation: returned to stock is recorded; kept as waste moves nothing; both add up', async () => {
    const before = stock('Club Colombia');
    const id = await openTable(4);
    const acc = await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Tinto', qty: 1 }]);
    await as('Preparador').patch(`/rounds/${acc.rounds[0]!.id}/status`, { status: 'preparacion' });
    const tintoBefore = stock('Tinto');
    expect((await as('Cajero').post(`/rounds/items/${acc.rounds[0]!.items[0]!.id}/void`, { reason: 'Ya no la quiere', restock: true })).status).toBe(200);
    expect((await as('Cajero').post(`/rounds/items/${acc.rounds[0]!.items[1]!.id}/void`, { reason: 'Se regó', restock: false })).status).toBe(200);
    expect(stock('Club Colombia')).toBe(before);
    expect(stock('Tinto')).toBe(tintoBefore);
    expect(unbalanced()).toEqual([]);
  });

  it('after a whole evening every product is still balanced', async () => {
    // Table 5: a round, an edit up and down, an item removed, charged, and the invoice voided by the owner.
    const a = await openTable(5);
    const acc = await round(a, [{ name: 'Águila 330 ml', qty: 4 }, { name: 'Tinto', qty: 2 }]);
    const [beer, coffee] = acc.rounds[0]!.items;
    expect((await as('Ana').patch(`/rounds/items/${beer!.id}`, { qty: 6 })).status).toBe(200);
    expect((await as('Ana').patch(`/rounds/items/${beer!.id}`, { qty: 5 })).status).toBe(200);
    expect((await as('Ana').post(`/rounds/items/${coffee!.id}/void`, { reason: 'No lo quiso' })).status).toBe(200);
    await round(a, [{ name: 'Club Colombia', qty: 1 }]);
    await as('Ana').post(`/accounts/${a}/request-bill`);
    const inv = (await as('Cajero').post(`/accounts/${a}/charge`, { discount: '', tipPercent: '', method: 'tarjeta' })).body as { id: number };
    expect(unbalanced()).toEqual([]);
    expect((await as('Dueño').post(`/invoices/${inv.id}/void`, { reason: 'Error de cobro' })).status).toBe(200);
    // Table 6: a manual count and a second sale.
    await as('Dueño').post('/inventory/adjustments', { productId: pid('Tinto'), type: 'entrada', qty: 5, reason: 'Llegó pedido' });
    const b = await openTable(6);
    await round(b, [{ name: 'Tinto', qty: 3 }]);
    expect(unbalanced()).toEqual([]);
  });
});
