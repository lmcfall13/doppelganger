/* Hidden check for b13: The bar keeps working on a paid account's rounds: they stay in the bar's queue, and can be moved forward */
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
const refused = (status: number) => expect(status).toBeGreaterThanOrEqual(400);
const queue = async () => (await as('Preparador').get('/rounds')).body as Ticket[];
const roundStatus = async (accountId: number, n = 0) => (await as('Ana').get(`/accounts/${accountId}`)).body.rounds[n].status as string;

/** Opens a table, sends rounds, and charges it. The rounds stay «tomado»: the bar never touched them. */
const paid = async (table: number) => {
  const id = await openTable(table);
  const first = (await round(id, [{ name: 'Club Colombia', qty: 2 }])).body.rounds[0].id as number;
  const second = (await round(id, [{ name: 'Tinto', qty: 1 }])).body.rounds[1].id as number;
  expect((await charge(id)).status).toBe(201);
  return { id, first, second };
};

describe("b13: the bar is done with a paid account's rounds", () => {
  it('they are not in the bar queue', async () => {
    const a = await paid(5);
    const open = await openTable(2);
    const live = (await round(open, [{ name: 'Tinto', qty: 1 }])).body.rounds[0].id as number;
    const seen = await queue();
    expect(seen.some((t) => t.accountId === a.id)).toBe(false);
    expect(seen.map((t) => t.roundId)).toEqual([live]);
    // Asking for one state does not bring them back.
    const taken = (await as('Preparador').get('/rounds?status=tomado')).body as Ticket[];
    expect(taken.map((t) => t.roundId)).toEqual([live]);
  });

  it('they cannot be moved forward', async () => {
    const a = await paid(6);
    refused((await as('Preparador').patch(`/rounds/${a.first}/status`, { status: 'preparacion' })).status);
    refused((await as('Dueño').patch(`/rounds/${a.second}/status`, { status: 'preparacion' })).status);
    expect(await roundStatus(a.id, 0)).toBe('tomado');
    expect(await roundStatus(a.id, 1)).toBe('tomado');
  });

  it('a round that was half made when the table paid stays where it was', async () => {
    const id = await openTable(7);
    const roundId = (await round(id, [{ name: 'Club Colombia', qty: 1 }])).body.rounds[0].id as number;
    expect((await as('Preparador').patch(`/rounds/${roundId}/status`, { status: 'preparacion' })).status).toBe(200);
    expect((await charge(id)).status).toBe(201);
    expect((await queue()).some((t) => t.roundId === roundId)).toBe(false);
    refused((await as('Preparador').patch(`/rounds/${roundId}/status`, { status: 'listo' })).status);
    expect(await roundStatus(id)).toBe('preparacion');
  });

  it('the rounds of accounts that are open or waiting to be charged are worked on as before', async () => {
    const open = await openTable(1);
    const first = (await round(open, [{ name: 'Tinto', qty: 1 }])).body.rounds[0].id as number;
    const waiting = await openTable(3);
    const second = (await round(waiting, [{ name: 'Club Colombia', qty: 1 }])).body.rounds[0].id as number;
    expect((await as('Ana').post(`/accounts/${waiting}/request-bill`)).status).toBe(200);
    expect((await queue()).map((t) => t.roundId).sort()).toEqual([first, second].sort());
    expect((await as('Preparador').patch(`/rounds/${first}/status`, { status: 'preparacion' })).status).toBe(200);
    expect((await as('Preparador').patch(`/rounds/${second}/status`, { status: 'preparacion' })).status).toBe(200);
    expect((await as('Preparador').patch(`/rounds/${second}/status`, { status: 'listo' })).status).toBe(200);
    expect((await queue()).map((t) => t.status).sort()).toEqual(['listo', 'preparacion']);
  });
});
