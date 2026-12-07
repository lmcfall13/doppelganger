# Screens: the app's screens

**Output** (`screens@1`): `screens` in the shape of `ScreenMap` (`doppelganger_util/extractor/src/screens.ts`):
`screens` (name, title, file, component), `unlisted` (screen files nothing registers) and `problems`.

**May:** read a navigator file or file-based routing (expo-router). **May not:** guess a title or a file. Links
between screens are not read here: they are records Doppelgänger keeps.

1. Find how screens are registered: a navigator's `<Stack.Screen>` list, or the files of an expo-router `app/`
   folder.
2. For file-based routing, every non-layout file is a screen, named by its path (`/todo/newTodo`); titles come
   from the layout files' `options.title`; `unlisted` is empty. A path claimed by two files goes in `problems`.
3. `title` is always a string. Use what the framework shows: the screen's `options.title` (in the screen, or in a layout's
   `<Tabs.Screen>` / `<Stack.Screen>`), and when there is none, its route name (what expo-router shows by default). Say so in a
   comment in the adapter: that is not a guess, it is what the app displays.
4. Check: count the screen files straight from the folder.
