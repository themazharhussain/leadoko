-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "role" TEXT DEFAULT 'user',
    "lastSignInAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'trial',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/London',
    "leadMode" TEXT NOT NULL DEFAULT 'auto',
    "createdBy" TEXT NOT NULL,
    "providerSplit" JSONB,
    "sell" TEXT,
    "sendPlanPerDay" INTEGER,
    "pause" JSONB,
    "weeklySummarySentFor" TEXT,
    "system" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "members" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_invites" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "invitedBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT,
    "details" JSONB,
    "requestId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_sessions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "reason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domains" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "dns" JSONB NOT NULL DEFAULT '{"state":"unknown","spf":false,"dkim":false,"dkimSelectors":[],"dmarc":false,"mx":false,"problems":[]}',
    "ageingUntil" TIMESTAMP(3),
    "blocklists" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "blocklistCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailboxes" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "domainId" UUID,
    "address" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "grantId" UUID,
    "displayName" TEXT,
    "signature" JSONB,
    "secretSealed" TEXT,
    "server" JSONB,
    "status" TEXT NOT NULL DEFAULT 'connected',
    "warmup" JSONB NOT NULL DEFAULT '{"day":0,"target":0,"mode":"normal"}',
    "inboxRate7d" DOUBLE PRECISION,
    "inboxRate7dByProvider" JSONB,
    "health" JSONB,
    "dailyLimit" INTEGER NOT NULL DEFAULT 0,
    "seedProfile" JSONB,
    "sync" JSONB NOT NULL DEFAULT '{}',
    "authFailingSince" TIMESTAMP(3),
    "sendCoolingUntil" TIMESTAMP(3),
    "customerPause" JSONB,
    "leaseNode" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "connectedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailboxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailbox_grants" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "adminEmail" TEXT,
    "adminSignedInAt" TIMESTAMP(3),
    "tenantId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "lastError" TEXT,
    "provedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailbox_imports" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "rows" JSONB NOT NULL DEFAULT '[]',
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warmup_conversations" (
    "id" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "turns" JSONB NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "spamCount" INTEGER NOT NULL DEFAULT 0,
    "retiredAt" TIMESTAMP(3),
    "theme" TEXT,
    "reviewState" TEXT,
    "review" JSONB,
    "batchSlot" TEXT,
    "subjectKey" TEXT,
    "openingKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warmup_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warmup_messages" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "fromMailboxId" UUID NOT NULL,
    "seedMailboxId" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "conversationId" UUID NOT NULL,
    "turn" INTEGER NOT NULL,
    "messageId" TEXT,
    "threadId" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "placement" TEXT,
    "rescued" BOOLEAN NOT NULL DEFAULT false,
    "rescuedAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "dayKey" TEXT,
    "topic" TEXT,
    "folderName" TEXT,
    "deleteAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warmup_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warmup_library_batches" (
    "id" UUID NOT NULL,
    "slot" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "batchId" TEXT,
    "requested" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "kept" INTEGER,
    "rejected" INTEGER,
    "reasons" JSONB,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "failure" TEXT,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warmup_library_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailbox_days" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "mailboxId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "warmupSent" INTEGER NOT NULL DEFAULT 0,
    "warmupInbox" INTEGER NOT NULL DEFAULT 0,
    "warmupSpam" INTEGER NOT NULL DEFAULT 0,
    "seedReplies" INTEGER NOT NULL DEFAULT 0,
    "campaignSent" INTEGER NOT NULL DEFAULT 0,
    "bounces" INTEGER NOT NULL DEFAULT 0,
    "complaints" INTEGER NOT NULL DEFAULT 0,
    "byProvider" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_events" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "mailboxId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT,
    "band" TEXT,
    "at" TIMESTAMP(3) NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "health_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbound_emails" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "mailboxId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "message" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'reserved',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "canRetry" BOOLEAN NOT NULL DEFAULT true,
    "messageId" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "threadId" TEXT,
    "claimedBy" TEXT,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "skipReason" TEXT,
    "sendBy" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outbound_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mailbox_errors" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "mailboxId" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "serverText" TEXT,
    "outboundKey" TEXT,
    "at" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inbound_messages" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "mailboxId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "providerMessageId" TEXT NOT NULL,
    "messageId" TEXT,
    "threadId" TEXT,
    "references" TEXT[],
    "placement" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "fromAddress" TEXT,
    "excerpt" TEXT,
    "bounceCause" TEXT,
    "bounceCauseSource" TEXT,
    "outboundId" UUID,
    "outboundKey" TEXT,
    "matchedMessageId" TEXT,
    "warmupToken" TEXT,
    "imapFolder" TEXT,
    "imapUid" INTEGER,
    "seedPlan" JSONB,
    "seedActions" JSONB,
    "announcedAt" TIMESTAMP(3),
    "handledAt" TIMESTAMP(3),
    "handledBy" TEXT,
    "answerKey" TEXT,
    "label" TEXT,
    "labelSource" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inbound_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "mailboxIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "sendFrom" TEXT,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "templateId" UUID,
    "sendWindow" JSONB,
    "openTracking" BOOLEAN NOT NULL,
    "createdBy" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sends" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "step" INTEGER NOT NULL,
    "version" INTEGER,
    "mailboxId" UUID NOT NULL,
    "outboundKey" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'reserved',
    "messageId" TEXT,
    "threadId" TEXT,
    "sentAt" TIMESTAMP(3),
    "reason" TEXT,
    "charged" BOOLEAN,
    "chargedPeriod" TEXT,
    "openedAt" TIMESTAMP(3),
    "firstOpenAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "briefId" UUID,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "title" TEXT,
    "companyName" TEXT,
    "companyDomain" TEXT NOT NULL,
    "mailProvider" TEXT,
    "verification" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "stopReason" TEXT,
    "source" TEXT NOT NULL,
    "openingLines" TEXT,
    "introVariant" TEXT,
    "mailboxId" UUID,
    "version" INTEGER,
    "nextStep" INTEGER NOT NULL DEFAULT 0,
    "reservedStep" INTEGER NOT NULL DEFAULT -1,
    "nextDueAt" TIMESTAMP(3),
    "startedDay" TEXT,
    "lastSentAt" TIMESTAMP(3),
    "stoppedAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_locks" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "heldBy" UUID NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contact_locks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppressions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "value" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "listId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppression_lists" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppression_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "templates" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "emails" JSONB NOT NULL DEFAULT '[]',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "briefs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'on',
    "pausedReason" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'auto',
    "allowRisky" BOOLEAN NOT NULL DEFAULT false,
    "dailyNeed" INTEGER NOT NULL DEFAULT 0,
    "lastRunDay" TEXT,
    "lastRunAt" TIMESTAMP(3),
    "lastNewCompanyAt" TIMESTAMP(3),
    "lastFillAt" TIMESTAMP(3),
    "widenNoticeSentAt" TIMESTAMP(3),
    "sliceRounds" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "briefs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slices" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "briefId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "offset" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'open',
    "found" INTEGER NOT NULL DEFAULT 0,
    "round" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "slices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "briefId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "name" TEXT,
    "score" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "scored" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'hunter_discover',
    "sliceId" UUID,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "takenAt" TIMESTAMP(3),
    "skipReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brief_picks" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "briefId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "title" TEXT,
    "companyName" TEXT,
    "companyDomain" TEXT NOT NULL,
    "verification" TEXT NOT NULL,
    "openingLines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "introVariant" INTEGER,
    "score" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "queuedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brief_picks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_logs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "briefId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "needed" INTEGER NOT NULL DEFAULT 0,
    "taken" INTEGER NOT NULL DEFAULT 0,
    "creditsUsed" INTEGER NOT NULL DEFAULT 0,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "skipped" JSONB NOT NULL DEFAULT '{}',
    "stoppedBecause" TEXT,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "run_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_accounts" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "allowance" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "packs" INTEGER NOT NULL DEFAULT 0,
    "day" TEXT,
    "usedToday" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credit_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_ledger" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "sendId" UUID,
    "briefId" UUID,
    "companyId" UUID,
    "type" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_ledger" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "billedWorkspaceId" UUID,
    "briefId" UUID,
    "costMicroUsd" DOUBLE PRECISION NOT NULL,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "result" TEXT NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_accounts" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'trial',
    "trialEndsAt" TIMESTAMP(3) NOT NULL,
    "trialEmails" INTEGER NOT NULL,
    "stripeCustomerId" TEXT,
    "subscriptionId" TEXT,
    "priceId" TEXT,
    "lookupKey" TEXT,
    "emailsPerMonth" INTEGER,
    "amountMinor" INTEGER,
    "currency" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "card" JSONB,
    "nextPlan" JSONB,
    "requestedBy" JSONB,
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stripe_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handledAt" TIMESTAMP(3),
    "aboutWorkspace" TEXT,

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "name" TEXT,
    "industry" TEXT,
    "country" TEXT,
    "headcount" TEXT,
    "personalEmails" INTEGER,
    "totalEmails" INTEGER,
    "lastSearchedAt" TIMESTAMP(3),
    "noEmails" BOOLEAN NOT NULL DEFAULT false,
    "peopleFound" INTEGER NOT NULL DEFAULT 0,
    "website" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "title" TEXT,
    "department" TEXT,
    "seniority" TEXT,
    "generic" BOOLEAN NOT NULL DEFAULT false,
    "hunterConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastSeenAt" TIMESTAMP(3),
    "verify" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "session_expiresAt_idx" ON "session"("expiresAt");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE INDEX "members_userId_idx" ON "members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "members_workspaceId_userId_key" ON "members"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "workspace_invites_email_idx" ON "workspace_invites"("email");

-- CreateIndex
CREATE INDEX "workspace_invites_expiresAt_idx" ON "workspace_invites"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_invites_workspaceId_email_key" ON "workspace_invites"("workspaceId", "email");

-- CreateIndex
CREATE INDEX "audit_log_workspaceId_at_idx" ON "audit_log"("workspaceId", "at" DESC);

-- CreateIndex
CREATE INDEX "support_sessions_sessionId_endedAt_idx" ON "support_sessions"("sessionId", "endedAt");

-- CreateIndex
CREATE INDEX "support_sessions_expiresAt_idx" ON "support_sessions"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "domains_name_key" ON "domains"("name");

-- CreateIndex
CREATE INDEX "domains_workspaceId_idx" ON "domains"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "mailboxes_address_key" ON "mailboxes"("address");

-- CreateIndex
CREATE INDEX "mailboxes_workspaceId_status_idx" ON "mailboxes"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "mailboxes_kind_provider_status_idx" ON "mailboxes"("kind", "provider", "status");

-- CreateIndex
CREATE INDEX "mailboxes_leaseUntil_idx" ON "mailboxes"("leaseUntil");

-- CreateIndex
CREATE INDEX "mailboxes_grantId_idx" ON "mailboxes"("grantId");

-- CreateIndex
CREATE INDEX "mailbox_grants_workspaceId_idx" ON "mailbox_grants"("workspaceId");

-- CreateIndex
CREATE INDEX "mailbox_grants_status_lastCheckedAt_idx" ON "mailbox_grants"("status", "lastCheckedAt");

-- CreateIndex
CREATE UNIQUE INDEX "mailbox_grants_provider_domain_key" ON "mailbox_grants"("provider", "domain");

-- CreateIndex
CREATE INDEX "mailbox_imports_workspaceId_createdAt_idx" ON "mailbox_imports"("workspaceId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "warmup_conversations_subjectKey_key" ON "warmup_conversations"("subjectKey");

-- CreateIndex
CREATE UNIQUE INDEX "warmup_conversations_openingKey_key" ON "warmup_conversations"("openingKey");

-- CreateIndex
CREATE INDEX "warmup_conversations_checked_usedCount_idx" ON "warmup_conversations"("checked", "usedCount");

-- CreateIndex
CREATE INDEX "warmup_conversations_batchSlot_reviewState_idx" ON "warmup_conversations"("batchSlot", "reviewState");

-- CreateIndex
CREATE UNIQUE INDEX "warmup_messages_token_key" ON "warmup_messages"("token");

-- CreateIndex
CREATE INDEX "warmup_messages_workspaceId_fromMailboxId_sentAt_idx" ON "warmup_messages"("workspaceId", "fromMailboxId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "warmup_messages_seedMailboxId_sentAt_idx" ON "warmup_messages"("seedMailboxId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "warmup_messages_fromMailboxId_dayKey_idx" ON "warmup_messages"("fromMailboxId", "dayKey");

-- CreateIndex
CREATE INDEX "warmup_messages_seedMailboxId_deleteAt_idx" ON "warmup_messages"("seedMailboxId", "deleteAt");

-- CreateIndex
CREATE INDEX "warmup_messages_conversationId_sentAt_idx" ON "warmup_messages"("conversationId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "warmup_messages_fromMailboxId_sentAt_idx" ON "warmup_messages"("fromMailboxId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "warmup_messages_sentAt_idx" ON "warmup_messages"("sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "warmup_library_batches_slot_key" ON "warmup_library_batches"("slot");

-- CreateIndex
CREATE INDEX "warmup_library_batches_state_kind_idx" ON "warmup_library_batches"("state", "kind");

-- CreateIndex
CREATE INDEX "warmup_library_batches_kind_startedAt_idx" ON "warmup_library_batches"("kind", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "mailbox_days_workspaceId_day_idx" ON "mailbox_days"("workspaceId", "day" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "mailbox_days_mailboxId_day_key" ON "mailbox_days"("mailboxId", "day");

-- CreateIndex
CREATE INDEX "health_events_workspaceId_mailboxId_at_idx" ON "health_events"("workspaceId", "mailboxId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "outbound_emails_key_key" ON "outbound_emails"("key");

-- CreateIndex
CREATE INDEX "outbound_emails_workspaceId_mailboxId_day_idx" ON "outbound_emails"("workspaceId", "mailboxId", "day");

-- CreateIndex
CREATE INDEX "outbound_emails_workspaceId_messageId_idx" ON "outbound_emails"("workspaceId", "messageId");

-- CreateIndex
CREATE INDEX "outbound_emails_state_claimedAt_idx" ON "outbound_emails"("state", "claimedAt");

-- CreateIndex
CREATE INDEX "outbound_emails_state_createdAt_idx" ON "outbound_emails"("state", "createdAt");

-- CreateIndex
CREATE INDEX "outbound_emails_purpose_state_sentAt_idx" ON "outbound_emails"("purpose", "state", "sentAt");

-- CreateIndex
CREATE INDEX "mailbox_errors_workspaceId_mailboxId_at_idx" ON "mailbox_errors"("workspaceId", "mailboxId", "at" DESC);

-- CreateIndex
CREATE INDEX "mailbox_errors_at_idx" ON "mailbox_errors"("at");

-- CreateIndex
CREATE INDEX "inbound_messages_workspaceId_kind_receivedAt_idx" ON "inbound_messages"("workspaceId", "kind", "receivedAt" DESC);

-- CreateIndex
CREATE INDEX "inbound_messages_matchedMessageId_idx" ON "inbound_messages"("matchedMessageId");

-- CreateIndex
CREATE INDEX "inbound_messages_expiresAt_idx" ON "inbound_messages"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "inbound_messages_workspaceId_mailboxId_providerMessageId_key" ON "inbound_messages"("workspaceId", "mailboxId", "providerMessageId");

-- CreateIndex
CREATE INDEX "campaigns_workspaceId_status_idx" ON "campaigns"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "campaigns_workspaceId_templateId_idx" ON "campaigns"("workspaceId", "templateId");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_workspaceId_nameKey_key" ON "campaigns"("workspaceId", "nameKey");

-- CreateIndex
CREATE INDEX "sends_workspaceId_mailboxId_day_state_idx" ON "sends"("workspaceId", "mailboxId", "day", "state");

-- CreateIndex
CREATE INDEX "sends_workspaceId_mailboxId_dueAt_idx" ON "sends"("workspaceId", "mailboxId", "dueAt" DESC);

-- CreateIndex
CREATE INDEX "sends_workspaceId_outboundKey_idx" ON "sends"("workspaceId", "outboundKey");

-- CreateIndex
CREATE UNIQUE INDEX "sends_campaignId_leadId_step_key" ON "sends"("campaignId", "leadId", "step");

-- CreateIndex
CREATE INDEX "leads_workspaceId_campaignId_status_idx" ON "leads"("workspaceId", "campaignId", "status");

-- CreateIndex
CREATE INDEX "leads_workspaceId_email_status_idx" ON "leads"("workspaceId", "email", "status");

-- CreateIndex
CREATE INDEX "leads_workspaceId_campaignId_version_idx" ON "leads"("workspaceId", "campaignId", "version");

-- CreateIndex
CREATE INDEX "leads_workspaceId_mailboxId_status_nextDueAt_idx" ON "leads"("workspaceId", "mailboxId", "status", "nextDueAt");

-- CreateIndex
CREATE INDEX "leads_workspaceId_companyDomain_startedDay_idx" ON "leads"("workspaceId", "companyDomain", "startedDay");

-- CreateIndex
CREATE UNIQUE INDEX "leads_workspaceId_campaignId_email_key" ON "leads"("workspaceId", "campaignId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "contact_locks_email_key" ON "contact_locks"("email");

-- CreateIndex
CREATE INDEX "contact_locks_until_idx" ON "contact_locks"("until");

-- CreateIndex
CREATE INDEX "suppressions_workspaceId_listId_id_idx" ON "suppressions"("workspaceId", "listId", "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "suppressions_workspaceId_value_key" ON "suppressions"("workspaceId", "value");

-- CreateIndex
CREATE INDEX "suppression_lists_workspaceId_id_idx" ON "suppression_lists"("workspaceId", "id" DESC);

-- CreateIndex
CREATE INDEX "templates_workspaceId_id_idx" ON "templates"("workspaceId", "id" DESC);

-- CreateIndex
CREATE INDEX "briefs_workspaceId_status_idx" ON "briefs"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "slices_briefId_status_idx" ON "slices"("briefId", "status");

-- CreateIndex
CREATE INDEX "slices_workspaceId_briefId_idx" ON "slices"("workspaceId", "briefId");

-- CreateIndex
CREATE INDEX "waitlist_briefId_status_score_idx" ON "waitlist"("briefId", "status", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_workspaceId_companyId_key" ON "waitlist"("workspaceId", "companyId");

-- CreateIndex
CREATE INDEX "brief_picks_workspaceId_companyId_day_idx" ON "brief_picks"("workspaceId", "companyId", "day");

-- CreateIndex
CREATE INDEX "brief_picks_briefId_status_idx" ON "brief_picks"("briefId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "brief_picks_workspaceId_personId_key" ON "brief_picks"("workspaceId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "run_logs_briefId_day_key" ON "run_logs"("briefId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "credit_accounts_workspaceId_month_key" ON "credit_accounts"("workspaceId", "month");

-- CreateIndex
CREATE INDEX "credit_ledger_workspaceId_at_idx" ON "credit_ledger"("workspaceId", "at" DESC);

-- CreateIndex
CREATE INDEX "usage_ledger_provider_at_idx" ON "usage_ledger"("provider", "at" DESC);

-- CreateIndex
CREATE INDEX "usage_ledger_billedWorkspaceId_at_idx" ON "usage_ledger"("billedWorkspaceId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "billing_accounts_workspaceId_key" ON "billing_accounts"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "billing_accounts_stripeCustomerId_key" ON "billing_accounts"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "stripe_events_receivedAt_idx" ON "stripe_events"("receivedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "companies_domain_key" ON "companies"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "people_email_key" ON "people"("email");

-- CreateIndex
CREATE INDEX "people_companyId_idx" ON "people"("companyId");
