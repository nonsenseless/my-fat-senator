-- AlterTable
ALTER TABLE "CongressionalSession" ADD COLUMN "congress" INTEGER;
ALTER TABLE "CongressionalSession" ADD COLUMN "endDate" DATETIME;
ALTER TABLE "CongressionalSession" ADD COLUMN "startDate" DATETIME;

-- AlterTable
ALTER TABLE "Vote" ADD COLUMN "votedAt" DATETIME;

-- CreateTable
CREATE TABLE "SenateSeat" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "stateId" INTEGER NOT NULL,
    "class" INTEGER NOT NULL,
    CONSTRAINT "SenateSeat_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "State" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Term" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "legislatorId" INTEGER NOT NULL,
    "chamberId" INTEGER NOT NULL,
    "stateId" INTEGER NOT NULL,
    "partyId" INTEGER NOT NULL,
    "senateSeatId" INTEGER,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    CONSTRAINT "Term_legislatorId_fkey" FOREIGN KEY ("legislatorId") REFERENCES "Legislator" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Term_chamberId_fkey" FOREIGN KEY ("chamberId") REFERENCES "Chamber" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Term_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "State" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Term_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Term_senateSeatId_fkey" FOREIGN KEY ("senateSeatId") REFERENCES "SenateSeat" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "SenateSeat_stateId_class_key" ON "SenateSeat"("stateId", "class");

-- CreateIndex
CREATE INDEX "Term_senateSeatId_startDate_endDate_idx" ON "Term"("senateSeatId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "Term_stateId_idx" ON "Term"("stateId");

-- CreateIndex
CREATE INDEX "Term_partyId_idx" ON "Term"("partyId");

-- CreateIndex
CREATE UNIQUE INDEX "Term_legislatorId_chamberId_startDate_key" ON "Term"("legislatorId", "chamberId", "startDate");
