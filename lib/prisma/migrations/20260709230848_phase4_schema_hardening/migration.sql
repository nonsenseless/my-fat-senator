/*
  Warnings:

  - You are about to drop the `VoteImport` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropIndex
DROP INDEX "VoteImport_vote_id_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "VoteImport";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Ballot" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "voteId" INTEGER NOT NULL,
    "ballotChoiceTypeId" INTEGER NOT NULL,
    "legislatorId" INTEGER NOT NULL,
    CONSTRAINT "Ballot_voteId_fkey" FOREIGN KEY ("voteId") REFERENCES "Vote" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ballot_ballotChoiceTypeId_fkey" FOREIGN KEY ("ballotChoiceTypeId") REFERENCES "BallotChoiceType" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ballot_legislatorId_fkey" FOREIGN KEY ("legislatorId") REFERENCES "Legislator" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Ballot" ("ballotChoiceTypeId", "id", "legislatorId", "reviewed", "voteId") SELECT "ballotChoiceTypeId", "id", "legislatorId", "reviewed", "voteId" FROM "Ballot";
DROP TABLE "Ballot";
ALTER TABLE "new_Ballot" RENAME TO "Ballot";
CREATE INDEX "Ballot_legislatorId_idx" ON "Ballot"("legislatorId");
CREATE UNIQUE INDEX "Ballot_voteId_legislatorId_key" ON "Ballot"("voteId", "legislatorId");
CREATE TABLE "new_BallotChoiceType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_BallotChoiceType" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "BallotChoiceType";
DROP TABLE "BallotChoiceType";
ALTER TABLE "new_BallotChoiceType" RENAME TO "BallotChoiceType";
CREATE UNIQUE INDEX "BallotChoiceType_slug_key" ON "BallotChoiceType"("slug");
CREATE TABLE "new_CategoryType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_CategoryType" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "CategoryType";
DROP TABLE "CategoryType";
ALTER TABLE "new_CategoryType" RENAME TO "CategoryType";
CREATE UNIQUE INDEX "CategoryType_slug_key" ON "CategoryType"("slug");
CREATE TABLE "new_Chamber" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_Chamber" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "Chamber";
DROP TABLE "Chamber";
ALTER TABLE "new_Chamber" RENAME TO "Chamber";
CREATE UNIQUE INDEX "Chamber_slug_key" ON "Chamber"("slug");
CREATE TABLE "new_CongressionalLegislatorRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bioguideid" TEXT,
    "rawData" TEXT NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processingErrorMessage" TEXT
);
INSERT INTO "new_CongressionalLegislatorRecord" ("bioguideid", "id", "processed", "processingErrorMessage", "rawData") SELECT "bioguideid", "id", "processed", "processingErrorMessage", "rawData" FROM "CongressionalLegislatorRecord";
DROP TABLE "CongressionalLegislatorRecord";
ALTER TABLE "new_CongressionalLegislatorRecord" RENAME TO "CongressionalLegislatorRecord";
CREATE INDEX "CongressionalLegislatorRecord_bioguideid_idx" ON "CongressionalLegislatorRecord"("bioguideid");
CREATE TABLE "new_CongressionalSession" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "censusId" INTEGER,
    CONSTRAINT "CongressionalSession_censusId_fkey" FOREIGN KEY ("censusId") REFERENCES "Census" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CongressionalSession" ("censusId", "id", "name", "reviewed", "slug") SELECT "censusId", "id", "name", "reviewed", "slug" FROM "CongressionalSession";
DROP TABLE "CongressionalSession";
ALTER TABLE "new_CongressionalSession" RENAME TO "CongressionalSession";
CREATE UNIQUE INDEX "CongressionalSession_slug_key" ON "CongressionalSession"("slug");
CREATE TABLE "new_Legislator" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bioguideid" TEXT,
    "lis_member_id" TEXT,
    "displayName" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "firstName" TEXT,
    "lastName" TEXT,
    "partyId" INTEGER NOT NULL,
    "stateId" INTEGER NOT NULL,
    "unprocessable" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Legislator_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Legislator_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "State" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Legislator" ("bioguideid", "displayName", "firstName", "id", "lastName", "lis_member_id", "partyId", "reviewed", "stateId", "unprocessable") SELECT "bioguideid", "displayName", "firstName", "id", "lastName", "lis_member_id", "partyId", "reviewed", "stateId", "unprocessable" FROM "Legislator";
DROP TABLE "Legislator";
ALTER TABLE "new_Legislator" RENAME TO "Legislator";
CREATE UNIQUE INDEX "Legislator_bioguideid_key" ON "Legislator"("bioguideid");
CREATE UNIQUE INDEX "Legislator_lis_member_id_key" ON "Legislator"("lis_member_id");
CREATE TABLE "new_Party" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_Party" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "Party";
DROP TABLE "Party";
ALTER TABLE "new_Party" RENAME TO "Party";
CREATE UNIQUE INDEX "Party_slug_key" ON "Party"("slug");
CREATE TABLE "new_RequiresType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_RequiresType" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "RequiresType";
DROP TABLE "RequiresType";
ALTER TABLE "new_RequiresType" RENAME TO "RequiresType";
CREATE UNIQUE INDEX "RequiresType_slug_key" ON "RequiresType"("slug");
CREATE TABLE "new_ResultType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_ResultType" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "ResultType";
DROP TABLE "ResultType";
ALTER TABLE "new_ResultType" RENAME TO "ResultType";
CREATE UNIQUE INDEX "ResultType_slug_key" ON "ResultType"("slug");
CREATE TABLE "new_State" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_State" ("id", "name", "reviewed", "shortName") SELECT "id", "name", "reviewed", "shortName" FROM "State";
DROP TABLE "State";
ALTER TABLE "new_State" RENAME TO "State";
CREATE UNIQUE INDEX "State_shortName_key" ON "State"("shortName");
CREATE TABLE "new_VoteType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_VoteType" ("id", "name", "reviewed", "slug") SELECT "id", "name", "reviewed", "slug" FROM "VoteType";
DROP TABLE "VoteType";
ALTER TABLE "new_VoteType" RENAME TO "VoteType";
CREATE UNIQUE INDEX "VoteType_slug_key" ON "VoteType"("slug");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "StateCensus_stateId_idx" ON "StateCensus"("stateId");

-- CreateIndex
CREATE INDEX "Vote_categoryId_idx" ON "Vote"("categoryId");

-- CreateIndex
CREATE INDEX "Vote_chamberId_idx" ON "Vote"("chamberId");

-- CreateIndex
CREATE INDEX "Vote_congressionalSessionId_idx" ON "Vote"("congressionalSessionId");

-- CreateIndex
CREATE INDEX "Vote_requiresTypeId_idx" ON "Vote"("requiresTypeId");

-- CreateIndex
CREATE INDEX "Vote_resultTypeId_idx" ON "Vote"("resultTypeId");

-- CreateIndex
CREATE INDEX "Vote_voteTypeId_idx" ON "Vote"("voteTypeId");
