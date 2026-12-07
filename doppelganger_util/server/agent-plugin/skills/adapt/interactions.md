# Interactions: what a person can do, and the server calls each leads to

**Output** (`interactions@1`): `interactions`, each as `Interaction` plus `handler`, `calls` and `unresolved` (see
`doppelganger_util/adapters/src/contracts.ts`). `calls` are server calls written as a route is, `DELETE /todos/:id`.

**May:** understand the app's own components and its call helpers. **May not:** drop an action you can't place:
list it with what you couldn't read in `unresolved`.

1. **An action is where the handler is given.** A prop on the app's own component (`<PrimaryButton onPress>`)
   is an action only if the component hands it to a real element's event (`onPress={onPress}`, a direct call, or a
   `...props` spread). A prop that is called after an await or passed as an argument is a callback, not an action.
   A component is the app's own by its import path, not by whether it resolves.
2. Follow the handler to the calls it makes: through hooks, React Query `mutate` / `mutateAsync` / `refetch` into
   `mutationFn` or `queryFn`, and function parameters to their call sites.
3. In `calls`, a data segment is `:name` (any name). A call whose path you can't read exactly is `unresolved`.
4. A call to a context function (`signIn`) can't be followed: list it as unresolved. `calls` holds only what you
   read exactly; "exact" means no wrong call, not complete.
5. The contract leaves a few things open, so adapters agree on them (as done on TripN): `name` is the element's readable text
   (`nameFrom: text`), else its `title` or `accessibilityLabel` (`label`), else its handler's name (`handler`), else `#n` by
   position (`position`). Two actions with the same key get ` (2)`, ` (3)` appended, so keys stay unique. `data` is the
   expressions kept out of the name (such as `trip.title`). `handler` is the named function it runs, written like a graph node
   ID (`file#Component.name` for one declared inside a component), or `null` for an inline arrow. `onSubmitEditing` and
   `onPressIn`/`onPressOut` are actions; `onChangeText`, `onChange`, `onBlur`, `onFocus` and scrolling are typing, not actions.
6. Check: count handler props straight from the code (leave out typing and scrolling events) and compare.
