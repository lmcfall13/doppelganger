# AGENTS.md: toy app mobile client

Read the repo root `AGENTS.md` first. This file adds only the rules specific to the Expo client.
The parts adapted from Expo's template still apply.

## This app is designed in Doppelgänger

This is the toy app the first graph was built from (`vault/Specs/Toy App Spec.md`), now designed
and built further on Doppelgänger's Design tab. Keep every relation written out in the code, so
the extractor can read it. Doppelgänger's tests read a frozen copy in
`doppelganger_util/extractor/test/fixtures/todo-app`, not this folder, so a change here never
breaks them.

## Navigation: React Navigation, not Expo Router

Expo's template says to use Expo Router. **This project deliberately does not**
(`vault/Decisions/0003 Toy app setup.md`). Expo Router turns files into routes, so the edges
between screens are never written down in the code, and the extractor cannot see them. Register
every screen in `src/navigation/RootNavigator.tsx`, and navigate with `navigation.navigate('Name')`.

## Expo has changed: check the docs, not your memory

Expo ships breaking changes every SDK release. Before touching an Expo or React Native API, check
the `expo` major version in `package.json` and read the matching docs at
`https://docs.expo.dev/versions/v<major>.0.0/`. The index at `https://docs.expo.dev/llms.txt`
lists common model misconceptions.

## Commands

```bash
npx expo install <package>   # always use this instead of npm install; it picks SDK-compatible versions
npx expo start --web         # web build, used for testing
npx tsc --noEmit             # typecheck
npx expo-doctor              # diagnose dependency and config issues
```

`ios/` and `android/` are generated. Never create or edit them by hand.
