# Follow-up Rules

One rule decides whether the AI may email a lead again (follow-up or intro resend):

> **Only silence lets the AI send.** If anything has come back from the lead since our last email, the AI stops for
> that lead and a person decides.

"Anything" means a reply, an automatic reply, a bounce, a forward, any message tied to our email. No exceptions, so
there is no kind of reply this does not cover, and a wrong guess by the AI can never send a wrong email.

## Opt-outs and other campaigns

- A reply whose own words are only a request to stop ("STOP", "Please remove me from your list", "Unsubscribe"), with
  at most a sign-off, a name and a phone's "Sent from" line, is an opt-out: the lead ends `opted_out` and the address
  goes on the do-not-email list (reason `unsubscribe`) for good (UK PECR). Anything else in the reply makes it a
  conversation for a person, never this rule (`libs/application-generic/src/leads/opt-out-reply.ts`).
- Any reply ends the same person in the workspace's other campaigns too, as `finished` with the reply's reason, and
  releases their reserved steps, so nobody gets a cold email after writing back.

## What must be exact

1. **Notice everything that comes back.** Tie a message to a lead by `In-Reply-To` / `References` against every
   Message-ID we sent, in every folder including spam, from any address. Never by thread or subject: Outlook's
   "Automatic reply: …" starts a new thread.
2. **Check again right before each send.** If the check cannot run (provider down, quota, token refused), don't send.
   Try next slot.
3. **The lead's whole company counts.** Anything back from one person stops the AI for their colleagues too.
4. **Our side counts.** Someone on our team writing in the thread stops the AI. Mail from our own domain is not the
   lead's reply.

## What the person sees

Each lead that got something back is listed for a person with one-click actions:

- **Resume on [date]**: the AI restarts from the intro on that date, in the same thread (for an out-of-office).
- **No thanks**: the address goes on the do-not-email list, never emailed again.
- **New contact**: pick someone else at the company.
- **Book a call / reply myself**.

A bounce also offers **Address is bad** (never email it again) or **Keep address** (a full mailbox or a spam filter,
not a wrong address).

Claude may **label** each item to save the person time ("out of office until 3 Nov", "said no", "has left",
"helpdesk queue", "mailbox full") and pre-select the button. It never acts on its own. Labels are optional and
cost about 0.3p per message.

## Timing

- Never before the due time; a job that fires early reschedules itself.
- Campaign hours and weekdays only; a weekend due time moves to the next working morning.
- At least 10 minutes between two sends from one mailbox.

Automatic replies never count as replies in stats or A/B results.
