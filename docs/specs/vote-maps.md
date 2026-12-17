# Vote maps, legislator pages and territories

Status: draft, 2026-12-10.

Goal: every vote links to the legislators who cast it and to their voting history. Users build,
save and share their own Senate vote maps. A box beside the scale shows the people Congress does
not represent.

## Scope

In scope: the Senate. Out of scope: custom House maps (state-population weighting misstates House
members, and House turnover is too irregular to model now), and the www landing page with its
click-through to the app subdomain (deferred).

## Decisions

| Topic | Decision |
| --- | --- |
| Chamber | Senate only for custom maps. |
| Legislature | One token per seat, held by the member serving on a chosen date. |
| Seat holders | In the editor, the token's popup shows a flip icon on the portrait that cycles through everyone who held the seat during that congress. |
| Choices | Yea, nay, present, not voting. A token left in the dock counts as not voting. |
| Territories | Every populated jurisdiction without voting senators (list below). Shown on real votes and custom maps alike. |
| Sharing | Custom maps and real votes. |
| Auth | Email magic link sent through Resend, valid one hour, single use. |
| Anonymous maps | Live 24 hours behind a short link, then purged. Signing up claims them. |

## Territories

DC and the inhabited territories. The nine uninhabited Minor Outlying Islands have no permanent
population and so no token.

| Jurisdiction | Code | 2010 | 2020 |
| --- | --- | ---: | ---: |
| District of Columbia | DC | (in data) | (in data) |
| Puerto Rico | PR | 3,725,789 | 3,285,874 |
| Guam | GU | 159,358 | 153,836 |
| U.S. Virgin Islands | VI | 106,405 | 87,146 |
| American Samoa | AS | 55,519 | 49,710 |
| Northern Mariana Islands | MP | 53,883 | 47,329 |

Check the figures against census.gov (Island Areas counts) before seeding. Territory tokens use
the same radius scale as senators so sizes compare across the scale and the box. They never tilt
the beam.

## Data model

Written in Prisma schema language, as the target state of `lib/prisma/schema.prisma` once every
phase ships. The Phase 1 migration steps say which fields start out nullable.

```mermaid
erDiagram
    Legislator ||--o{ Term : holds
    State ||--o{ SenateSeat : has
    State ||--o{ Term : "represented in"
    Party ||--o{ Term : "affiliated in"
    Chamber ||--o{ Term : "served in"
    SenateSeat |o--o{ Term : "filled by"
    Legislator ||--o{ Ballot : casts
    Vote ||--o{ Ballot : records
    CongressionalSession ||--o{ Vote : contains
    Census |o--o{ CongressionalSession : weighs
    CongressionalSession ||--o{ VoteMap : "drawn from"
    Vote |o--o{ VoteMap : "seeds"
    User |o--o{ VoteMap : owns
    VoteMap ||--|{ VoteMapBallot : contains
    SenateSeat ||--o{ VoteMapBallot : "voted by"
    Legislator |o--o{ VoteMapBallot : "holds seat in"
    BallotChoiceType ||--o{ VoteMapBallot : chooses
```

`MagicLinkToken` and `DataImport` stand alone and are left out of the diagram.

### Changed models

```diff
 model Legislator {
   id            Int @id @default(autoincrement())
   bioguideid    String? @unique
   lis_member_id String? @unique // syntax set to match source
   displayName  String
   reviewed      Boolean @default(false)
   firstName    String?
   lastName     String?
-
-  party       Party @relation(fields: [partyId], references: [id])
-  partyId     Int
-
-  // TODO This will eventually need to be refactored to allow for legislators changing parties or states.
-  state       State @relation(fields: [stateId], references: [id])
-  stateId      Int
 
   unprocessable Boolean @default(false)
 
   ballots     Ballot[]
   depiction   LegislatorDepiction?
+  terms          Term[]
+  voteMapBallots VoteMapBallot[]
 }

 model Vote {
   ...
   congressional_vote_id       String @unique
+  votedAt       DateTime
 
   createdAt     DateTime @default(now())
   updatedAt     DateTime @updatedAt
 
   ballots    Ballot[]
+  voteMaps   VoteMap[]
   ...
 }

 model CongressionalSession {
   id            Int @id @default(autoincrement())
   name          String
   slug          String @unique
   reviewed     Boolean @default(false)
+  /// Congress number, e.g. 118. A row is one calendar-year session; `name` is the year.
+  congress      Int
+  startDate     DateTime
+  endDate       DateTime
   censusId    Int?
   census      Census? @relation(fields: [censusId], references: [id])
 
   votes         Vote[]
+  voteMaps      VoteMap[]
 }

 model State {
   id            Int @id @default(autoincrement())
   name          String
   shortName    String @unique
   reviewed      Boolean @default(false)
+  /// "state" | "district" | "territory". SQLite has no enums in Prisma; the territory
+  /// box shows every row that is not a "state".
+  kind          String @default("state")
 
   censuses  StateCensus[]
-  legislators   Legislator[]
+  senateSeats   SenateSeat[]
+  terms         Term[]
 }

 model Party {
   ...
-  legislators   Legislator[]
+  terms         Term[]
 }

 model Chamber {
   ...
   votes         Vote[]
+  terms         Term[]
 }

 model BallotChoiceType {
   ...
   ballots        Ballot[]
+  voteMapBallots VoteMapBallot[]
 }
```

### New models

```prisma
/// One of a state's two Senate seats, identified by its election class.
model SenateSeat {
  id        Int @id @default(autoincrement())
  state     State @relation(fields: [stateId], references: [id])
  stateId   Int
  /// 1, 2 or 3.
  class     Int

  terms          Term[]
  voteMapBallots VoteMapBallot[]

  @@unique([stateId, class])
}

/// A stretch of service under one party. A term with a mid-term party switch
/// becomes one row per party.
model Term {
  id            Int @id @default(autoincrement())
  legislator    Legislator @relation(fields: [legislatorId], references: [id])
  legislatorId  Int
  chamber       Chamber @relation(fields: [chamberId], references: [id])
  chamberId     Int
  state         State @relation(fields: [stateId], references: [id])
  stateId       Int
  party         Party @relation(fields: [partyId], references: [id])
  partyId       Int
  /// Null for House terms, which have no seat model yet.
  senateSeat    SenateSeat? @relation(fields: [senateSeatId], references: [id])
  senateSeatId  Int?
  startDate     DateTime
  endDate       DateTime

  @@unique([legislatorId, chamberId, startDate])
  @@index([senateSeatId, startDate, endDate])
  @@index([stateId])
  @@index([partyId])
}

/// A user's custom Senate vote map.
model VoteMap {
  id                      Int @id @default(autoincrement())
  /// 7-character short-link code: /m/:code.
  code                    String @unique
  name                    String
  description             String?
  congressionalSession    CongressionalSession @relation(fields: [congressionalSessionId], references: [id])
  congressionalSessionId  Int
  /// The date whose seat holders the map starts from.
  asOfDate                DateTime
  /// The real vote the map was loaded from, if any.
  sourceVote              Vote? @relation(fields: [sourceVoteId], references: [id])
  sourceVoteId            Int?
  owner                   User? @relation(fields: [ownerId], references: [id])
  ownerId                 Int?
  /// Hash of the anonymous creator's cookie token; grants edit rights and claim on sign-up.
  editTokenHash           String
  /// Set for anonymous maps (created + 24h); cleared when an owner claims the map.
  expiresAt               DateTime?
  createdAt               DateTime @default(now())
  updatedAt               DateTime @updatedAt

  ballots   VoteMapBallot[]

  @@index([ownerId])
  @@index([expiresAt])
}

/// One seat's choice in a vote map. The choice belongs to the seat, so flipping
/// the holder keeps it. A null legislatorId marks a vacant seat. A seat left in
/// the dock is saved as not voting.
model VoteMapBallot {
  id                  Int @id @default(autoincrement())
  voteMap             VoteMap @relation(fields: [voteMapId], references: [id], onDelete: Cascade)
  voteMapId           Int
  senateSeat          SenateSeat @relation(fields: [senateSeatId], references: [id])
  senateSeatId        Int
  legislator          Legislator? @relation(fields: [legislatorId], references: [id])
  legislatorId        Int?
  ballotChoiceType    BallotChoiceType @relation(fields: [ballotChoiceTypeId], references: [id])
  ballotChoiceTypeId  Int

  @@unique([voteMapId, senateSeatId])
  @@index([legislatorId])
}

model User {
  id          Int @id @default(autoincrement())
  email       String @unique
  createdAt   DateTime @default(now())

  voteMaps    VoteMap[]
}

/// Single-use sign-in link, valid one hour. Only the hash is stored.
model MagicLinkToken {
  id          Int @id @default(autoincrement())
  tokenHash   String @unique
  email       String
  expiresAt   DateTime
  usedAt      DateTime?
  createdAt   DateTime @default(now())

  @@index([email])
}

/// One row per finished import, read by the data sources page.
model DataImport {
  id               Int @id @default(autoincrement())
  /// "votes" | "terms" | "legislators" | "census".
  source           String
  importedAt       DateTime @default(now())
  /// Upstream commit or version read, where the source has one.
  upstreamVersion  String?

  @@index([source, importedAt])
}
```

Sessions live in a signed cookie, so auth needs no session table.

Term data source: congress.gov terms carry only start and end years and no Senate class, which
cannot answer "who held this seat on this date". Import terms from the public-domain
`unitedstates/congress-legislators` dataset, which has exact dates, state, class and party per
term, keyed by bioguide id.

Census: every session in scope needs a census link. Senate weights are plain state populations,
so a session uses the latest census taken before its year: 2011–2020 use 2010, 2021 onward use
2020. (An earlier draft tied this to House apportionment, which left 2012 with no census.)

## How data reaches the animation

```
loader ──► VoteScene {
             legislature: { congressionalSessionId, asOfDate, censusId }
             tokens: SeatToken[]           // one per seat; choiceSlug may be 'unassigned'
             territories: TerritoryView[]
             totalPopulation               // states + DC + territories
             mode: 'replay' | 'edit'
           }
        ──► <VoteStage scene onChange?>
              ├─ Dock          (edit only, left of the scale)
              ├─ NayYeaScale
              ├─ Piles         (present, not voting)
              └─ TerritoryBox  (right of the scale)
                    └─ physics engine: a projection of state, never its owner
```

`SeatToken` extends today's `BallotView` with `seatId` and `holders` (every legislator who held
the seat that congress, for the flip control). Replay mode leaves `holders` empty. A vacant seat's
token has no legislator.

Three loaders build a scene, through one service in `lib/services/vote-scene.ts` that takes over
`toView` and the census lookup from `votes.$id.tsx`:

- `votes.$id`: the vote's ballots, as of `votedAt`.
- `maps.$code`: the saved map's seat rows.
- `maps.new?session=&date=&from=voteId`: seat holders on `date`, every choice `unassigned`, or
  copied from the source vote.

A saved map stores only seats, holders and choices. Portraits and populations are always rebuilt,
never frozen into saved data.

In edit mode a reducer, `Record<seatId, { legislatorId, choice }>`, is the source of truth. A drop
sends `setChoice`, a flip sends `setHolder`, and the engine syncs only the changed body instead of
reseeding the scene.

## Phases

Estimates come from the task list where it gave them.

1. **Term data.** Import terms, build `SenateSeat`, add `Vote.votedAt`, link every in-scope
   session to its census, drop `Legislator.partyId` and `stateId`. Unlocks phases 3, 4 and 8.
   Detailed below.
2. **Territory data.** Add `State.kind`, seed territory rows and populations.
3. **Legislator history page** (`legislators.$id`). Seats held, ballots cast (paginated), and a
   bio if congress.gov has one. Votes link here from every token and list row.
4. **Popup v2** (4–6 h). Click pins the popup (hover alone cannot hold a link, and fails on
   touch). Links to the profile. Recent votes load with `useFetcher` from a resource route that
   reuses phase 3's query. In edit mode it adds the flip control.
5. **Scene refactor and territory box.** Introduce `VoteScene` and `VoteStage`. Generalize the
   token from `BallotView` to anything with a weight, an image and a label. Render territories with
   the pile engine. Lay them out simply; phase 6 owns layout.
6. **Stage layout.** Placeholder: dock, scale, piles and territory box at every width. Needs its
   own design pass.
7. **Scaling v2.** Read the scaling references first, then evaluate matter.js: a hinged beam with
   real torque, stacking bodies, and drag through `MouseConstraint`. The editor needs bodies that
   change sides, get picked up, and resettle when the beam moves. The current engine freezes
   landed bodies and reseeds on every change.
8. **Choose Your Own Ballot** (8–16 h). Pick a congress and a date, optionally load a real vote,
   drag seat tokens from the dock onto yea, nay or present, flip holders, name and describe the
   map.
9. **Sharing** (4–8 h). Custom maps: save to a 7-character code at `/m/:code`. Anonymous maps get
   `expiresAt = now + 24h` and an edit token in a cookie. Real votes: a copy-link control and Open
   Graph tags carrying the tally. Both get the same share UI.
10. **Auth** (8–16 h). Magic link by email. Store only the token hash; the link works once and
    expires in one hour. A cookie session follows. Signing in claims every map whose edit token the
    browser holds: sets `ownerId`, clears `expiresAt`.
11. **My Ballots** (4 h). List, rename, edit and delete your maps.
12. **Data sources page** (`sources`). Detailed below.

Dependencies: 3 needs 1; 4 needs 3; 5 needs 2; 7 needs 5; 8 needs 1, 4 and 7; 9's custom-map half
needs 8, its real-vote half needs nothing; 10 stands alone; 11 needs 9 and 10; 12 needs 1 and 2.

## Data sources page

A public page at `/sources`, linked from the navbar, explains where every number and portrait comes
from and how the scale weighs them. Other pages link to its sections:

- The vote page's "census unavailable" message links to the census section.
- The popup's population share links to the weighting section.
- The territory box links to the territories section.

Sources, one section each:

| Source | Supplies | Reaches us through |
| --- | --- | --- |
| Senate roll-call votes | Votes, ballots, vote dates | The `unitedstates/congress` scrapers in `../congress`, then `import-votes` |
| `unitedstates/congress-legislators` | Terms, seats, mid-term party switches, bioguide and LIS ids | `import-terms` |
| Congress.gov API | Member records, portraits and their attribution | `import-legislators` |
| U.S. Census Bureau | State, DC and territory populations, 2010 and 2020 | `scripts/populate-census-data.ts` (states, DC) and `scripts/populate-territories.ts` |

Each section states what the source supplies, its license or public-domain status, how to cite it,
and when we last imported it. Check the licenses at implementation; do not copy them from this
spec. Portrait attribution appears per legislator on the legislator page (phase 3); this page
explains the policy.

A methodology section covers the choices a reader could question:

- **Weighting.** Each senator carries their whole state's population, so both senators from a
  state weigh the same.
- **The census rule.** Which census applies to which session (see Phase 1).
- **Territories.** Why the box exists, and why the uninhabited islands are absent.
- **Senate only.** Why custom maps leave out the House.

Freshness: a new `DataImport { source, importedAt, upstreamVersion? }` table gets a row each time
an importer finishes. `upstreamVersion` holds the congress-legislators commit, which Phase 1
already records. The page reads the latest row per source, so its dates never go stale by hand.

Content lives in the route as prose; only the freshness dates are data. The page needs the importer
changes from phases 1 and 2 to report every source.

## Phase 1 in detail: term data

### Source

The congress-legislators project publishes `legislators-current.json` and
`legislators-historical.json` at `theunitedstates.io/congress-legislators/`. JSON avoids a YAML
dependency. The importer downloads both into its source directory and records the upstream commit
it read, so a rebuild can reproduce the same data. Each person carries `id.bioguide` and `id.lis`;
each Senate term carries `type: sen`, `start`, `end`, `state`, `class`, `party`, and sometimes
`party_affiliations` with dated party switches.

### Import order

A full rebuild runs, in order:

1. `npm run setup`: migrations, seed.
2. `npm run import-terms`: new command, `packages/importer/main.ts` case `terms`.
3. `npm run import-votes`.
4. `npm run import-legislators`: congress.gov records, for portraits only.

Votes need terms, so `import-terms` runs first. Re-running any step is safe.

### `import-terms`

The logic lives in a new `lib/services/term-import.ts`; a thin `lib/models/term.ts` and
`lib/models/senate-seat.ts` wrap the Prisma calls, as the other models do.

For each person with at least one Senate term overlapping an imported session:

- **Match the legislator** by `bioguideid`, then by `lis_member_id`. Set whichever id is missing,
  which ties the vote importer's LIS-keyed rows to congress.gov's bioguide-keyed records. With
  neither match, create the legislator: senators who cast no imported ballot still hold seats, and
  the seat flipper needs them.
- **Upsert the seat** on `(state, class)`.
- **Upsert one `Term` row per party the senator held during the term.** Most terms have one
  party and become one row. A term with `party_affiliations` splits at each switch: Kyrsten
  Sinema's 2019–2025 term becomes a Democratic row and an independent row, divided at her
  December 2022 switch. A vote then shows the party held on its date.
- **Map party names** (`Democrat`, `Republican`, `Independent`) to the existing `Party` rows, which
  the vote importer keyed on ballot letters (`D`, `R`, `I`). A table in the term service holds the
  mapping. To add a party, register it there. An unmapped party fails that person's import and is
  logged.
- **Leave House terms out.** `Term.chamberId` stays so the House can come later.

Check during implementation that an early departure (death, resignation) carries its real end
date. If it carries the scheduled date instead, end it the day before the successor's term starts.

### Changes to `import-votes`

- **Write `votedAt`** from `record.date` when creating a vote. `getOrCreateVote`
  (`lib/models/vote.ts`) only creates and never updates, so an existing vote whose `votedAt` is null
  gets it set. Re-running `import-votes` then backfills every vote.
- **Keep sending party and state to new legislators until Phase 1b.** The columns stay NOT NULL
  until 1b drops them, so `LegislatorService.getOrCreateLegislator` still sets them, and
  `import-terms` sets them from a new senator's latest term. Phase 1b removes both.
- **Require a covering term.** Every ballot's legislator must hold a Senate term covering
  `votedAt`. A missing term fails the vote's transaction and is logged, like the existing
  Senate-only guard: a silent gap would render a token with no party or state.
- **Cross-check** each ballot's party and state letters against the covering term, and log a
  warning on a mismatch. The vote file is a second witness to the term data.

### Sessions and census

- `CongressionalSessionService` sets `congress`, `startDate` and `endDate` when it creates a
  session, from `record.congress` and the session year.
- The census rule lives in one function in `lib/services/census.ts`, which the session service calls
  on creation: the latest census year strictly before the session year (2011–2020 use 2010; 2021
  onward use 2020). Earlier sessions get no census, and the vote page already says so.
- A one-off script, `scripts/backfill-sessions.ts`, fills these fields on existing sessions. It
  replaces the hard-coded links in `scripts/populate-census-data.ts`.

### Readers of party and state

Only the `votes.$id` loader reads `Legislator.party` and `state`. It switches to the term covering
`votedAt`, through `termsOn(legislatorIds, date)` in `lib/models/term.ts`. `LegislatorView` keeps
its shape, so `ballot-popup.tsx` and `vote-ballots-list.tsx` do not change. Once PR #6 merges,
`lib/prisma/seed-e2e.ts` must create terms instead of setting party and state on legislators.

### Migrations

1. Add `Term` and `SenateSeat`. (`State.kind` belongs to Phase 2's own migration, so the two
   phases can be built side by side.) Add `Vote.votedAt` and the session's `congress`,
   `startDate` and `endDate` as nullable, since existing rows have no values yet.
2. Ship the importer changes and the loader switch. Load the data (see Rollout).
3. Make `Vote.votedAt` and the three session fields required, and drop `Legislator.partyId` and
   `stateId`. This migration runs only after step 2's data is in place, since SQLite rebuilds
   each table to change it.

### Rollout

Production runs `prisma migrate deploy` on boot but never runs an importer, and the vote files
live on the developer's machine in `../congress/data`. So production data is built locally and
uploaded:

1. Copy the production database from the Fly volume, and keep that copy as the backup.
2. Against the copy, run the migrations, `scripts/delete-house-votes.ts` (House votes imported
   before the importer became Senate-only have no terms), `import-terms`, `import-votes` and the
   session backfill.
3. Merge the Phase 1a PR, which deploys the code. In the same window, replace `/data/data.db` on
   the volume with the built copy and restart. The vote page reads terms with no fallback, so
   party and state are missing between deploy and upload; keep that window short.
4. Verify vote pages, then merge the Phase 1b PR, whose migration runs on the next boot.

Pull requests: Phase 1a holds the new tables, importers and loader switch; Phase 1b holds the
column drop and required fields; Phase 2 holds territories. The Cypress fix (PR #6) merges before
Phase 1a branches, since Phase 1a edits its `seed-e2e.ts`.

### Tests

- Unit: party mapping, the census rule, splitting a term at a party switch, and the end-date fix.
- Importer, against a small fixture: a mid-term appointment, a senator with two separate stints in
  one seat, a party switch, and a vote whose legislator has no covering term, which must fail.
- Loader: a legislator who changed party shows the party held on the vote's date.

## Purge

Every read filters on `expiresAt > now`, so a map expires exactly on time whatever the job does.
The job deletes expired maps and their ballots, at server start and hourly in process. That suits
a single Fly machine on SQLite. If the app ever runs more than one machine, move the job to a
scheduled Fly machine.

## Settled details

- **Vacant seats.** A seat empty on the chosen date gets a placeholder token: a vacant-seat image
  carrying the state's weight. It starts in the dock and takes a vote like any token. The flip
  control still cycles through that congress's holders.
- **Default date.** The day the congress convened.
- **Email provider.** Resend.
- **Share image.** Phase 9 ships title and tally text in the Open Graph tags. A rendered image of
  the scale is a later phase.
- **Edits after sharing.** One code per map. The short link always shows the latest version, so
  there is no version table.
