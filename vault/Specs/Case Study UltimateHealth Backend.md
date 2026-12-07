---
type: spec
status: draft
updated: 2026-12-01
---

# Case Study UltimateHealth Backend

The candidate for the qualitative part of the final report: a real, non-trivial app that already has
failing tests, so no bug has to be planted. Same evidence style as [[Adapter Trial lab1-todoApp]].
Everything below was **read or run on a clone in a scratch folder**; nothing is imported into
Doppelgänger yet, so it is `draft`. What would confirm it: an import of the backend through its own adapters
([[Import Spec]]) and a Build-agent run beside a plain Claude run on the same failing tests.

**Source:** `SB2318/ultimatehealth-backend` (Express 4, Mongoose 8, JS, about 42k lines, 24 route files,
26 models). The frontend (`SB2318/UltimateHealth`, React Native on Expo with React Navigation 7, about 96k lines,
74 screen files) is a second repo; the importer takes one URL and does no layout work, so the backend is the case
study and the frontend is a later try (its Screens adapter must read React Navigation, not Expo Router).

## What was run (2026-12-01, unmodified clone, `npx jest`)

- 50 tests in 6 files; **8 fail**, and one suite does not load. They need no database or keys (in-memory Mongo).
- Two test files call the async `getAuthTokensForUser(...)` without `await` (`tests/wellness.test.js:30`,
  `tests/userDelete.test.js:12`, `:15`), so every request is unauthenticated. Adding the `await` leaves **6 failing**:
  - `tests/glossary.test.js` requires `../models/GlossaryTerm`, which does not exist in the repo.
  - `POST /api/wellness/log` does not keep earlier metrics when the same date is logged again (`steps` is 0, expected
    5000): a real bug in `controllers/wellnessController.js`, the same kind of bug we would have planted.
  - `POST /api/wellness/plan/generate` returns `dailySteps` 6000, expected 8000.
  - Three tests time out (`GET /api/wellness/weekly`, `GET /api/wellness/plan`, `POST /api/user/delete` in `userDelete`); the
    cause is not yet found.
  - `GET /api/wellness/plan/history` returns `pagination.total` 0, expected 1.
- Not tried: the app itself with a local `mongod`; the Gemini, Firebase, S3, SMTP, Kafka and Redis parts need keys.

## Why it fits

- **Big enough that reading it by hand is slow:** about 256 routes over 26 collections, with auth, async handlers and
  a second entry file (`index.js` runs everything, `server.js` is the lighter one the tests use).
- **Bugs with a known right answer:** failing tests say what the code should do.
- **A fair comparison:** plain Claude on the failing test output versus the Build agent with the graph (routes,
  functions and the collections each reaches).

## Hazards for adapters

CommonJS and JavaScript, not TypeScript; routes mounted at `/api` through `router.use`; `express-async-handler`;
two entry points with different route sets; the Mongo address is `MONGODB_URL`.

**Next:** import the backend as `projects/imported-ultimatehealth-backend` and write its adapters; record the
counts against hand counts, then run both agents on the wellness-log failure and compare.

---

**Parent:** [[Specs]]
