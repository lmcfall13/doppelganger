---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0017 Features are keyed by the function an interaction runs

## Context

[[0009 Features are what a person does, plus the code it reaches]] identifies a feature by what a
person does to an object. That needs a key that is read from the code rather than the screen, that
works for other React apps, and that is the same for every row of a list. Actions that do the same
thing, such as the Log in button and Enter in the username field, should be one feature.

## Decision

- **An interaction is an event on a built-in element,** read from the client's JSX: an `on…` prop
  on an element declared outside the repo, either a lowercase web element or one from a library
  (React Native's `Button`, `Pressable`, `TextInput`). A prop on one of our own components only
  passes a function along, so it does not count. Typing does not count either (`onChange`,
  `onChangeText`, `onFocus`, `onBlur`, `onLayout`, `onScroll` and a few more, listed in
  `extractor/src/interactions.ts`): it only supplies data for the action.
- **Each interaction has a key:** `<file>#<Component>/<Element>[<name>]/<event>`, for example
  `mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress`. The name is the first of:
  1. a label (`title`, `accessibilityLabel`, `aria-label`, `placeholder`). For a template only the
     fixed text counts, so `` `Delete ${todo.title}` `` gives `Delete` and the title is data
  2. the element's own text, such as `<button>Send</button>`
  3. the handler's name, such as `onToggle`
  4. its position in the component, such as `#2`

  Where the name came from is recorded with it. Two identical keys get `~2`.
- **Interactions that run the same named function are one feature, keyed by that function:**
  `<file>#<Owner>.<name>`, such as `mobile/src/screens/LoginScreen.tsx#LoginScreen.submit` for both
  the Log in button and Enter in the username field. The function is found through props and
  contexts, the same way the route finder follows them. An inline handler (`() => remove(item)`),
  or a prop that receives different functions in different places, keeps the interaction's own key.
- **Each feature is current, new or stale:** current when it is in the code and saved, new when it is
  in the code but not saved, stale when it is saved but gone from the code. A stale record is kept.

## Alternatives considered

- **Keyed by the backend route** (the first version of 0009). Not taken. It cannot tell which button
  calls a route.
- **Keyed by the text on screen.** Not taken. Labels change with data and copy, and an unlabeled
  element (the todo's toggle row) has no text to go by.
- **Merging actions that reach the same routes.** Not taken. Open stats and Log out both reach no
  route but do different things.
- **Using the function as the key only when two actions share it.** Not taken. A feature's key would
  change the moment a second trigger appears, orphaning its record.

## Consequences

- The toy app has 8 interactions and 6 features.
- Renaming a handler, or a button's fixed label, changes the key. The old record turns stale and a
  new feature appears. Moving records over automatically comes later.
- Two unlabeled identical elements in one component are told apart only by position. The inspector
  offers both.
- Gestures from libraries that are not plain `on…` props (some swipes) are not found yet.

---

**Parent:** [[Decisions]]
