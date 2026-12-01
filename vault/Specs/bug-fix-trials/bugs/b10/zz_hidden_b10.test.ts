/* Hidden check for b10: A deactivated product is still in use: it is suggested for restocking, and more of it can be added to a round */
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

type Item = { id: number; productName: string; qty: number };
const refused = (status: number) => expect(status).toBeGreaterThanOrEqual(400);
const suggestions = async () => (await as('Dueño').get('/inventory/suggestions')).body as { name: string; suggested: number; sold7d: number }[];
const setActive = (name: string, active: boolean) => as('Dueño').patch(`/products/${pid(name)}`, { active });

describe('b10: a deactivated product is out of use', () => {
  it('it is not suggested for restocking, even below its minimum', async () => {
    // Mojito: 0 in stock, minimum 5. Active, it is suggested.
    expect((await suggestions()).find((s) => s.name === 'Mojito')).toMatchObject({ suggested: 10 });
    expect((await setActive('Mojito', false)).status).toBe(200);
    expect((await suggestions()).some((s) => s.name === 'Mojito')).toBe(false);
  });

  it('it is not suggested as a top seller either', async () => {
    const id = await openTable(1);
    await round(id, [{ name: 'Club Colombia', qty: 25 }]);
    await charge(id);
    expect((await suggestions()).find((s) => s.name === 'Club Colombia')).toMatchObject({ sold7d: 25, suggested: 20 });
    await setActive('Club Colombia', false);
    expect((await suggestions()).some((s) => s.name === 'Club Colombia')).toBe(false);
  });

  it('more of it cannot be added to an item that was already taken', async () => {
    const id = await openTable(2);
    const account = (await round(id, [{ name: 'Michelada', qty: 1 }])).body;
    const item = (account.rounds[0].items as Item[])[0]!;
    await setActive('Michelada', false);
    refused((await as('Ana').patch(`/rounds/items/${item.id}`, { qty: 3 })).status);
    expect(stock('Michelada')).toBe(19);
    expect(((await as('Ana').get(`/accounts/${id}`)).body.rounds[0].items as Item[])[0]!.qty).toBe(1);
    // Nor asked for in a new round.
    refused((await round(id, [{ name: 'Michelada', qty: 1 }])).status);
    expect(stock('Michelada')).toBe(19);
  });

  it('once activated again it is suggested and can be added to', async () => {
    await setActive('Mojito', false);
    await setActive('Mojito', true);
    expect((await suggestions()).find((s) => s.name === 'Mojito')).toMatchObject({ suggested: 10 });
    const id = await openTable(3);
    const account = (await round(id, [{ name: 'Michelada', qty: 1 }])).body;
    await setActive('Michelada', false);
    await setActive('Michelada', true);
    expect((await as('Ana').patch(`/rounds/items/${(account.rounds[0].items as Item[])[0]!.id}`, { qty: 2 })).status).toBe(200);
    expect(stock('Michelada')).toBe(18);
  });
});
