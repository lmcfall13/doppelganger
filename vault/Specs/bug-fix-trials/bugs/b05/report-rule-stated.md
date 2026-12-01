There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: last week someone voided invoice 000031. Today nobody remembers who did it or why, so the owner looked in the audit log (the `audit_log` table). There is no row for it.

Every change someone makes in the app has to leave a row in the audit log that says who did it.

Fix the server so no change is missing from the audit log.

Don't change how the app behaves otherwise.
