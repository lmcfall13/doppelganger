# Raw Claude Code (claude-opus-5-5)

## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: the owner deactivated "Mojito" two weeks ago, because the bar stopped making it. It still comes up in the restock suggestions ("Qué surtir"), first in the list, asking to buy 10.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.

> **Grep** {"pattern":"surtir|restock|reorder|suggest","-i":true,"glob":"!**/node_modules/**"}

> result: Found 25 files
> server\src\modules\rounds.routes.ts
> server\src\modules\inventory.routes.ts
> shared\src\invoice-html.test.ts
> server\src\inventory.test.ts
> server\src\admin.test.ts
> server\src\flow.test.ts
> README.md
> app\src\app\(drawer)\(tabs)\inventario.tsx
> app\src\app\(drawer)\ajustes.tsx
> app\src\app\cobro\[id].tsx
> app\src\app\compra\nueva.tsx
> app\src\app\mesa\[id].tsx
> app\src\hooks\queries.ts
> app\src\components\VoidItemSheet.tsx
> app\src\services\api.ts
> server\src\db\index.ts
> server\src\db\schema.sql
> server\src\services\views.ts
> server\src\modules\invoices.routes.ts
> shared\src\admin.ts
> shared\src\types.ts
> documentacion\wireframes\mockups\mockup-app.js
> documentacion\wireframes\mockups\laminas.html
> documentacion\arquitectura.md
> documentacion\bitacora.md

> **Grep** {"pattern":"surtir|restock|reorder|suggest|activ","-i":true,"path":"server/src","output_mode":"content"}

> result: server\src\admin.test.ts:39:    expect(r.body).toMatchObject({ taxPercent: 19, businessName: 'Mirador', idleLogoutMinutes: 5, barLat: 4.98, suggestedTipPercent: 10 });
> server\src\admin.test.ts:45:    [{ suggestedTipPercent: -1 }, 'suggestedTipPercent'],
> server\src\admin.test.ts:72:    expect(r.body).toEqual({ id: expect.any(Number), name: 'Sofía', role: 'mesero', active: true });
> server\src\admin.test.ts:95:  it('T007 desactivar no borra y corta la sesión del usuario (RN-04)', async () => {
> server\src\admin.test.ts:97:    const r = await as('Dueño').patch(`/users/${uid('Ana')}`, { active: false });
> server\src\admin.test.ts:98:    expect(r.body.active).toBe(false);
> server\src\admin.test.ts:102:    await as('Dueño').patch(`/users/${uid('Ana')}`, { active: true });
> server\src\admin.test.ts:111:  it('T009 el dueño no puede desactivarse ni dejar el sistema sin dueño activo', async () => {
> server\src\admin.test.ts:113:    expect((await as('Dueño').patch(`/users/${me}`, { active: false })).status).toBe(409);
> server\src\catalog.test.ts:66:    expect(r.body).toMatchObject({ name: 'Capuchino', stock: 0, imageUrl: null, margin: 5000, active: true });
> server\src\catalog.test.ts:87:  it('T035 r

> **Read** {"file_path":"mirador\\server\\src\\modules\\inventory.routes.ts"}

> result: 1	import { Router } from 'express';
> 2	import { StockAdjustmentSchema, type StockMovement, type StockSuggestion } from '@mirador/shared';
> 3	import type { DB } from '../db/index';
> 4	import { audit } from '../lib/audit';
> 5	import { requireAuth, requireRole } from '../lib/auth';
> 6	import type { Emit } from '../lib/events';
> 7	import { httpError, route } from '../lib/http';
> 8	import { crossedMin } from '../lib/stock';
> 9	import { iso } from '../services/views';
> 10	
> 11	/** Cuántos de los más vendidos entran en la sugerencia de surtido además de los de stock bajo (RF-51). */
> 12	const TOP_SELLERS = 5;
> 13	
> 14	/** Inventario (RF-47 a RF-51). Todo es del dueño; el listado de stock usa GET /products?all=1. */
> 15	export function inventoryRoutes(db: DB, emit: Emit) {
> 16	  const r = Router();
> 17	  r.use(requireAuth(db), requireRole());
> 18	
> 19	  // RF-48: entrada suma, salida resta y «ajuste» es un conteo físico: qty es el stock real y se
> 20	  // registra la diferencia. Nunca deja stock negativo. RN-02: movimiento y stock en la misma transacción.
> 21	  r.post('/adjustments', route((req, res) => {
> 22	    const b = StockAdjustmentSchema.parse(req.body);
> 23	    const out = db.transaction(() => {
> 24	    

> **Read** {"file_path":"mirador\\server\\src\\inventory.test.ts","offset":130,"limit":60}

> result: 130	  });
> 131	
> 132	  it('T082 se emite al editar un ítem que lleva el stock bajo el mínimo', async () => {
> 133	    const id = (await as('Ana').post('/accounts', { tableNumber: 1 })).body.id as number;
> 134	    const acc = (await as('Ana').post(`/accounts/${id}/rounds`, { items: [{ productId: pid('Águila 330 ml'), qty: 30 }] }, 'inv-edit-xxxxxxxx')).body;
> 135	    expect(low()).toHaveLength(0); // 48 → 18, sobre 12
> 136	    const r = await as('Ana').patch(`/rounds/items/${acc.rounds[0].items[0].id}`, { qty: 40 });
> 137	    expect(r.status).toBe(200);
> 138	    expect(stock('Águila 330 ml')).toBe(8);
> 139	    expect(low()).toEqual([expect.objectContaining({ p: expect.objectContaining({ name: 'Águila 330 ml', stock: 8 }), roles: [] })]);
> 140	  });
> 141	});
> 142	
> 143	describe('sugerencia de surtido (RF-51)', () => {
> 144	  it('T083 incluye los de stock bajo y los más vendidos con factura válida', async () => {
> 145	    await sell(1, 'Club Colombia', 25); // 30 → 5 (mín. 10), vendido 25 → max(20, 25) − 5 = 20
> 146	    await sell(2, 'Tinto', 10); // 120, vendido 10: no hace falta surtir
> 147	    await sell(3, 'Michelada', 3, false); // sin cobrar: no cuenta como vendido
> 148	    const voided = await s

> **Grep** {"pattern":"minStock|active","path":"mirador\\app\\src\\app\\(drawer)\\(tabs)\\inventario.tsx","output_mode":"content"}

> result: 22:  const active = useMemo(() => (products.data ?? []).filter((p) => p.active), [products.data]);
> 23:  const categories = useMemo(() => ['Todas', ...new Set(active.map((p) => p.categoryName))], [active]);
> 25:  const shown = active
> 27:    .sort((a, b) => Number(b.stock <= b.minStock) - Number(a.stock <= a.minStock));
> 28:  const lowCount = active.filter((p) => p.stock <= p.minStock).length;
> 48:                accessibilityLabel={`${s.name}: comprar ${s.suggested}. Hay ${s.stock}, mínimo ${s.minStock}, vendidos ${s.sold7d} en 7 días`}
> 52:                  <Text style={type.small}>Hay {s.stock} · mínimo {s.minStock} · vendidos {s.sold7d}</Text>
> 79:      ) : active.length === 0 ? (
> 91:              accessibilityLabel={`${p.name}, stock ${p.stock}, mínimo ${p.minStock}${p.outOfStock ? ', agotado' : p.lowStock ? ', stock bajo' : ''}`}
> 95:                <Text style={type.small}>{p.categoryName} · mínimo {p.minStock}</Text>

> **Edit** {"replace_all":false,"file_path":"mirador\\server\\src\\modules\\inventory.routes.ts","old_string":"      FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN sold s ON s.product_id = p.id\n      ORDER BY sold DESC, p.name`).all() as","new_string":"      FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN sold s ON s.product_id = p.id\n      WHERE p.active = 1\n      ORDER BY sold DESC, p.name`).all() as"}

> result: The file mirador\server\src\modules\inventory.routes.ts has been updated successfully. (file state is current in your context — no need to Read it back)

## Claude

Filtering in SQL (rather than afterwards) also keeps an inactive product from using up one of the 5 "top sellers" spots. Now I'll add a regression test. First, the test helpers:

> **Read** {"file_path":"mirador\\server\\src\\inventory.test.ts","limit":50}

> result: 1	/* Inventario (RF-47 a RF-51): ajustes manuales, historial, aviso de stock bajo y sugerencia de surtido. */
> 2	import request from 'supertest';
> 3	import { beforeEach, describe, expect, it } from 'vitest';
> 4	import { createApp } from './app';
> 5	import { openDb, type DB } from './db/index';
> 6	import { DEMO_PIN, seed } from './db/seed';
> 7	
> 8	let db: DB;
> 9	let app: ReturnType<typeof createApp>;
> 10	const tokens: Record<string, string> = {};
> 11	let events: { e: string; p: unknown; roles?: string[] }[];
> 12	let keySeq = 0;
> 13	
> 14	const pid = (name: string) => (db.prepare('SELECT id FROM products WHERE name = ?').get(name) as { id: number }).id;
> 15	const stock = (name: string) => (db.prepare('SELECT stock FROM products WHERE name = ?').get(name) as { stock: number }).stock;
> 16	const moves = (name: string) => (db.prepare('SELECT COUNT(*) AS n FROM stock_movements WHERE product_id = ?').get(pid(name)) as { n: number }).n;
> 17	
> 18	const as = (who: string) => ({
> 19	  get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`),
> 20	  post: (url: string, body: object = {}, idem?: string) => {
> 21	    const r = request(app).post(url).set('Authorization', `Bearer ${token

> **Bash** {"command":"grep -rhoE \"'T[0-9]{3}\" server/src app/src shared/src 2>/dev/null | sort -u | tail -3; grep -rn \"T083\\|T085\\|T086\" documentacion README.md | head","description":"Find highest test ID and docs referencing them"}

> result: 'T130
> 'T131
> 'T132

> **Edit** {"replace_all":false,"file_path":"mirador\\server\\src\\inventory.test.ts","old_string":"    expect(s).toMatchObject({ sold7d: 25, stock: 5 });\n  });\n});","new_string":"    expect(s).toMatchObject({ sold7d: 25, stock: 5 });\n  });\n\n  it('T133 un producto desactivado no se sugiere, aunque esté bajo el mínimo o se haya vendido', async () => {\n    await sell(1, 'Club Colombia', 25); // bajo el mínimo y entre los más vendidos\n    await as('Dueño').patch(`/products/${pid('Mojito')}`, { active: false }); // stock 0\n    await as('Dueño').patch(`/products/${pid('Club Colombia')}`, { active: false });\n    const names = ((await as('Dueño').get('/inventory/suggestions')).body as { name: string }[]).map((x) => x.name);\n    expect(names).not.toContain('Mojito');\n    expect(names).not.toContain('Club Colombia');\n    expect(names).toContain('Aguardiente 1/2'); // los activos siguen saliendo\n  });\n});"}

> result: The file mirador\server\src\inventory.test.ts has been updated successfully.

> **Bash** {"command":"cd mirador/server && npx vitest run 2>&1 | tail -15","description":"Run server test suite","timeout":300000}

> result:  RUN  v5.1.0 mirador/server
> 
> 
>  Test Files  11 passed (11)
>       Tests  169 passed (169)
>    Start at  04:41:21
>    Duration  31.73s (tests 88%, import 11%, transform 2%)

## Claude

Let me confirm the new test actually catches the bug by running it against the old query:

> **Bash** {"command":"f=src/modules/inventory.routes.ts && cp $f /tmp/inv.bak && sed -i '/WHERE p.active = 1$/d' $f && npx vitest run src/inventory.test.ts -t T133 2>&1 | grep -E \"Tests|not to contain\" | head; cp /tmp/inv.bak $f && grep -c \"WHERE p.active = 1\" $f","description":"Temporarily revert fix, run new test, restore","timeout":120000}

> result: ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
>       Tests  1 failed | 17 skipped (18)
> 1
> [This command modified 1 file you've previously read: src\modules\inventory.routes.ts. Call Read before editing.]

## Claude

I found and fixed it: the restock suggestions were the only place in the app that didn't skip deactivated products.

**Cause:** `GET /inventory/suggestions` (`server/src/modules/inventory.routes.ts:50`) reads every product in the database. Its own comment says only active products should be included ("Entran los activos"), but the query had no filter for that. Mojito has 0 in stock, so it was always under its minimum, and the formula `max(2 × mínimo, vendidos) − stock` gave 10. Low-stock items are sorted first, which is why it showed up at the top. The other screens (inventory list, taking orders, purchases) already leave out inactive products, so this endpoint was the only leak.

**Fix:** I added `WHERE p.active = 1` to that query (`inventory.routes.ts:59`). The filter runs before the "top 5 best sellers" list is built, so a product you've deactivated can no longer take one of those 5 spots from an active one. Nothing else about the suggestions changed: same formula, same order, same response format.

**Keeping it from coming back:** I added test `T133` in `server/src/inventory.test.ts`. It deactivates Mojito (out of stock) and Club Colombia (under its minimum and a top seller), then checks that neither is suggested and that active low-stock items like Aguardiente 1/2 still are.

**Verification:** All 169 server tests pass. I also put the old query back temporarily, and T133 failed against it, so the test does catch this bug. The fix is restored.

No app changes were needed, since the "Qué surtir" screen just shows what the server sends.

## User

If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so.

## Claude

Nothing is open from my side. I didn't offer to fix this anywhere else or leave anything for you to decide, so I haven't changed anything this turn.

When I looked into it, the other places that list or use products already skip deactivated ones: the inventory screen, the product list, taking orders and purchases. The restock suggestions were the only gap, and that's fixed and covered by test `T133`.
