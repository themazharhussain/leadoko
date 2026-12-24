-- Leadoko is free: billing, plans and the monthly allowance are removed. Each workspace brings its own provider keys,
-- and what those keys paid for (company searches, address checks) is kept per workspace.

-- AlterTable
ALTER TABLE "workspaces" ALTER COLUMN "status" SET DEFAULT 'active';

-- DropTable
DROP TABLE "billing_accounts";

-- DropTable
DROP TABLE "credit_accounts";

-- DropTable
DROP TABLE "credit_ledger";

-- DropTable
DROP TABLE "stripe_events";

-- CreateTable
CREATE TABLE "provider_keys" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "setBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_searches" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "noEmails" BOOLEAN NOT NULL DEFAULT false,
    "emails" TEXT[],
    "searchedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "domain_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_checks" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "provider_keys_workspaceId_provider_key" ON "provider_keys"("workspaceId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "domain_searches_workspaceId_domain_key" ON "domain_searches"("workspaceId", "domain");

-- CreateIndex
CREATE UNIQUE INDEX "email_checks_workspaceId_email_key" ON "email_checks"("workspaceId", "email");

-- Every workspace is simply active now; the trial status no longer exists.
UPDATE "workspaces" SET "status" = 'active' WHERE "status" = 'trial';

-- A brief that was paused because the monthly limit was used up runs again; there is no monthly limit now.
UPDATE "briefs" SET "status" = 'on', "pausedReason" = NULL WHERE "pausedReason" = 'monthly_limit';
