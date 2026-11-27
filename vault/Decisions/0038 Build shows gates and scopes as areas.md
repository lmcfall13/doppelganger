---
type: decision
status: proposed
updated: 2026-11-25
decided-by: luke
---

# 0038 Build shows gates and scopes as areas

## Context

[[0037 Build records the data each screen needs and provides]] records data items and keeps them
in the inspector, off the map. Luke, 2026-11-25: Build should still show, on the map, that logging
in stores a session and that the screens after it use it to stay signed in, without bringing back
storage nodes or wires all over the map.

Login is one case of something most apps have: some screens only make sense while something
about the app is true. Each pattern is either:
- **a gate**: you can't be on these screens unless a condition holds. Examples are being signed
  in, having paid, being an admin, having finished onboarding, or having granted the camera.
- **a scope**: these screens all work inside one chosen thing. Examples are a workspace, a chat,
  an order during checkout, or a workout.

A rule made just for login wouldn't carry over to these other cases.

## Decision

- **A data item can mark an area.** Schema version 6 adds two fields to `data_item`:
  - `area`: none, `gate` or `scope`.
  - `condition`: one sentence of what must be true, such as "signed in" or "a workspace is chosen".

  Only `app` and `server` items can mark an area. A `link` item is passed once, when one screen
  opens another, so no stretch of screens holds it.
- **The screens inside an area are the screens that need its item.** The area is worked out from
  `data_use`, never drawn by hand, so it stays true as needs change.
  - A screen that provides the item but doesn't need it sits outside. Log in provides Session,
    and its link crosses into the area.
- **Drawn on the map as a shaded region behind the cards**, labelled with its condition.
  - A gate has a dashed border and a tint.
  - A scope has a dotted border and a lighter tint.
  - Areas nest, so "signed in" can hold "has Premium".
- **An area is drawn only where it would be honest.**
  - If the box around an area's screens would also hold a screen outside the area, or would
    partly overlap another area, it isn't drawn.
  - Instead, each of its screens carries a small chip with the item's name.
  - At most two areas are drawn at once, outermost first. The rest show as chips.
- **The agent can mark areas too.** Making an item a gate or a scope goes through
  `PATCH /api/data/:name` and the `update_data_item` tool, which is the same rule as 0037. The
  hand-off names the gate or scope that a screen sits in.

## Alternatives considered

- **A Session node with wires to every screen that uses it.** Not taken. It is the storage node
  from 0037 again, which Luke took out as clunky. It also makes a fact about the whole app into a
  hub with wires running from it.
- **Badges on every card for every app-wide item.** Not taken as the default. Three or four items
  put a row of chips on every card, the clutter that moved data off the map. Chips are kept only
  as the fallback for areas that can't be drawn honestly.
- **Regions drawn by hand.** Not taken. They would fall out of step as needs change, and a region
  worked out from `needs` gives the agent nothing extra to keep up to date.
- **Only a special case for login.** Not taken. Paywalls, roles, onboarding and checkout follow
  the same pattern.

## Consequences

- Login, paywalls, roles, onboarding and checkout all show the same way, with no special cases.
- An area is only as right as the recorded needs. A screen nobody marked as needing Session sits
  outside the signed-in area, which shows the gap.
- Two areas that overlap without nesting don't draw well on a tree. They fall back to chips.
- Not yet:
  - **A data lens in the bottom bar**: pick an item, and the screens that write it are filled,
    the screens that read it are ringed, and everything else is dimmed.
  - **Pattern presets** (Sign-in, Paywall, Onboarding, Checkout), which write ordinary records.
    A Build skill would teach the agent the same catalog.

---

**Parent:** [[Decisions]]
