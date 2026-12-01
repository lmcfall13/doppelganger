There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: a waiter removed 4 Tintos from table 2's round and tapped the button twice (the phone was slow). The server removed the item twice: the stock of Tinto went up by 8 instead of 4, so the inventory shows more than the bar has.

An item that was removed (voided) is finished. It can't be removed again, and it can't be changed.

Fix the server so a removed item stays as it is.

Don't change how the app behaves otherwise.
