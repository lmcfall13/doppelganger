There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: last Friday a table asked for 20 bottles of water and then cancelled them before they were served, so the waiter removed that item. The table paid for the 4 bottles it did get. Since then "Qué surtir" says water sold 24 this week and asks to buy more, although only 4 were sold.

An item that was removed (voided) is finished: it counts nowhere, and nothing can change it any more.

Fix the server so a removed item is left out, and left alone, everywhere.

Don't change how the app behaves otherwise.
