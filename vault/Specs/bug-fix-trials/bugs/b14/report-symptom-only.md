There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: table 5 asked for its bill and was waiting to pay. On the table map it showed as free, so a waiter seated new customers there while the first ones were still paying.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.
