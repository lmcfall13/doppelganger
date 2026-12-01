/* Hidden check for b05: Some changes leave no row in the audit log: voiding an invoice, moving a round forward, reopening an account */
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

type Row = { id: number; userId: number | null; action: string; entity: string; entityId: number | null };
const rows = () => db.prepare('SELECT id, user_id AS userId, action, entity, entity_id AS entityId FROM audit_log ORDER BY id').all() as Row[];
const idOf = (name: string) => (db.prepare('SELECT id FROM users WHERE name = ?').get(name) as { id: number }).id;

/** Does one thing, checks it worked, and gives back the audit rows it added. */
const added = async (act: () => PromiseLike<{ status: number }>, status = 200) => {
  const before = rows().length;
  expect((await act()).status).toBe(status);
  return rows().slice(before);
};
/** The action left at least one row, and one of them names who did it. */
const by = (found: Row[], who: string) => {
  expect(found.length).toBeGreaterThan(0);
  expect(found.some((row) => row.userId === idOf(who))).toBe(true);
};

const paid = async (table: number) => {
  const id = await openTable(table);
  const account = (await round(id, [{ name: 'Club Colombia', qty: 2 }])).body;
  const invoice = (await charge(id)).body as { id: number };
  return { id, roundId: account.rounds[0].id as number, invoiceId: invoice.id };
};

describe('b05: every change leaves a row in the audit log', () => {
  it('voiding an invoice', async () => {
    const a = await paid(1);
    by(await added(() => as('Dueño').post(`/invoices/${a.invoiceId}/void`, { reason: 'Se cobró a la mesa equivocada' })), 'Dueño');
  });

  it('moving a round forward, each step', async () => {
    const id = await openTable(2);
    const roundId = (await round(id, [{ name: 'Tinto', qty: 1 }])).body.rounds[0].id as number;
    by(await added(() => as('Preparador').patch(`/rounds/${roundId}/status`, { status: 'preparacion' })), 'Preparador');
    by(await added(() => as('Preparador').patch(`/rounds/${roundId}/status`, { status: 'listo' })), 'Preparador');
    by(await added(() => as('Ana').patch(`/rounds/${roundId}/status`, { status: 'entregado' })), 'Ana');
  });

  it('reopening an account that was waiting to be charged', async () => {
    const id = await openTable(3);
    await round(id, [{ name: 'Tinto', qty: 2 }]);
    by(await added(() => as('Ana').post(`/accounts/${id}/request-bill`)), 'Ana');
    by(await added(() => as('Cajero').post(`/accounts/${id}/reopen`)), 'Cajero');
  });

  it('the changes that already left a row still do', async () => {
    const id = await openTable(4);
    by(await added(() => round(id, [{ name: 'Club Colombia', qty: 1 }]), 201), 'Ana');
    by(await added(() => as('Cajero').post(`/accounts/${id}/move`, { tableNumber: 5 })), 'Cajero');
    await as('Ana').post(`/accounts/${id}/request-bill`);
    by(await added(() => as('Cajero').post(`/accounts/${id}/charge`, { discount: '', tipPercent: '', method: 'tarjeta' }), 201), 'Cajero');
    by(await added(() => as('Dueño').post('/inventory/adjustments', { productId: pid('Tinto'), type: 'entrada', qty: 5, reason: 'Compra suelta' }), 201), 'Dueño');
  });

  it('a change the server refuses leaves no row', async () => {
    const a = await paid(6);
    await as('Dueño').post(`/invoices/${a.invoiceId}/void`, { reason: 'Error de cobro' });
    expect(await added(() => as('Dueño').post(`/invoices/${a.invoiceId}/void`, { reason: 'Otra vez' }), 409)).toEqual([]);
    const id = await openTable(7);
    const roundId = (await round(id, [{ name: 'Tinto', qty: 1 }])).body.rounds[0].id as number;
    expect(await added(() => as('Preparador').patch(`/rounds/${roundId}/status`, { status: 'listo' }), 409)).toEqual([]);
    expect(await added(() => as('Cajero').post(`/accounts/${id}/reopen`), 409)).toEqual([]);
    // Reading is not a change.
    expect(await added(() => as('Ana').get(`/accounts/${id}`))).toEqual([]);
    expect(await added(() => as('Dueño').get('/invoices'))).toEqual([]);
  });
});
