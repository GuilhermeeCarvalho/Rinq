-- CreateEnum
CREATE TYPE "PredictionMethod" AS ENUM ('KO', 'SUBMISSION', 'DECISION');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('PENDING', 'SCORED', 'VOID');

-- CreateTable
CREATE TABLE "predictions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fightId" TEXT NOT NULL,
    "seasonType" "SeasonType" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "competitorAName" TEXT NOT NULL,
    "competitorBName" TEXT NOT NULL,
    "pickedWinnerId" TEXT NOT NULL,
    "pickedWinnerName" TEXT NOT NULL,
    "pickedMethod" "PredictionMethod",
    "pickedRound" INTEGER,
    "confidence" INTEGER NOT NULL,
    "modelProbability" DOUBLE PRECISION NOT NULL,
    "status" "PredictionStatus" NOT NULL DEFAULT 'PENDING',
    "actualWinnerId" TEXT,
    "actualMethod" "PredictionMethod",
    "actualRound" INTEGER,
    "points" INTEGER,
    "brier" DOUBLE PRECISION,
    "modelBrier" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scoredAt" TIMESTAMP(3),

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "predictions_status_scheduledAt_idx" ON "predictions"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "predictions_seasonType_status_idx" ON "predictions"("seasonType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_userId_fightId_key" ON "predictions"("userId", "fightId");

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
