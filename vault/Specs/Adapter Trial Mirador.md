---
type: spec
status: active
updated: 2026-12-01
owner: jerry
---

# Adapter Trial Mirador

**The first real app read through its own adapters on `Jerry-adaptation-test`, and what Doppelgänger
had to learn to do it.** The rules are in
[[0041 Each project gets its own adapters, and Doppelganger reads only their output]]; each type's
output is in [[Adapters]].

## The app

`MarianaColorado01/Mirador-la-Capilla` (commit `b846199`), a bar point-of-sale. About 10,000 lines of
TypeScript.

- **Phone app** (`app/`): Expo 57, Expo Router, TanStack Query, axios, zustand, NativeWind.
- **Server** (`server/`): Express 5, better-sqlite3, 56 routes in 15 modules, handlers written inside
  the project's own `route(fn)` wrapper.
- **Shared** (`shared/`): the billing rules, used by both.
- **Database:** SQLite, 17 tables, made by `server/src/db/schema.sql`.
- **Tests:** 184 Vitest tests beside the code.

Nothing in the app's own code was changed. Its tests were numbered `T001` to `T132` (titles only; the
tables of cases written with `it.each` were left alone).

## Its adapters

All ten are in `vault/Specs/adapter-trials/mirador/` (in a real import they live in the project's
`.doppelganger/`).

| Adapter | How it reads this app |
|---|---|
| Run | One `npm install` at the top (workspaces). Starts the server with `tsx watch` and the phone app with Expo. Gives the page the saved setting the app reads its server's address from (`web.storage`). |
| Graph | The kit's Express reader over `server` and `shared`, told that `route` wraps handlers. |
| Routes | The same reader: each route, its handler, and the middleware before it. |
| Interactions | The kit's client reader, told: the app's own components are interactions where they are used; names come from `label`; a request is a call of `get`/`post`/… on an `AxiosInstance`, or one of the two download helpers. |
| Screens | Its own code: every file under `app/src/app` is a page (Expo Router), titled by its folder's `_layout`. |
| Table use | The kit's SQL reader. |
| Database schema | The kit's SQLite reader over `server/src/db/schema.sql`. |
| Database rows | The kit's SQLite reader over `server/data/mirador.db`. |
| Tests | The numbered tests in `server/src` and `shared/src`. |
| Test results | The kit's Vitest runner. Functions are recorded only for 6 tests or fewer at once. |

## What Doppelgänger had to learn

Each of these was a gap in the readers or the Workstation, not something to change in the app.

- **Graph:** handlers written inside a wrapper; calls from `server` into `shared`; a function handed to
  a list method (`rows.map(view)`); test files beside the code are left out.
- **Table use:** SQL kept in a constant belongs to the function that runs it; a part built at run time
  is reported; `ON CONFLICT … DO UPDATE SET`, `WITH name AS` and `@from` are not tables.
- **Interactions:** one of the app's own buttons is the interaction at the place it is used; requests
  are read by the project's adapter and matched to routes afterwards; mutations, queries, stores and
  objects of functions are followed.
- **Inspect:** it asks React whose code wrote the element, so a click on a shared button finds the
  screen that used it; any text prop can be the label; NativeWind's and Expo Router's renaming is undone.
- **Run:** the page's storage can start with a setting, for an app that takes its server's address
  from one.
- **Database:** unique groups and partial uniques in the schema; every table read in one run.
- **Test results:** recording which functions ran made these tests ten times slower (they hash
  PINs), so an adapter can record small runs only.
- **Agent:** the feature list is brief and can be asked about one thing (192 features didn't fit in
  one answer).

## Checks, and what they found

Every part was checked against the code and the running app, not only against counts.

| Part | Check | Result |
|---|---|---|
| Install and run | `npm install`; server and Expo web started by Doppelgänger from the Run adapter | Works. Login and the main screens work in the Workstation's phone. |
| Tests | The app's own `npm test`, before and after numbering | 168 server and 16 shared tests pass both times. |
| Graph | An agent read every server and shared file and compared | 176 functions and 301 calls, no differences. 31 calls can't be followed (a function received as a parameter, such as `emit`), all listed. |
| Routes | An agent listed every registration from the code | 56 of 56, with the right middleware in the right order. |
| Table use | Same agent, function by function | Every set of tables right. One read was credited to a function's maker instead of the function it returns: fixed. |
| Schema | Compared with `schema.sql` | 17 tables, 115 columns, 22 foreign keys right. Fixed: a partial unique shown as unique, a unique pair missing, primary keys shown as never empty. |
| Interactions | Every request in the client compared with the routes | 193 interactions; all 54 distinct calls match a route. The two routes nothing reaches (`GET /`, `GET /info`) are not used by the client. |
| Inspect | Clicks in the Workstation's phone | Names the right button and screen (`AppButton in Login`), and picking it opens the feature and its part of the graph. |
| Database tab | Opened in the Workstation | All 17 tables with their rows, in under a second. |
| Test results | Through the adapter | 184 results in 35 seconds; for a few tests, the functions each ran. |

## What is not read

- Reads TanStack Query repeats by itself after a change (`invalidateQueries`).
- What arrives over the live channel (Socket.IO).
- Two elements in one component that have no name of their own (two unnamed `Pressable`s in `Login`)
  can't be told apart by Inspect: it shows both.
- Routes the server registers on a function's parameter (serving the built web app) are listed as
  not followed. None is an API route.

---

**Parent:** [[Specs]]
