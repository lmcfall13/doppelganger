# Interactions: what a person can do, and the server calls each leads to

**Output** (`interactions@1`): `interactions`, each `{ key, file, line, component, element, name, nameFrom, event, data,
handler, calls, unresolved }`. `calls` are requests written as the client writes them, `DELETE /todos/:id`.
Doppelgänger matches each to a route of the Routes adapter, so you don't need the server's spelling.

**May:** understand the app's own components and its call helpers. **May not:** drop an action you can't place:
list it with what you couldn't read in `unresolved`.

`kit.extractor.interactions({ client, sources, naming, components, request })` reads a React Native (or React) client.
Tell it how this project is written:

1. **Where the client is:** `client` (its folder) and `sources` (globs of its files, such as `['src/**/*.{ts,tsx}']`).
2. **How it asks the server:** `request(call)`. It is given each call in the code (a ts-morph node) and returns
   `{ method, path }` when the call is a request, or `null`. For an axios instance:
   `callee.getName()` is `get`/`post`/…, and the object's type is `AxiosInstance`; the path is the first argument.
   List every way the app reaches the server (a download helper, `fetch`), not only the main one. A path written as
   `` `/accounts/${id}/charge` `` is read as `/accounts/:id/charge`; a leading `${serverUrl}` is the address and is
   left out. Without `request`, the reader looks for the to-do app's `request('METHOD', path)`.
3. **The app's own buttons:** `components: 'usage'`. Then `<AppButton label="Pay" onPress={pay} />` written in
   `Checkout` is the interaction (`component: Checkout`, `element: AppButton`), and the `Pressable` inside `AppButton`
   that only hands `onPress` on is not listed. A prop counts when the component hands it to an element's action:
   `onPress={onPress}`, `onPress={() => onChange(value)}`, or `{...rest}`. Use this for any project with shared
   buttons; without it, one element inside the button would stand for every button in the app.
4. **How things are named:** `naming`, more attributes that name an element (`['label']` for a button that takes
   its text as `label`). The standard ones are `title`, `accessibilityLabel`, `aria-label` and `placeholder`, then the
   element's own text, then its handler's name, then `#n` by position.

What the reader follows from a handler: calls, props, context values, a store's functions
(`useStore((s) => s.signOut)`), an object of functions (`api.charge`), state setters into the effects that depend on
them, and TanStack Query: `mutation.mutate(…)` runs `mutationFn`, `onSuccess`, `onError` and `onSettled`, and
`query.refetch()` runs `queryFn`, also through the project's own hooks.

What it does not list, and you should say in the adapter's comment: reads a data library repeats by itself after a
change (`invalidateQueries`), and what arrives over a live channel (sockets).

Checks:
1. Count handler props straight from the code (leave out typing and scrolling events: `onChangeText`, `onChange`,
   `onBlur`, `onFocus`, `onScroll`) and compare.
2. Every request the client can make should be reached by some interaction, or be a read a screen makes when it
   opens. List the client's request sites with Grep and compare with the calls in the output.
3. With the Routes adapter's output beside it: a call that matches no route is a wrong path here, or a missing route there.
4. Open the app in the Workstation and use Inspect on a few buttons: each should name the action you expect.
