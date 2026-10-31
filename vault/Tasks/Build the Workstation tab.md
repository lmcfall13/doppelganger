---
type: task
status: review
owner: urja
lane: interface
week: 2026-W44
due:
blocked_by: []
pr:
updated: 2026-10-31
---

# Build the Workstation tab

**Why:** the second tab of the tool's page, for working on one feature at a time
([[0014 Stack Overview is a collapsible React Flow page]]). It was a disabled tab until now.

**Done when:** the Workstation tab opens next to Stack Overview on `http://localhost:4000`, reads
the same live graph through `useGraph`, and `npm run dg:test` and `npm run dg:typecheck` pass.

## Notes

- Met in commit `1cdb02f` on branch `urja/workstation`. The code is in
  `doppelganger_util/web/src/workstation/` and the tests are in `doppelganger_util/web/test/workstation/`.
- Design: [[0016 Workstation is a self-contained tab over the live graph]].
- The Composer first screen is in `doppelganger_util/web/src/workstation/composer/` and opens the
  Workstation tab.
- The phone pane still runs on `mockBackend.ts`, not the toy server.
- Constraints and tests live in `features.data.ts` until [[Define the feature annotation format]]
  settles their format.

---

**Parent:** [[Tasks]]
