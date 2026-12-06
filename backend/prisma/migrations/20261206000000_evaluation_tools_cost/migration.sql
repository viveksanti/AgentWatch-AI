-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "tools" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Execution" ADD COLUMN     "completionTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "evaluation" JSONB,
ADD COLUMN     "promptTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'unknown',
ADD COLUMN     "quality" TEXT NOT NULL DEFAULT 'UNSCORED',
ADD COLUMN     "score" INTEGER,
ADD COLUMN     "simulated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "steps" JSONB;

