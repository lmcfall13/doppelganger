/* Hidden check for b02: once an account is paid, nothing about it changes. */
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

/** Opens a table, sends one round, and charges it. The round is still «tomado»: the bar never touched it. */
const paid = async (table: number) => {
  const id = (await as('Ana').post('/accounts', { tableNumber: table })).body.id as number;
  const acc = (await as('Ana').post(`/accounts/${id}/rounds`, { items: [{ productId: pid('Club Colombia'), qty: 2 }] }, key())).body;
  await as('Ana').post(`/accounts/${id}/request-bill`);
  const inv = (await as('Cajero').post(`/accounts/${id}/charge`, { discount: '', tipPercent: '', method: 'tarjeta' })).body as { id: number; tableNumber: number };
  return { id, roundId: acc.rounds[0].id as number, itemId: acc.rounds[0].items[0].id as number, invoiceId: inv.id };
};

describe('b02: a paid account is closed', () => {
  it('cannot be moved to another table, and its invoice keeps its table', async () => {
    const a = await paid(3);
    const r = await as('Cajero').post(`/accounts/${a.id}/move`, { tableNumber: 7 });
    expect(r.status).toBe(409);
    expect((await as('Cajero').get(`/invoices/${a.invoiceId}`)).body.tableNumber).toBe(3);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.tableNumber).toBe(3);
  });

  it('the owner cannot move it either', async () => {
    const a = await paid(4);
    expect((await as('Dueño').post(`/accounts/${a.id}/move`, { tableNumber: 8 })).status).toBe(409);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.tableNumber).toBe(4);
  });

  it('its rounds cannot change state any more', async () => {
    const a = await paid(5);
    const r = await as('Preparador').patch(`/rounds/${a.roundId}/status`, { status: 'preparacion' });
    expect(r.status).toBe(409);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.rounds[0].status).toBe('tomado');
    // Nor by the owner.
    expect((await as('Dueño').patch(`/rounds/${a.roundId}/status`, { status: 'preparacion' })).status).toBe(409);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.rounds[0].status).toBe('tomado');
  });

  it('its items cannot be edited or voided, and it takes no more rounds', async () => {
    const a = await paid(6);
    expect((await as('Cajero').patch(`/rounds/items/${a.itemId}`, { qty: 1 })).status).toBe(409);
    expect((await as('Dueño').post(`/rounds/items/${a.itemId}/void`, { reason: 'Error de digitación' })).status).toBe(409);
    expect((await as('Ana').post(`/accounts/${a.id}/rounds`, { items: [{ productId: pid('Tinto'), qty: 1 }] }, key())).status).toBe(409);
    expect((await as('Cajero').post(`/accounts/${a.id}/reopen`)).status).toBe(409);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.subtotal).toBe(2 * 5000);
  });

  it('an account that is still open is moved, and its rounds advance, as before', async () => {
    const id = (await as('Ana').post('/accounts', { tableNumber: 1 })).body.id as number;
    const acc = (await as('Ana').post(`/accounts/${id}/rounds`, { items: [{ productId: pid('Tinto'), qty: 1 }] }, key())).body;
    expect((await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 2 })).status).toBe(200);
    expect((await as('Ana').get(`/accounts/${id}`)).body.tableNumber).toBe(2);
    expect((await as('Preparador').patch(`/rounds/${acc.rounds[0].id}/status`, { status: 'preparacion' })).status).toBe(200);
    // Waiting to be charged is not paid: the bar can still finish the round.
    await as('Ana').post(`/accounts/${id}/request-bill`);
    expect((await as('Preparador').patch(`/rounds/${acc.rounds[0].id}/status`, { status: 'listo' })).status).toBe(200);
    expect((await as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 3 })).status).toBe(200);
  });
});
