-- AlterTable
-- IF NOT EXISTS: production already has this column (it was added to the schema without a migration).
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "onboardingPreferences" JSONB;
