---
type: task
status: review
owner: urja
lane: interface
week: 2026-W44
due:
blocked_by: []
pr: 4
updated: 2026-11-03
---

# Build the Workstation tab

**Why:** the tool's tab for working on one feature at a time
([[0016 Workstation is a self-contained tab over the live graph]]). It was a disabled tab until
2026-10-31.

**Done when:** the Workstation tab opens next to Stack Overview on `http://localhost:4000`, reads
the same live graph through `useGraph`, and `npm run dg:test` and `npm run dg:typecheck` pass.

## Notes

- **2026-10-31:** Met in commit `1cdb02f` on branch `urja/workstation` (PR #3, closed), then PR #4
  from branch `Urja`. The code is in `doppelganger_util/web/src/workstation/` and the tests are in
  `doppelganger_util/web/test/workstation/`.
- **2026-11-01:** Jerry reviewed PR #4. The layout, panes, Inspector and agent panel stay. What sits
  underneath is replaced: the mock backend, the hardcoded tests and constraints
  (`features.data.ts`), the traces and the Composer.
- **2026-11-02:** PR #4's branch was merged into `Jerry` (`b414086`), and the rework was built
  there on 2026-11-02 and 2026-11-03. The tab now runs the real app, opens features by
  inspecting it, and is the page's first tab. The design is rewritten in
  [[0016 Workstation is a self-contained tab over the live graph]].
- PR #4 stays open and unmerged. The merge into `main` is held until Jerry says so.

---

**Parent:** [[Tasks]]
