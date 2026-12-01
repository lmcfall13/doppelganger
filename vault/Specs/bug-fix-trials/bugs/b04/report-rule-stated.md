There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: Ana typed her PIN wrong twice on Monday morning, then got it right and worked the whole day. On Tuesday she mistyped it once and was locked out for 5 minutes. The setting allows 3 attempts, so one mistake should not lock anyone.

Wrong attempts from before should stop counting once a profile has been put right again.

Fix the server so old wrong attempts are forgotten when they should be.

Don't change how the app behaves otherwise.
