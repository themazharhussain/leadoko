# Local mail sandbox

Warm-up running end to end on this laptop, with fake mailboxes, so a change can be watched for days without touching
a real inbox or its reputation. Everything runs through the real code: the engine plans, sends over SMTP, reads over
IMAP, rescues from Junk and replies. Only the internet is played by a script.

| Piece             | What it does                                                            | Where                 |
| ----------------- | ----------------------------------------------------------------------- | --------------------- |
| Mailpit           | catches every email Leadoko sends; nothing leaves the laptop            | SMTP `localhost:2525` |
| Dovecot           | holds the fake inboxes; any address logs in with password `sandbox`     | IMAP `localhost:1143` |
| `sandbox-deliver` | moves caught mail into the recipient's inbox, or Junk at a seed's share | script                |
| `leadoko_sandbox` | its own database on your local Postgres; `leadoko_dev` is untouched     | `sandbox/env.sh`      |

Mailboxes live on `.test` domains, which can never be real internet domains:

- 20 client inboxes at Sunrise Labs (`amelia.hart@sunrise.test` and 19 more), warming from day 0 (`--day N` starts
  them further into the ramp, for more mail a day)
- 10 seed inboxes, one to three per provider they stand in for (`gmail-seeds.test`, `workspace-seeds.test`,
  `m365-seeds.test`, `outlook-seeds.test`, `yahoo-seeds.test`). 5–20% of mail to a seed lands in Junk, more for
  Microsoft and Yahoo, so the rescue step has real work

The list is in `libs/application-generic/src/sandbox/sandbox-mail.ts`; 20 everyday threads are in `sandbox/conversations.json` (no Claude
calls, so they cost nothing). 20 inboxes send about 60 warm-up emails a day, and a thread used more than 3 times in a
week is retired, so a run of more than a day needs the library topped up to about 200 with Claude (below).

## Install, once

```
sudo apt install dovecot-imapd
sudo systemctl disable --now dovecot        # the sandbox runs its own copy; Ubuntu's is not needed
curl -sSL https://github.com/axllent/mailpit/releases/download/v1.33.0/mailpit-linux-amd64.tar.gz \
  | tar xz -C ~/.local/bin mailpit
```

No Docker, no account, no subscription: both are free and run as you, not root. Their files (certificate, inboxes,
Mailpit's store) go in `.sandbox/`, which is not committed.

## Run it

Four terminals, each started in `apps/api/`:

```
# 1. the mail servers
./sandbox/start-mail.sh

# 2. once: the fake mailboxes and the library (asks "yes"; --reset empties leadoko_sandbox first)
source sandbox/env.sh
pnpm build
pnpm --filter @leadoko/api script sandbox-seed
pnpm --filter @leadoko/api script warmup-library-import sandbox/conversations.json
# for more than a day: about 85 reviewed threads per 180 written, roughly $0.70 (asks first)
PAID_CALLS_DISABLED=false pnpm --filter @leadoko/api script warmup-library-top-up --count 180

# 3. the delivery loop
source sandbox/env.sh && pnpm --filter @leadoko/api script sandbox-deliver

# 4. the engine
source sandbox/env.sh && node --watch dist/apps/engine/main.js
```

`source sandbox/env.sh` changes only that terminal: the `leadoko_sandbox` database, Valkey database 5, and the two
settings below. Everything else still comes from `.env.local`.

Watch it:

- every email on the wire: http://localhost:18025
- the engine's log: planned days, sends, reads, rescues, replies
- the delivery loop: `delivered to inbox` / `delivered to Junk` per email

Warm-up keeps real hours: sends are spread across each mailbox's working day (Europe/London), and replies wait like a
person would. Leave it running to see several days.

## Test the health rules

The delivery loop takes two test knobs:

```
pnpm --filter @leadoko/api script sandbox-deliver --junk 0.3 --bounce 0.08
```

- `--junk 0.3` files 30% of all mail into Junk, so senders cross the spam bands (10% watch, 20% throttled).
- `--bounce 0.08` sends 8% back to the sender as a bounce instead, half "blocked using zen.spamhaus.org" and half
  "account does not exist", so bounce causes and the bounce quarantine get real work.

Health is judged when a mailbox's day is planned, so a change shows on the next day's plan: leave it running
overnight, or start the clients further into the ramp (`sandbox-seed --day 15`) for more mail a day. The bounce
quarantine needs 100 sent in 30 days, about three days at the top of the ramp. Alerts go to the engine log on a
laptop (`SYSTEM_EMAIL_PROVIDER=log`). DNS checks cannot run here: `.test` domains have no DNS.

## The two settings

A mailbox normally may not use a mail server on our own machine or network (SSRF), and its certificate is always
checked (`libs/application-generic/src/mailboxes/imap/public-host.ts`). The sandbox's servers are on `localhost` with a self-made
certificate, so two settings loosen that:

| Setting                         | Effect                                                    |
| ------------------------------- | --------------------------------------------------------- |
| `MAIL_ALLOW_PRIVATE_HOSTS=true` | mailboxes may use `localhost` and private-network servers |
| `MAIL_TLS_INSECURE=true`        | a self-made certificate is accepted                       |

Both are off unless set, and production ignores them whatever they say
(`libs/application-generic/src/mailboxes/imap/mail-host-rules.ts`). The sandbox still uses STARTTLS like any real server; only the
certificate check is relaxed.

## Start again

```
source sandbox/env.sh && pnpm --filter @leadoko/api script sandbox-seed --reset
rm -rf .sandbox/dovecot/mail .sandbox/mailpit.db*
```
