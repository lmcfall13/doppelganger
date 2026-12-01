There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: yesterday the cashier, by mistake, moved an account that was already paid to another table. The server let it through. Invoice 000012 was for table 3, and now the invoice history shows it as table 7.

Once an account is paid it is closed. Nothing about it should change any more.

Fix the server so a paid account stays as it was. Don't change how the app behaves otherwise.
