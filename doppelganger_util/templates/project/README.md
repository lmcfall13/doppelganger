# __NAME__

__DESCRIPTION__

Made in Doppelgänger from `doppelganger_util/templates/project`. Like the to-do app, it has:

- `mobile/`: the React Native app (Expo, TypeScript). Every screen is registered in
  `src/navigation/RootNavigator.tsx`.
- `server/`: the Express server (TypeScript). Its numbered tests are in `server/test/`.
- `shared/`: types both use.

Doppelgänger runs it with `npm run dg` from the repo root. It has its own environment: `npm install` in this folder installs
`shared/`, `server/` and `mobile/` together (they are this folder's npm workspaces), and nothing is shared with any other project.
Its adapters are in `.doppelganger/adapters/`; they are the project's own to change.

**Build mode.** Doppelgänger's Build tab opens the app with `?doppelganger=build`
(`mobile/src/buildMode.ts`). Then every screen is registered, the app starts with what its gates
need (a fake signed-in user, say), and `request()` answers from `mobile/src/api/fake.ts` instead of
the server. Add a fake there for every route the app calls.
