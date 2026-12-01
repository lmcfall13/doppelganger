/* Hidden check for b17: A paid account's rounds are still treated as live: they stay in the bar's queue, and an item can still be removed from them */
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

type Ticket = { roundId: number; accountId: number; tableNumber: number; status: string };
type Item = { id: number; productName: string; qty: number; voided: unknown };
const refused = (status: number) => expect(status).toBeGreaterThanOrEqual(400);
const queue = async () => (await as('Preparador').get('/rounds')).body as Ticket[];

/** Opens a table, sends two rounds, and charges it. The rounds stay «tomado»: the bar never touched them. */
const paid = async (table: number) => {
  const id = await openTable(table);
  const first = (await round(id, [{ name: 'Club Colombia', qty: 2 }, { name: 'Tinto', qty: 1 }])).body;
  await round(id, [{ name: 'Tinto', qty: 1 }]);
  expect((await charge(id)).status).toBe(201);
  return { id, items: first.rounds[0].items as Item[] };
};

describe("b17: a paid account's rounds are closed", () => {
  it('they are not in the bar queue', async () => {
    const a = await paid(5);
    const open = await openTable(2);
    const live = (await round(open, [{ name: 'Tinto', qty: 1 }])).body.rounds[0].id as number;
    const seen = await queue();
    expect(seen.some((t) => t.accountId === a.id)).toBe(false);
    expect(seen.map((t) => t.roundId)).toEqual([live]);
    const taken = (await as('Preparador').get('/rounds?status=tomado')).body as Ticket[];
    expect(taken.map((t) => t.roundId)).toEqual([live]);
  });

  it('an item cannot be removed from them', async () => {
    const a = await paid(6);
    const tinto = a.items.find((i) => i.productName === 'Tinto')!;
    refused((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'Mesa equivocada' })).status);
    refused((await as('Cajero').post(`/rounds/items/${tinto.id}/void`, { reason: 'Mesa equivocada', restock: true })).status);
    refused((await as('Dueño').post(`/rounds/items/${tinto.id}/void`, { reason: 'Prueba' })).status);
    const account = (await as('Ana').get(`/accounts/${a.id}`)).body;
    expect(account.subtotal).toBe(15000);
    expect((account.rounds[0].items as Item[]).every((i) => i.voided === null)).toBe(true);
    expect(stock('Tinto')).toBe(118);
  });

  it('nor edited, and they take no more rounds', async () => {
    const a = await paid(7);
    refused((await as('Ana').patch(`/rounds/items/${a.items[0]!.id}`, { qty: 5 })).status);
    refused((await round(a.id, [{ name: 'Tinto', qty: 1 }])).status);
    expect((await as('Ana').get(`/accounts/${a.id}`)).body.subtotal).toBe(15000);
  });

  it('the rounds of accounts that are open or waiting to be charged work as before', async () => {
    const open = await openTable(1);
    const account = (await round(open, [{ name: 'Tinto', qty: 2 }, { name: 'Club Colombia', qty: 1 }])).body;
    const waiting = await openTable(3);
    const second = (await round(waiting, [{ name: 'Club Colombia', qty: 1 }])).body.rounds[0].id as number;
    expect((await as('Ana').post(`/accounts/${waiting}/request-bill`)).status).toBe(200);
    expect((await queue()).map((t) => t.roundId).sort()).toEqual([account.rounds[0].id as number, second].sort());
    const tinto = (account.rounds[0].items as Item[]).find((i) => i.productName === 'Tinto')!;
    expect((await as('Ana').post(`/rounds/items/${tinto.id}/void`, { reason: 'No los quiso' })).status).toBe(200);
    expect(stock('Tinto')).toBe(120);
    expect((await as('Preparador').patch(`/rounds/${second}/status`, { status: 'preparacion' })).status).toBe(200);
  });
});
