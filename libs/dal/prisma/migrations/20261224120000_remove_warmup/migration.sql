-- Remove warm-up: a connected inbox is ready as soon as it is verified, and only campaign mail is measured.

-- Mailboxes get a real ready time (it used to live inside the warmup json).
ALTER TABLE "mailboxes" ADD COLUMN "readyAt" TIMESTAMP(3);

UPDATE "mailboxes"
SET "readyAt" = ("warmup" ->> 'readyAt')::timestamp
WHERE "warmup" ->> 'readyAt' IS NOT NULL;

-- Seed inboxes and everything that points at them go away.
DELETE FROM "inbound_messages" WHERE "mailboxId" IN (SELECT "id" FROM "mailboxes" WHERE "kind" = 'seed');
DELETE FROM "mailbox_days" WHERE "mailboxId" IN (SELECT "id" FROM "mailboxes" WHERE "kind" = 'seed');
DELETE FROM "mailbox_errors" WHERE "mailboxId" IN (SELECT "id" FROM "mailboxes" WHERE "kind" = 'seed');
DELETE FROM "health_events" WHERE "mailboxId" IN (SELECT "id" FROM "mailboxes" WHERE "kind" = 'seed');
DELETE FROM "outbound_emails" WHERE "mailboxId" IN (SELECT "id" FROM "mailboxes" WHERE "kind" = 'seed');
DELETE FROM "mailboxes" WHERE "kind" = 'seed';

-- The internal workspace that held the seed inboxes, and the flag that marked it.
DELETE FROM "audit_log" WHERE "workspaceId" IN (SELECT "id" FROM "workspaces" WHERE "system" = true);
DELETE FROM "workspaces" WHERE "system" = true;
ALTER TABLE "workspaces" DROP COLUMN "system";

-- Warm-up emails that were sent are no longer part of any record.
DELETE FROM "outbound_emails" WHERE "purpose" = 'warmup';

-- Every state before "ready" becomes ready.
UPDATE "mailboxes"
SET "status" = 'ready', "readyAt" = COALESCE("readyAt", now())
WHERE "status" IN ('connected', 'ageing', 'testing', 'warming');

UPDATE "mailboxes" SET "readyAt" = COALESCE("readyAt", "createdAt") WHERE "status" = 'ready' AND "readyAt" IS NULL;

-- A paused mailbox remembers the status it will return to; that can no longer be a warm-up state.
UPDATE "mailboxes"
SET "customerPause" = jsonb_set("customerPause", '{status}', '"ready"')
WHERE "customerPause" ->> 'status' IN ('connected', 'ageing', 'testing', 'warming');

ALTER TABLE "mailboxes" ALTER COLUMN "status" SET DEFAULT 'ready';
ALTER TABLE "mailboxes"
  DROP COLUMN "warmup",
  DROP COLUMN "inboxRate7d",
  DROP COLUMN "inboxRate7dByProvider",
  DROP COLUMN "seedProfile";

-- Health no longer has spam or inbox-rate reasons; the "watch" band is gone.
UPDATE "mailboxes"
SET "health" = "health" - 'reason' - 'spamRate7d' - 'key'
WHERE "health" ->> 'reason' IN ('inbox_rate_low', 'spam_landing');
UPDATE "mailboxes"
SET "health" = jsonb_set("health", '{band}', '"healthy"')
WHERE "health" ->> 'band' = 'watch';

ALTER TABLE "domains" DROP COLUMN "ageingUntil";

-- The provider mix only decided which seeds a warm-up email went to.
ALTER TABLE "workspaces" DROP COLUMN "providerSplit";

ALTER TABLE "mailbox_days"
  DROP COLUMN "warmupSent",
  DROP COLUMN "warmupInbox",
  DROP COLUMN "warmupSpam",
  DROP COLUMN "seedReplies",
  DROP COLUMN "byProvider";

ALTER TABLE "inbound_messages"
  DROP COLUMN "warmupToken",
  DROP COLUMN "seedPlan",
  DROP COLUMN "seedActions";

DROP TABLE "warmup_messages";
DROP TABLE "warmup_conversations";
DROP TABLE "warmup_library_batches";
