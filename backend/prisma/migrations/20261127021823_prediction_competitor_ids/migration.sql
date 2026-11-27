/*
  Warnings:

  - Added the required column `competitorAId` to the `predictions` table without a default value. This is not possible if the table is not empty.
  - Added the required column `competitorBId` to the `predictions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "predictions" ADD COLUMN     "competitorAId" TEXT NOT NULL,
ADD COLUMN     "competitorBId" TEXT NOT NULL;
