There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: the owner deactivated "Mojito" two weeks ago, because the bar stopped making it. It still comes up in the restock suggestions ("Qué surtir"), first in the list, asking to buy 10.

A deactivated product is out of use until it is activated again: it must not be suggested, sold or added to.

Fix the server so a deactivated product is left out everywhere it should be.

Don't change how the app behaves otherwise.
