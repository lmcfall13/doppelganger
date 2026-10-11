---
type: decision
status: accepted
updated: 2026-10-10
decided-by: group
---

# 0002 Toy app stack is React Native and Node

## Context

The first graph gets built from a toy app ([[Glossary]]), so the toy app's stack sets which
languages and frameworks the first extractor has to understand.

## Decision

The toy app is a **React Native** client with a **Node.js** server. The group decided this, and
Luke reported it on 2026-10-10.

## Not yet decided

The details are open in [[Toy App Spec]]: Expo or bare React Native, the navigation library, the
server framework, the storage, and whether this stack also applies to the ten eval tasks.

## Consequences

- **The proposal's eval plan assumed web apps tested with Playwright.** Playwright cannot drive a
  native React Native app. Either the app also builds for web (Expo supports this), or the eval
  harness needs a mobile test tool. [[Toy App Spec]] has the trade-off.
- Two runtimes means **client → server edges** across the network, which no import statement
  shows. The extractor has to recover them some other way. That is useful: it is a real test of
  encode.

---

**Parent:** [[Decisions]]
