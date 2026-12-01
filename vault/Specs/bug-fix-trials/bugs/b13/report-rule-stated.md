There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: table 5 paid and left before their second round was made (they were in a hurry). An hour later that round was still on the bar's screen as "tomado", and the bartender made it for nobody.

Once an account is paid, its rounds are finished for the bar: they must not show in the bar's queue, and nobody moves them forward.

Fix the server so the bar is done with the rounds of a paid account.

Don't change how the app behaves otherwise.
