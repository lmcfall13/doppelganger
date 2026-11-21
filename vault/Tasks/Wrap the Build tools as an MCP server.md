---
type: task
status: review
owner: luke
lane:
week: 2026-W47
due:
blocked_by: []
pr:
updated: 2026-11-20
---

# Wrap the Build tools as an MCP server

**Why:** the agent builds screens handed over from Build, and needs Build's tools to read, draw,
write from the template and typecheck ([[0035 Build's tools are a second MCP server]]). As the
review on PR #8 says, Jerry wraps the Build API into the server, and Luke owns it after.

**Done when:** `doppelganger_util/mcp-build` offers `list_screens`, `propose_screen`, `propose_link`,
`describe_screen`, `cancel_screen`, `create_screen`, `add_link` and `check_types`, each one call to
`doppelganger_util/server/src/api/screens.ts`. The agent panel attaches it, and
`npm run dg:test` passes.

## Notes

- **2026-11-20:** Wrapped on `Jerry` (commit `882f3b4`), with tests against a stand-in API. One real
  agent run used it to build Counter's Stats screen from Build. Over to Luke from here: any change
  to Build's API needs a matching change in this package.

---

**Parent:** [[Tasks]]
