There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: table 6 paid at 9 pm (invoice 000044). At 10 pm a waiter removed an item from that same account by mistake (he picked the wrong table in the app). The server let it through, so the account no longer matches its invoice, and the bottle went back into stock.

Once an account is paid it is closed. Nothing about it should change any more.

Fix the server so a paid account stays as it was.

Don't change how the app behaves otherwise.
