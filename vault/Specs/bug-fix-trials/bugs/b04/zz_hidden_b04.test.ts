/* Hidden check for b04: Wrong PIN attempts from the past still count: after a correct PIN, and after the owner sets a new PIN */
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

const WRONG = '0000';
const idOf = (name: string) => (db.prepare('SELECT id FROM users WHERE name = ?').get(name) as { id: number }).id;
const login = (name: string, pin: string = DEMO_PIN) => request(app).post('/auth/login').send({ userId: idOf(name), pin });

describe('b04: old wrong PIN attempts are forgotten', () => {
  it('a correct PIN wipes the wrong attempts before it', async () => {
    expect((await login('Ana', WRONG)).status).toBe(401);
    expect((await login('Ana', WRONG)).status).toBe(401);
    expect((await login('Ana')).status).toBe(200);
    // One mistake the next day is one of three, not the third.
    const next = await login('Ana', WRONG);
    expect(next.status).toBe(401);
    expect(next.body.attemptsLeft).toBe(2);
    expect((await login('Ana')).status).toBe(200);
  });

  it('after a correct PIN it takes the full number of attempts to lock again', async () => {
    saveSettings(db, { maxPinAttempts: 4 });
    for (let i = 0; i < 3; i++) expect((await login('Luis', WRONG)).status).toBe(401);
    expect((await login('Luis')).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await login('Luis', WRONG)).status).toBe(401);
    expect((await login('Luis', WRONG)).status).toBe(423);
  });

  it('a new PIN from the owner wipes the wrong attempts too', async () => {
    expect((await login('Ana', WRONG)).status).toBe(401);
    expect((await login('Ana', WRONG)).status).toBe(401);
    expect((await as('Dueño').patch(`/users/${idOf('Ana')}`, { pin: '4321' })).status).toBe(200);
    // Ana mistypes the new PIN once: that is one of three.
    const next = await login('Ana', WRONG);
    expect(next.status).toBe(401);
    expect(next.body.attemptsLeft).toBe(2);
    expect((await login('Ana', '4321')).status).toBe(200);
  });

  it('a new PIN from the owner lets a locked profile in, with a clean count', async () => {
    for (let i = 0; i < 2; i++) expect((await login('Cajero', WRONG)).status).toBe(401);
    expect((await login('Cajero', WRONG)).status).toBe(423);
    expect((await login('Cajero')).status).toBe(423);
    await as('Dueño').patch(`/users/${idOf('Cajero')}`, { pin: '9876' });
    expect((await login('Cajero', '9876')).status).toBe(200);
    expect((await login('Cajero', WRONG)).body.attemptsLeft).toBe(2);
  });

  it('wrong attempts in a row still lock the profile, and a correct PIN does not open it while locked', async () => {
    expect((await login('Preparador', WRONG)).body.attemptsLeft).toBe(2);
    expect((await login('Preparador', WRONG)).body.attemptsLeft).toBe(1);
    const third = await login('Preparador', WRONG);
    expect(third.status).toBe(423);
    expect((await login('Preparador')).status).toBe(423);
    // Changing something else about the profile is not a new PIN: it stays locked.
    await as('Dueño').patch(`/users/${idOf('Preparador')}`, { name: 'Preparador Uno' });
    expect((await request(app).post('/auth/login').send({ userId: idOf('Preparador Uno'), pin: DEMO_PIN })).status).toBe(423);
  });
});
