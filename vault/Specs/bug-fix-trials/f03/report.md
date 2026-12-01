There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: on table 4 the waiter sent a round with 3 Club Colombia and 1 Tinto, and then removed the Tinto (the customer changed their mind). The account screen shows the right total, $15.000. But the table map still shows $17.500 for table 4.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.
